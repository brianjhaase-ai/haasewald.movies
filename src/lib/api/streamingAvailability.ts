import { DAY, fetchJson, type KVCache } from '../cache';
import type { MediaType, Monetization, ProviderOffer, RawAvailability } from '../types';

/**
 * Optional second source: Streaming Availability API (Movie of the Night) via RapidAPI.
 * Free tier ~100 requests/day, so it is only used on title detail pages, cached 24h.
 * Response shape (v4): show.streamingOptions[country][] with
 *   { service: {id,name}, type: 'subscription'|'free'|'addon'|'rent'|'buy', addon?: {id,name}, link, price?: {formatted} }
 * Parsed defensively: unknown fields are ignored and an unexpected shape yields "no data".
 */

const HOST = 'streaming-availability.p.rapidapi.com';

const CANONICAL: Record<string, string> = {
  prime: 'Amazon Prime Video',
  apple: 'Apple TV Plus',
  hbo: 'Max',
  max: 'Max',
  disney: 'Disney Plus',
  paramount: 'Paramount Plus',
  peacock: 'Peacock Premium',
  netflix: 'Netflix',
  hulu: 'Hulu',
  starz: 'Starz',
  mgm: 'MGM Plus',
  britbox: 'BritBox',
  tubi: 'Tubi TV',
  pluto: 'Pluto TV',
  plutotv: 'Pluto TV',
  roku: 'The Roku Channel',
  mubi: 'MUBI',
  curiosity: 'Curiosity Stream',
  crunchyroll: 'Crunchyroll',
};

const CHANNEL_SUFFIX: Record<string, string> = {
  prime: 'Amazon Channel',
  apple: 'Apple TV Channel',
  roku: 'Roku Premium Channel',
};

function hashId(s: string): number {
  let h = 0;
  for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) | 0;
  return -Math.abs(h) - 1; // negative ids never collide with TMDB provider ids
}

 
export function parseStreamingAvailability(json: any, region: string, fetchedAt = Date.now()): RawAvailability {
  const list: any[] = json?.streamingOptions?.[region.toLowerCase()] ?? [];
  const offers: ProviderOffer[] = [];
  for (const o of Array.isArray(list) ? list : []) {
    const sid: string = o?.service?.id ?? '';
    const sname: string = CANONICAL[sid] ?? o?.service?.name ?? sid;
    let monetization: Monetization | null = null;
    let providerName = sname;
    let channel = false;
    switch (o?.type) {
      case 'subscription':
        monetization = 'flatrate';
        break;
      case 'free':
        monetization = 'free';
        break;
      case 'rent':
        monetization = 'rent';
        break;
      case 'buy':
        monetization = 'buy';
        break;
      case 'addon':
        monetization = 'flatrate';
        channel = true;
        providerName = `${o?.addon?.name ?? 'Add-on'} ${CHANNEL_SUFFIX[sid] ?? `${o?.service?.name ?? sid} Channel`}`;
        break;
    }
    if (!monetization) continue;
    offers.push({
      providerId: hashId(`${sid}:${o?.addon?.id ?? ''}`),
      providerName,
      monetization,
      channel,
      link: typeof o?.link === 'string' ? o.link : null,
      price: o?.price?.formatted ?? null,
      expiresOn: typeof o?.expiresOn === 'number' && o.expiresOn > 0 ? o.expiresOn : null,
    });
  }
  return { region, source: 'streaming-availability', offers, pageLink: null, fetchedAt };
}

const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, '');

/** This API's service ids (netflix, prime, hbo…) for your streaming services, by name. */
export function serviceIdsFor(names: string[]): string[] {
  const out = new Set<string>();
  for (const n of names) {
    const k = norm(n);
    for (const [sid, canon] of Object.entries(CANONICAL)) {
      const c = norm(canon);
      if (k === c || k.startsWith(c) || c.startsWith(k)) out.add(sid === 'max' ? 'hbo' : sid === 'plutotv' ? 'pluto' : sid);
    }
  }
  return [...out];
}

export interface NewArrival {
  mediaType: MediaType;
  tmdbId: number;
  title: string;
  service: string;
  at: number; // unix seconds
}

/** Parse a /changes response (v4): { changes: [{ showId, service, streamingOptionType, timestamp }], shows: { id: { tmdbId: 'movie/123', title } } } */
export function parseChanges(json: any): NewArrival[] {
  const shows = json?.shows && typeof json.shows === 'object' ? json.shows : {};
  const out: NewArrival[] = [];
  for (const c of Array.isArray(json?.changes) ? json.changes : []) {
    const type = c?.streamingOptionType;
    if (type && type !== 'subscription' && type !== 'free' && type !== 'addon') continue;
    const show = shows[c?.showId];
    const m = typeof show?.tmdbId === 'string' ? show.tmdbId.match(/^(movie|tv)\/(\d+)$/) : null;
    if (!m) continue;
    out.push({
      mediaType: m[1] as MediaType,
      tmdbId: parseInt(m[2], 10),
      title: typeof show?.title === 'string' ? show.title : '',
      service: c?.service?.name ?? c?.service?.id ?? '',
      at: typeof c?.timestamp === 'number' ? c.timestamp : 0,
    });
  }
  return out;
}

export interface StreamingAvailabilityClient {
  hasKey(): Promise<boolean>;
  lookup(mediaType: MediaType, tmdbId: number, region: string): Promise<RawAvailability | null>;
  /** Titles added to these services in the last `days` days (a few requests; cached for a day). */
  newArrivals(serviceIds: string[], region: string, days: number): Promise<NewArrival[]>;
  /** Titles leaving these services in the next `days` days; `at` is the day they leave (cached for a day). */
  leaving(serviceIds: string[], region: string, days: number): Promise<NewArrival[]>;
}

export function createStreamingAvailabilityClient(
  getKey: () => Promise<string | null>,
  cache: KVCache,
): StreamingAvailabilityClient {
  return {
    async hasKey() {
      return !!(await getKey());
    },
    async lookup(mediaType, tmdbId, region) {
      const ck = `sa:${mediaType}:${tmdbId}:${region}`;
      const hit = await cache.get<any>(ck, DAY);
      if (hit) return parseStreamingAvailability(hit.data, region, hit.fetchedAt);
      const key = await getKey();
      if (!key) return null;
      const url = `https://${HOST}/shows/${mediaType}/${tmdbId}?country=${region.toLowerCase()}&output_language=en`;
      const json = await fetchJson('Streaming Availability', url, {
        headers: { 'X-RapidAPI-Key': key, 'X-RapidAPI-Host': HOST },
      });
      await cache.set(ck, json);
      return parseStreamingAvailability(json, region);
    },
    newArrivals: (serviceIds, region, days) => {
      const now = Math.floor(Date.now() / 1000);
      return changes('new', serviceIds, region, days, { from: String(now - days * 86400) });
    },
    leaving: (serviceIds, region, days) => {
      const now = Math.floor(Date.now() / 1000);
      return changes('expiring', serviceIds, region, days, { from: String(now), to: String(now + days * 86400) });
    },
  };

  async function changes(type: 'new' | 'expiring', serviceIds: string[], region: string, days: number, range: Record<string, string>): Promise<NewArrival[]> {
    if (!serviceIds.length) return [];
    const ck = `sa:${type === 'new' ? 'new' : 'leaving'}:${region}:${[...serviceIds].sort().join(',')}:${days}`;
    const hit = await cache.get<NewArrival[]>(ck, DAY);
    if (hit) return hit.data;
    const key = await getKey();
    if (!key) return [];
    const out: NewArrival[] = [];
    let cursor: string | null = null;
    for (let page = 0; page < 3; page++) {
      const qs = new URLSearchParams({ country: region.toLowerCase(), catalogs: serviceIds.join(','), change_type: type, item_type: 'show', ...range, output_language: 'en' });
      if (cursor) qs.set('cursor', cursor);
      const json: any = await fetchJson('Streaming Availability', `https://${HOST}/changes?${qs.toString()}`, {
        headers: { 'X-RapidAPI-Key': key, 'X-RapidAPI-Host': HOST },
      });
      out.push(...parseChanges(json));
      if (!json?.hasMore || typeof json?.nextCursor !== 'string') break;
      cursor = json.nextCursor;
    }
    await cache.set(ck, out);
    return out;
  }
}

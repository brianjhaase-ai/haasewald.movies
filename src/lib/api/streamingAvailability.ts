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

/* eslint-disable @typescript-eslint/no-explicit-any */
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
    });
  }
  return { region, source: 'streaming-availability', offers, pageLink: null, fetchedAt };
}

export interface StreamingAvailabilityClient {
  hasKey(): Promise<boolean>;
  lookup(mediaType: MediaType, tmdbId: number, region: string): Promise<RawAvailability | null>;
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
  };
}

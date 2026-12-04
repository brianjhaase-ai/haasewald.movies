import { ApiError, DAY, HOUR, fetchJson, type KVCache } from '../cache';
import type {
  MediaType,
  Monetization,
  Person,
  ProviderOffer,
  RawAvailability,
  TitleDetail,
  TitleSummary,
} from '../types';

const BASE = 'https://api.themoviedb.org/3';
export const IMG = 'https://image.tmdb.org/t/p';

export function imageUrl(path: string | null | undefined, size: 'w92' | 'w185' | 'w342' | 'w500' | 'w780' | 'w1280' | 'original' = 'w342') {
  if (!path) return undefined;
  // Full URLs pass through (used by the design preview's stand-in images).
  return /^https?:/.test(path) ? path : `${IMG}/${size}${path}`;
}

export interface Episode {
  season: number;
  episode: number;
  name: string;
  overview: string;
  airDate: string | null;
  runtime: number | null;
  stillPath: string | null;
}

export interface TmdbGenre {
  id: number;
  name: string;
}

export interface TmdbProvider {
  provider_id: number;
  provider_name: string;
  logo_path: string | null;
  display_priority?: number;
  display_priorities?: Record<string, number>;
}

export interface PagedResult<T> {
  page: number;
  totalPages: number;
  totalResults: number;
  results: T[];
}

 
type Json = any;

function yearOf(date?: string | null): number | null {
  if (!date) return null;
  const y = parseInt(date.slice(0, 4), 10);
  return Number.isFinite(y) ? y : null;
}

export function normalizeSummary(r: Json, fallbackType?: MediaType): TitleSummary | null {
  const mediaType: MediaType | undefined = r.media_type === 'movie' || r.media_type === 'tv' ? r.media_type : fallbackType;
  if (!mediaType) return null;
  const releaseDate = mediaType === 'movie' ? r.release_date : r.first_air_date;
  return {
    mediaType,
    id: r.id,
    title: (mediaType === 'movie' ? r.title : r.name) ?? r.title ?? r.name ?? 'Untitled',
    originalTitle: mediaType === 'movie' ? r.original_title : r.original_name,
    overview: r.overview ?? '',
    posterPath: r.poster_path ?? null,
    backdropPath: r.backdrop_path ?? null,
    releaseDate: releaseDate || null,
    year: yearOf(releaseDate),
    genreIds: r.genre_ids ?? (r.genres ?? []).map((g: Json) => g.id),
    tmdbRating: typeof r.vote_average === 'number' ? r.vote_average : null,
    tmdbVotes: typeof r.vote_count === 'number' ? r.vote_count : null,
    popularity: typeof r.popularity === 'number' ? r.popularity : null,
    originalLanguage: r.original_language ?? null,
  };
}

function usCertification(r: Json, mediaType: MediaType, region: string): string | null {
  if (mediaType === 'movie') {
    const entries: Json[] = r.release_dates?.results ?? [];
    const pick = entries.find((e) => e.iso_3166_1 === region) ?? entries.find((e) => e.iso_3166_1 === 'US');
    const cert = (pick?.release_dates ?? []).map((d: Json) => d.certification).find((c: string) => !!c);
    return cert || null;
  }
  const entries: Json[] = r.content_ratings?.results ?? [];
  const pick = entries.find((e) => e.iso_3166_1 === region) ?? entries.find((e) => e.iso_3166_1 === 'US');
  return pick?.rating || null;
}

/**
 * Keep only what the app uses from a full detail response before it's stored. The full response
 * carries the whole cast and crew and streaming data for every country (often 100-300 KB); this is
 * a few KB, so the hundreds of titles Home looks at load from storage many times faster.
 */
export function slimDetail(r: Json, region: string): Json {
  if (!r || typeof r !== 'object') return r;
  const keepCountry = (list: Json[] | undefined) => (list ?? []).filter((e: Json) => e?.iso_3166_1 === region || e?.iso_3166_1 === 'US');
  const out: Json = { ...r };
  delete out.production_companies;
  delete out.networks;
  delete out.belongs_to_collection;
  if (r.credits) {
    out.credits = {
      cast: (r.credits.cast ?? []).slice(0, 15).map((c: Json) => ({ id: c.id, name: c.name, character: c.character, profile_path: c.profile_path })),
      crew: (r.credits.crew ?? [])
        .filter((c: Json) => c.job === 'Director' || c.department === 'Writing')
        .map((c: Json) => ({ id: c.id, name: c.name, job: c.job, department: c.department, profile_path: c.profile_path })),
    };
  }
  if (r.release_dates) out.release_dates = { results: keepCountry(r.release_dates.results) };
  if (r.content_ratings) out.content_ratings = { results: keepCountry(r.content_ratings.results) };
  if (r.videos) out.videos = { results: (r.videos.results ?? []).filter((v: Json) => v.site === 'YouTube').map((v: Json) => ({ key: v.key, site: v.site, type: v.type, name: v.name })) };
  const wp = r['watch/providers'];
  if (wp?.results) out['watch/providers'] = { ...wp, results: { [region]: wp.results[region] } };
  if (Array.isArray(r.seasons)) out.seasons = r.seasons.map((s: Json) => ({ season_number: s.season_number, name: s.name, episode_count: s.episode_count, air_date: s.air_date, poster_path: s.poster_path }));
  return out;
}

export function normalizeDetail(r: Json, mediaType: MediaType, region = 'US'): TitleDetail {
  const base = normalizeSummary({ ...r, media_type: mediaType }, mediaType)!;
  const crew: Json[] = r.credits?.crew ?? [];
  const dedupe = (people: Person[]) => {
    const seen = new Set<number>();
    return people.filter((p) => (seen.has(p.id) ? false : (seen.add(p.id), true)));
  };
  const directors = dedupe(
    crew.filter((c) => c.job === 'Director').map((c) => ({ id: c.id, name: c.name, role: c.job, profilePath: c.profile_path })),
  );
  const writers = dedupe(
    crew
      .filter((c) => c.department === 'Writing')
      .map((c) => ({ id: c.id, name: c.name, role: c.job, profilePath: c.profile_path })),
  ).slice(0, 6);
  const cast: Person[] = (r.credits?.cast ?? [])
    .slice(0, 15)
    .map((c: Json) => ({ id: c.id, name: c.name, role: c.character, profilePath: c.profile_path }));
  const keywordsRaw: Json[] = r.keywords?.keywords ?? r.keywords?.results ?? [];
  const runtime =
    mediaType === 'movie'
      ? r.runtime || null
      : (r.episode_run_time?.[0] ?? r.last_episode_to_air?.runtime ?? null) || null;
  return {
    ...base,
    genreIds: (r.genres ?? []).map((g: Json) => g.id),
    genres: r.genres ?? [],
    runtime,
    tagline: r.tagline || null,
    status: r.status ?? null,
    imdbId: r.imdb_id ?? r.external_ids?.imdb_id ?? null,
    spokenLanguages: (r.spoken_languages ?? []).map((l: Json) => l.english_name || l.name).filter(Boolean),
    originCountries: r.origin_country ?? (r.production_countries ?? []).map((c: Json) => c.iso_3166_1),
    certification: usCertification(r, mediaType, region),
    cast,
    directors,
    writers,
    creators: (r.created_by ?? []).map((c: Json) => ({ id: c.id, name: c.name, role: 'Creator' })),
    keywords: keywordsRaw.map((k) => ({ id: k.id, name: k.name })),
    videos: (r.videos?.results ?? [])
      .filter((v: Json) => v.site === 'YouTube')
      .map((v: Json) => ({ key: v.key, site: v.site, type: v.type, name: v.name })),
    seasons:
      mediaType === 'tv'
        ? (r.seasons ?? []).map((s: Json) => ({
            seasonNumber: s.season_number,
            name: s.name,
            episodeCount: s.episode_count,
            airDate: s.air_date,
            posterPath: s.poster_path,
          }))
        : undefined,
    numberOfSeasons: r.number_of_seasons ?? null,
    numberOfEpisodes: r.number_of_episodes ?? null,
    homepage: r.homepage || null,
  };
}

export function normalizeProviders(json: Json, region: string, fetchedAt = Date.now()): RawAvailability {
  const entry = json?.results?.[region] ?? json?.[region];
  const offers: ProviderOffer[] = [];
  if (entry) {
    for (const m of ['flatrate', 'free', 'ads', 'rent', 'buy'] as Monetization[]) {
      for (const p of entry[m] ?? []) {
        offers.push({
          providerId: p.provider_id,
          providerName: p.provider_name,
          logoPath: p.logo_path,
          monetization: m,
          displayPriority: p.display_priority,
        });
      }
    }
  }
  return { region, source: 'tmdb-justwatch', offers, pageLink: entry?.link ?? null, fetchedAt };
}

export interface PersonCredits {
  directed: TitleSummary[]; // Director (movies) or Creator / Director (TV)
  wrote: TitleSummary[];
  acted: TitleSummary[];
}

/** Turns TMDB's combined_credits into the person's titles, most popular first, each list without repeats. */
export function normalizeCredits(j: Json): PersonCredits {
  const byPop = (a: Json, b: Json) => (b.popularity ?? 0) - (a.popularity ?? 0) || (b.vote_count ?? 0) - (a.vote_count ?? 0);
  const list = (rows: Json[]) => {
    const seen = new Set<string>();
    return [...rows]
      .sort(byPop)
      .map((r) => normalizeSummary(r))
      .filter((x): x is TitleSummary => !!x && !seen.has(`${x.mediaType}:${x.id}`) && !!seen.add(`${x.mediaType}:${x.id}`));
  };
  const crew: Json[] = j.crew ?? [];
  // TV talk shows and award shows list everyone; leave out appearances as "self".
  const cast: Json[] = (j.cast ?? []).filter((c: Json) => !/\bself\b|himself|herself/i.test(c.character ?? ''));
  return {
    directed: list(crew.filter((c) => c.job === 'Director' || c.job === 'Creator' || c.department === 'Creator')),
    wrote: list(crew.filter((c) => c.department === 'Writing')),
    acted: list(cast),
  };
}

export interface TmdbClient {
  hasKey(): Promise<boolean>;
  testKey(key?: string): Promise<boolean>;
  genres(mediaType: MediaType): Promise<TmdbGenre[]>;
  providers(mediaType: MediaType, region: string): Promise<TmdbProvider[]>;
  regions(): Promise<{ iso_3166_1: string; english_name: string }[]>;
  search(query: string, mediaType: MediaType | 'both', page?: number): Promise<PagedResult<TitleSummary>>;
  discover(mediaType: MediaType, params: Record<string, string>): Promise<PagedResult<TitleSummary>>;
  detail(mediaType: MediaType, id: number, region: string, opts?: { force?: boolean }): Promise<{ detail: TitleDetail; availability: RawAvailability }>;
  watchProviders(mediaType: MediaType, id: number, region: string, opts?: { force?: boolean }): Promise<RawAvailability>;
  recommendations(mediaType: MediaType, id: number, page?: number): Promise<TitleSummary[]>;
  similar(mediaType: MediaType, id: number): Promise<TitleSummary[]>;
  searchKeyword(q: string): Promise<{ id: number; name: string }[]>;
  searchPerson(q: string): Promise<{ id: number; name: string; knownFor?: string }[]>;
  /** What a person directed or wrote (crew) and acted in (cast), movies and TV. */
  personCredits?(id: number): Promise<PersonCredits>;
  trending(mediaType: MediaType): Promise<TitleSummary[]>;
  findByImdbId(imdbId: string): Promise<TitleSummary | null>;
  season(tvId: number, season: number): Promise<Episode[]>;
}

/** At most this many TMDB downloads run at once; the rest wait their turn (smoother on a weak connection). */
const MAX_PARALLEL = 8;

export function createTmdbClient(getKey: () => Promise<string | null>, cache: KVCache): TmdbClient {
  let running = 0;
  const waiting: (() => void)[] = [];
  async function limited<T>(fn: () => Promise<T>): Promise<T> {
    if (running >= MAX_PARALLEL) await new Promise<void>((res) => waiting.push(res));
    running++;
    try {
      return await fn();
    } finally {
      running--;
      waiting.shift()?.();
    }
  }

  async function authed(path: string, params: Record<string, string> = {}, keyOverride?: string): Promise<Json> {
    const key = keyOverride ?? (await getKey());
    if (!key) throw new ApiError('TMDB API key is not configured', 'TMDB', undefined, 'auth');
    const qs = new URLSearchParams({ language: 'en-US', ...params });
    const headers: Record<string, string> = { accept: 'application/json' };
    const trimmed = key.trim();
    if (trimmed.startsWith('eyJ')) headers.Authorization = `Bearer ${trimmed}`;
    else qs.set('api_key', trimmed);
    return limited(() => fetchJson('TMDB', `${BASE}${path}?${qs.toString()}`, { headers }));
  }

  /** Where a title streams in one country, kept a day (only that country is stored). */
  async function providersFor(mediaType: MediaType, id: number, region: string, force = false): Promise<RawAvailability> {
    const key = `tmdb:providers2:${mediaType}:${id}:${region}`;
    const { data: raw, fetchedAt } = await cachedAt<Json>(
      key,
      DAY,
      async () => {
        const all = await authed(`/${mediaType}/${id}/watch/providers`);
        return { results: { [region]: all?.results?.[region] } };
      },
      force,
    );
    return normalizeProviders(raw, region, fetchedAt);
  }

  // Identical requests already on their way (e.g. two Home rows wanting the same title) share one download.
  const inflight = new Map<string, Promise<{ data: unknown; fetchedAt: number }>>();

  async function cachedAt<T>(key: string, maxAge: number, fn: () => Promise<T>, force = false): Promise<{ data: T; fetchedAt: number }> {
    if (!force) {
      const hit = await cache.get<T>(key, maxAge);
      if (hit) return hit;
      const pending = inflight.get(key);
      if (pending) return pending as Promise<{ data: T; fetchedAt: number }>;
    }
    const p = (async () => {
      try {
        const data = await fn();
        await cache.set(key, data);
        return { data, fetchedAt: Date.now() };
      } catch (e) {
        // Offline fallback: serve stale cache (any age) if we have it.
        if (e instanceof ApiError && (e.kind === 'network' || e.kind === 'quota')) {
          const stale = await cache.get<T>(key, Number.MAX_SAFE_INTEGER);
          if (stale) return stale;
        }
        throw e;
      }
    })();
    inflight.set(key, p);
    try {
      return await p;
    } finally {
      inflight.delete(key);
    }
  }

  async function cached<T>(key: string, maxAge: number, fn: () => Promise<T>, force = false): Promise<T> {
    return (await cachedAt(key, maxAge, fn, force)).data;
  }

  // Parsed title details kept in memory: lists ask for the same titles again and again, and each
  // stored response is large. Bounded so memory stays small.
  const detailMemo = new Map<string, { at: number; value: { detail: TitleDetail; availability: RawAvailability } }>();
  const MEMO_MAX = 400;

  const paged = (json: Json, type?: MediaType): PagedResult<TitleSummary> => ({
    page: json.page ?? 1,
    totalPages: json.total_pages ?? 1,
    totalResults: json.total_results ?? 0,
    results: (json.results ?? [])
      .map((r: Json) => normalizeSummary(r, type))
      .filter((x: TitleSummary | null): x is TitleSummary => !!x),
  });

  return {
    async hasKey() {
      return !!(await getKey());
    },
    async testKey(key?: string) {
      await authed('/configuration', {}, key);
      return true;
    },
    genres: (mediaType) =>
      cached(`tmdb:genres:${mediaType}`, 7 * DAY, async () => (await authed(`/genre/${mediaType}/list`)).genres as TmdbGenre[]),
    providers: (mediaType, region) =>
      cached(`tmdb:providers:${mediaType}:${region}`, 3 * DAY, async () => {
        const j = await authed(`/watch/providers/${mediaType}`, { watch_region: region });
        return (j.results ?? []) as TmdbProvider[];
      }),
    regions: () =>
      cached('tmdb:regions', 30 * DAY, async () => (await authed('/watch/providers/regions')).results ?? []),
    search: (query, mediaType, page = 1) =>
      cached(`tmdb:search:${mediaType}:${query.toLowerCase()}:${page}`, 6 * HOUR, async () => {
        if (mediaType === 'both') {
          const j = await authed('/search/multi', { query, page: String(page), include_adult: 'false' });
          const p = paged(j);
          return { ...p, results: p.results };
        }
        return paged(await authed(`/search/${mediaType}`, { query, page: String(page), include_adult: 'false' }), mediaType);
      }),
    discover: (mediaType, params) => {
      const key = `tmdb:discover:${mediaType}:${Object.keys(params).sort().map((k) => `${k}=${params[k]}`).join('&')}`;
      return cached(key, 12 * HOUR, async () => paged(await authed(`/discover/${mediaType}`, params), mediaType));
    },
    async detail(mediaType, id, region, opts) {
      const append =
        mediaType === 'movie'
          ? 'credits,keywords,external_ids,videos,release_dates,watch/providers'
          : 'credits,keywords,external_ids,videos,content_ratings,watch/providers';
      // Stored slimmed for this region (see slimDetail). The title's information (plot, cast, genres)
      // rarely changes, so it is kept for weeks; only where it streams is refreshed daily, with a small
      // separate request. TV is kept for a week so new seasons show up.
      const key = `tmdb:detail3:${mediaType}:${id}:${region}`;
      const memoKey = key;
      const memo = detailMemo.get(memoKey);
      if (memo && !opts?.force && Date.now() - memo.at < DAY) return memo.value;
      const infoAge = mediaType === 'movie' ? 30 * DAY : 7 * DAY;
      const { data: raw, fetchedAt } = await cachedAt<Json>(key, infoAge, async () => slimDetail(await authed(`/${mediaType}/${id}`, { append_to_response: append }), region), opts?.force);
      let availability = normalizeProviders(raw['watch/providers'], region, fetchedAt);
      if (Date.now() - fetchedAt > DAY) {
        // Offline: keep the last known streaming info rather than failing the whole title.
        availability = await providersFor(mediaType, id, region).catch(() => availability);
      }
      const value = { detail: normalizeDetail(raw, mediaType, region), availability };
      detailMemo.delete(memoKey);
      detailMemo.set(memoKey, { at: availability.fetchedAt, value });
      if (detailMemo.size > MEMO_MAX) detailMemo.delete(detailMemo.keys().next().value as string);
      return value;
    },
    watchProviders: (mediaType, id, region, opts) => providersFor(mediaType, id, region, opts?.force),
    recommendations: (mediaType, id, page = 1) =>
      cached(`tmdb:recs:${mediaType}:${id}:${page}`, 3 * DAY, async () =>
        paged(await authed(`/${mediaType}/${id}/recommendations`, { page: String(page) }), mediaType).results,
      ),
    similar: (mediaType, id) =>
      cached(`tmdb:similar:${mediaType}:${id}`, 3 * DAY, async () =>
        paged(await authed(`/${mediaType}/${id}/similar`), mediaType).results,
      ),
    searchKeyword: (q) =>
      cached(`tmdb:kw:${q.toLowerCase()}`, 30 * DAY, async () =>
        ((await authed('/search/keyword', { query: q })).results ?? []).map((k: Json) => ({ id: k.id, name: k.name })),
      ),
    searchPerson: (q) =>
      cached(`tmdb:person:${q.toLowerCase()}`, 30 * DAY, async () =>
        ((await authed('/search/person', { query: q })).results ?? []).map((p: Json) => ({
          id: p.id,
          name: p.name,
          knownFor: p.known_for_department,
        })),
      ),
    personCredits: (id) => cached(`tmdb:pcredits:${id}`, 7 * DAY, async () => normalizeCredits(await authed(`/person/${id}/combined_credits`))),
    season: (tvId, season) =>
      cached(`tmdb:season:${tvId}:${season}`, DAY, async () => {
        const j = await authed(`/tv/${tvId}/season/${season}`);
        return ((j.episodes ?? []) as Json[]).map((e) => ({
          season: e.season_number ?? season,
          episode: e.episode_number,
          name: e.name ?? `Episode ${e.episode_number}`,
          overview: e.overview ?? '',
          airDate: e.air_date || null,
          runtime: e.runtime ?? null,
          stillPath: e.still_path ?? null,
        }));
      }),
    findByImdbId: (imdbId) =>
      cached(`tmdb:find:${imdbId}`, 30 * DAY, async () => {
        const j = await authed(`/find/${imdbId}`, { external_source: 'imdb_id' });
        const m = (j.movie_results ?? [])[0];
        if (m) return normalizeSummary(m, 'movie');
        const t = (j.tv_results ?? [])[0];
        return t ? normalizeSummary(t, 'tv') : null;
      }),
    trending: (mediaType) =>
      cached(`tmdb:trending:${mediaType}`, 6 * HOUR, async () =>
        paged(await authed(`/trending/${mediaType}/week`), mediaType).results,
      ),
  };
}

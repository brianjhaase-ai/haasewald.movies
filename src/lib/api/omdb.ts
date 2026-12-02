import { ApiError, DAY, fetchJson, type KVCache } from '../cache';
import type { ExternalRatings } from '../types';

/* eslint-disable @typescript-eslint/no-explicit-any */

export function parseOmdb(j: any, fetchedAt = Date.now()): ExternalRatings {
  if (j?.Response === 'False') {
    if (typeof j.Error === 'string' && /limit/i.test(j.Error)) {
      throw new ApiError('OMDb: daily request limit reached', 'OMDb', 429, 'quota');
    }
    if (typeof j.Error === 'string' && /api key/i.test(j.Error)) {
      throw new ApiError('OMDb: invalid API key', 'OMDb', 401, 'auth');
    }
    return { imdbRating: null, imdbVotes: null, fetchedAt };
  }
  const num = (s: unknown) => {
    if (typeof s !== 'string' || s === 'N/A') return null;
    const n = parseFloat(s.replace(/,/g, ''));
    return Number.isFinite(n) ? n : null;
  };
  const ratings: { Source: string; Value: string }[] = j?.Ratings ?? [];
  return {
    imdbRating: num(j?.imdbRating),
    imdbVotes: num(j?.imdbVotes),
    rottenTomatoes: ratings.find((r) => r.Source === 'Rotten Tomatoes')?.Value ?? null,
    metacritic: ratings.find((r) => r.Source === 'Metacritic')?.Value ?? null,
    fetchedAt,
  };
}

export interface OmdbClient {
  hasKey(): Promise<boolean>;
  ratings(imdbId: string, opts?: { cacheOnly?: boolean }): Promise<ExternalRatings | null>;
  testKey(key: string): Promise<boolean>;
}

export function createOmdbClient(getKey: () => Promise<string | null>, cache: KVCache): OmdbClient {
  let quotaHitAt = 0;
  return {
    async hasKey() {
      return !!(await getKey());
    },
    async testKey(key: string) {
      const j = await fetchJson('OMDb', `https://www.omdbapi.com/?apikey=${encodeURIComponent(key)}&i=tt0111161`);
      parseOmdb(j);
      return true;
    },
    async ratings(imdbId, opts) {
      const ck = `omdb:${imdbId}`;
      const hit = await cache.get<ExternalRatings>(ck, 7 * DAY);
      if (hit) return hit.data;
      if (opts?.cacheOnly) return null;
      const key = await getKey();
      if (!key) return null;
      // Back off for an hour after hitting the daily quota.
      if (Date.now() - quotaHitAt < 3600_000) {
        return (await cache.get<ExternalRatings>(ck, Number.MAX_SAFE_INTEGER))?.data ?? null;
      }
      try {
        const j = await fetchJson('OMDb', `https://www.omdbapi.com/?apikey=${encodeURIComponent(key)}&i=${encodeURIComponent(imdbId)}`);
        const r = parseOmdb(j);
        await cache.set(ck, r);
        return r;
      } catch (e) {
        if (e instanceof ApiError && e.kind === 'quota') quotaHitAt = Date.now();
        const stale = await cache.get<ExternalRatings>(ck, Number.MAX_SAFE_INTEGER);
        if (stale) return stale.data;
        if (e instanceof ApiError && (e.kind === 'network' || e.kind === 'quota')) return null;
        throw e;
      }
    },
  };
}

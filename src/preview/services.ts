/* Design preview: fake TMDB/OMDb clients over sample data. */
import { MemoryCache } from '../lib/cache';
import { normalizeDetail, normalizeProviders, normalizeSummary, type TmdbClient } from '../lib/api/tmdb';
import type { MediaType } from '../lib/types';
import { IMG_BASE, PROVIDERS, SAMPLES, type Sample } from './catalog';

void MemoryCache;
const raw = (s: Sample) => {
  const prov = (list?: [number, string, string?][]) => (list ?? []).map(([id, name]) => ({ provider_id: id, provider_name: name, logo_path: `${IMG_BASE}/l${id}.png`, display_priority: 1 }));
  return {
    id: s.id,
    title: s.title,
    name: s.title,
    release_date: `${s.year}-05-01`,
    first_air_date: `${s.year}-01-12`,
    overview: s.overview,
    tagline: s.tagline,
    poster_path: `${IMG_BASE}/p${s.id}.png`,
    backdrop_path: `${IMG_BASE}/b${s.id}.png`,
    genres: s.genres.map(([id, name]) => ({ id, name })),
    genre_ids: s.genres.map(([id]) => id),
    runtime: s.runtime,
    episode_run_time: [s.runtime],
    vote_average: s.rating,
    vote_count: s.votes,
    popularity: 40,
    original_language: 'en',
    imdb_id: `tt${1000000 + s.id}`,
    origin_country: ['US'],
    number_of_seasons: s.seasons?.length,
    number_of_episodes: s.seasons?.reduce((a, b) => a + b, 0),
    seasons: (s.seasons ?? []).map((n, i) => ({ season_number: i + 1, name: `Season ${i + 1}`, episode_count: n, air_date: `${s.year + i}-01-10` })),
    created_by: s.mt === 'tv' ? [{ id: 900 + s.id, name: 'Showrunner' }] : [],
    credits: {
      cast: s.cast.map((n, i) => ({ id: 500 + i + s.id * 10, name: n, character: 'Character' })),
      crew: s.director ? [{ id: 800 + s.id, name: s.director, job: 'Director', department: 'Directing' }] : [],
    },
    keywords: { keywords: s.keywords.map((k, i) => ({ id: i + 1, name: k })), results: s.keywords.map((k, i) => ({ id: i + 1, name: k })) },
    videos: { results: [{ key: 'x', site: 'YouTube', type: 'Trailer', name: 'Trailer' }] },
    release_dates: { results: [{ iso_3166_1: 'US', release_dates: [{ certification: s.cert ?? '' }] }] },
    content_ratings: { results: [{ iso_3166_1: 'US', rating: s.cert ?? '' }] },
    'watch/providers': { results: { US: { link: 'https://www.themoviedb.org', flatrate: prov(s.flatrate), free: prov(s.free), ads: prov(s.ads), rent: prov(s.rent) } } },
  };
};
export const sampleDetail = (s: Sample) => normalizeDetail(raw(s), s.mt, 'US');
const byType = (mt: MediaType) => SAMPLES.filter((s) => s.mt === mt);
const summaries = (mt: MediaType) => byType(mt).map((s) => normalizeSummary({ ...raw(s), media_type: mt }, mt)!);
const page = (mt: MediaType) => ({ page: 1, totalPages: 1, totalResults: byType(mt).length, results: summaries(mt) });

export const tmdb: TmdbClient = {
  hasKey: async () => true,
  testKey: async () => true,
  genres: async () => [
    { id: 28, name: 'Action' }, { id: 80, name: 'Crime' }, { id: 18, name: 'Drama' }, { id: 9648, name: 'Mystery' },
    { id: 53, name: 'Thriller' }, { id: 37, name: 'Western' }, { id: 35, name: 'Comedy' }, { id: 10749, name: 'Romance' },
  ],
  providers: async () => PROVIDERS.map(([id, name], i) => ({ provider_id: id, provider_name: name, logo_path: `${IMG_BASE}/l${id}.png`, display_priority: i })),
  regions: async () => [{ iso_3166_1: 'US', english_name: 'United States' }],
  search: async (q, mt) => {
    const all = mt === 'both' ? [...summaries('movie'), ...summaries('tv')] : summaries(mt);
    const r = all.filter((s) => s.title.toLowerCase().includes(q.toLowerCase()));
    return { page: 1, totalPages: 1, totalResults: r.length, results: r };
  },
  discover: async (mt) => page(mt),
  detail: async (mt, id, region) => {
    const s = SAMPLES.find((x) => x.id === id && x.mt === mt) ?? SAMPLES[0];
    const r = raw(s);
    return { detail: normalizeDetail(r, s.mt, region), availability: normalizeProviders(r['watch/providers'], region, Date.now() - 2 * 3600_000) };
  },
  watchProviders: async (mt, id, region) => normalizeProviders(raw(SAMPLES.find((x) => x.id === id)!)['watch/providers'], region),
  recommendations: async (mt) => summaries(mt),
  similar: async (mt) => summaries(mt),
  searchKeyword: async (q) => [{ id: 99, name: q }],
  searchPerson: async (q) => [{ id: 77, name: q }],
  trending: async (mt) => summaries(mt),
  findByImdbId: async () => null,
  season: async (_tv, season) =>
    Array.from({ length: 8 }, (_, i) => ({ season, episode: i + 1, name: ['The Long Bright Dark', 'Seeing Things', 'The Locked Room', 'Who Goes There', 'The Secret Fate', 'Haunted Houses', 'After You’ve Gone', 'Form and Void'][i], overview: 'Episode overview.', airDate: '2014-01-12', runtime: 58, stillPath: null })),
};

export const omdb = {
  hasKey: async () => true,
  testKey: async () => true,
  ratings: async (imdbId: string) => {
    const id = parseInt(imdbId.slice(2), 10) - 1000000;
    const s = SAMPLES.find((x) => x.id === id);
    return s ? { imdbRating: Math.min(9.3, +(s.rating + 0.3).toFixed(1)), imdbVotes: s.votes * 60, rottenTomatoes: `${Math.round(s.rating * 11)}%`, metacritic: null, fetchedAt: Date.now() } : null;
  },
};
export const streamingAvailability = { hasKey: async () => false, lookup: async () => null };

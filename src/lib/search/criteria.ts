import type { AvailabilityClass, MediaType } from '../types';

export type SortKey = 'personal' | 'popularity' | 'tmdb_rating' | 'release_date' | 'imdb_rating';

/** Every search, saved search, home row and AI request is expressed as SearchCriteria. */
import { SEARCH_TRAITS } from '../recommend/features';
const traitLabel = (k: string) => SEARCH_TRAITS.find((t) => t.key === k)?.label ?? k;

export interface SearchCriteria {
  query?: string; // free-text title search (TMDB /search) – ignores most discover filters
  mediaType: MediaType | 'both';
  genreIds?: number[];
  genreMode?: 'all' | 'any';
  excludeGenreIds?: number[];
  keywordIds?: number[];
  excludeKeywordIds?: number[]; // without any of these (Filters › Traits, avoided)
  keywordNames?: string[]; // display only
  yearFrom?: number;
  yearTo?: number;
  /** Any of these decades (1980 = the 1980s); used instead of From/To. */
  decades?: number[];
  minImdb?: number;
  minTmdb?: number;
  minVotes?: number;
  maxVotes?: number;
  runtimeMin?: number;
  runtimeMax?: number;
  providerIds?: number[]; // restrict to these providers (default: user's subscriptions)
  availability?: AvailabilityClass[]; // classes to allow (default: from settings)
  anyAvailability?: boolean; // ignore streaming entirely
  personIds?: number[];
  personNames?: string[]; // display only
  language?: string; // ISO 639-1 original language
  country?: string; // ISO 3166-1 origin country
  certification?: string; // e.g. "R", "PG-13", "TV-MA" (US)
  watched?: 'any' | 'watched' | 'unwatched';
  onlyWatchlist?: boolean;
  onlyFavorites?: boolean;
  recentDays?: number; // released within N days
  sort?: SortKey;
  minScore?: number; // personalized score threshold (0-100)
  wantTraits?: string[]; // Filters › Traits: looking for these (aspect keys)
  avoidTraits?: string[]; // Filters › Traits: leave these out
  similarTo?: { mediaType: MediaType; id: number; title?: string }[];
  limit?: number;
}

export const DEFAULT_CRITERIA: SearchCriteria = {
  mediaType: 'movie',
  genreMode: 'all',
  watched: 'unwatched',
  sort: 'personal',
};

function isoDate(d: Date): string {
  return d.toISOString().slice(0, 10);
}

/** Build TMDB /discover query params. Post-filters (IMDb, watched...) are applied later. */
export function toDiscoverParams(
  c: SearchCriteria,
  mediaType: MediaType,
  opts: { region: string; providerIds: number[]; monetization: string[]; page: number; now?: Date },
): Record<string, string> {
  const p: Record<string, string> = {
    include_adult: 'false',
    page: String(opts.page),
    watch_region: opts.region,
  };
  const sep = c.genreMode === 'any' ? '|' : ',';
  if (c.genreIds?.length) p.with_genres = c.genreIds.join(sep);
  if (c.excludeGenreIds?.length) p.without_genres = c.excludeGenreIds.join(',');
  if (c.keywordIds?.length) p.with_keywords = c.keywordIds.join('|');
  if (c.excludeKeywordIds?.length) p.without_keywords = c.excludeKeywordIds.join(',');
  const dateFrom = mediaType === 'movie' ? 'primary_release_date.gte' : 'first_air_date.gte';
  const dateTo = mediaType === 'movie' ? 'primary_release_date.lte' : 'first_air_date.lte';
  const now = opts.now ?? new Date();
  if (c.yearFrom) p[dateFrom] = `${c.yearFrom}-01-01`;
  if (c.yearTo) p[dateTo] = `${c.yearTo}-12-31`;
  // Decades: ask for the span from the first to the last; titles in a gap between are dropped later.
  if (c.decades?.length) {
    p[dateFrom] = `${Math.min(...c.decades)}-01-01`;
    p[dateTo] = `${Math.max(...c.decades) + 9}-12-31`;
  }
  if (c.recentDays) {
    p[dateFrom] = isoDate(new Date(now.getTime() - c.recentDays * 86400_000));
    p[dateTo] = isoDate(now);
  } else if (!c.yearTo && !c.decades?.length) {
    // Avoid unreleased titles: nothing can stream before release.
    p[dateTo] = isoDate(now);
  }
  if (c.minTmdb) p['vote_average.gte'] = String(c.minTmdb);
  p['vote_count.gte'] = String(c.minVotes ?? (c.minTmdb ? 150 : 25));
  if (c.maxVotes) p['vote_count.lte'] = String(c.maxVotes);
  if (c.runtimeMin) p['with_runtime.gte'] = String(c.runtimeMin);
  if (c.runtimeMax) p['with_runtime.lte'] = String(c.runtimeMax);
  if (mediaType === 'movie' && c.personIds?.length) p.with_people = c.personIds.join('|');
  if (c.language) p.with_original_language = c.language;
  if (c.country) p.with_origin_country = c.country;
  if (c.certification && mediaType === 'movie') {
    p.certification_country = 'US';
    p.certification = c.certification;
  }
  if (!c.anyAvailability && opts.providerIds.length) {
    p.with_watch_providers = opts.providerIds.join('|');
    if (opts.monetization.length) p.with_watch_monetization_types = opts.monetization.join('|');
  }
  switch (c.sort) {
    case 'tmdb_rating':
    case 'imdb_rating':
      p.sort_by = 'vote_average.desc';
      if (!c.minVotes) p['vote_count.gte'] = '300';
      break;
    case 'release_date':
      p.sort_by = mediaType === 'movie' ? 'primary_release_date.desc' : 'first_air_date.desc';
      break;
    default:
      p.sort_by = 'popularity.desc';
  }
  return p;
}

/** Map allowed availability classes to TMDB monetization types for discover pre-filtering. */
export function monetizationFor(classes: AvailabilityClass[]): string[] {
  const m = new Set<string>();
  for (const c of classes) {
    if (c === 'channel' || c === 'not_subscribed') m.add('flatrate');
    if (c === 'included') {
      // Your services include free ones (Tubi, Pluto…), listed as free/ads.
      m.add('flatrate');
      m.add('free');
      m.add('ads');
    }
    if (c === 'free_ads') {
      m.add('free');
      m.add('ads');
    }
    if (c === 'rent') m.add('rent');
    if (c === 'buy') m.add('buy');
  }
  return [...m];
}

export function describeCriteria(c: SearchCriteria, genreName: (id: number) => string): string {
  const parts: string[] = [];
  if (c.query) parts.push(`"${c.query}"`);
  if (c.mediaType !== 'both') parts.push(c.mediaType === 'movie' ? 'Movies' : 'TV');
  if (c.genreIds?.length) parts.push(c.genreIds.map(genreName).join(c.genreMode === 'any' ? ' or ' : ' + '));
  if (c.excludeGenreIds?.length) parts.push(`no ${c.excludeGenreIds.map(genreName).join('/')}`);
  if (c.keywordNames?.length) parts.push(c.keywordNames.join(', '));
  if (c.decades?.length) parts.push([...c.decades].sort().map((d) => `${d}s`).join(', '));
  else if (c.yearFrom || c.yearTo) parts.push(`${c.yearFrom ?? '…'}–${c.yearTo ?? 'now'}`);
  if (c.minImdb) parts.push(`IMDb ${c.minImdb}+`);
  if (c.minTmdb) parts.push(`TMDB ${c.minTmdb}+`);
  if (c.runtimeMax) parts.push(`≤ ${c.runtimeMax} min`);
  if (c.runtimeMin) parts.push(`≥ ${c.runtimeMin} min`);
  if (c.personNames?.length) parts.push(`with ${c.personNames.join(', ')}`);
  if (c.language) parts.push(`lang ${c.language}`);
  if (c.certification) parts.push(c.certification);
  if (c.similarTo?.length) parts.push(`like ${c.similarTo.map((s) => s.title ?? s.id).join(', ')}`);
  if (c.minScore) parts.push(`match ${c.minScore}+`);
  if (c.wantTraits?.length) parts.push(`with ${c.wantTraits.map(traitLabel).join(', ').toLowerCase()}`);
  if (c.avoidTraits?.length) parts.push(`no ${c.avoidTraits.map(traitLabel).join('/').toLowerCase()}`);
  if (c.onlyWatchlist) parts.push('watchlist');
  if (c.onlyFavorites) parts.push('favorites');
  if (c.recentDays) parts.push(`last ${c.recentDays} days`);
  if (c.watched === 'unwatched') parts.push('not seen');
  if (c.watched === 'watched') parts.push('seen');
  if (c.anyAvailability) parts.push('any availability');
  return parts.join(' · ') || 'All titles';
}

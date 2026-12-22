import { allowedClasses, expandProviderIds, isWatchable, summarizeAvailability, verifyAgainst } from './availability';
import { ApiError } from './cache';
import {
  getAllTitleFeatures,
  getAllUserTitles,
  getOverrides,
  getEpisodeCounts,
  getPeople,
  getPersonRatings,
  type Person,
  type PersonRating,
  getSettings,
  getSubscriptions,
  saveTitleFeatures,
  upsertUserTitle,
  type AppSettings,
} from './db/repo';
import { emitChange, onChange } from './events';
import { displayServiceName } from './providers';
import { familyRating } from './household/model';
import { isSeen } from './seen';
import { BLOCKABLE, BLOCK_MIN, FEATURES_MARK, SEARCH_TRAITS, TRAIT_MIN, blockFeature, extractFeatures, type FeatureVec } from './recommend/features';
import { buildProfile, combineMany, type Profile } from './recommend/profile';
import { explain, scoreCandidate, type Candidate, type ScoreBreakdown, type ScoreWeights } from './recommend/score';
import { monetizationFor, toDiscoverParams, type SearchCriteria } from './search/criteria';
import type { Intent } from './search/intent';
import { omdb, streamingAvailability, tmdb } from './services';
import type {
  AvailabilityClass,
  AvailabilitySummary,
  ExternalRatings,
  MediaType,
  Subscription,
  TitleDetail,
  TitleSummary,
  UserTitle,
} from './types';

export interface ScoredTitle {
  key: string;
  summary: TitleSummary;
  detail: TitleDetail;
  availability: AvailabilitySummary;
  ratings: ExternalRatings | null;
  user: UserTitle | null;
  features: FeatureVec;
  breakdown: ScoreBreakdown;
  explanation: string[];
}

export interface Ctx {
  settings: AppSettings;
  subs: Subscription[];
  users: Map<string, UserTitle>;
  profile: Profile;
  hasOmdb: boolean;
  /** Other household members, their profiles, and their ratings by title key. */
  people: Person[];
  personProfiles: Map<number, Profile>;
  personRatings: Map<string, PersonRating[]>;
}

/**
 * Whose taste to use: 'me', a household member's id, 'both' (you + partnerOf), or any group
 * ("who's watching": you and/or several people).
 */
export type ForWhom = 'me' | 'both' | number | { me: boolean; ids: number[] };

/** The people a ForWhom covers. */
export function whoIs(ctx: Pick<Ctx, 'people'>, who: ForWhom): { me: boolean; ids: number[] } {
  if (who === 'me') return { me: true, ids: [] };
  if (who === 'both') {
    const p = partnerOf(ctx);
    return { me: true, ids: p ? [p.id] : [] };
  }
  if (typeof who === 'number') return { me: false, ids: [who] };
  const ids = who.ids.filter((id) => ctx.people.some((p) => p.id === id));
  return { me: who.me || !ids.length, ids };
}

/** A short name for a group, e.g. "You and Jen", "Jen and Sam". */
export function whoLabel(ctx: Pick<Ctx, 'people'>, who: ForWhom): string {
  const w = whoIs(ctx, who);
  const names = [...(w.me ? ['You'] : []), ...w.ids.map((id) => ctx.people.find((p) => p.id === id)?.name ?? 'Someone')];
  return names.length <= 2 ? names.join(' and ') : `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`;
}

/** True if any of the other people in the group has seen (or rated) this title. */
export function othersSaw(ctx: Ctx, who: ForWhom, key: string): boolean {
  const ids = whoIs(ctx, who).ids;
  if (!ids.length) return false;
  return !!ctx.personRatings.get(key)?.some((r) => ids.includes(r.personId));
}

/**
 * Keep a list from being all one genre: no more than `cap` titles in a row of picks share a
 * main genre; the rest move further down (nothing is dropped).
 */
/** Below this match, a title is left off Home rows (unless a row would be nearly empty). */
export const HOME_MIN_SCORE = 45;

/**
 * Order for a Home row: best match first, weak matches left out (kept only to fill a row up to 6).
 * With `variety`, no more than a few of one genre lead, but only among strong matches (60+), so a
 * weak match never jumps ahead.
 */
export function homeOrder(items: ScoredTitle[], opts: { variety?: boolean } = {}): ScoredTitle[] {
  const sorted = sortResults(items);
  const good = sorted.filter((t) => t.breakdown.score >= HOME_MIN_SCORE);
  const kept = good.length >= 6 ? good : sorted.slice(0, Math.max(good.length, 6));
  if (!opts.variety) return kept;
  const strong = kept.filter((t) => t.breakdown.score >= 60);
  return [...diversify(strong), ...kept.filter((t) => t.breakdown.score < 60)];
}

export function diversify(items: ScoredTitle[], cap = 4): ScoredTitle[] {
  const counts = new Map<number, number>();
  const first: ScoredTitle[] = [];
  const later: ScoredTitle[] = [];
  for (const t of items) {
    const g = t.detail.genreIds?.[0] ?? -1;
    const n = counts.get(g) ?? 0;
    if (n < cap) {
      counts.set(g, n + 1);
      first.push(t);
    } else later.push(t);
  }
  return [...first, ...later];
}

/** Who "Both of us" means: someone on their own phone (household) first, else the first person added. */
export function partnerOf(ctx: Pick<Ctx, 'people'>) {
  return ctx.people.find((p) => p.remoteUid) ?? ctx.people[0];
}

export function profileFor(ctx: Ctx, who: ForWhom = 'me'): Profile {
  if (who === 'me') return ctx.profile;
  const w = whoIs(ctx, who);
  const profiles = [...(w.me ? [ctx.profile] : []), ...w.ids.map((id) => ctx.personProfiles.get(id)).filter((p): p is Profile => !!p)];
  return profiles.length ? combineMany(profiles) : ctx.profile;
}

export const keyOf = (t: { mediaType: MediaType; id: number }) => `${t.mediaType}:${t.id}`;

export async function mapLimit<T, R>(items: T[], limit: number, fn: (t: T, i: number) => Promise<R>): Promise<R[]> {
  const out: R[] = new Array(items.length);
  let next = 0;
  const workers = Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (next < items.length) {
      const i = next++;
      out[i] = await fn(items[i], i);
    }
  });
  await Promise.all(workers);
  return out;
}

// ---------------- Context / profile ----------------

let ctxCache: Ctx | null = null;
let ctxGen = 0; // bumps on every data change, so a load that started before a change isn't cached
onChange((topic) => {
  if (topic === 'household' || topic === 'searches') return; // nothing recommendations depend on
  ctxCache = null;
  ctxGen++;
});

export async function loadCtx(): Promise<Ctx> {
  if (ctxCache) return ctxCache;
  const gen = ctxGen;
  const [settings, subs, userList, feats, overrides, hasOmdb, people, ratings] = await Promise.all([
    getSettings(),
    getSubscriptions(),
    getAllUserTitles(),
    getAllTitleFeatures(),
    getOverrides(),
    omdb.hasKey(),
    getPeople(),
    getPersonRatings(),
  ]);
  const users = new Map(userList.map((u) => [keyOf(u), u]));
  const entries = userList.map((u) => {
    const f = feats.get(keyOf(u));
    return { user: u, features: f?.features ?? null, runtime: f?.runtime ?? null };
  });
  const profile = buildProfile(entries, overrides);
  const personRatings = new Map<string, PersonRating[]>();
  const byPerson = new Map<number, PersonRating[]>();
  for (const r of ratings) {
    const k = keyOf(r);
    const list = personRatings.get(k);
    if (list) list.push(r);
    else personRatings.set(k, [r]);
    const pl = byPerson.get(r.personId);
    if (pl) pl.push(r);
    else byPerson.set(r.personId, [r]);
  }
  const personProfiles = new Map<number, Profile>();
  for (const p of people) {
    const mine = byPerson.get(p.id) ?? [];
    personProfiles.set(
      p.id,
      buildProfile(
        mine.map((r) => {
          const f = feats.get(keyOf(r));
          return { user: { mediaType: r.mediaType, id: r.id, title: r.title, rating: r.rating, thumb: r.thumb }, features: f?.features ?? null, runtime: f?.runtime ?? null };
        }),
      ),
    );
  }
  const ctx: Ctx = { settings, subs, users, profile, hasOmdb, people, personProfiles, personRatings };
  if (gen === ctxGen) ctxCache = ctx;
  return ctx;
}

let backfilling: Promise<number> | null = null;

/**
 * Make sure every title you, or anyone in the household, has rated has stored features (after a
 * restore, or when someone's ratings arrive from their phone): without them those ratings can't
 * shape a taste profile. One run at a time.
 */
export function backfillFeatures(max = 150): Promise<number> {
  if (backfilling) return backfilling;
  backfilling = doBackfill(max).finally(() => {
    backfilling = null;
  });
  return backfilling;
}

async function doBackfill(max: number): Promise<number> {
  const [users, feats, settings, others] = await Promise.all([getAllUserTitles(), getAllTitleFeatures(), getSettings(), getPersonRatings()]);
  const all = [...users, ...others.map((r) => ({ mediaType: r.mediaType, id: r.id }))];
  // Missing, or saved by an older version (before content ratings and the newer traits).
  const stale = (k: string) => !feats.has(k) || !(FEATURES_MARK in (feats.get(k)?.features ?? {}));
  const missing = [...new Map(all.filter((u) => stale(keyOf(u))).map((u) => [keyOf(u), u])).values()].slice(0, max);
  await mapLimit(missing, 4, async (u) => {
    try {
      const { detail } = await tmdb.detail(u.mediaType, u.id, settings.availability.region);
      await saveTitleFeatures(u.mediaType, u.id, detail.title, { ...extractFeatures(detail), [FEATURES_MARK]: 0 }, detail.runtime, detail.year);
    } catch {
      // skip; will retry next time
    }
  });
  if (missing.length) {
    ctxCache = null;
    ctxGen++;
    emitChange('profile');
  }
  return missing.length;
}

export async function rememberFeatures(detail: TitleDetail): Promise<void> {
  await saveTitleFeatures(detail.mediaType, detail.id, detail.title, { ...extractFeatures(detail), [FEATURES_MARK]: 0 }, detail.runtime, detail.year);
  ctxCache = null;
  ctxGen++;
}

/** Adjust a profile with the request's traits ("dark", "not romanticized") without saving it. */
export function profileWithIntent(p: Profile, intent?: Pick<Intent, 'traits' | 'avoidTraits'>): Profile {
  if (!intent || (!intent.traits.length && !intent.avoidTraits.length)) return p;
  const features = { ...p.features };
  const adj = (k: string, d: number) => {
    const f = features[k] ?? { feature: k, learned: 0, effective: 0, support: 0, positive: [], negative: [] };
    features[k] = { ...f, effective: f.effective + d };
  };
  for (const t of intent.traits) adj(`aspect:${t}`, 0.8);
  for (const t of intent.avoidTraits) adj(`aspect:${t}`, -1.2);
  return { ...p, features };
}

// ---------------- Single title ----------------

export interface TitleBundle {
  detail: TitleDetail;
  availability: AvailabilitySummary;
  secondary?: AvailabilitySummary | null;
  secondaryError?: string | null;
  ratings: ExternalRatings | null;
  ratingsError?: string | null;
  scored: ScoredTitle;
  /** Other household members' opinions of this title. */
  household: { name: string; rating: number | null; thumb: -1 | 0 | 1; watched: boolean }[];
  /** Average of everyone's ratings (yours included) once two or more people have rated. */
  family: { avg: number; count: number } | null;
}

export async function getTitle(mediaType: MediaType, id: number, opts?: { force?: boolean; verify?: boolean }): Promise<TitleBundle> {
  const ctx = await loadCtx();
  const region = ctx.settings.availability.region;
  const { detail, availability: raw } = await tmdb.detail(mediaType, id, region, { force: opts?.force });
  let availability = summarizeAvailability(raw, ctx.subs, ctx.settings.availability);
  let ratings: ExternalRatings | null = null;
  let ratingsError: string | null = null;
  let secondary: AvailabilitySummary | null = null;
  let secondaryError: string | null = null;
  // Ratings and the second streaming check don't depend on each other: run them at the same time.
  await Promise.all([
    (async () => {
      if (!detail.imdbId) return;
      try {
        ratings = await omdb.ratings(detail.imdbId);
      } catch (e) {
        ratingsError = (e as Error).message;
      }
    })(),
    (async () => {
      if (opts?.verify === false || !(await streamingAvailability.hasKey())) return;
      try {
        const sraw = await streamingAvailability.lookup(mediaType, id, region);
        if (sraw) {
          secondary = summarizeAvailability(sraw, ctx.subs, ctx.settings.availability);
          availability = { ...availability, ...verifyAgainst(availability, secondary) };
        }
      } catch (e) {
        secondaryError = (e as Error).message;
      }
    })(),
  ]);
  if (!availability.verification) availability.verification = 'unverified';
  const scored = scoreOne(detail, availability, ratings, ctx);
  const household = (ctx.personRatings.get(keyOf(detail)) ?? []).map((r) => ({
    name: ctx.people.find((p) => p.id === r.personId)?.name ?? 'Someone',
    rating: r.rating,
    thumb: r.thumb,
    watched: !!r.watched,
  }));
  const mine = ctx.users.get(keyOf(detail))?.rating ?? null;
  const family = familyRating([mine, ...household.map((h) => h.rating)]);
  return { detail, availability, secondary, secondaryError, ratings, ratingsError, scored, household, family };
}

export function scoreOne(
  detail: TitleDetail,
  availability: AvailabilitySummary,
  ratings: ExternalRatings | null,
  ctx: Ctx,
  profile: Profile = ctx.profile,
  weights: ScoreWeights = ctx.settings.weights,
): ScoredTitle {
  const features = extractFeatures(detail);
  const cand: Candidate = {
    key: keyOf(detail),
    title: detail.title,
    features,
    year: detail.year,
    runtime: detail.runtime,
    mediaType: detail.mediaType,
    imdbRating: ratings?.imdbRating ?? null,
    imdbVotes: ratings?.imdbVotes ?? null,
    tmdbRating: detail.tmdbRating,
    tmdbVotes: detail.tmdbVotes,
    popularity: detail.popularity,
    availability: availability.best,
    includedProviders: availability.includedProviders,
  };
  const breakdown = scoreCandidate(cand, profile, weights);
  return {
    key: cand.key,
    summary: detail,
    detail,
    availability,
    ratings,
    user: ctx.users.get(cand.key) ?? null,
    features,
    breakdown,
    explanation: explain(cand, breakdown, profile),
  };
}

// ---------------- Lists ----------------

export interface EnrichOptions {
  needImdb?: boolean; // fetch OMDb for uncached titles (costs quota)
  profile?: Profile;
  weights?: ScoreWeights;
}

export async function enrich(items: TitleSummary[], ctx: Ctx, opts: EnrichOptions = {}): Promise<ScoredTitle[]> {
  const region = ctx.settings.availability.region;
  const seen = new Set<string>();
  const unique = items.filter((i) => (seen.has(keyOf(i)) ? false : (seen.add(keyOf(i)), true)));
  let omdbBudget = opts.needImdb ? 40 : 0;
  const res = await mapLimit(unique, 6, async (s) => {
    try {
      const { detail, availability: raw } = await tmdb.detail(s.mediaType, s.id, region);
      const availability = summarizeAvailability(raw, ctx.subs, ctx.settings.availability);
      let ratings: ExternalRatings | null = null;
      if (detail.imdbId && ctx.hasOmdb) {
        const cacheOnly = omdbBudget <= 0;
        omdbBudget--;
        ratings = await omdb.ratings(detail.imdbId, { cacheOnly }).catch(() => null);
      }
      return scoreOne(detail, availability, ratings, ctx, opts.profile, opts.weights);
    } catch (e) {
      if (e instanceof ApiError && e.kind === 'auth') throw e;
      return null;
    }
  });
  return res.filter((x): x is ScoredTitle => !!x);
}

export function effectiveClasses(c: SearchCriteria, settings: AppSettings): Set<AvailabilityClass> {
  if (c.availability?.length) return new Set(c.availability);
  return allowedClasses(settings.availability);
}

/** Local filter for candidates that didn't come from /discover (recommendations, watchlist...). */
export function matchesCriteria(t: ScoredTitle, c: SearchCriteria, ctx: Ctx, allowed: Set<AvailabilityClass>): boolean {
  const d = t.detail;
  const u = t.user;
  if (c.mediaType !== 'both' && d.mediaType !== c.mediaType) return false;
  const gids = new Set(d.genreIds);
  if (c.genreIds?.length) {
    if (c.genreMode === 'any' ? !c.genreIds.some((g) => gids.has(g)) : !c.genreIds.every((g) => gids.has(g))) return false;
  }
  if (c.excludeGenreIds?.some((g) => gids.has(g))) return false;
  if (c.yearFrom && (!d.year || d.year < c.yearFrom)) return false;
  if (c.yearTo && (!d.year || d.year > c.yearTo)) return false;
  if (c.decades?.length && (!d.year || !c.decades.includes(Math.floor(d.year / 10) * 10))) return false;
  if (c.runtimeMax && d.runtime && d.runtime > c.runtimeMax) return false;
  if (c.runtimeMin && d.runtime && d.runtime < c.runtimeMin) return false;
  if (c.minTmdb && (d.tmdbRating ?? 0) < c.minTmdb) return false;
  if (c.minImdb) {
    const r = t.ratings?.imdbRating;
    if (r == null || r < c.minImdb) return false;
  }
  if (c.language && d.originalLanguage !== c.language) return false;
  if (c.country && !d.originCountries.includes(c.country)) return false;
  if (c.certification && d.certification !== c.certification) return false;
  if (c.personIds?.length) {
    const ids = new Set([...d.cast, ...d.directors, ...d.writers, ...d.creators].map((p) => p.id));
    if (!c.personIds.some((p) => ids.has(p))) return false;
  }
  if (c.onlyWatchlist && !u?.watchlist) return false;
  if (c.onlyFavorites && !u?.favorite) return false;
  const seen = isSeen(u);
  if (c.watched === 'unwatched' && seen) return false;
  if (c.watched === 'watched' && !seen) return false;
  if (u?.notInterested && c.watched !== 'watched' && !c.onlyWatchlist) return false;
  if (c.minScore && t.breakdown.score < c.minScore) return false;
  if (!c.anyAvailability && !isWatchable(t.availability, allowed)) return false;
  if (c.providerIds?.length && !c.anyAvailability) {
    // Match by service: an "AMC+ Amazon Channel" listing counts for your chosen "AMC+".
    const chosenNames = new Set(ctx.subs.filter((s) => c.providerIds!.includes(s.providerId)).map((s) => displayServiceName(s.name)));
    const ok = t.availability.offers.some(
      (o) => allowed.has(o.cls) && (c.providerIds!.includes(o.providerId) || (o.displayName != null && chosenNames.has(o.displayName))),
    );
    if (!ok) return false;
  }
  return true;
}

export function sortResults(list: ScoredTitle[], sort: SearchCriteria['sort'] = 'personal'): ScoredTitle[] {
  const val = (t: ScoredTitle): number => {
    switch (sort) {
      case 'popularity':
        return t.detail.popularity ?? 0;
      case 'tmdb_rating':
        return t.detail.tmdbRating ?? 0;
      case 'imdb_rating':
        return t.ratings?.imdbRating ?? -1;
      case 'release_date':
        return t.detail.releaseDate ? Date.parse(t.detail.releaseDate) : 0;
      default:
        return t.breakdown.score;
    }
  };
  return [...list].sort((a, b) => val(b) - val(a));
}

export interface SearchResult {
  results: ScoredTitle[];
  notes: string[];
  exhausted: boolean;
}

/**
 * Run a search. For discover-style searches the streaming filter is pushed to TMDB first
 * (with_watch_providers), then every result is re-verified per title with full provider data.
 */
/**
 * The "Never show me" trait a title has (kids, animated, superheroes…), or null. `allowGenres` are
 * genres you asked for yourself (a search filter or "Ask"): those traits aren't hidden then.
 */
export function blockedTrait(t: Pick<ScoredTitle, 'features' | 'detail'>, profile: Profile, allowGenres: number[] = []): string | null {
  for (const a of profile.avoid) {
    const genres = BLOCKABLE[a.trait];
    if (genres && [...genres.movie, ...genres.tv].some((g) => allowGenres.includes(g))) continue;
    if ((t.features[blockFeature(a.trait)] ?? 0) >= BLOCK_MIN) return a.trait;
  }
  return null;
}

const plain = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9 ]/g, '').replace(/\s+/g, ' ').trim();

/** True when what was typed is this person's name (full name, or at least first and last name). */
export function isPersonName(typed: string, name: string): boolean {
  const t = plain(typed);
  const n = plain(name);
  if (!t || !n) return false;
  if (t === n) return true;
  // "villeneuve" alone is too loose; two or more words that all appear in the name are enough.
  const words = t.split(' ');
  return words.length >= 2 && words.every((w) => n.split(' ').includes(w));
}

/** The titles of the person whose name was typed (directed first, then written, then acted in). */
async function personTitles(q: string, mediaType: SearchCriteria['mediaType']): Promise<{ titles: TitleSummary[]; note: string } | null> {
  if (!tmdb.personCredits || q.split(/\s+/).length < 2) return null;
  const people = await tmdb.searchPerson(q).catch(() => []);
  const p = people.find((x) => isPersonName(q, x.name));
  if (!p) return null;
  const cr = await tmdb.personCredits(p.id).catch(() => null);
  if (!cr) return null;
  const kind = (s: TitleSummary) => mediaType === 'both' || s.mediaType === mediaType;
  const directed = cr.directed.filter(kind);
  const wrote = cr.wrote.filter(kind);
  const acted = cr.acted.filter(kind);
  const titles = [...directed.slice(0, 30), ...wrote.slice(0, 15), ...acted.slice(0, 30)];
  if (!titles.length) return null;
  const roles = [directed.length ? 'directed' : '', wrote.length && !directed.length ? 'written' : '', acted.length ? 'with' : ''].filter(Boolean);
  const note =
    roles[0] === 'directed' || roles[0] === 'written'
      ? `Showing titles ${roles[0]} by ${p.name} first${acted.length ? `, then ones ${p.name} acted in` : ''}.`
      : `Showing titles with ${p.name} first.`;
  return { titles, note };
}

/** TMDB keyword ids for a trait (Filters › Traits), from its keyword names; exact names only. */
async function traitKeywordIds(key: string): Promise<number[]> {
  const names = SEARCH_TRAITS.find((t) => t.key === key)?.keywords ?? [];
  const found = await Promise.all(
    names.map(async (n) => (await tmdb.searchKeyword(n).catch(() => [])).find((k) => k.name.toLowerCase() === n)?.id),
  );
  return [...new Set(found.filter((x): x is number => typeof x === 'number'))];
}

/** Filters › Traits: has every trait looked for, and none of those avoided. */
export function traitsOk(f: FeatureVec, want: string[], avoid: string[]): boolean {
  return want.every((k) => (f[`aspect:${k}`] ?? 0) >= TRAIT_MIN) && !avoid.some((k) => (f[`aspect:${k}`] ?? 0) >= TRAIT_MIN);
}

/** True unless "English only" is on and the title was originally made in another language. */
export function languageOk(ctx: Pick<Ctx, 'settings'>, d: Pick<TitleDetail, 'originalLanguage'>): boolean {
  return !ctx.settings.englishOnly || !d.originalLanguage || d.originalLanguage === 'en';
}

export async function runSearch(c: SearchCriteria, opts: { pages?: number; startPage?: number; profile?: Profile; weights?: ScoreWeights } = {}): Promise<SearchResult> {
  const ctx = await loadCtx();
  // "English only" applies to suggestions and browsing; a language you pick, a title you type and
  // your own lists are left alone.
  const browsing = !c.query?.trim() && !c.onlyWatchlist && !c.onlyFavorites && c.watched !== 'watched';
  if (ctx.settings.englishOnly && !c.language && browsing) {
    c = { ...c, language: 'en' };
  }
  // Filters › Traits: looking for one overrides "Never show me" for it; the genres that carry a trait
  // help the search (looked for: required when no genre is picked; avoided: left out).
  const want = c.wantTraits ?? [];
  const avoidT = c.avoidTraits ?? [];
  const oneKind: MediaType | null = c.mediaType === 'both' ? null : c.mediaType === 'tv' ? 'tv' : 'movie';
  // Traits the search itself guarantees (asked of TMDB by genre or keyword), so no second guess is needed.
  const sure = new Set<string>();
  const discovering = browsing && !c.query?.trim() && !c.similarTo?.length;
  if ((want.length || avoidT.length) && discovering) {
    const trait = (k: string) => SEARCH_TRAITS.find((t) => t.key === k);
    // Looked for: one trait is asked of TMDB directly (its genre, or else any of its keywords); the others are checked below.
    const first = want[0];
    const g = first && oneKind ? (trait(first)?.genres?.[oneKind] ?? []) : [];
    if (first && g.length && !c.genreIds?.length) {
      c = { ...c, genreIds: g, genreMode: g.length > 1 ? 'any' : c.genreMode };
      sure.add(first);
    } else if (first && !c.keywordIds?.length) {
      const ids = await traitKeywordIds(first);
      if (ids.length) {
        c = { ...c, keywordIds: ids };
        sure.add(first);
      }
    }
    // Avoided: their genres and keywords are left out of the search.
    const avoidG = oneKind ? avoidT.flatMap((k) => trait(k)?.genres?.[oneKind] ?? []) : [];
    if (avoidG.length) c = { ...c, excludeGenreIds: [...new Set([...(c.excludeGenreIds ?? []), ...avoidG])] };
    const avoidK = (await Promise.all(avoidT.map(traitKeywordIds))).flat();
    if (avoidK.length) c = { ...c, excludeKeywordIds: [...new Set([...(c.excludeKeywordIds ?? []), ...avoidK])] };
  }
  if (want.length || avoidT.length) opts = { ...opts, profile: profileWithIntent(opts.profile ?? ctx.profile, { traits: want, avoidTraits: avoidT }) };
  // "Never show me": leave those genres out of the search itself, and filter the rest below.
  const baseAvoid = opts.profile ?? ctx.profile;
  const avoidProfile = want.length ? { ...baseAvoid, avoid: baseAvoid.avoid.filter((a) => !want.includes(a.trait)) } : baseAvoid;
  const askedGenres = c.genreIds ?? [];
  if (browsing && avoidProfile.avoid.length) {
    const mts: MediaType[] = c.mediaType === 'both' ? ['movie', 'tv'] : [c.mediaType === 'tv' ? 'tv' : 'movie'];
    const without = new Set(c.excludeGenreIds ?? []);
    for (const a of avoidProfile.avoid) {
      const g = BLOCKABLE[a.trait];
      if (!g || [...g.movie, ...g.tv].some((x) => askedGenres.includes(x))) continue;
      // A genre id that means something else in the other kind (movie vs TV) is only left out when searching one kind.
      if (mts.length === 1) for (const x of g[mts[0]]) without.add(x);
    }
    if (without.size) c = { ...c, excludeGenreIds: [...without] };
  }
  const allowed = effectiveClasses(c, ctx.settings);
  const notes: string[] = [];
  if (c.minImdb && !ctx.hasOmdb) {
    notes.push('IMDb filter ignored: add a free OMDb key in Settings → API Keys to use IMDb ratings.');
    c = { ...c, minImdb: undefined };
  }
  if (!c.anyAvailability && ctx.subs.length === 0 && allowed.size === 1 && allowed.has('included')) {
    notes.push('You haven’t selected any streaming services yet, so nothing can be "included". Add them in Settings → Streaming Services.');
  }
  const pages = opts.pages ?? 2;
  let summaries: TitleSummary[] = [];
  let exhausted = true;

  if (c.onlyWatchlist || c.onlyFavorites || c.watched === 'watched') {
    // Your own lists: search them directly (and by title text, if you typed one).
    const text = c.query?.trim().toLowerCase();
    summaries = [...ctx.users.values()]
      .filter(
        (u) =>
          (c.onlyWatchlist ? u.watchlist : true) &&
          (c.onlyFavorites ? u.favorite : true) &&
          (c.watched === 'watched' ? isSeen(u) : true) &&
          (!text || u.title.toLowerCase().includes(text)),
      )
      .map((u) => ({ mediaType: u.mediaType, id: u.id, title: u.title, posterPath: u.posterPath, year: u.year, genreIds: [] }));
  } else if (c.query?.trim()) {
    // A person's name (director, writer or actor): their titles first, then any titles with those words.
    if ((opts.startPage ?? 1) === 1) {
      const who = await personTitles(c.query.trim(), c.mediaType);
      if (who) {
        summaries.push(...who.titles);
        notes.push(who.note);
      }
    }
    for (let p = 1; p <= pages; p++) {
      const r = await tmdb.search(c.query.trim(), c.mediaType, p);
      summaries.push(...r.results);
      if (p >= r.totalPages) break;
      exhausted = false;
    }
    summaries = [...new Map(summaries.map((s) => [keyOf(s), s])).values()];
  } else if (c.similarTo?.length) {
    for (const s of c.similarTo) {
      summaries.push(...(await tmdb.recommendations(s.mediaType, s.id).catch(() => [])));
      if (pages >= 2) {
        const [more, sim] = await Promise.all([
          tmdb.recommendations(s.mediaType, s.id, 2).catch(() => []),
          tmdb.similar(s.mediaType, s.id).catch(() => []),
        ]);
        summaries.push(...more, ...sim);
      }
    }
    const exclude = new Set(c.similarTo.map((s) => `${s.mediaType}:${s.id}`));
    summaries = summaries.filter((s) => !exclude.has(keyOf(s)));
  } else {
    const types: MediaType[] = c.mediaType === 'both' ? ['movie', 'tv'] : [c.mediaType];
    const onlyIncluded = allowed.size === 1 && allowed.has('included');
    const chosen = c.providerIds?.length ? c.providerIds : onlyIncluded ? ctx.subs.map((s) => s.providerId) : [];
    const monetization = monetizationFor([...allowed]);
    for (const mt of types) {
      const allProviders = chosen.length ? await tmdb.providers(mt, ctx.settings.availability.region).catch(() => []) : [];
      const providerIds = expandProviderIds(chosen, ctx.subs, allProviders, ctx.settings.availability);
      const first = Math.max(1, opts.startPage ?? 1);
      const last = first + pages - 1;
      for (let p = first; p <= last; p++) {
        const params = toDiscoverParams(c, mt, { region: ctx.settings.availability.region, providerIds, monetization, page: p });
        const r = await tmdb.discover(mt, params);
        summaries.push(...r.results);
        if (p >= r.totalPages) break;
        if (p === last) exhausted = false;
      }
    }
  }

  const textSearch = !!c.query?.trim() && !c.onlyWatchlist;
  const needImdb = !!c.minImdb || c.sort === 'imdb_rating';
  let enriched = await enrich(summaries, ctx, { needImdb, profile: opts.profile, weights: opts.weights });
  if (browsing && avoidProfile.avoid.length) enriched = enriched.filter((t) => !blockedTrait(t, avoidProfile, askedGenres));
  if (avoidT.length) enriched = enriched.filter((t) => traitsOk(t.features, [], avoidT));
  // Looked-for traits the search couldn't guarantee: keep only titles that clearly have them.
  const check = want.filter((k) => !sure.has(k));
  if (check.length) enriched = enriched.filter((t) => traitsOk(t.features, check, []));
  if (textSearch) {
    // Title search shows everything that matches the text (with availability badges),
    // filtered only by the seen/not-seen choice.
    enriched = enriched.filter((t) => matchesCriteria(t, { ...c, anyAvailability: true }, ctx, allowed));
  } else {
    enriched = enriched.filter((t) => matchesCriteria(t, c, ctx, allowed));
  }
  const sorted = textSearch && (!c.sort || c.sort === 'personal') ? enriched : sortResults(enriched, c.sort);
  return { results: c.limit ? sorted.slice(0, c.limit) : sorted, notes, exhausted };
}

// ---------------- Name resolution (for Intent from AI or the rule parser) ----------------

const TV_GENRE_MAP: Record<string, string | null> = {
  Action: 'Action & Adventure',
  Adventure: 'Action & Adventure',
  'Science Fiction': 'Sci-Fi & Fantasy',
  Fantasy: 'Sci-Fi & Fantasy',
  War: 'War & Politics',
  History: 'War & Politics',
  Thriller: null,
  Horror: null,
  Music: null,
  Romance: null,
};

export async function resolveGenres(names: string[], mediaType: MediaType, notes: string[]): Promise<number[]> {
  if (!names.length) return [];
  const list = await tmdb.genres(mediaType);
  const ids: number[] = [];
  for (const n of names) {
    const mapped = mediaType === 'tv' && n in TV_GENRE_MAP ? TV_GENRE_MAP[n] : n;
    if (mapped === null) {
      if (n !== 'Horror') notes.push(`TMDB has no "${n}" genre for TV; used other criteria instead.`);
      continue;
    }
    const g = list.find((x) => x.name.toLowerCase() === mapped!.toLowerCase());
    if (g) ids.push(g.id);
    else notes.push(`Unknown genre "${n}" ignored.`);
  }
  return Array.from(new Set(ids));
}

/** Traits a request can require outright; softer ones (dark, tense…) only steer the ranking. */
const ASK_WANT_TRAITS = ['sexual', 'violent', 'gross', 'scary'];

export async function intentToCriteria(intent: Intent, mediaType: MediaType): Promise<{ criteria: SearchCriteria; notes: string[] }> {
  const ctx = await loadCtx();
  const notes: string[] = [...intent.notes];
  const genreIds = await resolveGenres(intent.genres, mediaType, notes);
  const excludeGenreIds = await resolveGenres(intent.excludeGenres, mediaType, []);
  const keywordIds: number[] = [];
  const keywordNames: string[] = [];
  const kwQueries = intent.keywords.slice(0, 4);
  // TMDB has no Horror genre for TV; look for horror by keyword instead.
  if (mediaType === 'tv' && intent.genres.includes('Horror') && !kwQueries.some((k) => /horror/i.test(k))) kwQueries.push('horror');
  for (const k of kwQueries) {
    const res = await tmdb.searchKeyword(k).catch(() => []);
    const exact = res.find((r) => r.name.toLowerCase() === k.toLowerCase()) ?? res[0];
    if (exact) {
      keywordIds.push(exact.id);
      keywordNames.push(exact.name);
    }
  }
  const personIds: number[] = [];
  const personNames: string[] = [];
  for (const n of intent.people.slice(0, 3)) {
    const res = await tmdb.searchPerson(n).catch(() => []);
    if (res[0]) {
      personIds.push(res[0].id);
      personNames.push(res[0].name);
    } else notes.push(`Couldn’t find a person named "${n}".`);
  }
  const similarTo: NonNullable<SearchCriteria['similarTo']> = [];
  for (const t of intent.similarTo.slice(0, 3)) {
    const res = await tmdb.search(t, 'both').catch(() => null);
    const hit = res?.results[0];
    if (hit) similarTo.push({ mediaType: hit.mediaType, id: hit.id, title: hit.title });
    else notes.push(`Couldn’t find "${t}" on TMDB.`);
  }
  if (intent.similarToTopRated) {
    const top = [...ctx.users.values()]
      .filter((u) => (u.rating ?? 0) >= 7 || u.favorite)
      .sort((a, b) => (b.rating ?? 9) - (a.rating ?? 9))
      .slice(0, intent.similarToTopRated);
    if (!top.length) notes.push('You haven’t rated anything 7+ yet, so "similar to my top rated" can’t be used.');
    for (const u of top) similarTo.push({ mediaType: u.mediaType, id: u.id, title: u.title });
  }
  let minImdb = intent.minImdb ?? undefined;
  let minTmdb: number | undefined;
  if (intent.minRating != null) {
    if (ctx.hasOmdb) minImdb = minImdb ?? intent.minRating;
    else {
      minTmdb = intent.minRating;
      notes.push(`Using TMDB rating ≥ ${intent.minRating} (no OMDb key for IMDb ratings).`);
    }
  }
  const criteria: SearchCriteria = {
    mediaType,
    genreIds,
    genreMode: intent.genreMode ?? 'all',
    excludeGenreIds,
    keywordIds,
    keywordNames,
    yearFrom: intent.yearFrom ?? undefined,
    yearTo: intent.yearTo ?? undefined,
    runtimeMax: intent.runtimeMax ?? undefined,
    runtimeMin: intent.runtimeMin ?? undefined,
    minImdb,
    minTmdb,
    personIds,
    personNames,
    language: intent.language ?? undefined,
    similarTo: similarTo.length ? similarTo : undefined,
    watched: intent.includeWatched ? 'any' : 'unwatched',
    sort: 'personal',
  };
  // Content the request names outright ("sexy", "scary", "no violence") is searched for like
  // Filters › Traits: TMDB keywords find it, and titles without it are left out.
  const traitKeys = new Set(SEARCH_TRAITS.map((t) => t.key));
  const want = intent.traits.filter((k) => ASK_WANT_TRAITS.includes(k));
  const avoid = intent.avoidTraits.filter((k) => traitKeys.has(k) && !want.includes(k));
  if (want.length) criteria.wantTraits = Array.from(new Set(want));
  if (avoid.length) criteria.avoidTraits = Array.from(new Set(avoid));
  return { criteria, notes };
}

/**
 * Gather real candidates for an intent: discover search plus (if similar-to) recommendations.
 * Relaxes filters step by step if nothing matches, and says so.
 */
export async function candidatesForIntent(intent: Intent, group: ForWhom | null = null): Promise<{ results: ScoredTitle[]; notes: string[]; criteria: SearchCriteria }> {
  const ctx = await loadCtx();
  const types: MediaType[] = intent.mediaType === 'both' ? ['movie', 'tv'] : [intent.mediaType];
  // "Something my wife and I would both enjoy": use both tastes when a household member exists.
  const who: ForWhom = group ?? (intent.broadAppeal && ctx.people.length ? 'both' : 'me');
  const base = profileFor(ctx, who);
  const profile = profileWithIntent(base, intent);
  const weights: ScoreWeights = intent.broadAppeal
    ? { ...ctx.settings.weights, quality: ctx.settings.weights.quality + 0.15, popularity: ctx.settings.weights.popularity + 0.1 }
    : ctx.settings.weights;
  const all: ScoredTitle[] = [];
  const notes: string[] = [];
  let firstCriteria: SearchCriteria | null = null;
  for (const mt of types) {
    const { criteria, notes: n } = await intentToCriteria(intent, mt);
    notes.push(...n);
    firstCriteria ??= criteria;
    let r = await runSearch(criteria, { pages: 3, profile, weights });
    notes.push(...r.notes);
    if (r.results.length < 3 && criteria.keywordIds?.length) {
      r = await runSearch({ ...criteria, keywordIds: [], keywordNames: [] }, { pages: 3, profile, weights });
      notes.push('Few exact theme matches, so theme keywords were relaxed.');
    }
    all.push(...r.results);
  }
  // "None of us have seen": leave out what anyone in the group has seen or rated.
  const fresh = intent.includeWatched ? all : all.filter((t) => !othersSaw(ctx, who, t.key));
  const unique = new Map(fresh.map((t) => [t.key, t]));
  return { results: sortResults([...unique.values()], 'personal'), notes: Array.from(new Set(notes)), criteria: firstCriteria! };
}

/**
 * "A movie on both our watchlists": the household shares one watchlist, so the candidates are
 * what is on it (filtered by the request), ranked for everyone in the household when the
 * request is for more than one person.
 */
export async function watchlistCandidates(intent: Intent, group: ForWhom | null): Promise<{ results: ScoredTitle[]; notes: string[]; total: number }> {
  const ctx = await loadCtx();
  const notes: string[] = [];
  const all = [...ctx.users.values()].filter((u) => u.watchlist);
  const wl = all.filter((u) => intent.mediaType === 'both' || u.mediaType === intent.mediaType);
  const who: ForWhom = group ?? 'me';
  const profile = profileWithIntent(profileFor(ctx, who), intent);
  let items = await enrich(wl.map((u) => ({ mediaType: u.mediaType, id: u.id, title: u.title, posterPath: u.posterPath, year: u.year, genreIds: [] })), ctx, { profile });
  const total = items.length;
  if (intent.genres.length) {
    const want = intent.genres.map((g) => g.toLowerCase());
    items = items.filter((t) => {
      const have = t.detail.genres.map((g) => g.name.toLowerCase());
      return intent.genreMode === 'any' ? want.some((g) => have.includes(g)) : want.every((g) => have.includes(g));
    });
  }
  if (intent.excludeGenres.length) {
    const no = intent.excludeGenres.map((g) => g.toLowerCase());
    items = items.filter((t) => !t.detail.genres.some((g) => no.includes(g.name.toLowerCase())));
  }
  if (intent.runtimeMax) items = items.filter((t) => !t.detail.runtime || t.detail.runtime <= intent.runtimeMax!);
  if (intent.runtimeMin) items = items.filter((t) => !t.detail.runtime || t.detail.runtime >= intent.runtimeMin!);
  if (intent.yearFrom) items = items.filter((t) => !t.detail.year || t.detail.year >= intent.yearFrom!);
  if (intent.yearTo) items = items.filter((t) => !t.detail.year || t.detail.year <= intent.yearTo!);
  if (!intent.includeWatched) items = items.filter((t) => !isSeen(t.user) && !(who !== 'me' && othersSaw(ctx, who, t.key)));
  if (whoIs(ctx, who).ids.length) notes.push(`Ranked for ${whoLabel(ctx, who)}, leaving out what any of you has seen.`);
  return { results: sortResults(items, 'personal'), notes, total };
}

// ---------------- Home rows ----------------

export interface HomeRow {
  id: string;
  title: string;
  subtitle?: string;
  items: ScoredTitle[];
}

export async function buildHome(seen: 'unwatched' | 'watched' | 'any' = 'unwatched', who: ForWhom = 'me'): Promise<{ rows: HomeRow[]; notes: string[] }> {
  const ctx = await loadCtx();
  const profile = profileFor(ctx, who);
  const mt: MediaType = ctx.settings.defaultMediaType === 'tv' ? 'tv' : 'movie';
  const other: MediaType = mt === 'movie' ? 'tv' : 'movie';
  const base: SearchCriteria = { mediaType: mt, watched: seen, sort: 'personal' };
  const notes: string[] = [];
  // All rows load in parallel; they are shown in this fixed order.
  const tasks: Promise<HomeRow | null>[] = [];
  // When picking for someone else (or both of you), also leave out what they've already seen.
  const partnerSaw = (t: ScoredTitle) => othersSaw(ctx, who, t.key);
  const forOthers = whoIs(ctx, who).ids.length > 0;
  const safe = async (fn: () => Promise<HomeRow | null>): Promise<HomeRow | null> => {
    try {
      const r = await fn();
      if (r && seen === 'unwatched' && forOthers) r.items = r.items.filter((t) => !partnerSaw(t));
      return r && r.items.length ? r : null;
    } catch (e) {
      if (e instanceof ApiError && e.kind === 'auth') throw e;
      if (e instanceof ApiError && e.kind === 'network') offline = e;
      else notes.push((e as Error).message);
      return null;
    }
  };
  let offline: ApiError | null = null;

  // Shows you've started but not finished (episode tracking), most recently watched first.
  if (who === 'me') {
    tasks.push(safe(async () => {
      const counts = await getEpisodeCounts();
      if (!counts.size) return null;
      const ids = [...counts.entries()].sort((x, y) => y[1].lastAt.localeCompare(x[1].lastAt)).map(([id]) => id);
      const items = await enrich(ids.slice(0, 30).map((id) => ({ mediaType: 'tv' as const, id, title: '', genreIds: [] })), ctx, { profile });
      const inProgress = items.filter((t) => {
        const total = (t.detail.seasons ?? []).filter((x) => x.seasonNumber > 0).reduce((n, x) => n + x.episodeCount, 0);
        return (counts.get(t.detail.id)?.count ?? 0) < total;
      });
      inProgress.sort((x, y) => ids.indexOf(x.detail.id) - ids.indexOf(y.detail.id));
      return { id: 'continue', title: 'Continue Watching', subtitle: 'Shows you’ve started', items: inProgress };
    }));
  }

  // Pool for "Recommended for you": popular + well-rated on your services + recs from your favorites.
  tasks.push(safe(async () => {
    const [a, b] = await Promise.all([
      runSearch({ ...base, minTmdb: 6.5, minVotes: 300 }, { pages: 1, profile }),
      runSearch({ ...base, sort: 'tmdb_rating', minVotes: 1000 }, { pages: 1, profile }),
    ]);
    let pool = [...a.results, ...b.results];
    const seeds = profile.liked.slice(0, 2);
    for (const s of seeds) {
      const [smt, sid] = s.key.split(':');
      const recs = await runSearch({ ...base, mediaType: smt as MediaType, similarTo: [{ mediaType: smt as MediaType, id: +sid, title: s.title }] }, { pages: 1, profile });
      pool = pool.concat(recs.results);
    }
    const unique = [...new Map(pool.map((t) => [t.key, t])).values()];
    return { id: 'recommended', title: who === 'me' ? 'Recommended for You' : `Recommended for ${whoLabel(ctx, who)}`, subtitle: profile.feedbackCount ? undefined : 'Rate titles to personalize', items: homeOrder(unique, { variety: true }).slice(0, 20) };
  }));

  const seed = profile.liked[0];
  if (seed) {
    tasks.push(safe(async () => {
      const [smt, sid] = seed.key.split(':');
      const r = await runSearch({ ...base, mediaType: smt as MediaType, similarTo: [{ mediaType: smt as MediaType, id: +sid, title: seed.title }] }, { pages: 1, profile });
      return { id: 'because', title: `Because You Liked ${seed.title}`, items: homeOrder(r.results).slice(0, 20) };
    }));
  }

  tasks.push(safe(async () => {
    const r = await runSearch({ ...base, sort: 'tmdb_rating', minVotes: 1500 }, { pages: 1, profile });
    return { id: 'toprated', title: 'Top Rated on Your Services', subtitle: 'TMDB 1,500+ votes · best match first', items: homeOrder(r.results).slice(0, 20) };
  }));

  tasks.push(safe(async () => {
    const r = await runSearch({ ...base, recentDays: 365, minVotes: 20, sort: 'popularity' }, { pages: 1, profile });
    return {
      id: 'new',
      title: 'New Releases on Your Services',
      subtitle: 'Released in the last year (no source reports "date added")',
      items: homeOrder(r.results).slice(0, 20),
    };
  }));

  tasks.push(safe(async () => {
    const r = await runSearch({ ...base, minTmdb: 7.2, minVotes: 80, maxVotes: 1200, sort: 'tmdb_rating' }, { pages: 1, profile });
    return { id: 'gems', title: 'Hidden Gems', subtitle: 'Highly rated, fewer votes', items: homeOrder(r.results).slice(0, 20) };
  }));

  const topGenre = Object.values(profile.features)
    .filter((f) => f.feature.startsWith('kw:') || f.feature.startsWith('genre:'))
    .sort((a, b) => b.effective - a.effective)[0];
  if (topGenre && topGenre.effective > 0.15) {
    tasks.push(safe(async () => {
      const name = topGenre.feature.split(':').slice(1).join(':');
      let criteria: SearchCriteria = { ...base };
      if (topGenre.feature.startsWith('genre:')) {
        const ids = await resolveGenres([name], mt, []);
        if (!ids.length) return null;
        criteria = { ...criteria, genreIds: ids };
      } else {
        const kw = (await tmdb.searchKeyword(name)).find((k) => k.name.toLowerCase() === name.toLowerCase());
        if (!kw) return null;
        criteria = { ...criteria, keywordIds: [kw.id] };
      }
      const r = await runSearch(criteria, { pages: 1, profile });
      return { id: 'explore', title: `Continue Exploring: ${name}`, subtitle: 'Your strongest taste signal', items: homeOrder(r.results).slice(0, 20) };
    }));
  }

  // The other kind (TV shows when your default is movies, and vice versa).
  const otherLabel = other === 'tv' ? 'Shows' : 'Movies';
  tasks.push(safe(async () => {
    const r = await runSearch({ ...base, mediaType: other, minTmdb: 6.5, minVotes: 200 }, { pages: 1, profile });
    return { id: 'other-recs', title: `${otherLabel} for You`, subtitle: other === 'tv' ? 'TV series on your services' : 'Movies on your services', items: homeOrder(r.results).slice(0, 20) };
  }));
  tasks.push(safe(async () => {
    const r = await runSearch({ ...base, mediaType: other, sort: 'tmdb_rating', minVotes: 800 }, { pages: 1, profile });
    return { id: 'other-top', title: `Top Rated ${otherLabel} on Your Services`, subtitle: 'TMDB 800+ votes · best match first', items: homeOrder(r.results).slice(0, 20) };
  }));

  tasks.push(safe(async () => {
    if (seen === 'watched') return null;
    const wl = [...ctx.users.values()].filter((u) => u.watchlist && !isSeen(u));
    if (!wl.length) return null;
    const items = await enrich(
      wl.map((u) => ({ mediaType: u.mediaType, id: u.id, title: u.title, posterPath: u.posterPath, year: u.year, genreIds: [] })),
      ctx,
      { profile },
    );
    const allowed = allowedClasses(ctx.settings.availability);
    const watchable = items.filter((t) => isWatchable(t.availability, allowed));
    return { id: 'watchlist', title: 'From Your Watchlist', subtitle: 'Streaming on your services now', items: sortResults(watchable).slice(0, 20) };
  }));

  const rows = (await Promise.all(tasks)).filter((r): r is HomeRow => !!r);
  // Nothing at all because there's no connection: say so plainly instead of an empty Home.
  if (!rows.length && offline) throw new ApiError('Can’t reach the movie database. Check your Wi-Fi or mobile data, then pull down to try again.', 'TMDB', undefined, 'network');
  if (offline) notes.push('Some rows couldn’t load (no connection). Pull down to try again.');
  return { rows, notes };
}

/** Mark a title seen / not seen from anywhere (lists, cards). Seen titles leave the watchlist. */
export async function setSeen(detail: TitleDetail, seen: boolean): Promise<void> {
  await rememberFeatures(detail);
  await upsertUserTitle(detail.mediaType, detail.id, {
    title: detail.title,
    posterPath: detail.posterPath,
    year: detail.year,
    watched: seen,
    ...(seen ? { watchlist: false } : { rating: null, thumb: 0 }),
  });
}

// ---------------- Watching alone ----------------

/** Scores only how well a title fits someone's own ratings (not quality, availability or popularity). */
const FIT_WEIGHTS: ScoreWeights = { taste: 1, similarity: 0.6, quality: 0, availability: 0, runtime: 0, era: 0, popularity: 0, dislike: 1 };
/** What FIT_WEIGHTS gives a title that says nothing either way about someone's taste. */
export const FIT_NEUTRAL = Math.round((0.5 / 1.6) * 100);

export interface FamilyFit {
  /** 0..100, how much the family member most likely to want it would like it. */
  fit: number;
  /** Someone in the family rated it well, so it's not a solo film. */
  liked: boolean;
  /** Plain-words reason for the card, e.g. "Jamie rated it 3/10". */
  reason: string;
}

/** How much the rest of the family (everyone in Household) would like a title, from their own ratings. */
export function familyFit(ctx: Ctx, t: ScoredTitle): FamilyFit | null {
  const others = ctx.people.filter((p) => {
    const prof = ctx.personProfiles.get(p.id);
    return (prof && prof.feedbackCount > 0) || ctx.personRatings.get(t.key)?.some((r) => r.personId === p.id);
  });
  if (!others.length) return null;
  const names = (ids: string[]) => (ids.length <= 2 ? ids.join(' and ') : `${ids.slice(0, -1).join(', ')} and ${ids[ids.length - 1]}`);
  let best = -1;
  let liked = false;
  let likedBy = '';
  const disliked: string[] = [];
  for (const p of others) {
    const r = ctx.personRatings.get(t.key)?.find((x) => x.personId === p.id);
    let fit: number;
    if (r && ((r.rating ?? 0) >= 7 || r.thumb > 0)) {
      fit = 100;
      liked = true;
      likedBy = p.name;
    } else if (r && ((r.rating != null && r.rating <= 5) || r.thumb < 0)) {
      fit = 0;
      disliked.push(p.name);
    } else {
      const prof = ctx.personProfiles.get(p.id);
      const cand: Candidate = { key: t.key, title: t.detail.title, features: t.features, year: t.detail.year, runtime: t.detail.runtime, mediaType: t.detail.mediaType };
      fit = prof ? scoreCandidate(cand, prof, FIT_WEIGHTS).score : FIT_NEUTRAL;
    }
    best = Math.max(best, fit);
  }
  const everyone = names(others.map((p) => p.name));
  const reason = liked
    ? `${likedBy} liked it`
    : disliked.length === others.length
      ? `${names(disliked)} didn’t like it`
      : best < FIT_NEUTRAL - 3
        ? `Not ${everyone.includes(' and ') ? 'their' : `${everyone}’s`} kind of film`
        : best <= FIT_NEUTRAL + 3
          ? `Nothing says ${everyone} would want it`
          : `${everyone} might like this one too`;
  return { fit: best, liked, reason };
}

/**
 * Watching alone: your good matches that the rest of the family wouldn't pick, first. Titles one of
 * them liked are left out; ones that fit their taste sink, ones that don't rise.
 */
export function soloOrder(ctx: Ctx, items: ScoredTitle[]): { items: ScoredTitle[]; reasons: Map<string, string> } {
  const reasons = new Map<string, string>();
  const ranked: { t: ScoredTitle; v: number }[] = [];
  for (const t of items) {
    const f = familyFit(ctx, t);
    if (!f) {
      ranked.push({ t, v: t.breakdown.score });
      continue;
    }
    if (f.liked) continue;
    const d = f.fit - FIT_NEUTRAL;
    ranked.push({ t, v: t.breakdown.score - (d > 0 ? 0.9 * d : 0.4 * d) });
    reasons.set(t.key, f.reason);
  }
  ranked.sort((a, b) => b.v - a.v);
  return { items: ranked.map((r) => r.t), reasons };
}

/** Pick for tonight works through these quality bars in turn, best first. */
export const PICK_TIERS = [
  { minTmdb: 6, minVotes: 150 },
  { minTmdb: 5.5, minVotes: 40 },
  { minTmdb: 5, minVotes: 10 },
];

/** Your strongest genres (liked clearly, not just seen a lot), best first. */
export function favouriteGenres(p: Profile, n = 3): string[] {
  return Object.values(p.features)
    .filter((f) => f.feature.startsWith('genre:') && f.effective > 0.1)
    .sort((a, b) => b.effective - a.effective)
    .slice(0, n)
    .map((f) => f.feature.slice('genre:'.length));
}

const likes = (p: Profile, key: string) => (p.features[key]?.effective ?? 0) > 0.1;
const PICK_KIDS_GENRES: Record<MediaType, string[]> = { movie: ['Family', 'Animation'], tv: ['Kids', 'Family', 'Animation'] };

/**
 * One round of Pick for tonight. Instead of only the most popular titles on your services (mostly
 * family and superhero films), it searches your favourite genres, titles like the ones you rated
 * highest, and a general search, then ranks them all by your taste. Family/animation and superhero
 * films are left out unless you've liked them.
 */
export async function pickRound(
  profile: Profile,
  o: { mediaType: MediaType; tier: number; page: number; runtimeMax?: number },
): Promise<{ results: ScoredTitle[]; exhausted: boolean; step: number }> {
  const mt = o.mediaType;
  const genres = await tmdb.genres(mt).catch(() => []);
  const idOf = (n: string) => genres.find((g) => g.name.toLowerCase() === n.toLowerCase())?.id;
  const ids = (names: string[]) => names.map(idOf).filter((x): x is number => typeof x === 'number');
  const excludeGenreIds = ids(PICK_KIDS_GENRES[mt].filter((n) => !likes(profile, `genre:${n}`)));
  const excludeKeywordIds: number[] = [];
  if (!likes(profile, 'kw:superhero')) {
    const k = (await tmdb.searchKeyword('superhero').catch(() => [])).find((x) => x.name.toLowerCase() === 'superhero');
    if (k) excludeKeywordIds.push(k.id);
  }
  const base: SearchCriteria = {
    mediaType: mt,
    watched: 'unwatched',
    sort: 'personal',
    ...PICK_TIERS[o.tier],
    runtimeMax: o.runtimeMax,
    excludeGenreIds,
    excludeKeywordIds,
  };
  const fav = ids(favouriteGenres(profile)).filter((g) => !excludeGenreIds.includes(g));
  const step = fav.length ? 1 : 3;
  const paged = [
    runSearch(base, { pages: step, startPage: o.page, profile }),
    // Not only what's popular this week: well-loved films with plenty of votes, best rated first.
    runSearch({ ...base, sort: 'tmdb_rating', minVotes: Math.max(base.minVotes ?? 0, 800) }, { pages: step, startPage: o.page, profile }),
    ...fav.map((g) => runSearch({ ...base, genreIds: [g] }, { pages: step, startPage: o.page, profile })),
  ];
  // Titles like your highest-rated ones (first round only; TMDB's own "if you liked this").
  const seeds = o.page === 1 && o.tier === 0 ? profile.liked.filter((l) => l.key.startsWith(`${mt}:`)).slice(0, 3) : [];
  const similar = seeds.map((s) =>
    runSearch({ ...base, similarTo: [{ mediaType: mt, id: +s.key.split(':')[1], title: s.title }] }, { pages: 1, profile }),
  );
  const done = await Promise.all(paged.map((x) => x.catch(() => null)));
  const sims = await Promise.all(similar.map((x) => x.catch(() => null)));
  const all = [...done, ...sims].flatMap((r) => r?.results ?? []);
  const kids = new Set(excludeGenreIds);
  const results = [...new Map(all.map((t) => [t.key, t])).values()].filter((t) => !t.detail.genres.some((g) => kids.has(g.id)));
  return { results, exhausted: done.every((r) => !r || r.exhausted), step };
}

/**
 * Get Pick for tonight ready in the background: runs the same first round Pick makes when it
 * opens (movies, for you), so its downloads are already saved when you tap it.
 */
export async function warmPick(): Promise<void> {
  const ctx = await loadCtx();
  await pickRound(profileFor(ctx, 'me'), { mediaType: 'movie', tier: 0, page: 1 });
}

import { availabilityScore } from '../availability';
import type { AvailabilityClass } from '../types';
import { featureKind, featureLabel, similarity, type FeatureVec } from './features';
import type { Profile, RatedRef } from './profile';

export interface ScoreWeights {
  taste: number;
  similarity: number;
  quality: number;
  availability: number;
  runtime: number;
  era: number;
  popularity: number;
  dislike: number;
}

export const DEFAULT_WEIGHTS: ScoreWeights = {
  taste: 0.3,
  similarity: 0.25,
  quality: 0.2,
  availability: 0.1,
  runtime: 0.05,
  era: 0.05,
  popularity: 0.05,
  dislike: 0.2,
};

export const WEIGHT_LABELS: Record<keyof ScoreWeights, { label: string; help: string }> = {
  taste: { label: 'Taste profile', help: 'Genres, themes, people and traits you have liked or disliked' },
  similarity: { label: 'Similarity to favorites', help: 'Overlap with titles you rated 8+ or favorited' },
  quality: { label: 'Critical rating', help: 'IMDb rating when known, otherwise TMDB (vote-weighted)' },
  availability: { label: 'Streaming availability', help: 'Included > free with ads > channel > rent/buy' },
  runtime: { label: 'Runtime fit', help: 'Close to the runtimes of movies you liked' },
  era: { label: 'Release era fit', help: 'Close to the release years of titles you liked' },
  popularity: { label: 'Popularity', help: 'Kept small on purpose' },
  dislike: { label: 'Dislike penalty', help: 'Pushes down titles resembling ones you disliked' },
};

export interface Candidate {
  key: string; // `${mediaType}:${id}`
  title: string;
  features: FeatureVec;
  year?: number | null;
  runtime?: number | null;
  mediaType: 'movie' | 'tv';
  imdbRating?: number | null;
  imdbVotes?: number | null;
  tmdbRating?: number | null;
  tmdbVotes?: number | null;
  popularity?: number | null;
  availability?: AvailabilityClass;
  includedProviders?: string[];
}

export interface ScoreBreakdown {
  score: number; // 0..100
  components: Record<keyof ScoreWeights, number>; // each 0..1
  contributions: { feature: string; value: number }[]; // taste contributions, sorted by |value|
  bestMatch?: { ref: RatedRef; sim: number; shared: string[] };
  worstMatch?: { ref: RatedRef; sim: number; shared: string[] };
  qualitySource: 'imdb' | 'tmdb' | 'none';
}

const clamp01 = (x: number) => Math.max(0, Math.min(1, x));

export function qualityScore(c: Pick<Candidate, 'imdbRating' | 'imdbVotes' | 'tmdbRating' | 'tmdbVotes'>): {
  q: number;
  source: 'imdb' | 'tmdb' | 'none';
} {
  let r: number | null | undefined = c.imdbRating;
  let v: number | null | undefined = c.imdbVotes;
  let source: 'imdb' | 'tmdb' | 'none' = 'imdb';
  if (r == null) {
    r = c.tmdbRating;
    v = c.tmdbVotes;
    source = 'tmdb';
  }
  if (r == null || !v) return { q: 0.4, source: 'none' };
  const m = source === 'imdb' ? 2000 : 200; // prior strength
  const bayes = (v * r + m * 6.5) / (v + m);
  return { q: clamp01((bayes - 5) / 3.5), source };
}

function rangeFit(x: number | null | undefined, range: [number, number] | undefined, slack: number): number {
  if (!x || !range) return 0.5;
  const [lo, hi] = range;
  if (x >= lo - slack && x <= hi + slack) return 1;
  const d = x < lo ? lo - slack - x : x - hi - slack;
  return clamp01(1 - d / (slack * 3));
}

export function scoreCandidate(c: Candidate, p: Profile, w: ScoreWeights = DEFAULT_WEIGHTS): ScoreBreakdown {
  // Taste: sum of profile weights over the candidate's features.
  const contributions: { feature: string; value: number }[] = [];
  let raw = 0;
  for (const [k, fw] of Object.entries(c.features)) {
    const stat = p.features[k];
    if (!stat || stat.effective === 0) continue;
    const v = stat.effective * fw;
    raw += v;
    contributions.push({ feature: k, value: v });
  }
  contributions.sort((a, b) => Math.abs(b.value) - Math.abs(a.value));
  const taste = (Math.tanh(raw / 1.5) + 1) / 2;

  let bestMatch: ScoreBreakdown['bestMatch'];
  for (const ref of p.liked) {
    if (ref.key === c.key) continue;
    const s = similarity(c.features, ref.features);
    if (!bestMatch || s.sim > bestMatch.sim) bestMatch = { ref, ...s };
  }
  let worstMatch: ScoreBreakdown['worstMatch'];
  for (const ref of p.disliked) {
    if (ref.key === c.key) continue;
    const s = similarity(c.features, ref.features);
    if (!worstMatch || s.sim > worstMatch.sim) worstMatch = { ref, ...s };
  }
  // Similarity above ~0.35 is very close; scale to 0..1.
  const sim = clamp01((bestMatch?.sim ?? 0) / 0.35);
  const dis = clamp01((worstMatch?.sim ?? 0) / 0.35);
  const { q, source } = qualityScore(c);
  const components: Record<keyof ScoreWeights, number> = {
    taste,
    similarity: sim,
    quality: q,
    availability: c.availability ? availabilityScore(c.availability) : 0.2,
    runtime: c.mediaType === 'movie' ? rangeFit(c.runtime, p.runtimeRange, 15) : 0.5,
    era: rangeFit(c.year, p.yearRange, 5),
    popularity: clamp01(Math.log10((c.popularity ?? 0) + 1) / 3),
    dislike: dis,
  };
  const positiveKeys = (Object.keys(w) as (keyof ScoreWeights)[]).filter((k) => k !== 'dislike');
  const totalW = positiveKeys.reduce((s, k) => s + Math.max(0, w[k]), 0) || 1;
  let total = 0;
  for (const k of positiveKeys) total += Math.max(0, w[k]) * components[k];
  total = total / totalW - Math.max(0, w.dislike) * dis * 0.5;
  return {
    score: Math.round(clamp01(total) * 100),
    components,
    contributions,
    bestMatch: bestMatch && bestMatch.sim > 0 ? bestMatch : undefined,
    worstMatch: worstMatch && worstMatch.sim > 0 ? worstMatch : undefined,
    qualitySource: source,
  };
}

function listJoin(xs: string[]): string {
  if (xs.length <= 1) return xs.join('');
  return `${xs.slice(0, -1).join(', ')} and ${xs[xs.length - 1]}`;
}

/**
 * Human explanation. Every sentence corresponds to a non-trivial term in the breakdown;
 * nothing here is invented.
 */
export function explain(c: Candidate, b: ScoreBreakdown, p: Profile): string[] {
  const out: string[] = [];
  if (b.bestMatch && b.bestMatch.sim >= 0.08) {
    const r = b.bestMatch.ref;
    const shared = b.bestMatch.shared.slice(0, 4).map((k) => featureLabel(k));
    const second = p.liked
      .filter((x) => x.key !== r.key && x.key !== c.key)
      .map((x) => ({ x, s: similarity(c.features, x.features).sim }))
      .filter((o) => o.s >= 0.08)
      .sort((a, b2) => b2.s - a.s)[0]?.x;
    const describe = (x: RatedRef) => (x.rating ? `${x.title} (${x.rating}/10)` : x.title);
    const names = second ? `${describe(r)} and ${describe(second)}` : describe(r);
    if (shared.length) out.push(`Because you liked ${names}: this shares ${listJoin(shared)}.`);
  }
  const pos = b.contributions.filter((x) => x.value > 0.08).slice(0, 4);
  const people = pos.filter((x) => ['director', 'writer', 'cast', 'creator'].includes(featureKind(x.feature)));
  const themes = pos.filter((x) => ['genre', 'kw', 'aspect', 'decade'].includes(featureKind(x.feature)));
  if (people.length) out.push(`Features ${listJoin(people.map((x) => featureLabel(x.feature)))}, whose work you have rated well.`);
  if (themes.length) out.push(`Matches things you tend to like: ${listJoin(themes.map((x) => featureLabel(x.feature)))}.`);
  const negs = b.contributions.filter((x) => x.value < -0.08).slice(0, 2);
  if (negs.length) out.push(`Heads-up: has ${listJoin(negs.map((x) => featureLabel(x.feature)))}, which you have reacted to negatively.`);
  if (b.worstMatch && b.worstMatch.sim >= 0.15) {
    out.push(`Somewhat resembles ${b.worstMatch.ref.title}, which you disliked.`);
  }
  if (b.qualitySource === 'imdb' && c.imdbRating) {
    out.push(`IMDb ${c.imdbRating.toFixed(1)}${c.imdbVotes ? ` (${Math.round(c.imdbVotes / 1000)}k votes)` : ''}.`);
  } else if (b.qualitySource === 'tmdb' && c.tmdbRating) {
    out.push(`TMDB ${c.tmdbRating.toFixed(1)}${c.tmdbVotes ? ` (${c.tmdbVotes.toLocaleString()} votes)` : ''}.`);
  }
  if (c.availability === 'included' && c.includedProviders?.length) {
    out.push(`Included with ${listJoin(c.includedProviders)}.`);
  }
  if (p.feedbackCount === 0) out.push('Rate a few titles to personalize these picks; right now ranking uses ratings and availability only.');
  return out;
}

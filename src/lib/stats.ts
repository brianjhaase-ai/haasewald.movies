/**
 * Family stats: what each person watched this month, their favorite genres, and where two people
 * agree and disagree. Pure functions over ratings already on this phone (no downloads).
 */
import type { FeatureVec } from './recommend/features';

export interface StatEntry {
  key: string; // "movie:123"
  title: string;
  rating: number | null; // 1-10
  thumb: -1 | 0 | 1;
  watched: boolean;
  watchedAt?: string | null;
}

export interface PersonInput {
  name: string;
  entries: StatEntry[];
}

export interface PersonStats {
  name: string;
  /** Titles marked seen this calendar month, newest first. */
  thisMonth: { key: string; title: string }[];
  seenTotal: number;
  ratedTotal: number;
  /** Average of 1-10 ratings, one decimal (null when none). */
  avgRating: number | null;
  /** Up to 3 genres among the titles they liked, most first. */
  topGenres: { genre: string; count: number }[];
}

export interface PairStats {
  a: string;
  b: string;
  /** Titles both have an opinion on. */
  shared: number;
  /** Share of those where both liked or both disliked (0-100), null when nothing shared. */
  agreePct: number | null;
  bothLoved: { key: string; title: string }[];
  disagree: { key: string; title: string; aLiked: boolean }[];
}

export const liked = (e: Pick<StatEntry, 'rating' | 'thumb'>) => e.thumb === 1 || (e.rating != null && e.rating >= 7);
export const disliked = (e: Pick<StatEntry, 'rating' | 'thumb'>) => e.thumb === -1 || (e.rating != null && e.rating <= 4);
const hasOpinion = (e: StatEntry) => e.rating != null || e.thumb !== 0;
const seen = (e: StatEntry) => e.watched || hasOpinion(e);

export function personStats(p: PersonInput, genresOf: (key: string) => string[], now = new Date()): PersonStats {
  const y = now.getFullYear();
  const m = now.getMonth();
  const thisMonth = p.entries
    .filter((e) => e.watched && e.watchedAt)
    .map((e) => ({ e, at: new Date(e.watchedAt as string) }))
    .filter(({ at }) => at.getFullYear() === y && at.getMonth() === m)
    .sort((x, z) => z.at.getTime() - x.at.getTime())
    .map(({ e }) => ({ key: e.key, title: e.title }));
  const ratings = p.entries.map((e) => e.rating).filter((r): r is number => r != null);
  const counts = new Map<string, number>();
  for (const e of p.entries) if (liked(e)) for (const g of genresOf(e.key)) counts.set(g, (counts.get(g) ?? 0) + 1);
  const topGenres = [...counts.entries()]
    .sort((x, z) => z[1] - x[1] || x[0].localeCompare(z[0]))
    .slice(0, 3)
    .map(([genre, count]) => ({ genre, count }));
  return {
    name: p.name,
    thisMonth,
    seenTotal: p.entries.filter(seen).length,
    ratedTotal: p.entries.filter(hasOpinion).length,
    avgRating: ratings.length ? Math.round((ratings.reduce((s, r) => s + r, 0) / ratings.length) * 10) / 10 : null,
    topGenres,
  };
}

export function pairStats(a: PersonInput, b: PersonInput): PairStats {
  const bBy = new Map(b.entries.filter(hasOpinion).map((e) => [e.key, e]));
  let shared = 0;
  let agree = 0;
  const bothLoved: PairStats['bothLoved'] = [];
  const disagree: PairStats['disagree'] = [];
  for (const ea of a.entries) {
    if (!hasOpinion(ea)) continue;
    const eb = bBy.get(ea.key);
    if (!eb) continue;
    shared++;
    const la = liked(ea);
    const lb = liked(eb);
    const da = disliked(ea);
    const db = disliked(eb);
    if ((la && lb) || (da && db)) agree++;
    if (la && lb) bothLoved.push({ key: ea.key, title: ea.title || eb.title });
    if ((la && db) || (da && lb)) disagree.push({ key: ea.key, title: ea.title || eb.title, aLiked: la });
  }
  return { a: a.name, b: b.name, shared, agreePct: shared ? Math.round((agree / shared) * 100) : null, bothLoved, disagree };
}

/** Genre names from a title's stored features ("genre:Drama" → "Drama"). */
export function genresFromFeatures(f: FeatureVec | undefined): string[] {
  if (!f) return [];
  return Object.keys(f)
    .filter((k) => k.startsWith('genre:') && f[k] > 0)
    .map((k) => k.slice(6));
}

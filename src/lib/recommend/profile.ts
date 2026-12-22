import type { UserTitle } from '../types';
import { ASPECT_BY_KEY, BLOCKABLE, BLOCK_MIN, blockFeature, featureKind, withGenreHints, type FeatureVec } from './features';

export interface FeatureOverride {
  feature: string;
  weight?: number | null; // replaces learned weight when set
  muted?: boolean;
  note?: string | null;
}

export interface FeatureStat {
  feature: string;
  learned: number; // -1..1-ish
  effective: number; // after overrides
  support: number; // number of titles with feedback containing it
  positive: string[]; // titles that pushed it up
  negative: string[]; // titles that pushed it down
  override?: FeatureOverride;
}

export interface RatedRef {
  key: string; // `${mediaType}:${id}`
  title: string;
  signal: number;
  features: FeatureVec;
  rating?: number | null;
  year?: number | null;
  runtime?: number | null;
}

export interface Profile {
  features: Record<string, FeatureStat>;
  liked: RatedRef[]; // signal >= 0.5 (rated 8+, favorites, thumbs up)
  disliked: RatedRef[]; // signal <= -0.4
  feedbackCount: number;
  runtimeRange?: [number, number];
  yearRange?: [number, number];
  /** Kinds of title never to suggest: set by you, or learned from repeated dislikes. */
  avoid: AvoidTrait[];
}

export interface AvoidTrait {
  trait: string; // aspect key, e.g. "kids"
  why: 'you' | 'learned';
  /** Titles you turned down that had it (for the explanation). */
  count: number;
}

/** Turn an interaction record into a single signal in [-1, 1]. Returns null if no signal. */
export function signalFor(u: UserTitle): number | null {
  let s: number | null = null;
  if (typeof u.rating === 'number' && u.rating >= 1) s = (u.rating - 5.5) / 4.5;
  else if (u.thumb === 1) s = 0.7;
  else if (u.thumb === -1) s = -0.7;
  if (u.favorite) s = Math.min(1, (s ?? 0.5) + 0.5);
  if (s === null && u.notInterested) s = -0.4;
  if (s === null && u.watchlist) s = 0.25;
  if (s === null && u.skipped) s = -0.1;
  if (s === null && u.watched) s = 0.1;
  return s;
}

function quantile(sorted: number[], q: number): number {
  const i = (sorted.length - 1) * q;
  const lo = Math.floor(i);
  const hi = Math.ceil(i);
  return sorted[lo] + (sorted[hi] - sorted[lo]) * (i - lo);
}

/**
 * Build the preference profile from scratch from your feedback. Deterministic: the same
 * feedback always gives the same profile, so nothing "drifts" silently.
 *
 * Reason-aware attribution: when you tag *why* you felt something, the tagged traits take
 * most of the credit/blame and the title's genres/people/themes get less.
 */
export function buildProfile(
  entries: { user: UserTitle; features: FeatureVec | null; runtime?: number | null }[],
  overrides: FeatureOverride[] = [],
): Profile {
  const sum: Record<string, number> = {};
  const count: Record<string, number> = {};
  const pos: Record<string, string[]> = {};
  const neg: Record<string, string[]> = {};
  const explicit = new Set<string>(); // features you tagged yourself: no small-sample damping
  const liked: RatedRef[] = [];
  const disliked: RatedRef[] = [];
  const likedRuntimes: number[] = [];
  const likedYears: number[] = [];
  let feedbackCount = 0;
  // Per blockable trait: titles you disliked / turned down that had it, ones you liked, and how
  // often you ticked it as the reason.
  const blockNeg: Record<string, number> = {};
  const blockPos: Record<string, number> = {};
  const blockTagged: Record<string, number> = {};

  const bump = (k: string, v: number, title: string) => {
    if (Math.abs(v) < 1e-6) return;
    sum[k] = (sum[k] ?? 0) + v;
    count[k] = (count[k] ?? 0) + 1;
    (v > 0 ? (pos[k] ??= []) : (neg[k] ??= [])).push(title);
  };

  for (const { user, features: stored, runtime } of entries) {
    // Titles saved by older versions lack newer traits; add the ones their genres give.
    const features = stored ? withGenreHints(stored) : null;
    const signal = signalFor(user);
    if (signal === null) continue;
    feedbackCount++;
    // "fantasy-scifi" (0.1.27 only) became two separate traits.
    const tags = [...new Set((user.tags ?? []).flatMap((t) => (t === 'fantasy-scifi' ? ['scifi', 'fantasy'] : [t])))].filter((t) => ASPECT_BY_KEY[t]);
    for (const b of Object.keys(BLOCKABLE)) {
      const tagged = tags.includes(b);
      const has = tagged || (features?.[blockFeature(b)] ?? 0) >= BLOCK_MIN;
      if (!has) continue;
      if (signal < 0) {
        blockNeg[b] = (blockNeg[b] ?? 0) + 1;
        if (tagged) blockTagged[b] = (blockTagged[b] ?? 0) + 1;
      } else if (signal >= 0.3) blockPos[b] = (blockPos[b] ?? 0) + 1;
    }
    const tagsAgree = tags.some((t) => {
      const sent = ASPECT_BY_KEY[t].sentiment;
      return sent === 0 || Math.sign(sent) === Math.sign(signal);
    });
    // Metadata attribution factor.
    let meta = 1;
    if (tags.length && signal < 0 && tagsAgree) meta = 0.3;
    else if (tags.length && signal > 0 && tagsAgree) meta = 0.7;

    if (features) {
      for (const [k, w] of Object.entries(features)) {
        if (featureKind(k) === 'aspect' && tags.length) continue; // your tags override keyword hints
        bump(k, signal * meta * w, user.title);
      }
    }
    for (const t of tags) {
      const def = ASPECT_BY_KEY[t];
      const v = def.sentiment === 0 ? signal : def.sentiment * Math.max(Math.abs(signal), 0.5);
      bump(`aspect:${t}`, v, user.title);
      explicit.add(`aspect:${t}`);
      // "Loved the acting" nudges the cast; "weak ending" nudges the writers.
      if (features && def.about && def.sentiment !== 0) {
        for (const kind of def.about) {
          for (const [k, w] of Object.entries(features)) {
            if (featureKind(k) === kind) bump(k, def.sentiment * 0.3 * Math.abs(signal) * w, user.title);
          }
        }
      }
    }

    const ref: RatedRef = {
      key: `${user.mediaType}:${user.id}`,
      title: user.title,
      signal,
      features: features ?? {},
      rating: user.rating ?? null,
      year: user.year ?? null,
      runtime: runtime ?? null,
    };
    if (signal >= 0.5 && features) {
      liked.push(ref);
      if (runtime && user.mediaType === 'movie') likedRuntimes.push(runtime);
      if (user.year) likedYears.push(user.year);
    } else if (signal <= -0.4 && features && !(!user.rating && user.notInterested && !user.thumb)) {
      disliked.push(ref);
    }
  }

  const ovMap = Object.fromEntries(overrides.map((o) => [o.feature, o]));
  const features: Record<string, FeatureStat> = {};
  const keys = new Set([...Object.keys(sum), ...Object.keys(ovMap)]);
  for (const k of keys) {
    const n = count[k] ?? 0;
    // Damp features seen everywhere; need >= 2 titles for full strength.
    const learned = n ? (sum[k] / Math.sqrt(n)) * (explicit.has(k) ? 1 : Math.min(1, n / 2)) : 0;
    const o = ovMap[k];
    const effective = o?.muted ? 0 : typeof o?.weight === 'number' ? o.weight : learned;
    features[k] = {
      feature: k,
      learned,
      effective,
      support: n,
      positive: Array.from(new Set(pos[k] ?? [])),
      negative: Array.from(new Set(neg[k] ?? [])),
      override: o,
    };
  }

  liked.sort((a, b) => b.signal - a.signal);
  disliked.sort((a, b) => a.signal - b.signal);

  // "Never show me": what you said directly (Taste Profile), or learned when you keep turning a kind
  // of title down: picked as the reason twice (more often than you liked one), or 3+ dislikes and
  // no likes at all. Saying you like it, or "no preference", in Taste Profile overrides learning.
  const avoid: AvoidTrait[] = [];
  for (const b of Object.keys(BLOCKABLE)) {
    const o = ovMap[blockFeature(b)];
    const neg = blockNeg[b] ?? 0;
    const posN = blockPos[b] ?? 0;
    const tagged = blockTagged[b] ?? 0;
    if (o && !o.muted && typeof o.weight === 'number') {
      if (o.weight <= -0.5) avoid.push({ trait: b, why: 'you', count: neg });
      continue;
    }
    if (o?.muted) continue;
    if ((tagged >= 2 && tagged > posN) || (neg >= 3 && posN === 0)) avoid.push({ trait: b, why: 'learned', count: neg });
  }
  const range = (xs: number[]): [number, number] | undefined => {
    if (xs.length < 3) return undefined;
    const s = [...xs].sort((a, b) => a - b);
    return [quantile(s, 0.2), quantile(s, 0.8)];
  };
  return {
    features,
    liked,
    disliked,
    feedbackCount,
    runtimeRange: range(likedRuntimes),
    yearRange: range(likedYears),
    avoid,
  };
}

/** Top features by effective weight, for display and for AI context. */
export function topFeatures(p: Profile, n = 10, sign: 1 | -1 = 1): FeatureStat[] {
  return Object.values(p.features)
    .filter((f) => Math.sign(f.effective) === sign && Math.abs(f.effective) > 0.05)
    .sort((a, b) => sign * (b.effective - a.effective))
    .slice(0, n);
}

/**
 * Blend two people's profiles for "something we'd both enjoy": each trait's weight is the
 * average of the two (a strong dislike by either pulls it down), and both people's liked and
 * disliked titles count for similarity.
 */
export function combineProfiles(a: Profile, b: Profile): Profile {
  const features: Record<string, FeatureStat> = {};
  const keys = new Set([...Object.keys(a.features), ...Object.keys(b.features)]);
  for (const k of keys) {
    const fa = a.features[k];
    const fb = b.features[k];
    const ea = fa?.effective ?? 0;
    const eb = fb?.effective ?? 0;
    // Averaging, but a dislike from either person counts in full (don't recommend what one of you hates).
    const effective = Math.min(ea, eb) < -0.3 ? Math.min(ea, eb) : (ea + eb) / 2;
    features[k] = {
      feature: k,
      learned: ((fa?.learned ?? 0) + (fb?.learned ?? 0)) / 2,
      effective,
      support: (fa?.support ?? 0) + (fb?.support ?? 0),
      positive: [...(fa?.positive ?? []), ...(fb?.positive ?? [])],
      negative: [...(fa?.negative ?? []), ...(fb?.negative ?? [])],
    };
  }
  const uniq = (xs: RatedRef[]) => [...new Map(xs.map((x) => [x.key, x])).values()];
  return {
    features,
    liked: uniq([...a.liked, ...b.liked]).sort((x, y) => y.signal - x.signal),
    disliked: uniq([...a.disliked, ...b.disliked]),
    feedbackCount: a.feedbackCount + b.feedbackCount,
    runtimeRange: a.runtimeRange ?? b.runtimeRange,
    yearRange: a.yearRange ?? b.yearRange,
    // Either person's "never show me" counts.
    avoid: [...new Map([...a.avoid, ...b.avoid].map((x) => [x.trait, x])).values()],
  };
}

/** Joint taste for several people: what you all like, and nothing any of you dislikes. */
/**
 * One profile for several people watching together.
 * - Anyone's strong dislike (below -0.3) vetoes a feature for the group.
 * - Otherwise a feature counts at the average of the people who have an opinion on it, a little
 *   weaker when fewer of them do. (Averaging in zeros for people with no opinion used to wash out
 *   whatever was distinctive about each person, leaving only bland, middle-of-the-road picks.)
 * - Each person's favourites take turns at the front of `liked`, so "titles like ones you loved"
 *   draws on everyone, not mostly on the first person.
 * - Runtime and year ranges cover everyone's.
 */
export function combineMany(profiles: Profile[]): Profile {
  if (profiles.length === 1) return profiles[0];
  const n = profiles.length;
  const features: Record<string, FeatureStat> = {};
  const keys = new Set(profiles.flatMap((p) => Object.keys(p.features)));
  for (const k of keys) {
    const fs = profiles.map((p) => p.features[k]);
    const known = fs.filter((f): f is FeatureStat => !!f && f.effective !== 0);
    const es = known.map((f) => f.effective);
    const min = es.length ? Math.min(...es) : 0;
    const avgKnown = es.length ? es.reduce((a, b) => a + b, 0) / es.length : 0;
    const coverage = known.length / n;
    features[k] = {
      feature: k,
      learned: fs.reduce((a, f) => a + (f?.learned ?? 0), 0) / n,
      effective: min < -0.3 ? min : avgKnown * (0.6 + 0.4 * coverage),
      support: fs.reduce((a, f) => a + (f?.support ?? 0), 0),
      positive: fs.flatMap((f) => f?.positive ?? []),
      negative: fs.flatMap((f) => f?.negative ?? []),
    };
  }
  // Round-robin each person's favourites (best first), then everyone else's liked titles by strength.
  const seen = new Set<string>();
  const liked: RatedRef[] = [];
  const lists = profiles.map((p) => [...p.liked].sort((x, y) => y.signal - x.signal));
  for (let i = 0; lists.some((l) => i < l.length); i++) {
    for (const l of lists) {
      const r = l[i];
      if (r && !seen.has(r.key)) {
        seen.add(r.key);
        liked.push(r);
      }
    }
  }
  const uniq = (xs: RatedRef[]) => [...new Map(xs.map((x) => [x.key, x])).values()];
  const span = (rs: ([number, number] | undefined)[]): [number, number] | undefined => {
    const got = rs.filter((r): r is [number, number] => !!r);
    return got.length ? [Math.min(...got.map((r) => r[0])), Math.max(...got.map((r) => r[1]))] : undefined;
  };
  return {
    features,
    liked,
    disliked: uniq(profiles.flatMap((p) => p.disliked)),
    feedbackCount: profiles.reduce((a, p) => a + p.feedbackCount, 0),
    runtimeRange: span(profiles.map((p) => p.runtimeRange)),
    yearRange: span(profiles.map((p) => p.yearRange)),
    avoid: [...new Map(profiles.flatMap((p) => p.avoid).map((x) => [x.trait, x])).values()],
  };
}

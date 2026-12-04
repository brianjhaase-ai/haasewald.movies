/**
 * The phone's built-in AI (Gemini Nano through Android's AICore), free and offline. It is a small
 * model, so prompts are short, answers are plain JSON, and everything it says is checked the same
 * way as before: only real titles from the candidate list, only known genres, traits and features.
 * When it isn't on the phone, or its answer can't be read, the app falls back to its own reader.
 */
import { OnDeviceAi, type PhoneAiDetails, type PhoneAiStatus } from '../../../modules/on-device-ai';
import type { ScoredTitle } from '../engine';
import { ASPECTS } from '../recommend/features';
import type { Profile } from '../recommend/profile';
import { GENRE_NAMES, type Intent } from '../search/intent';
import { limitsSummary, profileSummary, validatePicks, type AiPick, type ProfileAnalysis } from './assistant';

export type { PhoneAiDetails, PhoneAiStatus };

/** Most picks the phone's AI chooses in one go (its answers are short); local ranking fills the rest. */
export const PHONE_MAX_PICKS = 5;
const MAX_OUT = 256;

export async function phoneAiStatus(): Promise<PhoneAiStatus> {
  if (!OnDeviceAi) return 'unavailable';
  try {
    return await OnDeviceAi.status();
  } catch {
    return 'unavailable';
  }
}

/** What the phone said about its AI, for the AI Assistant card. Null when the app has no native part. */
export async function phoneAiDetails(): Promise<PhoneAiDetails | null> {
  if (!OnDeviceAi) return null;
  try {
    return await OnDeviceAi.details();
  } catch (e) {
    return { status: 'unavailable', code: -1, error: e instanceof Error ? e.message : String(e), aicore: 'unknown', device: 'unknown' };
  }
}

/** Asks Android to fetch its AI again (if it can) and returns what happened, in plain words. */
export async function phoneAiRetry(): Promise<string> {
  if (!OnDeviceAi) return 'This copy of the app has no connection to the phone’s AI.';
  try {
    const r = await OnDeviceAi.download();
    if (r === 'available') return 'The phone’s AI is ready.';
    if (r.startsWith('failed:')) return `Android said: ${r.slice(7).trim()}`;
    return `The phone’s AI is ${r}.`;
  } catch (e) {
    return `Android said: ${e instanceof Error ? e.message : String(e)}`;
  }
}

let preparing: Promise<boolean> | null = null;

/**
 * True when the phone's AI can answer now. If Android still has to download it (one time),
 * starts that and waits up to `waitMs`; the download keeps going in the background either way.
 */
export async function phoneAiReady(waitMs = 45_000): Promise<boolean> {
  const s = await phoneAiStatus();
  if (s === 'available') return true;
  if (s === 'unavailable' || !OnDeviceAi) return false;
  const native = OnDeviceAi;
  preparing ??= native
    .download()
    .then((r) => r === 'available')
    .catch(() => false)
    .finally(() => {
      preparing = null;
    });
  return Promise.race([preparing, new Promise<boolean>((r) => setTimeout(() => r(false), waitMs))]);
}

async function ask(prompt: string, temperature = 0.2): Promise<string> {
  if (!OnDeviceAi) throw new Error('The phone’s AI isn’t available.');
  return OnDeviceAi.generate(prompt, temperature, MAX_OUT);
}

/** The first {...} block in an answer (small models sometimes wrap it in ``` or add a sentence). */
export function extractJson(text: string): Record<string, unknown> | null {
  const start = text.indexOf('{');
  const end = text.lastIndexOf('}');
  if (start < 0 || end <= start) return null;
  try {
    const v = JSON.parse(text.slice(start, end + 1));
    return v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, unknown>) : null;
  } catch {
    return null;
  }
}

const strList = (v: unknown, max = 6): string[] => (Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string' && x.trim().length > 0).map((x) => x.trim()).slice(0, max) : []);
const num = (v: unknown, lo: number, hi: number): number | null => (typeof v === 'number' && Number.isFinite(v) && v >= lo && v <= hi ? Math.round(v) : null);

const TRAITS = ASPECTS.map((a) => a.key);

export function interpretPrompt(message: string, previous: Intent | null, today = new Date()): string {
  return [
    'Turn a movie or TV request into search filters. Answer with JSON only, no other text.',
    `Today is ${today.toISOString().slice(0, 10)}.`,
    'JSON keys (leave out any that the request does not mention):',
    '"mediaType": "movie" | "tv" | "both"',
    `"genres", "excludeGenres": lists from: ${GENRE_NAMES.join(', ')}`,
    '"keywords": up to 3 short themes, e.g. "heist", "small town", "based on true story"',
    `"traits", "avoidTraits": lists from: ${TRAITS.join(', ')}`,
    '"yearFrom", "yearTo": years ("after 2015" means yearFrom 2016)',
    '"runtimeMax", "runtimeMin": minutes ("under two hours" = 120)',
    '"people": actor or director names mentioned',
    '"similarTo": titles the user named',
    '"count": how many they want (default 10)',
    '"broadAppeal": true if it must suit someone else too (partner, family)',
    previous ? `Earlier request, for follow-ups like "newer ones": ${JSON.stringify(compactIntent(previous))}` : '',
    `Request: ${message}`,
    'JSON:',
  ]
    .filter(Boolean)
    .join('\n');
}

function compactIntent(i: Intent) {
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(i)) {
    if (v == null || v === false || (Array.isArray(v) && !v.length) || k === 'notes') continue;
    out[k] = v;
  }
  return out;
}

/**
 * Combine the built-in reader's result with the phone AI's answer: the AI's values win where they
 * are valid; anything unknown (made-up genres, traits) is dropped.
 */
export function mergePhoneIntent(base: Intent, raw: Record<string, unknown> | null): Intent {
  if (!raw) return base;
  const out: Intent = { ...base };
  if (raw.mediaType === 'movie' || raw.mediaType === 'tv' || raw.mediaType === 'both') out.mediaType = raw.mediaType;
  const genre = (g: string) => GENRE_NAMES.find((n) => n.toLowerCase() === g.toLowerCase()) ?? (/sci[- ]?fi/i.test(g) ? 'Science Fiction' : null);
  const genres = strList(raw.genres).map(genre).filter((g): g is string => !!g);
  if (genres.length) out.genres = genres;
  const exclude = strList(raw.excludeGenres).map(genre).filter((g): g is string => !!g);
  if (exclude.length) out.excludeGenres = exclude;
  const keywords = strList(raw.keywords, 3).filter((k) => k.length <= 40);
  if (keywords.length) out.keywords = keywords;
  // The built-in reader's traits stay too: the AI sometimes leaves out what the request said outright ("sexy").
  const traits = strList(raw.traits).filter((t) => TRAITS.includes(t));
  if (traits.length) out.traits = Array.from(new Set([...traits, ...base.traits]));
  const avoid = strList(raw.avoidTraits).filter((t) => TRAITS.includes(t));
  if (avoid.length) out.avoidTraits = Array.from(new Set([...avoid, ...base.avoidTraits]));
  const yearFrom = num(raw.yearFrom, 1900, 2100);
  if (yearFrom != null) out.yearFrom = yearFrom;
  const yearTo = num(raw.yearTo, 1900, 2100);
  if (yearTo != null) out.yearTo = yearTo;
  const rMax = num(raw.runtimeMax, 20, 400);
  if (rMax != null) out.runtimeMax = rMax;
  const rMin = num(raw.runtimeMin, 1, 400);
  if (rMin != null) out.runtimeMin = rMin;
  const people = strList(raw.people, 4).filter((p) => p.length <= 60);
  if (people.length) out.people = people;
  const similar = strList(raw.similarTo, 3).filter((t) => t.length <= 80);
  if (similar.length) out.similarTo = similar;
  const count = num(raw.count, 1, 25);
  if (count != null) out.count = count;
  if (raw.broadAppeal === true) out.broadAppeal = true;
  return out;
}

export async function phoneInterpret(message: string, base: Intent, previous: Intent | null): Promise<Intent> {
  const out = mergePhoneIntent(base, extractJson(await ask(interpretPrompt(message, previous), 0.1)));
  if (out.genres.length > 1 && /\b(or|either)\b/i.test(message)) out.genreMode = 'any';
  return out;
}

/** Google's on-device safety filter refused the prompt ("doesn't pass certain policy check"). */
export function isPolicyRefusal(e: unknown): boolean {
  return /policy|ErrorCode 4\b/i.test(String((e as Error)?.message ?? e));
}

function shortLine(t: ScoredTitle, id: string, plain = false): string {
  const d = t.detail;
  return [
    `${id}: ${d.title} (${d.year ?? '?'}${d.mediaType === 'tv' ? ', TV' : ''})`,
    d.genres.map((g) => g.name).slice(0, 3).join('/'),
    d.runtime ? `${d.runtime} min` : '',
    d.certification ? `rated ${d.certification}` : '',
    t.ratings?.imdbRating ? `IMDb ${t.ratings.imdbRating}` : d.tmdbRating ? `rated ${d.tmdbRating.toFixed(1)}` : '',
    `match ${Math.round(t.breakdown.score)}`,
    d.overview && !plain ? d.overview.slice(0, 140) : '',
  ]
    .filter(Boolean)
    .join(' | ');
}

export function selectPrompt(message: string, pool: ScoredTitle[], ids: string[], want: number, profile: Profile, plain = false): string {
  return [
    `Pick the ${want} best titles for this request, ONLY from the list below, by id. Answer with JSON only:`,
    '{"intro": "one short sentence", "picks": [{"id": "c1", "reason": "one short sentence, max 20 words"}]}',
    'Use only facts in the list. Prefer a higher match unless the request points elsewhere.',
    `What they like: ${profileSummary(profile).split('\n').slice(0, 3).join(' ').slice(0, 500)}`,
    plain ? '' : limitsSummary(profile),
    plain ? 'Request: the best movie night picks from this list for them.' : `Request: ${message}`,
    'List:',
    ...pool.map((t, i) => shortLine(t, ids[i], plain)),
    'JSON:',
  ]
    .filter(Boolean)
    .join('\n');
}

export async function phoneSelect(message: string, intent: Intent, candidates: ScoredTitle[], profile: Profile): Promise<{ intro: string; picks: AiPick[]; dropped: number }> {
  const pool = candidates.slice(0, 12);
  const ids = pool.map((_, i) => `c${i + 1}`);
  const byId = new Map(ids.map((id, i) => [id, pool[i]]));
  const want = Math.min(intent.count, PHONE_MAX_PICKS);
  let text: string;
  try {
    text = await ask(selectPrompt(message, pool, ids, want, profile), 0.3);
  } catch (e) {
    // Google's safety filter can refuse a request's wording or the plot summaries; ask again with
    // only titles, genres and numbers (the search has already applied the request's filters).
    if (!isPolicyRefusal(e)) throw e;
    try {
      text = await ask(selectPrompt(message, pool, ids, want, profile, true), 0.3);
    } catch (e2) {
      if (isPolicyRefusal(e2)) throw new Error('Google’s content filter on your phone declined to rank these, so the app ranked them itself');
      throw e2;
    }
  }
  const raw = extractJson(text);
  if (!raw || !Array.isArray(raw.picks)) throw new Error('the phone’s AI gave an answer the app couldn’t read');
  const picks = (raw.picks as unknown[])
    .filter((p): p is { id: string; reason?: unknown } => !!p && typeof (p as { id?: unknown }).id === 'string')
    .map((p) => ({ id: p.id, reason: typeof p.reason === 'string' ? p.reason : '' }));
  return validatePicks({ intro: typeof raw.intro === 'string' ? raw.intro : '', picks }, byId, want);
}

export async function phoneAnalyzeProfile(p: Profile, feedbackNotes: string[]): Promise<ProfileAnalysis> {
  const feats = Object.values(p.features)
    .filter((f) => Math.abs(f.effective) > 0.05 || f.support > 1)
    .sort((a, b) => Math.abs(b.effective) - Math.abs(a.effective))
    .slice(0, 25);
  const summary = (
    await ask(
      [
        'In 3 short, plain sentences, describe what this person likes and dislikes in movies and TV, using only the data below.',
        profileSummary(p),
        feedbackNotes.length ? `Their own notes: ${feedbackNotes.slice(0, 8).join(' / ').slice(0, 600)}` : '',
      ]
        .filter(Boolean)
        .join('\n'),
      0.3,
    )
  ).trim();
  let suggestions: ProfileAnalysis['suggestions'] = [];
  try {
    const raw = extractJson(
      await ask(
        [
          'Some learned weights may over-generalize. Suggest at most 3 changes. Answer with JSON only:',
          '{"suggestions": [{"feature": "exact key from the list", "direction": "boost" | "reduce" | "mute", "reason": "max 15 words"}]}',
          'Features (key | weight):',
          ...feats.map((f) => `${f.feature} | ${f.effective.toFixed(2)}`),
          'JSON:',
        ].join('\n'),
        0.2,
      ),
    );
    const valid = new Set(Object.keys(p.features));
    suggestions = (Array.isArray(raw?.suggestions) ? (raw.suggestions as unknown[]) : [])
      .filter((s): s is { feature: string; direction: string; reason?: unknown } => !!s && typeof (s as { feature?: unknown }).feature === 'string')
      .filter((s) => valid.has(s.feature) && (s.direction === 'boost' || s.direction === 'reduce' || s.direction === 'mute'))
      .map((s) => ({ feature: s.feature, direction: s.direction as 'boost' | 'reduce' | 'mute', reason: typeof s.reason === 'string' ? s.reason : '' }))
      .slice(0, 3);
  } catch {
    // The summary alone is still useful.
  }
  if (!summary) throw new Error('the phone’s AI gave an empty answer');
  return { summary, suggestions };
}

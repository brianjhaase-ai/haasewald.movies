import Anthropic from '@anthropic-ai/sdk';
import { betaZodOutputFormat } from '@anthropic-ai/sdk/helpers/beta/zod';
import { z } from 'zod';
import { CLASS_SHORT } from '../availability';
import type { ScoredTitle } from '../engine';
import { ASPECTS, blockLabel, featureLabel } from '../recommend/features';
import { topFeatures, type Profile } from '../recommend/profile';
import { GENRE_NAMES, type Intent } from '../search/intent';

/**
 * Claude is used for two narrow, grounded steps:
 *  1. interpret: free text -> structured Intent (no titles or data invented; just criteria)
 *  2. select: choose & explain from a list of REAL candidates the app already fetched.
 * Any id Claude returns that is not in the candidate list is discarded.
 */

const IntentSchema = z.object({
  mediaType: z.enum(['movie', 'tv', 'both']),
  genres: z.array(z.string()),
  excludeGenres: z.array(z.string()),
  keywords: z.array(z.string()),
  traits: z.array(z.string()),
  avoidTraits: z.array(z.string()),
  yearFrom: z.number().nullable(),
  yearTo: z.number().nullable(),
  runtimeMax: z.number().nullable(),
  runtimeMin: z.number().nullable(),
  minImdb: z.number().nullable(),
  minRating: z.number().nullable(),
  people: z.array(z.string()),
  similarTo: z.array(z.string()),
  similarToTopRated: z.number().nullable(),
  language: z.string().nullable(),
  includeWatched: z.boolean(),
  broadAppeal: z.boolean(),
  count: z.number(),
  notes: z.array(z.string()),
});

const SelectionSchema = z.object({
  intro: z.string(),
  picks: z.array(z.object({ id: z.string(), reason: z.string() })),
});

export interface AiPick {
  title: ScoredTitle;
  reason: string;
}

export class AiError extends Error {
  constructor(message: string, public readonly kind: 'auth' | 'quota' | 'network' | 'refusal' | 'other') {
    super(message);
  }
}

function makeClient(apiKey: string) {
  return new Anthropic({
    apiKey,
    baseURL: 'https://api.anthropic.com',
    // The key belongs to the phone's owner and is sent only to api.anthropic.com.
    dangerouslyAllowBrowser: true,
    maxRetries: 2,
    timeout: 60_000,
  });
}

function fallbackParams(model: string) {
  // Server-side refusal fallback is available on Opus/Sonnet 5.5, not on Haiku.
  if (model.startsWith('claude-haiku')) return {};
  return { betas: ['server-side-fallback-2026-07-01'], fallbacks: 'default' as const };
}

function mapError(e: unknown): AiError {
  if (e instanceof AiError) return e;
  if (e instanceof Anthropic.AuthenticationError || e instanceof Anthropic.PermissionDeniedError) {
    return new AiError('Your Anthropic API key was rejected. Check it in Settings → API Keys.', 'auth');
  }
  if (e instanceof Anthropic.RateLimitError) return new AiError('Anthropic rate limit reached. Try again shortly.', 'quota');
  if (e instanceof Anthropic.BadRequestError) {
    const msg = String((e as Error).message);
    if (/credit|billing|balance/i.test(msg)) return new AiError('Your Anthropic account is out of credits.', 'quota');
    return new AiError(`The AI request was rejected: ${msg}`, 'other');
  }
  if (e instanceof Anthropic.APIConnectionError) return new AiError('Could not reach Anthropic (offline?).', 'network');
  if (e instanceof Anthropic.APIError) return new AiError(`AI service error: ${(e as Error).message}`, 'other');
  return new AiError((e as Error)?.message ?? 'Unknown AI error', 'other');
}

/** What the user never wants and which content ratings they lean to, in one line for the AI. */
export function limitsSummary(p: Profile): string {
  const never = p.avoid.map((a) => blockLabel(a.trait));
  const rated = Object.values(p.features)
    .filter((f) => f.feature.startsWith('rated:') && Math.abs(f.effective) > 0.05)
    .sort((a, b) => b.effective - a.effective);
  const likes = rated.filter((f) => f.effective > 0).map((f) => featureLabel(f.feature));
  const dislikes = rated.filter((f) => f.effective < 0).map((f) => featureLabel(f.feature));
  return [
    never.length ? `Never show them: ${never.join(', ')}.` : '',
    likes.length ? `Content ratings they lean to: ${likes.join(', ')}.` : '',
    dislikes.length ? `Content ratings they avoid: ${dislikes.join(', ')}.` : '',
  ]
    .filter(Boolean)
    .join(' ');
}

export function profileSummary(p: Profile): string {
  const likes = topFeatures(p, 12, 1).map((f) => featureLabel(f.feature));
  const dislikes = topFeatures(p, 8, -1).map((f) => featureLabel(f.feature));
  const liked = p.liked.slice(0, 10).map((r) => `${r.title}${r.rating ? ` (${r.rating}/10)` : ''}`);
  const disliked = p.disliked.slice(0, 5).map((r) => `${r.title}${r.rating ? ` (${r.rating}/10)` : ''}`);
  return [
    `Titles the user liked: ${liked.join('; ') || 'none yet'}`,
    `Titles the user disliked: ${disliked.join('; ') || 'none yet'}`,
    `Learned likes: ${likes.join(', ') || 'none yet'}`,
    `Learned dislikes: ${dislikes.join(', ') || 'none yet'}`,
    limitsSummary(p),
  ]
    .filter(Boolean)
    .join('\n');
}

const INTERPRET_SYSTEM = `You convert a movie/TV request into search criteria for a personal recommendation app.
The app searches TMDB itself; you never name or invent titles except when the user explicitly names a title they want "similar to".
Field rules:
- genres / excludeGenres: only from this list: ${GENRE_NAMES.join(', ')}.
- keywords: up to 3 short TMDB-style theme keywords that capture the subject (e.g. "neo-noir", "heist", "small town", "based on true story"). Leave empty if genres suffice.
- traits / avoidTraits: only these keys (meaning in brackets): ${ASPECTS.map((a) => `${a.key} (${a.label})`).join(', ')}.
  Map mood and content words onto them and onto keywords together: "gritty" → dark-tone plus keyword "gritty"; "gore", "bloody", "brutal" → violent plus keyword "gore"; "scary" → the Horror genre. "a lot of" or "very" means the trait matters most; "not too", "less" or "no" means avoidTraits.
- yearFrom/yearTo: "after 2015" means yearFrom 2016. Use null when unspecified.
- runtimeMax/runtimeMin in minutes. "under two hours" = 120.
- minImdb only if the user mentions IMDb; minRating for generic "highly rated" (use 7).
- similarTo: titles the user named. similarToTopRated: N if they ask for things like their top N rated.
- includeWatched only if they ask for rewatches or already-seen titles.
- broadAppeal true when the pick must suit someone else too (partner, family). The app knows each household member's taste and what they have seen.
- count: how many results they want (default 10, "a movie" = 5).
- notes: brief plain-language caveats ONLY for parts of the request these fields cannot express (e.g. an age rating). The app itself already handles household members, their taste, and leaving out titles anyone has seen or rated: never write notes about watch histories, watchlists, profiles or what the app can or cannot read, and never mention field names.
- language: ISO 639-1 original language if requested, else null.
Use the previous interpreted request (if given) when the new message is a refinement like "newer ones" or "no, less violent".`;

export async function interpret(
  apiKey: string,
  model: string,
  message: string,
  profile: Profile,
  previous: Intent | null,
  today = new Date(),
): Promise<Intent> {
  const client = makeClient(apiKey);
  const userContent = [
    `Today is ${today.toISOString().slice(0, 10)}.`,
    `User taste profile (for context only):\n${profileSummary(profile)}`,
    previous ? `Previous interpreted request: ${JSON.stringify(previous)}` : '',
    `Request: ${message}`,
  ]
    .filter(Boolean)
    .join('\n\n');
  try {
    const res = await client.beta.messages.parse({
      model,
      max_tokens: 4000,
      system: INTERPRET_SYSTEM,
      messages: [{ role: 'user', content: userContent }],
      output_config: { format: betaZodOutputFormat(IntentSchema), effort: 'low' },
      ...fallbackParams(model),
    });
    if (res.stop_reason === 'refusal') throw new AiError('The AI declined this request.', 'refusal');
    const out = res.parsed_output;
    if (!out) throw new AiError('The AI returned an unreadable answer.', 'other');
    const validTraits = new Set(ASPECTS.map((a) => a.key));
    return {
      ...out,
      genres: out.genres.filter((g) => GENRE_NAMES.includes(g)),
      excludeGenres: out.excludeGenres.filter((g) => GENRE_NAMES.includes(g)),
      traits: out.traits.filter((t) => validTraits.has(t)),
      avoidTraits: out.avoidTraits.filter((t) => validTraits.has(t)),
      count: Math.max(1, Math.min(25, Math.round(out.count || 10))),
    };
  } catch (e) {
    throw mapError(e);
  }
}

const SELECT_SYSTEM = `You pick titles for a user from a candidate list produced by a recommendation app.
Strict rules:
- Choose ONLY from the candidates given, referring to them by their id (e.g. "c3"). Never mention any title that is not in the list.
- Use only the facts provided (genres, year, runtime, ratings with their stated source, themes, overview, availability label, local score reasons). Do not add facts about cast, awards, endings, or streaming that are not in the data.
- If a request asks for something the data can't confirm (e.g. "satisfying ending"), say what you inferred it from (overview/themes) and keep it tentative.
- Prefer candidates with higher local "score" unless the request clearly points elsewhere.
- Each reason: one or two sentences, specific to the user's request and taste profile.
- intro: one short sentence summarizing what you looked for. If few candidates fit well, say so honestly.`;

function candidateLine(t: ScoredTitle, id: string): string {
  const d = t.detail;
  const parts = [
    `${id}: ${d.title} (${d.year ?? '?'}, ${d.mediaType === 'tv' ? 'TV' : 'movie'})`,
    `genres: ${d.genres.map((g) => g.name).join('/')}`,
    d.runtime ? `runtime: ${d.runtime}m` : '',
    d.certification ? `rated ${d.certification}` : '',
    t.ratings?.imdbRating ? `IMDb ${t.ratings.imdbRating}` : '',
    d.tmdbRating ? `TMDB ${d.tmdbRating.toFixed(1)} (${d.tmdbVotes} votes)` : '',
    d.directors.length ? `director: ${d.directors.map((p) => p.name).join(', ')}` : '',
    d.cast.length ? `cast: ${d.cast.slice(0, 3).map((p) => p.name).join(', ')}` : '',
    d.keywords.length ? `themes: ${d.keywords.slice(0, 8).map((k) => k.name).join(', ')}` : '',
    `availability: ${CLASS_SHORT[t.availability.best]}${t.availability.includedProviders.length ? ` (${t.availability.includedProviders.join(', ')})` : ''}`,
    `score: ${t.breakdown.score}`,
    t.explanation.length ? `score reasons: ${t.explanation.slice(0, 2).join(' ')}` : '',
    d.overview ? `overview: ${d.overview.slice(0, 280)}` : '',
  ];
  return parts.filter(Boolean).join(' | ');
}

export async function selectAndExplain(
  apiKey: string,
  model: string,
  message: string,
  intent: Intent,
  candidates: ScoredTitle[],
  profile: Profile,
): Promise<{ intro: string; picks: AiPick[]; dropped: number }> {
  const pool = candidates.slice(0, 25);
  const ids = pool.map((_, i) => `c${i + 1}`);
  const byId = new Map(ids.map((id, i) => [id, pool[i]]));
  const client = makeClient(apiKey);
  const content = [
    `User request: ${message}`,
    `Wanted count: ${intent.count}`,
    `User taste profile:\n${profileSummary(profile)}`,
    `Candidates:\n${pool.map((t, i) => candidateLine(t, ids[i])).join('\n')}`,
  ].join('\n\n');
  try {
    const res = await client.beta.messages.parse({
      model,
      max_tokens: 8000,
      system: SELECT_SYSTEM,
      messages: [{ role: 'user', content }],
      output_config: { format: betaZodOutputFormat(SelectionSchema), effort: 'medium' },
      ...fallbackParams(model),
    });
    if (res.stop_reason === 'refusal') throw new AiError('The AI declined this request.', 'refusal');
    const out = res.parsed_output;
    if (!out) throw new AiError('The AI returned an unreadable answer.', 'other');
    return validatePicks(out, byId, intent.count);
  } catch (e) {
    throw mapError(e);
  }
}

/** Keep only picks whose id exists in the candidate list (drops anything hallucinated). */
export function validatePicks(
  out: { intro: string; picks: { id: string; reason: string }[] },
  byId: Map<string, ScoredTitle>,
  count: number,
): { intro: string; picks: AiPick[]; dropped: number } {
  const seen = new Set<string>();
  const picks: AiPick[] = [];
  let dropped = 0;
  for (const p of out.picks) {
    const t = byId.get(p.id.trim());
    if (!t || seen.has(p.id)) {
      dropped++;
      continue;
    }
    seen.add(p.id);
    picks.push({ title: t, reason: p.reason });
    if (picks.length >= count) break;
  }
  return { intro: out.intro, picks, dropped };
}

export async function testAnthropicKey(apiKey: string, model: string): Promise<void> {
  const client = makeClient(apiKey);
  try {
    await client.messages.create({ model, max_tokens: 16, messages: [{ role: 'user', content: 'Reply with OK.' }] });
  } catch (e) {
    throw mapError(e);
  }
}

const AnalysisSchema = z.object({
  summary: z.string(),
  suggestions: z.array(z.object({ feature: z.string(), direction: z.enum(['boost', 'reduce', 'mute']), reason: z.string() })),
});

export interface ProfileAnalysis {
  summary: string;
  suggestions: { feature: string; direction: 'boost' | 'reduce' | 'mute'; reason: string }[];
}

/**
 * Optional AI read of the profile. Suggestions may only reference features that already
 * exist in the profile; the user applies each one manually.
 */
export async function analyzeProfile(apiKey: string, model: string, p: Profile, feedbackNotes: string[]): Promise<ProfileAnalysis> {
  const feats = Object.values(p.features)
    .filter((f) => Math.abs(f.effective) > 0.05 || f.support > 1)
    .sort((a, b) => Math.abs(b.effective) - Math.abs(a.effective))
    .slice(0, 60);
  const content = [
    profileSummary(p),
    `Features (key | weight | supporting titles):\n${feats.map((f) => `${f.feature} | ${f.effective.toFixed(2)} | +${f.positive.slice(0, 3).join(', ')} -${f.negative.slice(0, 3).join(', ')}`).join('\n')}`,
    feedbackNotes.length ? `User's written feedback:\n${feedbackNotes.slice(0, 20).join('\n')}` : '',
  ]
    .filter(Boolean)
    .join('\n\n');
  const client = makeClient(apiKey);
  try {
    const res = await client.beta.messages.parse({
      model,
      max_tokens: 6000,
      system:
        'You review a movie taste profile learned from ratings. Write a short, plain summary (3-5 sentences) of what the user seems to like and dislike, grounded only in the data given. Then suggest at most 6 adjustments where the learned weights look like over-generalizations or contradict the written feedback. Each suggestion must use an exact feature key from the list.',
      messages: [{ role: 'user', content }],
      output_config: { format: betaZodOutputFormat(AnalysisSchema), effort: 'medium' },
      ...fallbackParams(model),
    });
    if (res.stop_reason === 'refusal') throw new AiError('The AI declined this request.', 'refusal');
    const out = res.parsed_output;
    if (!out) throw new AiError('The AI returned an unreadable answer.', 'other');
    const valid = new Set(Object.keys(p.features));
    return { summary: out.summary, suggestions: out.suggestions.filter((s) => valid.has(s.feature)).slice(0, 6) };
  } catch (e) {
    throw mapError(e);
  }
}

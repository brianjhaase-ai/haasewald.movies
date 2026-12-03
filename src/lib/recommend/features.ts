import type { TitleDetail } from '../types';

/** Sparse feature vector: feature key -> weight within this title (0..1). */
export type FeatureVec = Record<string, number>;

export interface AspectDef {
  key: string; // feature key suffix
  label: string;
  /** +1 inherently positive, -1 inherently negative, 0 descriptive (sign comes from your feeling). */
  sentiment: -1 | 0 | 1;
  /** Which metadata features this aspect is "about" (gets a nudge in the tag's direction). */
  about?: ('cast' | 'director' | 'writer')[];
}

export const ASPECTS: AspectDef[] = [
  { key: 'great-acting', label: 'Great acting', sentiment: 1, about: ['cast'] },
  { key: 'great-story', label: 'Great story', sentiment: 1, about: ['writer'] },
  { key: 'satisfying-ending', label: 'Satisfying ending', sentiment: 1, about: ['writer'] },
  { key: 'great-direction', label: 'Great direction / visuals', sentiment: 1, about: ['director'] },
  { key: 'original', label: 'Original', sentiment: 1 },
  { key: 'bad-acting', label: 'Weak acting', sentiment: -1, about: ['cast'] },
  { key: 'weak-ending', label: 'Weak ending', sentiment: -1, about: ['writer'] },
  { key: 'predictable', label: 'Predictable', sentiment: -1, about: ['writer'] },
  { key: 'confusing', label: 'Confusing', sentiment: -1 },
  { key: 'cheesy', label: 'Cheesy', sentiment: -1 },
  { key: 'too-long', label: 'Too long', sentiment: -1 },
  { key: 'slow-pacing', label: 'Slow pacing', sentiment: 0 },
  { key: 'fast-paced', label: 'Fast-paced', sentiment: 0 },
  { key: 'dark-tone', label: 'Dark / gritty tone', sentiment: 0 },
  { key: 'violent', label: 'Violent', sentiment: 0 },
  { key: 'romantic', label: 'Romance-heavy', sentiment: 0 },
  { key: 'romanticized', label: 'Romanticized / glossy', sentiment: 0 },
  { key: 'realistic', label: 'Realistic / grounded', sentiment: 0 },
  { key: 'funny', label: 'Funny', sentiment: 0 },
  { key: 'tense', label: 'Tense / suspenseful', sentiment: 0 },
  { key: 'twisty', label: 'Twists', sentiment: 0 },
  { key: 'feel-good', label: 'Feel-good', sentiment: 0 },
];

export const ASPECT_BY_KEY = Object.fromEntries(ASPECTS.map((a) => [a.key, a]));

/** TMDB keyword names (lowercase substrings) that hint at an aspect on unseen titles. */
const KEYWORD_ASPECT_HINTS: [RegExp, string][] = [
  [/slow burn|slow-burn|meditative|contemplative/, 'slow-pacing'],
  [/fast-paced|action packed|high octane|chase/, 'fast-paced'],
  [/neo-noir|gritty|bleak|nihilism|dark/, 'dark-tone'],
  [/violence|gore|brutal|massacre|shootout/, 'violent'],
  [/romance|love affair|romantic|falling in love/, 'romantic'],
  [/based on true story|based on a true story|true crime|historical|biography|docudrama/, 'realistic'],
  [/suspense|tension|thriller|cat and mouse|manhunt/, 'tense'],
  [/plot twist|twist ending|unreliable narrator/, 'twisty'],
  [/feel good|heartwarming|uplifting/, 'feel-good'],
];

const GENRE_ASPECT_HINTS: Record<string, string> = {
  Comedy: 'funny',
  Romance: 'romantic',
  Thriller: 'tense',
};

export function runtimeBucket(min?: number | null): string | null {
  if (!min) return null;
  if (min < 95) return 'short';
  if (min <= 130) return 'standard';
  return 'long';
}

export const FEATURE_KIND_LABEL: Record<string, string> = {
  genre: 'Genre',
  kw: 'Theme',
  cast: 'Actor',
  director: 'Director',
  writer: 'Writer',
  creator: 'Creator',
  decade: 'Era',
  lang: 'Language',
  country: 'Country',
  runtime: 'Runtime',
  type: 'Type',
  aspect: 'Trait',
};

export function featureKind(key: string): string {
  return key.split(':')[0];
}

export function featureLabel(key: string): string {
  const [kind, ...rest] = key.split(':');
  const v = rest.join(':');
  if (kind === 'aspect') return ASPECT_BY_KEY[v]?.label ?? v;
  if (kind === 'runtime') return v === 'short' ? 'Short (< 95 min)' : v === 'long' ? 'Long (> 130 min)' : 'Standard length';
  if (kind === 'type') return v === 'tv' ? 'TV series' : 'Movies';
  if (kind === 'lang') return languageName(v);
  return v;
}

const LANGS: Record<string, string> = {
  en: 'English', es: 'Spanish', fr: 'French', de: 'German', it: 'Italian', ja: 'Japanese', ko: 'Korean',
  zh: 'Chinese', hi: 'Hindi', sv: 'Swedish', da: 'Danish', no: 'Norwegian', pt: 'Portuguese', ru: 'Russian',
};
export function languageName(code: string): string {
  return LANGS[code] ?? code.toUpperCase();
}

/** Turn a title into named features (all derived from real metadata). */
export function extractFeatures(t: TitleDetail): FeatureVec {
  const f: FeatureVec = {};
  const add = (k: string, w: number) => {
    f[k] = Math.max(f[k] ?? 0, w);
  };
  for (const g of t.genres) {
    add(`genre:${g.name}`, 1);
    const hint = GENRE_ASPECT_HINTS[g.name];
    if (hint) add(`aspect:${hint}`, 0.5);
  }
  for (const k of t.keywords.slice(0, 15)) {
    const name = k.name.toLowerCase();
    add(`kw:${name}`, 0.6);
    for (const [re, aspect] of KEYWORD_ASPECT_HINTS) if (re.test(name)) add(`aspect:${aspect}`, 0.6);
  }
  for (const d of t.directors.slice(0, 2)) add(`director:${d.name}`, 0.9);
  for (const c of t.creators.slice(0, 2)) add(`creator:${c.name}`, 0.8);
  for (const w of t.writers.slice(0, 3)) add(`writer:${w.name}`, 0.6);
  t.cast.slice(0, 6).forEach((c, i) => add(`cast:${c.name}`, i < 2 ? 0.6 : 0.4));
  if (t.year) add(`decade:${Math.floor(t.year / 10) * 10}s`, 0.4);
  if (t.originalLanguage) add(`lang:${t.originalLanguage}`, 0.3);
  for (const c of t.originCountries.slice(0, 2)) add(`country:${c}`, 0.2);
  const rb = runtimeBucket(t.runtime);
  if (rb && t.mediaType === 'movie') add(`runtime:${rb}`, 0.3);
  add(`type:${t.mediaType}`, 0.2);
  return f;
}

/** Weighted Jaccard similarity between two feature vectors, ignoring weak structural features. */
const IGNORED_FOR_SIMILARITY = new Set(['type', 'lang', 'country', 'runtime']);
export function similarity(a: FeatureVec, b: FeatureVec): { sim: number; shared: string[] } {
  let num = 0;
  let den = 0;
  const shared: { k: string; w: number }[] = [];
  const keys = new Set([...Object.keys(a), ...Object.keys(b)]);
  for (const k of keys) {
    if (IGNORED_FOR_SIMILARITY.has(featureKind(k))) continue;
    const x = a[k] ?? 0;
    const y = b[k] ?? 0;
    num += Math.min(x, y);
    den += Math.max(x, y);
    if (x > 0 && y > 0 && featureKind(k) !== 'decade') shared.push({ k, w: Math.min(x, y) });
  }
  shared.sort((p, q) => q.w - p.w);
  return { sim: den > 0 ? num / den : 0, shared: shared.map((s) => s.k) };
}

/**
 * Suggest aspect tags from free-text feedback (simple phrase matching; the user confirms
 * each suggestion, so nothing is inferred silently).
 */
export function suggestTags(text: string): string[] {
  const t = ` ${text.toLowerCase()} `;
  const out = new Set<string>();
  const neg = /(bad|weak|poor|terrible|awful|disappoint|fell flat|hated|didn'?t like|boring|meh|rushed|unsatisf|stupid|dumb)/;
  // Judge sentiment per clause, so "loved the acting but the ending fell flat" splits cleanly.
  const clauses = t.split(/[.!?;,]|\bbut\b|\bhowever\b|\balthough\b|\bthough\b|\bwhile\b/);
  const near = (word: RegExp, cond: RegExp) => {
    const w = new RegExp(`(?:${word.source})`);
    return clauses.some((c) => w.test(c) && cond.test(c.replace(w, ' ')));
  };
  if (/\bslow|\bdragg|\bplodding|\bboring/.test(t)) out.add('slow-pacing');
  if (/\btoo long|\boverlong|\bcould have been shorter/.test(t)) out.add('too-long');
  if (/\bending\b|\bfinale\b|\bconclusion\b/.test(t)) out.add(near(/ending|finale|conclusion/, neg) ? 'weak-ending' : 'satisfying-ending');
  if (/\bacting\b|\bperformance|\bcast\b|\bacted\b/.test(t)) out.add(near(/acting|performances?|cast|acted/, neg) ? 'bad-acting' : 'great-acting');
  if (/\bstory\b|\bplot\b|\bscript\b|\bwriting\b/.test(t) && !near(/story|plot|script|writing/, neg)) out.add('great-story');
  if (/\bpredictable|\bsaw it coming|\bclich/.test(t)) out.add('predictable');
  if (/\bconfus|\bhard to follow|\bmade no sense/.test(t)) out.add('confusing');
  if (/\bcheesy|\bcorny/.test(t)) out.add('cheesy');
  if (/\bviolen|\bgory|\bgore\b|\bbrutal/.test(t)) out.add('violent');
  if (/\bromantici[sz]ed|\bglamori[sz]ed|\bsanitized|\bhollywood version/.test(t)) out.add('romanticized');
  if (/\brealistic|\bgrounded|\bauthentic|\bbelievable/.test(t)) out.add('realistic');
  if (/\bdark\b|\bgritty|\bbleak/.test(t)) out.add('dark-tone');
  if (/\bfunny|\bhilarious|\blaugh/.test(t)) out.add('funny');
  if (/\btense\b|\bsuspense|\bgripping|\bedge of my seat/.test(t)) out.add('tense');
  if (/\btwist/.test(t)) out.add('twisty');
  if (/\boriginal\b|\bfresh\b|\bunique\b/.test(t)) out.add('original');
  if (/\bbeautiful|\bcinematograph|\bvisual|\bdirect(ion|ed)\b/.test(t) && !near(/beautiful|cinematograph\w*|visuals?|direct(?:ion|ed)/, neg)) out.add('great-direction');
  return [...out];
}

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
  // What you liked (always a plus).
  { key: 'great-acting', label: 'Great acting', sentiment: 1, about: ['cast'] },
  { key: 'great-characters', label: 'Great characters', sentiment: 1, about: ['writer'] },
  { key: 'great-chemistry', label: 'Great chemistry', sentiment: 1, about: ['cast'] },
  { key: 'great-story', label: 'Great story', sentiment: 1, about: ['writer'] },
  { key: 'great-dialogue', label: 'Sharp dialogue', sentiment: 1, about: ['writer'] },
  { key: 'satisfying-ending', label: 'Satisfying ending', sentiment: 1, about: ['writer'] },
  { key: 'thought-provoking', label: 'Thought-provoking', sentiment: 1, about: ['writer'] },
  { key: 'moving', label: 'Moving / emotional', sentiment: 1 },
  { key: 'well-paced', label: 'Well paced', sentiment: 1, about: ['director'] },
  { key: 'great-direction', label: 'Great direction / visuals', sentiment: 1, about: ['director'] },
  { key: 'great-action', label: 'Great action / effects', sentiment: 1, about: ['director'] },
  { key: 'great-music', label: 'Great music', sentiment: 1 },
  { key: 'original', label: 'Original', sentiment: 1 },
  { key: 'rewatchable', label: 'Would watch again', sentiment: 1 },
  // What you didn't like (always a minus).
  { key: 'bad-acting', label: 'Weak acting', sentiment: -1, about: ['cast'] },
  { key: 'not-the-cast', label: 'Don’t like the actors', sentiment: -1, about: ['cast'] },
  { key: 'flat-characters', label: 'Unlikeable / flat characters', sentiment: -1, about: ['writer'] },
  { key: 'annoying-character', label: 'Annoying character', sentiment: -1, about: ['writer'] },
  { key: 'weak-story', label: 'Weak story / plot holes', sentiment: -1, about: ['writer'] },
  { key: 'bad-dialogue', label: 'Clunky dialogue', sentiment: -1, about: ['writer'] },
  { key: 'weak-ending', label: 'Weak ending', sentiment: -1, about: ['writer'] },
  { key: 'pointless', label: 'Went nowhere', sentiment: -1, about: ['writer'] },
  { key: 'predictable', label: 'Predictable', sentiment: -1, about: ['writer'] },
  { key: 'rushed', label: 'Rushed', sentiment: -1, about: ['writer'] },
  { key: 'boring', label: 'Boring', sentiment: -1 },
  { key: 'confusing', label: 'Confusing', sentiment: -1 },
  { key: 'cheesy', label: 'Cheesy', sentiment: -1 },
  { key: 'bad-effects', label: 'Cheap effects / bad CGI', sentiment: -1, about: ['director'] },
  { key: 'preachy', label: 'Preachy', sentiment: -1 },
  { key: 'pretentious', label: 'Pretentious', sentiment: -1 },
  { key: 'overhyped', label: 'Overhyped', sentiment: -1 },
  { key: 'too-long', label: 'Too long', sentiment: -1 },
  // Descriptions: a plus if you liked the title, a minus if you didn't.
  { key: 'slow-pacing', label: 'Slow pacing', sentiment: 0 },
  { key: 'fast-paced', label: 'Fast-paced', sentiment: 0 },
  { key: 'dark-tone', label: 'Dark / gritty tone', sentiment: 0 },
  { key: 'sad', label: 'Sad / depressing', sentiment: 0 },
  { key: 'violent', label: 'Violent', sentiment: 0 },
  { key: 'gross', label: 'Gross / disturbing', sentiment: 0 },
  { key: 'scary', label: 'Scary / horror', sentiment: 0 },
  { key: 'sexual', label: 'Sex / nudity', sentiment: 0 },
  { key: 'swearing', label: 'Lots of swearing', sentiment: 0 },
  { key: 'romantic', label: 'Romance-heavy', sentiment: 0 },
  { key: 'romanticized', label: 'Romanticized / glossy', sentiment: 0 },
  { key: 'realistic', label: 'Realistic / grounded', sentiment: 0 },
  { key: 'funny', label: 'Funny', sentiment: 0 },
  { key: 'quirky', label: 'Quirky / offbeat', sentiment: 0 },
  { key: 'tense', label: 'Tense / suspenseful', sentiment: 0 },
  { key: 'twisty', label: 'Twists', sentiment: 0 },
  { key: 'feel-good', label: 'Feel-good', sentiment: 0 },
  { key: 'action-heavy', label: 'Action-heavy', sentiment: 0 },
  { key: 'superhero', label: 'Superheroes', sentiment: 0 },
  { key: 'scifi', label: 'Sci-fi', sentiment: 0 },
  { key: 'fantasy', label: 'Fantasy', sentiment: 0 },
  { key: 'historical', label: 'Period / historical', sentiment: 0 },
  { key: 'musical', label: 'Musical / singing', sentiment: 0 },
  { key: 'animated', label: 'Animated', sentiment: 0 },
  { key: 'kids', label: 'Made for kids', sentiment: 0 },
  { key: 'subtitles', label: 'Subtitles / not in English', sentiment: 0 },
  { key: 'old', label: 'Older (before 1980)', sentiment: 0 },
];

/**
 * Kinds of title you can rule out completely ("Never show me"). Each lists the TMDB genres that
 * mean it (so searches can leave them out up front); the rest are spotted from keywords.
 */
export const BLOCKABLE: Record<string, { movie: number[]; tv: number[] }> = {
  'rated-g': { movie: [], tv: [] },
  'rated-pg': { movie: [], tv: [] },
  'rated-pg13': { movie: [], tv: [] },
  'rated-r': { movie: [], tv: [] },
  kids: { movie: [10751], tv: [10762] },
  animated: { movie: [16], tv: [16] },
  superhero: { movie: [], tv: [] },
  scary: { movie: [27], tv: [] },
  musical: { movie: [10402], tv: [] },
  scifi: { movie: [878], tv: [] },
  fantasy: { movie: [14], tv: [] },
  romantic: { movie: [10749], tv: [] },
  gross: { movie: [], tv: [] },
  sexual: { movie: [], tv: [] },
  violent: { movie: [], tv: [] },
  historical: { movie: [36], tv: [] },
  subtitles: { movie: [], tv: [] },
  old: { movie: [], tv: [] },
  quirky: { movie: [], tv: [] },
};

/** US content rating in four steps (movies and TV): G / PG / PG-13 / R. Unknown ratings give null. */
export function ratedTier(cert?: string | null): 'g' | 'pg' | 'pg13' | 'r' | null {
  const c = (cert ?? '').toUpperCase().replace(/\s+/g, '');
  if (['G', 'TV-Y', 'TV-Y7', 'TV-Y7-FV', 'TV-G'].includes(c)) return 'g';
  if (['PG', 'TV-PG'].includes(c)) return 'pg';
  if (['PG-13', 'TV-14'].includes(c)) return 'pg13';
  if (['R', 'NC-17', 'TV-MA'].includes(c)) return 'r';
  return null;
}

const RATED_LABEL: Record<string, string> = { g: 'Rated G / TV-G (all ages)', pg: 'Rated PG / TV-PG', pg13: 'Rated PG-13 / TV-14', r: 'Rated R / TV-MA' };

/** The feature a "Never show me" choice looks at: content ratings are their own kind, the rest are traits. */
export function blockFeature(trait: string): string {
  return trait.startsWith('rated-') ? `rated:${trait.slice(6)}` : `aspect:${trait}`;
}
export function blockLabel(trait: string): string {
  return trait.startsWith('rated-') ? RATED_LABEL[trait.slice(6)] ?? trait : ASPECT_BY_KEY[trait]?.label ?? trait;
}

/** Marks stored feature lists made by this version (weight 0: it never counts for anything). */
export const FEATURES_MARK = 'meta:v3';

/**
 * Traits Search can look for or avoid (Filters › Traits). Moved out of "Not for me": they're sometimes
 * exactly what you want. `genres` helps the search find them (movie / TV genre ids).
 */
export const SEARCH_TRAITS: { key: string; label: string; genres?: { movie: number[]; tv: number[] }; keywords?: string[] }[] = [
  { key: 'violent', label: 'Violence', keywords: ['violence', 'graphic violence', 'gore', 'brutality', 'massacre', 'shootout', 'gun violence'] },
  { key: 'gross', label: 'Gross / disturbing', keywords: ['gore', 'body horror', 'torture', 'disturbing', 'splatter', 'cannibalism'] },
  { key: 'scary', label: 'Scary', genres: { movie: [27], tv: [] }, keywords: ['horror', 'supernatural horror', 'slasher', 'haunting', 'possession'] },
  { key: 'sexual', label: 'Sex / nudity', keywords: ['nudity', 'female nudity', 'male nudity', 'sex scene', 'erotic thriller', 'erotic movie', 'sexuality', 'eroticism'] },
  { key: 'dark-tone', label: 'Dark', keywords: ['neo-noir', 'nihilism', 'bleak', 'gritty', 'dark', 'moral ambiguity'] },
  { key: 'sad', label: 'Sad', keywords: ['tragedy', 'grief', 'tearjerker', 'loss of loved one', 'terminal illness', 'death of a child'] },
  { key: 'romantic', label: 'Romance', genres: { movie: [10749], tv: [] }, keywords: ['romance', 'love', 'romantic'] },
  { key: 'action-heavy', label: 'Action', genres: { movie: [28], tv: [10759] }, keywords: ['shootout', 'car chase', 'martial arts', 'explosion'] },
];
/** A title counts as having a trait from this strength (a keyword or genre that points to it). */
export const TRAIT_MIN = 0.3;

/** How strongly a title has to show a trait (0..1) before "Never show me" hides it. */
export const BLOCK_MIN = 0.5;

export const ASPECT_BY_KEY = Object.fromEntries(ASPECTS.map((a) => [a.key, a]));

/** TMDB keyword names (lowercase substrings) that hint at an aspect on unseen titles. */
const KEYWORD_ASPECT_HINTS: [RegExp, string][] = [
  [/slow burn|slow-burn|meditative|contemplative/, 'slow-pacing'],
  [/fast-paced|action packed|high octane|chase/, 'fast-paced'],
  [/neo-noir|gritty|bleak|nihilism|dark|kidnapping|serial killer|abuse|addiction|corruption/, 'dark-tone'],
  [/violence|gore|brutal|massacre|shootout|serial killer|murder|revenge|torture|hitman|gang war/, 'violent'],
  [/romance|love affair|romantic|falling in love/, 'romantic'],
  [/based on true story|based on a true story|true crime|historical|biography|docudrama/, 'realistic'],
  [/suspense|tension|thriller|cat and mouse|manhunt/, 'tense'],
  [/plot twist|twist ending|unreliable narrator/, 'twisty'],
  [/feel good|heartwarming|uplifting/, 'feel-good'],
  [/horror|haunted|haunting|demon|possession|supernatural|slasher|ghost|exorcism|zombie/, 'scary'],
  [/body horror|torture|disturbing|cannibal|gore/, 'gross'],
  [/tragedy|grief|terminal illness|cancer|death of|suicide|mourning|loss of/, 'sad'],
  [/erotic|sexuality|nudity|\bsex\b|seduction|affair|prostitut/, 'sexual'],
  [/martial arts|explosion|shootout|car chase|gunfight|action hero/, 'action-heavy'],
  [/superhero|based on comic|marvel|dc comics|super power|superpower/, 'superhero'],
  [/musical|singing|singer|song|dance/, 'musical'],
  [/period piece|period drama|19th century|18th century|world war|medieval|ancient|victorian|civil war/, 'historical'],
  [/outer space|spaceship|space travel|\balien|extraterrestrial|robot|android|artificial intelligence|time travel|dystopia|cyberpunk|futuristic|space opera|cyborg/, 'scifi'],
  [/magic|wizard|witch|dragon|sorcer|fairy tale|fairy|elves|mythical creature|sword and sorcery|enchant|mythology/, 'fantasy'],
  [/absurd|quirky|offbeat|surreal|deadpan|dark comedy|black comedy|satire/, 'quirky'],
];

const GENRE_ASPECT_HINTS: Record<string, [string, number][]> = {
  Comedy: [['funny', 0.5]],
  Romance: [['romantic', 0.5]],
  Thriller: [['tense', 0.5]],
  Horror: [['scary', 0.8], ['dark-tone', 0.4]],
  Crime: [['violent', 0.3], ['dark-tone', 0.3]],
  Action: [['action-heavy', 0.6]],
  'Action & Adventure': [['action-heavy', 0.5]],
  'Science Fiction': [['scifi', 0.8]],
  Fantasy: [['fantasy', 0.8]],
  'Sci-Fi & Fantasy': [['scifi', 0.4], ['fantasy', 0.4]],
  History: [['historical', 0.7]],
  War: [['historical', 0.5], ['violent', 0.5]],
  'War & Politics': [['historical', 0.4]],
  Music: [['musical', 0.5]],
  Animation: [['animated', 1]],
  Family: [['kids', 0.6]],
  Kids: [['kids', 0.9]],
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
  rated: 'Content rating',
};

export function featureKind(key: string): string {
  return key.split(':')[0];
}

export function featureLabel(key: string): string {
  const [kind, ...rest] = key.split(':');
  const v = rest.join(':');
  if (kind === 'aspect') return ASPECT_BY_KEY[v]?.label ?? v;
  if (kind === 'rated') return RATED_LABEL[v] ?? v;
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

/** Adds the traits a title's genres imply, for feature lists saved before a trait existed. */
export function withGenreHints(f: FeatureVec): FeatureVec {
  const out: FeatureVec = { ...f };
  for (const k of Object.keys(f)) {
    if (!k.startsWith('genre:')) continue;
    for (const [aspect, w] of GENRE_ASPECT_HINTS[k.slice(6)] ?? []) {
      const key = `aspect:${aspect}`;
      out[key] = Math.max(out[key] ?? 0, w);
    }
  }
  return out;
}

/** Turn a title into named features (all derived from real metadata). */
export function extractFeatures(t: TitleDetail): FeatureVec {
  const f: FeatureVec = {};
  const add = (k: string, w: number) => {
    f[k] = Math.max(f[k] ?? 0, w);
  };
  for (const g of t.genres) {
    add(`genre:${g.name}`, 1);
    for (const [aspect, w] of GENRE_ASPECT_HINTS[g.name] ?? []) add(`aspect:${aspect}`, w);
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
  if (t.originalLanguage && t.originalLanguage !== 'en') add('aspect:subtitles', 0.6);
  if (t.year && t.year < 1980) add('aspect:old', 0.5);
  const tier = ratedTier(t.certification);
  if (tier) add(`rated:${tier}`, 0.5);
  for (const c of t.originCountries.slice(0, 2)) add(`country:${c}`, 0.2);
  const rb = runtimeBucket(t.runtime);
  if (rb && t.mediaType === 'movie') add(`runtime:${rb}`, 0.3);
  add(`type:${t.mediaType}`, 0.2);
  return f;
}

/** Weighted Jaccard similarity between two feature vectors, ignoring weak structural features. */
const IGNORED_FOR_SIMILARITY = new Set(['type', 'lang', 'country', 'runtime', 'rated', 'meta']);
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
  if (/\bcharacters?\b/.test(t)) out.add(near(/characters?/, /(unlikeable|unlikable|flat|annoying|hated|bad|weak|shallow|one[- ]dimensional)/) ? 'flat-characters' : 'great-characters');
  if (/\bdialog(ue)?\b|\blines\b|\bwritten\b/.test(t) && near(/dialog(?:ue)?|lines|written/, /(clunky|bad|awful|cringe|wooden|stilted|terrible)/)) out.add('bad-dialogue');
  if (/\bplot holes?\b|\bmade no sense\b|\bnonsens/.test(t)) out.add('weak-story');
  if (/\bchemistry\b/.test(t) && !near(/chemistry/, /(no|zero|lack|bad|weak)/)) out.add('great-chemistry');
  if (/\bboring\b|\bdull\b|\btedious/.test(t)) out.add('boring');
  if (/\brushed\b/.test(t)) out.add('rushed');
  if (/\bpointless|\bwent nowhere|\bnothing happen/.test(t)) out.add('pointless');
  if (/\bpreachy|\bpolitical|\bagenda\b|\bwoke\b|\blectur/.test(t)) out.add('preachy');
  if (/\bpretentious|\bself[- ]indulgent|\bartsy/.test(t)) out.add('pretentious');
  if (/\boverhyped|\boverrated|\bnot as good as/.test(t)) out.add('overhyped');
  if (/\bcgi\b|\beffects\b/.test(t)) out.add(near(/cgi|effects/, /(bad|cheap|fake|awful|terrible|poor|weak)/) ? 'bad-effects' : 'great-action');
  if (/\bmusic\b|\bsoundtrack|\bscore\b|\bsongs?\b/.test(t) && !near(/music|soundtrack|score|songs?/, neg)) out.add('great-music');
  if (/\bmade me think|\bthought[- ]provoking|\bmade you think/.test(t)) out.add('thought-provoking');
  if (/\bcried\b|\btears\b|\bmoving\b|\btouching\b|\bemotional\b/.test(t)) out.add('moving');
  if (/\bwatch (it )?again|\brewatch/.test(t)) out.add('rewatchable');
  if (/\bscary|\bhorror|\bfrightening|\bcreepy/.test(t)) out.add('scary');
  if (/\bgross|\bdisturbing|\bdisgusting|\bsickening/.test(t)) out.add('gross');
  if (/\bsad\b|\bdepressing|\bheartbreaking|\bbleak/.test(t)) out.add('sad');
  if (/\bsex\b|\bsexual|\bnudity|\bnaked|\bsteamy/.test(t)) out.add('sexual');
  if (/\bswear|\bcursing|\bf-word|\blanguage\b|\bprofanity/.test(t)) out.add('swearing');
  if (/\bsci[- ]?fi\b|\bscience fiction|\baliens?\b|\bspace\b|\brobots?\b/.test(t)) out.add('scifi');
  if (/\bfantasy\b|\bmagic|\bwizards?\b|\bdragons?\b/.test(t)) out.add('fantasy');
  if (/\bsuperhero|\bmarvel\b/.test(t)) out.add('superhero');
  if (/\bmusical\b|\bsinging\b/.test(t)) out.add('musical');
  if (/\bsubtitle/.test(t)) out.add('subtitles');
  if (/\bfor kids\b|\bchildish|\bkiddie/.test(t)) out.add('kids');
  if (/\bquirky|\bweird\b|\boffbeat|\bsurreal/.test(t)) out.add('quirky');
  if (/\bbeautiful|\bcinematograph|\bvisual|\bdirect(ion|ed)\b/.test(t) && !near(/beautiful|cinematograph\w*|visuals?|direct(?:ion|ed)/, neg)) out.add('great-direction');
  return [...out];
}

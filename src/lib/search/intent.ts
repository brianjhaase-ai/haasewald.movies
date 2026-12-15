/**
 * "Intent" = what the user asked for, in names rather than ids. Produced either by the
 * built-in rule parser (no AI) or by Claude (structured output). The engine resolves
 * names to TMDB ids and runs a real search; nothing in an Intent is ever shown as data.
 */
export interface Intent {
  mediaType: 'movie' | 'tv' | 'both';
  genres: string[];
  /** 'any' when the request said "thriller or horror"; otherwise every genre must match. */
  genreMode?: 'all' | 'any';
  excludeGenres: string[];
  keywords: string[]; // themes to look up as TMDB keywords
  traits: string[]; // aspect keys to favour (see ASPECTS)
  avoidTraits: string[]; // aspect keys to avoid
  yearFrom: number | null;
  yearTo: number | null;
  runtimeMax: number | null;
  runtimeMin: number | null;
  minImdb: number | null;
  minRating: number | null; // generic "highly rated" (uses IMDb if configured, else TMDB)
  people: string[];
  similarTo: string[]; // titles
  similarToTopRated: number | null; // "similar to my top 5 rated"
  language: string | null; // ISO 639-1
  includeWatched: boolean;
  broadAppeal: boolean; // "something my wife and I might both enjoy"
  count: number;
  notes: string[]; // things that could not be mapped to data
}

export const EMPTY_INTENT: Intent = {
  mediaType: 'movie',
  genres: [],
  excludeGenres: [],
  keywords: [],
  traits: [],
  avoidTraits: [],
  yearFrom: null,
  yearTo: null,
  runtimeMax: null,
  runtimeMin: null,
  minImdb: null,
  minRating: null,
  people: [],
  similarTo: [],
  similarToTopRated: null,
  language: null,
  includeWatched: false,
  broadAppeal: false,
  count: 10,
  notes: [],
};

/** Canonical genre names (TMDB movie list; TV equivalents are mapped in the engine). */
export const GENRE_NAMES = [
  'Action', 'Adventure', 'Animation', 'Comedy', 'Crime', 'Documentary', 'Drama', 'Family', 'Fantasy',
  'History', 'Horror', 'Music', 'Mystery', 'Romance', 'Science Fiction', 'Thriller', 'War', 'Western',
];

const GENRE_WORDS: [RegExp, string][] = [
  [/\baction\b/, 'Action'],
  [/\badventure/, 'Adventure'],
  [/\banimat(ed|ion)\b|\bcartoon/, 'Animation'],
  [/\bcomed(y|ies)\b|\bfunny\b|\bhilarious\b/, 'Comedy'],
  [/\bcrime\b|\bheist\b|\bgangster|\bmob\b|\bmafia\b|\bcop\b|\bdetective/, 'Crime'],
  [/\bdocumentar(y|ies)\b|\bdocs?\b/, 'Documentary'],
  [/\bdrama/, 'Drama'],
  [/\bfamily\b|\bkids\b/, 'Family'],
  [/\bfantasy\b/, 'Fantasy'],
  [/\bhistor(y|ical)\b|\bperiod piece/, 'History'],
  [/\bhorror\b|\bscary\b/, 'Horror'],
  [/\bmusical\b|\bmusic\b/, 'Music'],
  [/\bmystery|\bwhodunit/, 'Mystery'],
  [/\bromance\b|\bromcom\b|\brom-com\b|\blove story/, 'Romance'],
  [/\bsci[- ]?fi\b|\bscience fiction\b|\bspace\b/, 'Science Fiction'],
  [/\bthriller|\bsuspense/, 'Thriller'],
  [/\bwar\b|\bwwii\b|\bvietnam\b/, 'War'],
  [/\bwestern|\bcowboy/, 'Western'],
];

const NUMBER_WORDS: Record<string, number> = {
  one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, twelve: 12, fifteen: 15, twenty: 20,
};

function num(s: string): number | null {
  if (/^\d+(\.\d+)?$/.test(s)) return parseFloat(s);
  return NUMBER_WORDS[s] ?? null;
}

/**
 * Whatever reader understood the request, keep what it said outright: "thriller or horror" means
 * either genre, and "sexy" / "no violence" stay as traits even if an AI left them out.
 */
export function withExplicit(intent: Intent, input: string): Intent {
  const plain = parseIntent(input);
  const out = { ...intent };
  if (!out.genreMode && out.genres.length > 1 && /\b(or|either)\b/i.test(input)) out.genreMode = 'any';
  const content = ['sexual', 'violent', 'gross', 'scary'];
  out.traits = Array.from(new Set([...out.traits, ...plain.traits.filter((t) => content.includes(t))]));
  out.avoidTraits = Array.from(new Set([...out.avoidTraits, ...plain.avoidTraits.filter((t) => content.includes(t))]));
  return out;
}

/** True when two names are the same person typed slightly differently (Jamie / Jaime / Jamy): one letter added, dropped, changed or two swapped. */
export function sameName(a: string, b: string): boolean {
  const x = a.toLowerCase().replace(/[^a-z]/g, '');
  const y = b.toLowerCase().replace(/[^a-z]/g, '');
  if (!x || !y) return false;
  if (x === y) return true;
  // Short names must match exactly: one wrong letter in a 4-letter word is another word (dark / Mark).
  if (x.length < 5 || y.length < 5 || Math.abs(x.length - y.length) > 1) return false;
  if (x.length === y.length) {
    const d = [...x].map((c, i) => (c === y[i] ? -1 : i)).filter((i) => i >= 0);
    if (d.length === 1) return true;
    return d.length === 2 && d[1] === d[0]! + 1 && x[d[0]!] === y[d[1]!] && x[d[1]!] === y[d[0]!];
  }
  const [s, l] = x.length < y.length ? [x, y] : [y, x];
  for (let i = 0; i < l.length; i++) if (l.slice(0, i) + l.slice(i + 1) === s) return true;
  return false;
}

/** Names that are also everyday words: only count when written with a capital letter. */
const WORD_NAMES = new Set(['will', 'may', 'mark', 'hope', 'rose', 'bill', 'art', 'dawn', 'grace', 'june', 'april', 'august', 'guy', 'pat', 'ray', 'sue', 'rob', 'dean', 'jack']);

/**
 * Does the text mention this person? An exact match counts (a name that is also an ordinary word
 * needs a capital). A misspelling (Jamie for Jaime) only counts for a capitalised word of five or
 * more letters, so "dark", "like", "seen" or "brain" never point at Mark, Mike, Sean or Brian.
 */
export function mentionsName(text: string, name: string): boolean {
  const target = name.toLowerCase().replace(/[^a-z]/g, '');
  return text.split(/[^A-Za-z]+/).some((raw) => {
    const w = raw.replace(/(?:'s|’s)$/i, '');
    const lower = w.toLowerCase();
    if (!lower) return false;
    const capital = w[0] === w[0]!.toUpperCase() && w[0] !== w[0]!.toLowerCase();
    if (lower === target) return capital || !WORD_NAMES.has(lower);
    return capital && sameName(w, name);
  });
}

/** "for all of us", "none of us have seen": the request is for the whole household. */
export function wantsEveryone(input: string): boolean {
  return /\b(everyone|everybody|all of us|none of us|the whole family|the family|all of our)\b/i.test(input);
}

/** "from our watchlist", "on my list", "something we saved": the request is about titles already on the (shared) watchlist. */
export function wantsWatchlist(input: string): boolean {
  return /\bwatch[- ]?list\b|\b(?:on|from|in) (?:my|our|both of our) lists?\b(?! of)|\b(?:we|i) (?:both )?(?:saved|bookmarked)\b/i.test(input);
}

/** Rule-based parser used when AI is off or unavailable. */
export function parseIntent(input: string, now = new Date()): Intent {
  const text = ` ${input.toLowerCase().replace(/[“”]/g, '"')} `;
  const it: Intent = { ...EMPTY_INTENT, genres: [], excludeGenres: [], keywords: [], traits: [], avoidTraits: [], people: [], similarTo: [], notes: [] };
  const year = now.getFullYear();

  // Similar-to title: "similar to Hell or High Water", "like Sicario"
  const simMatch = input.match(/(?:similar to|something like|movies like|shows like|films like)\s+["']?([^,.;!?"']+?)["']?(?:\s+(?:but|that|which|with|from|released|after|before|under|and i|on)\b|[,.;!?]|$)/i);
  let rest = text;
  if (simMatch) {
    const t = simMatch[1].trim();
    if (/^my top/i.test(t)) {
      const n = t.match(/top\s+(\w+)/i);
      it.similarToTopRated = (n && num(n[1].toLowerCase())) || 5;
    } else {
      it.similarTo.push(t);
    }
    rest = rest.replace(simMatch[0].toLowerCase(), ' ');
  }
  const topRated = text.match(/my top\s+(\w+)\s+(?:rated|favorite)/);
  if (topRated) it.similarToTopRated = num(topRated[1]) ?? 5;

  // Media type
  if (/\b(tv|show|shows|series|miniseries)\b/.test(rest) && !/\b(movie|movies|film|films)\b/.test(rest)) it.mediaType = 'tv';
  else if (/\b(tv|show|shows|series)\b/.test(rest) && /\b(movie|movies|film|films)\b/.test(rest)) it.mediaType = 'both';

  // Count: "find five gritty...", "top 10", "3 movies"
  const cnt = rest.match(/\b(?:find|show|give|suggest|recommend|list|top)\s+(?:me\s+)?(\d+|one|two|three|four|five|six|seven|eight|nine|ten|twelve|fifteen|twenty)\b/) ??
    rest.match(/\b(\d+|three|four|five|six|seven|eight|nine|ten)\s+(?:\w+\s+){0,3}(?:movies|films|shows|series|titles|picks|options)\b/);
  if (cnt) it.count = Math.min(25, Math.max(1, num(cnt[1]) ?? 10));
  else if (/\ba (good )?(movie|film|show)\b|\bsomething\b/.test(rest)) it.count = 5;

  // Exclusions: "without comedy", "no comedy", "not a comedy", "isn't a horror"
  const excludedSpans: string[] = [];
  for (const m of rest.matchAll(/\b(?:without|no|not|isn'?t|minus|except|avoid(?:ing)?)\s+(?:a\s+|any\s+|too\s+|overly\s+)?([a-z-]+(?:\s+[a-z-]+)?)/g)) {
    excludedSpans.push(m[0]);
    for (const [re, g] of GENRE_WORDS) if (re.test(` ${m[1]} `)) it.excludeGenres.push(g);
    if (/romantic|romanticized|glamori[sz]ed|sentimental/.test(m[1])) it.avoidTraits.push('romanticized');
    if (/violent|gory|gore/.test(m[1])) it.avoidTraits.push('violent');
    if (/slow/.test(m[1])) it.avoidTraits.push('slow-pacing');
    if (/dark|depressing|bleak/.test(m[1])) it.avoidTraits.push('dark-tone');
    if (/\bsex|nudity|nude|erotic|steamy/.test(m[1])) it.avoidTraits.push('sexual');
    if (/scary|horror|frightening/.test(m[1])) it.avoidTraits.push('scary');
  }
  let positive = rest;
  for (const s of excludedSpans) positive = positive.replace(s, ' ');
  for (const [re, g] of GENRE_WORDS) {
    if (re.test(positive) && !it.excludeGenres.includes(g)) it.genres.push(g);
  }
  // "thriller or horror": either genre will do.
  if (it.genres.length > 1 && /\bor\b|\beither\b/.test(positive)) it.genreMode = 'any';
  // "War" false positive in "wwii" handled; "drama" in "historical drama" keeps both History + Drama.

  // Traits / tone
  if (/\bgritty|\bdark\b|\bbleak|\bnoir/.test(positive)) {
    it.traits.push('dark-tone');
    if (/gritty|noir/.test(positive)) it.keywords.push('neo-noir');
  }
  if (/\bviolen|\bgory|\bgore\b|\bbloody|\bbrutal/.test(positive)) it.traits.push('violent');
  if (/\brealistic|\bgrounded|\bauthentic|\baccurate/.test(positive)) it.traits.push('realistic');
  if (/\bstrong acting|\bgreat acting|\bwell[- ]acted|\bperformances?\b/.test(positive)) {
    it.traits.push('great-acting');
    it.notes.push('"Strong acting" isn’t in any database; ranking leans on your own acting tags and high ratings.');
  }
  if (/satisfying ending|good ending|great ending/.test(positive)) {
    it.traits.push('satisfying-ending');
    it.notes.push('Endings aren’t in any database; without AI, this only uses titles you tagged yourself.');
  }
  if (/\bsexy|\bsteamy|\berotic|\bsensual|\bsex scenes?\b|\bnudity/.test(positive)) it.traits.push('sexual');
  if (/\btense\b|\bsuspenseful|\bedge of/.test(positive)) it.traits.push('tense');
  if (/\bslow burn|\bslow-burn/.test(positive)) it.traits.push('slow-pacing');
  if (/\bfast[- ]paced|\bpropulsive/.test(positive)) it.traits.push('fast-paced');
  if (/\btwist/.test(positive)) it.traits.push('twisty');
  if (/\bfeel[- ]good|\buplifting|\blight\b/.test(positive)) it.traits.push('feel-good');
  if (/\btrue story|\bbased on (a )?true/.test(positive)) it.keywords.push('based on true story');
  if (/overly romanticized|isn'?t (overly )?romanticized|not (overly )?romanticized/.test(text)) {
    if (!it.avoidTraits.includes('romanticized')) it.avoidTraits.push('romanticized');
  }

  // Years
  let m: RegExpMatchArray | null;
  if ((m = rest.match(/\bbetween\s+((?:19|20)\d\d)\s+and\s+((?:19|20)\d\d)/))) {
    it.yearFrom = +m[1];
    it.yearTo = +m[2];
  } else if ((m = rest.match(/\b((?:19|20)\d\d)\s*(?:-|–|to)\s*((?:19|20)\d\d)\b/))) {
    it.yearFrom = +m[1];
    it.yearTo = +m[2];
  } else {
    if ((m = rest.match(/\b(?:after|post)\s+((?:19|20)\d\d)/))) it.yearFrom = +m[1] + 1;
    if ((m = rest.match(/\b(?:since|from)\s+((?:19|20)\d\d)/))) it.yearFrom = +m[1];
    if ((m = rest.match(/\b(?:before|pre)\s+((?:19|20)\d\d)/))) it.yearTo = +m[1] - 1;
    if ((m = rest.match(/\b(?:the\s+)?(?:19)?([2-9]0)'?s\b/))) {
      const dec = +m[1];
      it.yearFrom = 1900 + dec;
      it.yearTo = 1900 + dec + 9;
    } else if ((m = rest.match(/\b(20[0-2]0)'?s\b/))) {
      it.yearFrom = +m[1];
      it.yearTo = +m[1] + 9;
    }
  }
  if (/\b(new|recent|latest)\b/.test(rest) && !it.yearFrom) it.yearFrom = year - 2;
  if (/\bclassic\b/.test(rest) && !it.yearTo) it.yearTo = 1990;

  // Runtime
  if ((m = rest.match(/\b(?:under|less than|shorter than|max(?:imum)?|at most|no more than)\s+(\w+(?:\.\d+)?)\s*(hours?|hrs?|h|minutes?|mins?)\b/))) {
    const n = num(m[1]);
    if (n) it.runtimeMax = /h/.test(m[2]) && !/min/.test(m[2]) ? Math.round(n * 60) : n;
  } else if (/\bshort\b/.test(rest)) it.runtimeMax = 100;
  if ((m = rest.match(/\b(?:over|longer than|at least)\s+(\w+)\s*(hours?|hrs?)\b/))) {
    const n = num(m[1]);
    if (n) it.runtimeMin = n * 60;
  }

  // Ratings
  if ((m = rest.match(/imdb[^0-9]{0,20}(\d(?:\.\d)?)\s*\+?|(\d(?:\.\d)?)\s*\+?\s*(?:or (?:higher|above|better)\s*)?on imdb/))) {
    it.minImdb = parseFloat(m[1] ?? m[2]);
  } else if ((m = rest.match(/rated (?:at least |above |over )?(\d(?:\.\d)?)\b/))) {
    it.minRating = parseFloat(m[1]);
  } else if (/\b(highly rated|rated highly|well[- ]reviewed|acclaimed|best|top rated|top-rated|great)\b/.test(rest)) {
    it.minRating = 7;
  }

  // Watched
  if (/\b(rewatch|already (seen|watched)|seen before|include watched)\b/.test(rest)) it.includeWatched = true;

  // Partner / broad appeal
  if (/\b(wife|husband|partner|girlfriend|boyfriend|both of us|date night|we both|my spouse)\b/.test(rest)) {
    it.broadAppeal = true;
    it.notes.push('There is no separate profile for your partner, so this favours broadly appealing, well-rated titles that still fit your taste.');
  }

  // People: "with Tom Hardy", "directed by Denis Villeneuve", "starring ..."
  for (const pm of input.matchAll(/(?:directed by|starring|with|by)\s+([A-Z][a-zA-Z'.-]+(?:\s+[A-Z][a-zA-Z'.-]+){1,2})/g)) {
    if (!it.similarTo.some((s) => s.includes(pm[1]))) it.people.push(pm[1]);
  }

  // Language
  const langs: Record<string, string> = { korean: 'ko', japanese: 'ja', french: 'fr', spanish: 'es', german: 'de', italian: 'it', danish: 'da', swedish: 'sv', norwegian: 'no', british: 'en', hindi: 'hi', chinese: 'zh' };
  for (const [w, code] of Object.entries(langs)) if (new RegExp(`\\b${w}\\b`).test(rest) && w !== 'british') it.language = code;

  it.genres = Array.from(new Set(it.genres));
  it.excludeGenres = Array.from(new Set(it.excludeGenres));
  it.traits = Array.from(new Set(it.traits));
  it.avoidTraits = Array.from(new Set(it.avoidTraits));
  return it;
}

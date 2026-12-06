import type { UserTitle } from '../types';

/** Everyday words never treated as a note reference ("a good movie" must not pull every note with "good"). */
const COMMON = new Set(
  `a an the and or but nor not no yes so to of in on at by for with without from into onto about like likes liked would could should will can
  me my mine we us our you your he him his she her they them their it its this that these those there here what which who whom whose
  show shows movie movies film films series tv something anything some any one two three four five six seven eight nine ten
  good great best better bad fun funny nice cool new old recent older newer tonight today night watch watching watched see seen
  want wants need needs find give get recommend suggest pick picks please maybe also just really very more most less than then
  is are was were be been being have has had do does did make made let lets go going might must
  time times year years minutes mins hours hour long short under over after before between around
  action adventure animation animated comedy crime documentary drama family fantasy history horror music mystery romance romantic
  science fiction sci-fi thriller war western scary dark sad violent sexy gross tense twist twisty`.split(/\s+/),
);

const words = (s: string) => s.toLowerCase().match(/[a-z][a-z'-]{2,}/g) ?? [];

/** A note that turns the name down: "not for Casey", "Casey hated it", "too scary for Casey". */
function negative(note: string, word: string): boolean {
  const w = word.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  return (
    new RegExp(`\\b(not|no|never|isn'?t|too \\w+)\\b[^.;,]{0,25}\\b${w}\\b`, 'i').test(note) ||
    new RegExp(`\\b${w}\\b[^.;,]{0,20}\\b(hated?|disliked?|didn'?t like|won'?t like|wouldn'?t like|not)\\b`, 'i').test(note)
  );
}

export interface NoteMatch {
  /** The words of the request found in your notes, e.g. ["casey"]. */
  words: string[];
  /** Titles whose private note mentions one of them (in a good way), most recently noted first. */
  titles: UserTitle[];
}

/**
 * "Show me a movie Casey would like": finds the titles whose private notes mention a word of the
 * request (a name, "camping", "grandma") that isn't an everyday word.
 */
export function matchNotes(request: string, users: Iterable<UserTitle>): NoteMatch {
  const noted = [...users].filter((u) => u.notes?.trim());
  if (!noted.length) return { words: [], titles: [] };
  const asked = [...new Set(words(request))].filter((w) => !COMMON.has(w));
  const found = new Set<string>();
  const titles: UserTitle[] = [];
  for (const u of noted) {
    const inNote = new Set(words(u.notes!));
    const hits = asked.filter((w) => inNote.has(w));
    if (!hits.length) continue;
    hits.forEach((h) => found.add(h));
    if (hits.some((h) => !negative(u.notes!, h))) titles.push(u);
  }
  titles.sort((a, b) => (b.updatedAt ?? '').localeCompare(a.updatedAt ?? ''));
  return { words: [...found], titles };
}

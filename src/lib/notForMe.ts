/**
 * Reasons for "Not for me", before you've watched it. Each maps to a taste tag (the same ones as the
 * rating screen), so they teach the app what to show less of. Several can be picked.
 */
export const NOT_FOR_ME_GROUPS: { title: string; items: { key: string; label: string }[] }[] = [
  {
    title: 'Too much of…',
    items: [
      { key: 'violent', label: 'Violence' },
      { key: 'gross', label: 'Gross / disturbing' },
      { key: 'scary', label: 'Too scary' },
      { key: 'sexual', label: 'Sex / nudity' },
      { key: 'swearing', label: 'Swearing' },
      { key: 'dark-tone', label: 'Too dark' },
      { key: 'sad', label: 'Too sad' },
      { key: 'romantic', label: 'Romance' },
      { key: 'action-heavy', label: 'Action' },
    ],
  },
  {
    title: 'Not my kind of thing',
    items: [
      { key: 'funny', label: 'Silly / comedy' },
      { key: 'quirky', label: 'Weird / offbeat' },
      { key: 'superhero', label: 'Superheroes' },
      { key: 'scifi', label: 'Sci-fi' },
      { key: 'fantasy', label: 'Fantasy' },
      { key: 'historical', label: 'Period / historical' },
      { key: 'musical', label: 'Musical' },
      { key: 'animated', label: 'Animated' },
      { key: 'kids', label: 'Made for kids' },
      { key: 'subtitles', label: 'Subtitles' },
      { key: 'old', label: 'Too old' },
    ],
  },
  {
    title: 'It looks…',
    items: [
      { key: 'slow-pacing', label: 'Slow' },
      { key: 'boring', label: 'Boring' },
      { key: 'too-long', label: 'Too long' },
      { key: 'cheesy', label: 'Cheesy' },
      { key: 'predictable', label: 'Seen it all before' },
      { key: 'preachy', label: 'Preachy' },
      { key: 'pretentious', label: 'Pretentious' },
      { key: 'overhyped', label: 'Overhyped' },
      { key: 'not-the-cast', label: 'Don’t like the actors' },
    ],
  },
];

export const NOT_FOR_ME_LABEL: Record<string, string> = Object.fromEntries(NOT_FOR_ME_GROUPS.flatMap((g) => g.items.map((i) => [i.key, i.label])));

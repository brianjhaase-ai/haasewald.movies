import { matchNotes } from '../search/noteMatch';
import type { UserTitle } from '../types';

const u = (id: number, notes: string, updatedAt = '2026-01-01'): UserTitle => ({ mediaType: 'movie', id, title: `T${id}`, notes, updatedAt });

describe('Ask finds titles from your private notes', () => {
  const users = [u(1, 'Good for Casey', '2026-03-01'), u(2, 'Casey loved this one', '2026-05-01'), u(3, 'Not for Casey, too scary'), u(4, 'great movie'), u(5, 'Watch with grandma')];

  it('pulls the titles whose notes mention the name, newest note first', () => {
    const m = matchNotes('Show me a movie Casey would like', users);
    expect(m.words).toEqual(['casey']);
    expect(m.titles.map((t) => t.id)).toEqual([2, 1]);
  });

  it('works in lower case and for words that are not names', () => {
    expect(matchNotes('something for casey', users).titles.map((t) => t.id)).toEqual([2, 1]);
    expect(matchNotes('a movie to watch with grandma', users).titles.map((t) => t.id)).toEqual([5]);
  });

  it('ignores everyday words, so "a great movie" does not pull notes', () => {
    expect(matchNotes('a great scary movie', users).titles).toEqual([]);
  });

  it('leaves out notes that say it was not a fit', () => {
    expect(matchNotes('for casey', [u(3, 'Not for Casey, too scary'), u(6, 'Casey hated it')]).titles).toEqual([]);
  });
});

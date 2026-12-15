import { CODE_ALPHABET, parsePoll, tallyPoll, codeFromClipboard, staleSelfEntries, decodeServices, previousSelf, familyServices, visibleMembers, decodeSnapshot, encodeSnapshot, familyRating, formatCode, joinLink, newHouseholdCode, parseCode, parseRemoteWatchlist, planWatchlistMerge, type SharedWatchItem } from '../household/model';
import type { UserTitle } from '../types';

const bytes = (seed: number) => (n: number) => Uint8Array.from({ length: n }, (_, i) => (i * 37 + seed * 11) % 256);

describe('household codes', () => {
  it('makes 20-character codes from the unambiguous alphabet', () => {
    const c = newHouseholdCode(bytes(3));
    expect(c).toHaveLength(20);
    for (const ch of c) expect(CODE_ALPHABET).toContain(ch);
  });
  it('formats and parses codes however they are typed or pasted', () => {
    const c = newHouseholdCode(bytes(5));
    const f = formatCode(c);
    expect(f).toMatch(/^(.{4}-){4}.{4}$/);
    expect(parseCode(f)).toBe(c);
    expect(parseCode(f.toLowerCase())).toBe(c);
    expect(parseCode(c)).toBe(c);
    expect(parseCode(`haasewald://join?code=${f}`)).toBe(c);
    expect(parseCode(joinLink(c))).toBe(c);
    expect(joinLink(c)).toMatch(/^https:\/\//);
    expect(codeFromClipboard(`Family Feature household ${joinLink(c)}`)).toBe(c);
    expect(codeFromClipboard(f)).toBe(c);
    expect(codeFromClipboard(c)).toBeNull(); // a bare 20-character string could be anything
    expect(codeFromClipboard('hello')).toBeNull();
    expect(parseCode(`Then join our household... enter the code ${f}\n– Brian`)).toBe(c);
    expect(parseCode('ABCD')).toBeNull();
    expect(parseCode('OOOO-IIII-1111-0000-LLLL')).toBeNull();
  });
});

describe('snapshots', () => {
  const u = (p: Partial<UserTitle>): UserTitle => ({ mediaType: 'movie', id: 1, title: 'X', ...p }) as UserTitle;
  it('shares ratings, thumbs and seen marks only', () => {
    const s = encodeSnapshot([
      u({ id: 1, rating: 8, thumb: 1, watched: true }),
      u({ id: 2, mediaType: 'tv', watched: true }),
      u({ id: 3, watchlist: true, notes: 'private' }),
    ]);
    expect(s).not.toContain('private');
    expect(decodeSnapshot(s)).toEqual([
      { mediaType: 'movie', id: 1, title: 'X', rating: 8, thumb: 1, watched: true },
      { mediaType: 'tv', id: 2, title: 'X', rating: null, thumb: 0, watched: true },
    ]);
  });
  it('ignores garbage', () => {
    expect(decodeSnapshot('nope')).toEqual([]);
    expect(decodeSnapshot(JSON.stringify([['x', 1], ['m', 'a'], ['m', 5, 'Ok', 42, 9, 0]]))).toEqual([{ mediaType: 'movie', id: 5, title: 'Ok', rating: null, thumb: 0, watched: false }]);
  });
});

describe('shared watchlist merge', () => {
  const item = (k: string): SharedWatchItem => ({ mediaType: k[0] === 't' ? 'tv' : 'movie', id: Number(k.slice(1)), title: k });
  const remote = (...ks: string[]) => new Map(ks.map((k) => [k, item(k)]));
  it('first sync: both sides are combined', () => {
    const p = planWatchlistMerge(['m1', 'm2'], remote('m2', 't3'), []);
    expect(p.pushRemote).toEqual(['m1']);
    expect(p.addLocal.map((i) => i.title)).toEqual(['t3']);
    expect(p.known).toEqual(['m1', 'm2', 't3']);
  });
  it('removals on either side win over stale copies', () => {
    // m1 removed by someone else; t3 removed here; m4 added elsewhere; m5 added here.
    const p = planWatchlistMerge(['m1', 'm2', 'm5'], remote('m2', 't3', 'm4'), ['m1', 'm2', 't3']);
    expect(p.removeLocal).toEqual(['m1']);
    expect(p.deleteRemote).toEqual(['t3']);
    expect(p.addLocal.map((i) => i.title)).toEqual(['m4']);
    expect(p.pushRemote).toEqual(['m5']);
    expect(p.known).toEqual(['m2', 'm4', 'm5']);
  });
  it('parses remote entries defensively', () => {
    const m = parseRemoteWatchlist({ m7: { mt: 'movie', id: 7, title: 'A', by: 'Jen' }, m8: { mt: 'tv', id: 8 }, bad: 3 });
    expect([...m.keys()]).toEqual(['m7']);
    expect(m.get('m7')?.by).toBe('Jen');
  });
});

describe('family rating', () => {
  it('averages everyone’s numeric ratings once two people rated', () => {
    expect(familyRating([8, null, 7, 9])).toEqual({ avg: 8, count: 3 });
    expect(familyRating([7, 8])).toEqual({ avg: 7.5, count: 2 });
    expect(familyRating([9, null])).toBeNull();
  });
});

describe('reinstall safety', () => {
  const snap = (rows: unknown[]) => JSON.stringify(rows);
  const all = {
    me: { name: 'Brian', t: 30, snap: snap([]) },
    oldMe: { name: 'brian ', t: 10, snap: snap([['m', 1, 'Heat', 9, 1, 1], ['m', 2, 'Cats', null, -1, 0, 1]]) },
    jenOld: { name: 'Jen', t: 5, snap: snap([]) },
    jenNew: { name: 'Jen', t: 20, snap: snap([['m', 3, 'Up', 8, 1, 1]]) },
  };
  test('old entries under your own name are not shown as other people; duplicates keep the newest', () => {
    expect(visibleMembers(all, 'me', 'Brian').map(([id]) => id)).toEqual(['jenNew']);
  });
  test('your previous install’s ratings, seen marks and Not for me are found under your name', () => {
    expect(previousSelf(all, 'me', 'Brian').items).toEqual([
      { mediaType: 'movie', id: 1, title: 'Heat', rating: 9, thumb: 1, watched: true },
      { mediaType: 'movie', id: 2, title: 'Cats', rating: null, thumb: -1, watched: false, notInterested: true },
    ]);
    expect(previousSelf(all, 'me', 'Someone else')).toEqual({ items: [], services: [] });
  });
  test('Not for me survives the snapshot round trip', () => {
    const s = encodeSnapshot([{ mediaType: 'movie', id: 7, title: 'X', notInterested: true } as never]);
    expect(decodeSnapshot(s)).toEqual([{ mediaType: 'movie', id: 7, title: 'X', rating: null, thumb: 0, watched: false, notInterested: true }]);
  });
  test('taste tags and streaming services come back too; private notes never leave the phone', () => {
    const s = encodeSnapshot(
      [{ mediaType: 'movie', id: 8, title: 'Y', rating: 7, tags: ['great-acting'], notes: 'secret' } as never],
      [{ providerId: 8, name: 'Netflix', isChannel: false }],
    );
    expect(s).not.toContain('secret');
    expect(decodeSnapshot(s)).toEqual([{ mediaType: 'movie', id: 8, title: 'Y', rating: 7, thumb: 0, watched: false, tags: ['great-acting'] }]);
    expect(decodeServices(s)).toEqual([{ providerId: 8, name: 'Netflix', isChannel: false }]);
  });
  test('only your own old entries that stopped updating are cleaned up', () => {
    const now = 100 * 24 * 3600_000;
    const day = 24 * 3600_000;
    const m = {
      me: { name: 'Brian', t: now },
      oldMe: { name: 'brian', t: now - 30 * day },
      recentOther: { name: 'Brian', t: now - 2 * day },
      jen: { name: 'Jen', t: now - 60 * day },
    };
    expect(staleSelfEntries(m, 'me', 'Brian', now)).toEqual(['oldMe']);
  });
});

describe('movie night poll', () => {
  const raw = {
    t: 1,
    by: 'Brian',
    items: { m1: { mt: 'movie', id: 1, title: 'Heat' }, m2: { mt: 'movie', id: 2, title: 'Up', poster: '/p.jpg' }, bad: { mt: 'x' } },
    votes: { a: 'm1', b: 'm2', c: 'gone' },
  };
  test('parses options and ignores broken entries and votes for missing options', () => {
    const p = parsePoll(raw)!;
    expect(p.options.map((o) => o.key)).toEqual(['m1', 'm2']);
    expect(p.votes).toEqual({ a: 'm1', b: 'm2' });
    expect(parsePoll(null)).toBeNull();
  });
  test('winner only once everyone voted, and not on a tie', () => {
    const p = parsePoll(raw)!;
    expect(tallyPoll(p, 3).winner).toBeNull(); // c's vote didn't count, so not all voted
    expect(tallyPoll(p, 2).winner).toBeNull(); // 1-1 tie
    expect(tallyPoll({ ...p, votes: { a: 'm2', b: 'm2' } }, 2).winner).toBe('m2');
  });
});

describe('familyServices (a new member starts with the family list)', () => {
  const svc = (names: string[]) => encodeSnapshot([], names.map((n, i) => ({ providerId: i + 1, name: n, isChannel: false })));
  test('takes the longest other list, leaving out your own and channels', () => {
    const all = {
      me: { name: 'Sister', t: 1, snap: svc(['Mine only']) },
      a: { name: 'Brian', t: 1, snap: svc(['Netflix', 'Hulu', 'Max']) },
      b: { name: 'Jaime', t: 1, snap: svc(['Netflix']) },
    };
    expect(familyServices(all, 'me').map((s) => s.name)).toEqual(['Netflix', 'Hulu', 'Max']);
  });
  test('nothing when nobody has services', () => {
    expect(familyServices({ a: { name: 'Brian', t: 1, snap: '[]' } }, 'me')).toEqual([]);
  });
});

import { genresFromFeatures, pairStats, personStats, type PersonInput } from '@/lib/stats';
import { daysLeft, leavingFromOffers, leavingLabel, matchLeaving } from '@/lib/leavingSoon';
import { decodeSnapshot, encodeSnapshot } from '@/lib/household/model';
import { parseStreamingAvailability } from '@/lib/api/streamingAvailability';
import type { UserTitle } from '@/lib/types';

// The leaving-soon helpers tested here are pure; their data loaders are not used.
jest.mock('@/lib/services', () => ({ streamingAvailability: {} }));
jest.mock('@/lib/engine', () => ({ loadCtx: jest.fn() }));

const NOW = new Date('2026-12-15T12:00:00Z');

const me: PersonInput = {
  name: 'Brian',
  entries: [
    { key: 'movie:1', title: 'Heat', rating: 9, thumb: 0, watched: true, watchedAt: '2026-12-10T20:00:00Z' },
    { key: 'movie:2', title: 'Cats', rating: 2, thumb: 0, watched: true, watchedAt: '2026-11-02T20:00:00Z' },
    { key: 'movie:3', title: 'Up', rating: null, thumb: 1, watched: true, watchedAt: '2026-12-01T20:00:00Z' },
    { key: 'movie:4', title: 'Saw', rating: null, thumb: 0, watched: false },
  ],
};
const jen: PersonInput = {
  name: 'Jen',
  entries: [
    { key: 'movie:1', title: 'Heat', rating: 8, thumb: 0, watched: true },
    { key: 'movie:2', title: 'Cats', rating: 8, thumb: 0, watched: true },
    { key: 'movie:3', title: 'Up', rating: null, thumb: 1, watched: true },
  ],
};
const genres: Record<string, string[]> = { 'movie:1': ['Crime', 'Drama'], 'movie:3': ['Animation', 'Drama'] };

describe('Family stats', () => {
  test('per person: this month, totals, average and favorite genres', () => {
    const s = personStats(me, (k) => genres[k] ?? [], NOW);
    expect(s.thisMonth.map((t) => t.title)).toEqual(['Heat', 'Up']);
    expect(s.seenTotal).toBe(3);
    expect(s.ratedTotal).toBe(3);
    expect(s.avgRating).toBe(5.5);
    expect(s.topGenres[0]).toEqual({ genre: 'Drama', count: 2 });
  });

  test('pairs: agreement, both loved and disagreements', () => {
    const p = pairStats(me, jen);
    expect(p.shared).toBe(3);
    expect(p.agreePct).toBe(67);
    expect(p.bothLoved.map((t) => t.title)).toEqual(['Heat', 'Up']);
    expect(p.disagree).toEqual([{ key: 'movie:2', title: 'Cats', aLiked: false }]);
    expect(pairStats(me, { name: 'X', entries: [] }).agreePct).toBeNull();
  });

  test('genres come from stored features', () => {
    expect(genresFromFeatures({ 'genre:Drama': 1, 'kw:heist': 1, 'genre:Comedy': 0 })).toEqual(['Drama']);
  });

  test('the watched day travels with the household snapshot (older entries still read)', () => {
    const users: UserTitle[] = [
      { mediaType: 'movie', id: 1, title: 'Heat', watched: true, watchedAt: '2026-12-10T20:00:00Z' },
      { mediaType: 'movie', id: 2, title: 'Cats', rating: 3 },
    ];
    const items = decodeSnapshot(encodeSnapshot(users));
    expect(items[0].watchedAt?.slice(0, 10)).toBe('2026-12-10');
    expect(items[0].notInterested).toBeUndefined();
    expect(items[1].watchedAt).toBeUndefined();
    expect(decodeSnapshot(JSON.stringify([['m', 5, 'Old', 7, 0, 1]]))[0].watchedAt).toBeUndefined();
  });
});

describe('Leaving soon', () => {
  const now = NOW.getTime();
  const sec = (iso: string) => Date.parse(iso) / 1000;
  const users: UserTitle[] = [
    { mediaType: 'movie', id: 10, title: 'Whiplash', watchlist: true },
    { mediaType: 'movie', id: 11, title: 'Gone Girl', watchlist: true, watched: true },
    { mediaType: 'tv', id: 12, title: 'Chosen', watchlist: false },
  ];
  const report = [
    { mediaType: 'movie' as const, tmdbId: 10, title: 'Whiplash', service: 'Netflix', at: sec('2026-12-31T00:00:00Z') },
    { mediaType: 'movie' as const, tmdbId: 10, title: 'Whiplash', service: 'Hulu', at: sec('2026-12-20T00:00:00Z') },
    { mediaType: 'movie' as const, tmdbId: 11, title: 'Gone Girl', service: 'Netflix', at: sec('2026-12-18T00:00:00Z') },
    { mediaType: 'tv' as const, tmdbId: 12, title: 'Chosen', service: 'Prime', at: sec('2026-12-18T00:00:00Z') },
  ];

  test('only unseen watchlist titles, the soonest date for each', () => {
    const r = matchLeaving(report, users, now);
    expect(r).toHaveLength(1);
    expect(r[0]).toMatchObject({ title: 'Whiplash', service: 'Hulu' });
    expect(daysLeft(r[0].leavesAt, now)).toBe(5);
    expect(leavingLabel(r[0], now)).toBe('Leaves Hulu in 5 days');
    expect(leavingLabel({ service: 'Max', leavesAt: sec('2026-12-16T06:00:00Z') }, now)).toBe('Leaves Max tomorrow');
  });

  test('title page: leaving date from the second source, only for your own services', () => {
    const raw = parseStreamingAvailability(
      { streamingOptions: { us: [{ service: { id: 'netflix', name: 'Netflix' }, type: 'subscription', link: 'x', expiresOn: sec('2026-12-25T00:00:00Z') }] } },
      'US',
    );
    expect(raw.offers[0].expiresOn).toBe(sec('2026-12-25T00:00:00Z'));
    const included = raw.offers.map((o) => ({ ...o, cls: 'included' }));
    expect(leavingFromOffers(included, now)).toEqual({ service: 'Netflix', leavesAt: sec('2026-12-25T00:00:00Z') });
    expect(leavingFromOffers(included.map((o) => ({ ...o, cls: 'not_subscribed' })), now)).toBeNull();
  });
});

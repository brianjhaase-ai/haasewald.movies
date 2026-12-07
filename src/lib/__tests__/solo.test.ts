jest.mock('@/lib/services', () => ({}));
jest.mock('../services', () => ({}));
jest.mock('../db', () => ({ sqliteCache: { get: jest.fn(), set: jest.fn() } }));
jest.mock('../db/repo', () => ({}));

/* eslint-disable import/first */
import { FIT_NEUTRAL, familyFit, soloOrder, type Ctx, type ScoredTitle } from '../engine';
import { buildProfile } from '../recommend/profile';

const title = (id: number, score: number, features: Record<string, number>): ScoredTitle =>
  ({ key: `movie:${id}`, detail: { id, title: `T${id}`, mediaType: 'movie', year: 2020, runtime: 100 }, features, breakdown: { score } }) as never;

function ctxWith(jamieLikes: Record<string, number>, ratings: { id: number; rating: number }[] = []): Ctx {
  const prof = buildProfile([]);
  prof.feedbackCount = 5;
  for (const [k, v] of Object.entries(jamieLikes)) prof.features[k] = { feature: k, learned: v, effective: v, support: 3, positive: [], negative: [] };
  return {
    people: [{ id: 1, name: 'Jamie' }],
    personProfiles: new Map([[1, prof]]),
    personRatings: new Map(ratings.map((r) => [`movie:${r.id}`, [{ personId: 1, mediaType: 'movie', id: r.id, title: '', rating: r.rating, thumb: 0 }]])),
  } as never;
}

describe('Watching alone', () => {
  const horror = title(1, 80, { 'genre:Horror': 1 });
  const romcom = title(2, 82, { 'genre:Romance': 1, 'genre:Comedy': 1 });
  const plain = title(3, 78, { 'genre:Drama': 1 });

  it('puts what the family would not pick ahead of what they would', () => {
    const ctx = ctxWith({ 'genre:Romance': 0.8, 'genre:Comedy': 0.6, 'genre:Horror': -0.7 });
    const { items, reasons } = soloOrder(ctx, [romcom, horror, plain]);
    expect(items.map((t) => t.detail.id)).toEqual([1, 3, 2]);
    expect(reasons.get('movie:1')).toBe('Not Jamie’s kind of film');
    expect(reasons.get('movie:2')).toBe('Jamie might like this one too');
  });

  it('leaves out titles someone in the family rated well', () => {
    const ctx = ctxWith({}, [{ id: 1, rating: 8 }]);
    expect(soloOrder(ctx, [horror, plain]).items.map((t) => t.detail.id)).toEqual([3]);
  });

  it('says so when they rated it badly', () => {
    const ctx = ctxWith({}, [{ id: 1, rating: 3 }]);
    expect(familyFit(ctx, horror)).toEqual({ fit: 0, liked: false, reason: 'Jamie didn’t like it' });
  });

  it('a title that says nothing about their taste sits in the middle', () => {
    const ctx = ctxWith({ 'genre:Western': 0.9 });
    expect(familyFit(ctx, plain)?.fit).toBe(FIT_NEUTRAL);
  });
});

import { combineMany, type Profile } from '../recommend/profile';

const stat = (feature: string, effective: number) => ({ feature, learned: effective, effective, support: 3, positive: [], negative: [] });
const ref = (key: string, signal: number) => ({ key, title: key, signal, features: {}, rating: null, year: null, runtime: null });
const prof = (feats: [string, number][], liked: [string, number][], runtime?: [number, number]): Profile =>
  ({ features: Object.fromEntries(feats.map(([k, v]) => [k, stat(k, v)])), liked: liked.map(([k, s]) => ref(k, s)), disliked: [], feedbackCount: 10, runtimeRange: runtime, avoid: [] }) as unknown as Profile;

describe('picking for several people', () => {
  const dad = prof([['genre:Western', 0.8], ['genre:Drama', 0.4]], [['movie:1', 1], ['movie:2', 0.9]], [90, 130]);
  const mom = prof([['genre:Drama', 0.5], ['genre:Horror', -0.6]], [['movie:3', 1]], [85, 120]);
  const son = prof([['kw:superhero', 0.9], ['genre:Horror', 0.7]], [['movie:4', 1], ['movie:5', 0.95]], [100, 180]);
  const g = combineMany([dad, mom, son]);

  test('one person’s clear taste is not washed out by the others having no opinion', () => {
    // Only the son has an opinion on superhero films: kept strong enough to count as liked (> 0.1).
    expect(g.features['kw:superhero'].effective).toBeGreaterThan(0.5);
  });
  test('a strong dislike still vetoes for the group', () => {
    expect(g.features['genre:Horror'].effective).toBeLessThan(-0.3);
  });
  test('shared tastes stay strong', () => {
    expect(g.features['genre:Drama'].effective).toBeCloseTo(0.39, 2);
  });
  test('everyone’s favourites take turns', () => {
    expect(g.liked.slice(0, 3).map((r) => r.key)).toEqual(['movie:1', 'movie:3', 'movie:4']);
  });
  test('runtime range covers everyone', () => {
    expect(g.runtimeRange).toEqual([85, 180]);
  });
});

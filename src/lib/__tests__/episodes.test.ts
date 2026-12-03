import { epLabel, showProgress } from '../episodes';

const seasons = [
  { seasonNumber: 0, name: 'Specials', episodeCount: 5 },
  { seasonNumber: 1, name: 'Season 1', episodeCount: 3 },
  { seasonNumber: 2, name: 'Season 2', episodeCount: 2 },
];

describe('show progress', () => {
  test('not started: next is S1 E1, specials ignored', () => {
    expect(showProgress(seasons, new Set())).toEqual({ seen: 0, total: 5, next: { season: 1, episode: 1 } });
  });
  test('next comes after the furthest episode watched', () => {
    const p = showProgress(seasons, new Set(['1:1', '1:2', '1:3']));
    expect(p).toMatchObject({ seen: 3, next: { season: 2, episode: 1 } });
  });
  test('skipped earlier episode does not pull you back', () => {
    expect(showProgress(seasons, new Set(['1:1', '1:3'])).next).toEqual({ season: 2, episode: 1 });
  });
  test('all caught up', () => {
    expect(showProgress(seasons, new Set(['1:1', '1:2', '1:3', '2:1', '2:2'])).next).toBeNull();
  });
  test('label', () => {
    expect(epLabel(2, 5)).toBe('S2 E5');
  });
});

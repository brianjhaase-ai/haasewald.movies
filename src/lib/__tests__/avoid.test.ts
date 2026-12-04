jest.mock('@/lib/services', () => ({}));
jest.mock('../services', () => ({}));
jest.mock('../db', () => ({ sqliteCache: { get: jest.fn(), set: jest.fn() } }));
jest.mock('../db/repo', () => ({}));

/* eslint-disable import/first */
import { blockedTrait } from '../engine';
import { buildProfile } from '../recommend/profile';
import type { UserTitle } from '../types';

const kidsFilm = { 'genre:Animation': 1, 'genre:Family': 1, 'aspect:animated': 1, 'aspect:kids': 0.6 };
const nfm = (id: number, tags?: string[]) => ({ user: { mediaType: 'movie', id, title: `K${id}`, notInterested: true, tags } as UserTitle, features: kidsFilm });

describe('Never show me', () => {
  it('learns from turning the same kind down three times', () => {
    const p = buildProfile([nfm(1), nfm(2), nfm(3)]);
    expect(p.avoid.map((a) => a.trait).sort()).toEqual(['animated', 'kids']);
    expect(p.avoid[0].why).toBe('learned');
  });

  it('learns from a reason ticked twice', () => {
    const p = buildProfile([
      { user: { mediaType: 'movie', id: 9, title: 'Hero', notInterested: true, tags: ['superhero'] } as UserTitle, features: { 'genre:Action': 1 } },
      { user: { mediaType: 'movie', id: 10, title: 'Hero 2', notInterested: true, tags: ['superhero'] } as UserTitle, features: { 'genre:Action': 1 } },
    ]);
    expect(p.avoid.map((a) => a.trait)).toEqual(['superhero']);
  });

  it('does not block what you also like', () => {
    const liked = { user: { mediaType: 'movie', id: 5, title: 'Pixar', rating: 9 } as UserTitle, features: kidsFilm };
    expect(buildProfile([nfm(1), nfm(2), nfm(3), liked]).avoid).toEqual([]);
  });

  it('follows what you said directly, both ways', () => {
    expect(buildProfile([], [{ feature: 'aspect:kids', weight: -0.8 }]).avoid).toEqual([{ trait: 'kids', why: 'you', count: 0 }]);
    expect(buildProfile([nfm(1), nfm(2), nfm(3)], [{ feature: 'aspect:animated', weight: 0 }]).avoid.map((a) => a.trait)).toEqual(['kids']);
  });

  it('hides matching titles unless you asked for that genre', () => {
    const p = buildProfile([], [{ feature: 'aspect:animated', weight: -0.8 }]);
    const t = { features: kidsFilm, detail: {} } as unknown as Parameters<typeof blockedTrait>[0];
    expect(blockedTrait(t, p)).toBe('animated');
    expect(blockedTrait(t, p, [16])).toBeNull();
    expect(blockedTrait({ features: { 'genre:Drama': 1 }, detail: {} } as unknown as Parameters<typeof blockedTrait>[0], p)).toBeNull();
  });
});

jest.mock('@/lib/services', () => ({}));
jest.mock('../services', () => ({}));
jest.mock('../db', () => ({ sqliteCache: { get: jest.fn(), set: jest.fn() } }));
jest.mock('../db/repo', () => ({}));

/* eslint-disable import/first */
import { blockedTrait, favouriteGenres } from '../engine';
import { extractFeatures, ratedTier, withGenreHints } from '../recommend/features';
import { buildProfile } from '../recommend/profile';
import { parseIntent } from '../search/intent';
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

  it('sorts US ratings into four steps', () => {
    expect(['G', 'TV-Y7', 'PG', 'TV-PG', 'PG-13', 'TV-14', 'R', 'NC-17', 'TV-MA', 'NR', ''].map(ratedTier)).toEqual(
      ['g', 'g', 'pg', 'pg', 'pg13', 'pg13', 'r', 'r', 'r', null, null],
    );
  });

  it('learns not to show G films from turning them down', () => {
    const g = (id: number) => ({ user: { mediaType: 'movie', id, title: `G${id}`, notInterested: true } as UserTitle, features: { 'genre:Drama': 1, 'rated:g': 0.5 } });
    const r = { user: { mediaType: 'movie', id: 50, title: 'R film', rating: 9 } as UserTitle, features: { 'genre:Drama': 1, 'rated:r': 0.5 } };
    const p = buildProfile([g(1), g(2), g(3), r]);
    expect(p.avoid.map((a) => a.trait)).toEqual(['rated-g']);
    const t = (rated: string) => ({ features: { 'genre:Drama': 1, [`rated:${rated}`]: 0.5 }, detail: {} }) as unknown as Parameters<typeof blockedTrait>[0];
    expect(blockedTrait(t('g'), p)).toBe('rated-g');
    expect(blockedTrait(t('r'), p)).toBeNull();
  });

  it('blocks a rating you tick yourself', () => {
    const p = buildProfile([], [{ feature: 'rated:pg', weight: -0.8 }]);
    expect(p.avoid).toEqual([{ trait: 'rated-pg', why: 'you', count: 0 }]);
  });

  it('reads the rating from title details', () => {
    const d = { genres: [], keywords: [], directors: [], creators: [], writers: [], cast: [], originCountries: [], mediaType: 'movie', certification: 'PG-13' };
    expect(extractFeatures(d as unknown as Parameters<typeof extractFeatures>[0])['rated:pg13']).toBe(0.5);
  });

  it('gives old saved titles the traits their genres imply', () => {
    expect(withGenreHints({ 'genre:Fantasy': 1 })['aspect:fantasy']).toBeGreaterThan(0);
  });
});

describe('Search › Filters › Traits', () => {
  /* eslint-disable @typescript-eslint/no-require-imports */
  const { traitsOk } = require('../engine') as typeof import('../engine');
  const { describeCriteria } = require('../search/criteria') as typeof import('../search/criteria');
  const { NOT_FOR_ME_LABEL } = require('../notForMe') as typeof import('../notForMe');

  it('keeps titles with what you look for and drops what you avoid', () => {
    const war = { 'aspect:violent': 0.6, 'aspect:dark-tone': 0.6 };
    const romcom = { 'aspect:romantic': 0.5, 'aspect:funny': 0.6 };
    expect(traitsOk(war, ['violent'], [])).toBe(true);
    expect(traitsOk(romcom, ['violent'], [])).toBe(false);
    expect(traitsOk(war, [], ['romantic'])).toBe(true);
    expect(traitsOk(romcom, [], ['romantic'])).toBe(false);
    expect(traitsOk(romcom, [], [])).toBe(true);
  });

  it('says what the traits filter does in the search summary', () => {
    expect(describeCriteria({ mediaType: 'movie', wantTraits: ['violent'], avoidTraits: ['romantic', 'sad'] }, String)).toBe('Movies · with violence · no romance/sad');
  });

  it('no longer lists those traits as reasons for "Not for me"', () => {
    for (const k of ['violent', 'gross', 'scary', 'sexual', 'dark-tone', 'sad', 'romantic', 'action-heavy']) expect(NOT_FOR_ME_LABEL[k]).toBeUndefined();
    expect(NOT_FOR_ME_LABEL.kids).toBe('Made for kids');
  });
});

describe('Home rows', () => {
  /* eslint-disable @typescript-eslint/no-require-imports */
  const { homeOrder } = require('../engine') as typeof import('../engine');
  const t = (id: number, score: number, genre = 18) =>
    ({ key: `movie:${id}`, breakdown: { score }, detail: { genreIds: [genre] } }) as unknown as Parameters<typeof homeOrder>[0][number];

  it('puts the best match first and leaves out weak ones', () => {
    const items = [t(1, 33), t(2, 90), t(3, 70), t(4, 50), t(5, 80), t(6, 60), t(7, 65), t(8, 40)];
    expect(homeOrder(items).map((x) => x.breakdown.score)).toEqual([90, 80, 70, 65, 60, 50]);
  });

  it('keeps a short row filled to 6, best first', () => {
    expect(homeOrder([t(1, 33), t(2, 90), t(3, 20), t(4, 40)]).map((x) => x.breakdown.score)).toEqual([90, 40, 33, 20]);
  });

  it('mixes genres only among strong matches', () => {
    const items = [t(1, 95), t(2, 94), t(3, 93), t(4, 92), t(5, 91), t(6, 70, 35), t(7, 50, 99)];
    const out = homeOrder(items, { variety: true }).map((x) => x.breakdown.score);
    expect(out).toEqual([95, 94, 93, 92, 70, 91, 50]);
  });
});

describe('Searching a person by name', () => {
  /* eslint-disable @typescript-eslint/no-require-imports */
  const { isPersonName } = require('../engine') as typeof import('../engine');
  const { normalizeCredits } = require('../api/tmdb') as typeof import('../api/tmdb');

  it('recognises a typed name, with or without accents and middle names', () => {
    expect(isPersonName('denis villeneuve', 'Denis Villeneuve')).toBe(true);
    expect(isPersonName('Alejandro Inarritu', 'Alejandro González Iñárritu')).toBe(true);
    expect(isPersonName('villeneuve', 'Denis Villeneuve')).toBe(false);
    expect(isPersonName('no country', 'Denis Villeneuve')).toBe(false);
  });

  it('lists what they directed, wrote and acted in, most popular first', () => {
    const cr = normalizeCredits({
      crew: [
        { id: 1, media_type: 'movie', title: 'Small', job: 'Director', department: 'Directing', popularity: 5 },
        { id: 2, media_type: 'movie', title: 'Big', job: 'Director', department: 'Directing', popularity: 50 },
        { id: 2, media_type: 'movie', title: 'Big', job: 'Screenplay', department: 'Writing', popularity: 50 },
        { id: 3, media_type: 'movie', title: 'Made', job: 'Producer', department: 'Production', popularity: 90 },
      ],
      cast: [
        { id: 4, media_type: 'movie', title: 'Cameo', character: 'Man', popularity: 9 },
        { id: 5, media_type: 'tv', name: 'Talk Show', character: 'Self', popularity: 99 },
      ],
    });
    expect(cr.directed.map((t) => t.title)).toEqual(['Big', 'Small']);
    expect(cr.wrote.map((t) => t.title)).toEqual(['Big']);
    expect(cr.acted.map((t) => t.title)).toEqual(['Cameo']);
  });

  it('reads "sexy … thriller or horror" as either genre with sex/nudity', () => {
    const it2 = parseIntent('I want a sexy thriller or horror under 100 mins movie');
    expect(it2.genres).toEqual(expect.arrayContaining(['Thriller', 'Horror']));
    expect(it2.genreMode).toBe('any');
    expect(it2.traits).toContain('sexual');
    expect(parseIntent('a thriller and horror').genreMode).toBeUndefined();
    expect(parseIntent('a thriller with no nudity').avoidTraits).toContain('sexual');
  });

  it('Pick for tonight searches the genres you clearly like, strongest first', () => {
    const p = buildProfile([]);
    const f = (feature: string, effective: number) => ({ feature, learned: effective, effective, support: 3, positive: [], negative: [] });
    p.features = { 'genre:Horror': f('genre:Horror', 0.7), 'genre:Thriller': f('genre:Thriller', 0.3), 'genre:Family': f('genre:Family', -0.2), 'genre:Drama': f('genre:Drama', 0.05), 'kw:ghost': f('kw:ghost', 0.9) };
    expect(favouriteGenres(p)).toEqual(['Horror', 'Thriller']);
  });
});

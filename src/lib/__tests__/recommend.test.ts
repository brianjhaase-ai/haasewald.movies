import { normalizeDetail } from '../api/tmdb';
import { extractFeatures, similarity , suggestTags } from '../recommend/features';
import { buildProfile, signalFor } from '../recommend/profile';
import { DEFAULT_WEIGHTS, explain, qualityScore, scoreCandidate, type Candidate } from '../recommend/score';
import type { TitleDetail, UserTitle } from '../types';


function movie(id: number, title: string, o: Partial<{ genres: string[]; keywords: string[]; director: string; cast: string[]; year: number; runtime: number; lang: string }>): TitleDetail {
  const genreIds: Record<string, number> = { Crime: 80, Thriller: 53, Drama: 18, Western: 37, Comedy: 35, Romance: 10749 };
  return normalizeDetail(
    {
      id,
      title,
      release_date: `${o.year ?? 2015}-05-01`,
      genres: (o.genres ?? []).map((g) => ({ id: genreIds[g] ?? 1, name: g })),
      runtime: o.runtime ?? 110,
      original_language: o.lang ?? 'en',
      vote_average: 7.5,
      vote_count: 5000,
      popularity: 40,
      credits: {
        cast: (o.cast ?? []).map((n, i) => ({ id: 1000 + i + id * 10, name: n, character: 'x' })),
        crew: o.director ? [{ id: 9000 + id, name: o.director, job: 'Director', department: 'Directing' }] : [],
      },
      keywords: { keywords: (o.keywords ?? []).map((k, i) => ({ id: i + 1, name: k })) },
      production_countries: [{ iso_3166_1: 'US' }],
    },
    'movie',
  );
}

const windRiver = movie(1, 'Wind River', { genres: ['Crime', 'Thriller', 'Drama'], keywords: ['fbi', 'murder', 'snow', 'native american reservation'], director: 'Taylor Sheridan', cast: ['Jeremy Renner', 'Elizabeth Olsen'], year: 2017 });
const sicario = movie(2, 'Sicario', { genres: ['Crime', 'Thriller', 'Drama'], keywords: ['fbi', 'drug cartel', 'border', 'mexico'], director: 'Denis Villeneuve', cast: ['Emily Blunt', 'Benicio del Toro'], year: 2015 });
const hellOrHigh = movie(3, 'Hell or High Water', { genres: ['Crime', 'Western', 'Drama'], keywords: ['bank robbery', 'texas', 'brother', 'neo-western'], director: 'David Mackenzie', cast: ['Chris Pine', 'Jeff Bridges'], year: 2016 });
const slowCrime = movie(4, 'Slow Crime Movie', { genres: ['Crime', 'Drama'], keywords: ['slow burn', 'murder'], director: 'Someone Slow', cast: ['A', 'B'], year: 2019, runtime: 160 });
const romCom = movie(5, 'Rom Com', { genres: ['Comedy', 'Romance'], keywords: ['falling in love', 'wedding'], director: 'Rom Dir', cast: ['C', 'D'], year: 2012 });
const borderThriller = movie(6, 'Border Thriller', { genres: ['Crime', 'Thriller'], keywords: ['border', 'drug cartel', 'fbi'], director: 'Denis Villeneuve', cast: ['X', 'Y'], year: 2021 });
const slowThriller = movie(7, 'Another Slow Burn', { genres: ['Crime', 'Thriller'], keywords: ['slow burn', 'meditative'], director: 'Other', cast: ['P', 'Q'], year: 2020, runtime: 150 });

const u = (t: TitleDetail, patch: Partial<UserTitle>): UserTitle => ({ mediaType: 'movie', id: t.id, title: t.title, year: t.year, ...patch });
const entry = (t: TitleDetail, patch: Partial<UserTitle>) => ({ user: u(t, patch), features: extractFeatures(t), runtime: t.runtime });
const cand = (t: TitleDetail, extra: Partial<Candidate> = {}): Candidate => ({
  key: `movie:${t.id}`,
  title: t.title,
  features: extractFeatures(t),
  year: t.year,
  runtime: t.runtime,
  mediaType: 'movie',
  tmdbRating: t.tmdbRating,
  tmdbVotes: t.tmdbVotes,
  popularity: t.popularity,
  availability: 'included',
  includedProviders: ['Netflix'],
  ...extra,
});

describe('signals', () => {
  test('rating maps to -1..1 and favorite boosts', () => {
    expect(signalFor(u(windRiver, { rating: 10 }))).toBeCloseTo(1);
    expect(signalFor(u(windRiver, { rating: 1 }))).toBeCloseTo(-1);
    expect(signalFor(u(windRiver, { thumb: -1 }))).toBeCloseTo(-0.7);
    expect(signalFor(u(windRiver, { rating: 7, favorite: true }))).toBeGreaterThan(signalFor(u(windRiver, { rating: 7 }))!);
    expect(signalFor(u(windRiver, { watchlist: true }))).toBeCloseTo(0.25);
    expect(signalFor(u(windRiver, {}))).toBeNull();
  });
});

describe('profile learning', () => {
  test('liking crime dramas makes Crime positive and builds liked list', () => {
    const p = buildProfile([entry(windRiver, { rating: 9 }), entry(sicario, { rating: 8 }), entry(hellOrHigh, { rating: 9 })]);
    expect(p.features['genre:Crime'].effective).toBeGreaterThan(0.5);
    expect(p.features['genre:Crime'].support).toBe(3);
    expect(p.liked.map((l) => l.title)).toContain('Wind River');
    // Single-title features are damped (needs >= 2 titles for full strength).
    expect(p.features['director:Taylor Sheridan'].effective).toBeLessThan(p.features['genre:Crime'].effective);
  });

  test('disliking a crime film BECAUSE it is slow mostly blames pacing, not the genre', () => {
    const base = [entry(windRiver, { rating: 9 }), entry(sicario, { rating: 8 })];
    const withReason = buildProfile([...base, entry(slowCrime, { rating: 3, tags: ['slow-pacing'] })]);
    const noReason = buildProfile([...base, entry(slowCrime, { rating: 3 })]);
    expect(withReason.features['aspect:slow-pacing'].effective).toBeLessThan(-0.3);
    expect(withReason.features['genre:Crime'].effective).toBeGreaterThan(noReason.features['genre:Crime'].effective);
    expect(withReason.features['genre:Crime'].effective).toBeGreaterThan(0);
  });

  test('"liked the acting, hated the ending" separates the two', () => {
    const p = buildProfile([entry(sicario, { rating: 7, tags: ['great-acting', 'weak-ending'] })]);
    expect(p.features['aspect:great-acting'].effective).toBeGreaterThan(0);
    expect(p.features['aspect:weak-ending'].effective).toBeLessThan(0);
    expect(p.features['cast:Emily Blunt'].effective).toBeGreaterThan(0);
  });

  test('overrides: mute and manual weight', () => {
    const p = buildProfile([entry(windRiver, { rating: 9 }), entry(sicario, { rating: 9 })], [
      { feature: 'genre:Crime', muted: true },
      { feature: 'genre:Western', weight: 0.9 },
    ]);
    expect(p.features['genre:Crime'].effective).toBe(0);
    expect(p.features['genre:Crime'].learned).toBeGreaterThan(0);
    expect(p.features['genre:Western'].effective).toBe(0.9);
  });

  test('deterministic', () => {
    const a = buildProfile([entry(windRiver, { rating: 9 }), entry(romCom, { thumb: -1 })]);
    const b = buildProfile([entry(windRiver, { rating: 9 }), entry(romCom, { thumb: -1 })]);
    expect(JSON.stringify(a)).toBe(JSON.stringify(b));
  });
});

describe('scoring and explanations', () => {
  const p = buildProfile([
    entry(windRiver, { rating: 9 }),
    entry(sicario, { rating: 8 }),
    entry(romCom, { rating: 2 }),
    entry(slowCrime, { rating: 3, tags: ['slow-pacing'] }),
  ]);

  test('similar crime thriller outranks rom-com and slow-burn', () => {
    const good = scoreCandidate(cand(borderThriller), p);
    const bad = scoreCandidate(cand(movie(8, 'Another RomCom', { genres: ['Comedy', 'Romance'], keywords: ['wedding'], year: 2013 })), p);
    const slow = scoreCandidate(cand(slowThriller), p);
    expect(good.score).toBeGreaterThan(bad.score);
    expect(good.score).toBeGreaterThan(slow.score);
    expect(good.bestMatch?.ref.title).toBe('Sicario');
  });

  test('availability weight matters', () => {
    const inc = scoreCandidate(cand(borderThriller), p).score;
    const rent = scoreCandidate(cand(borderThriller, { availability: 'rent', includedProviders: [] }), p).score;
    expect(inc).toBeGreaterThan(rent);
  });

  test('popularity is not the primary factor', () => {
    const lowPop = scoreCandidate(cand(borderThriller, { popularity: 1 }), p).score;
    const highPop = scoreCandidate(cand(borderThriller, { popularity: 1000 }), p).score;
    expect(highPop - lowPop).toBeLessThan(8);
  });

  test('explanations reference real liked titles and shared features', () => {
    const c = cand(borderThriller);
    const b = scoreCandidate(c, p);
    const text = explain(c, b, p).join(' ');
    expect(text).toMatch(/Sicario \(8\/10\)/);
    expect(text).toMatch(/Included with Netflix/);
    expect(text).not.toMatch(/Wind River.*Wind River/);
  });

  test('IMDb quality used when present, labelled correctly', () => {
    expect(qualityScore({ imdbRating: 8.5, imdbVotes: 500000 }).source).toBe('imdb');
    expect(qualityScore({ tmdbRating: 7, tmdbVotes: 100 }).source).toBe('tmdb');
    expect(qualityScore({}).source).toBe('none');
    // Few votes are shrunk toward the prior.
    expect(qualityScore({ tmdbRating: 9.5, tmdbVotes: 3 }).q).toBeLessThan(qualityScore({ tmdbRating: 8.5, tmdbVotes: 5000 }).q);
  });

  test('weights change outcomes', () => {
    const c = cand(borderThriller, { availability: 'rent', includedProviders: [] });
    const a = scoreCandidate(c, p, DEFAULT_WEIGHTS).score;
    const b = scoreCandidate(c, p, { ...DEFAULT_WEIGHTS, availability: 0 }).score;
    expect(b).toBeGreaterThan(a);
  });

  test('similarity ignores structural features', () => {
    const s = similarity(extractFeatures(windRiver), extractFeatures(sicario));
    expect(s.shared).toContain('genre:Crime');
    expect(s.shared).not.toContain('lang:en');
  });
});
describe('feedback text -> suggested tags', () => {
  test('acting good, ending bad', () => {
    const s = suggestTags('Loved the acting but the ending fell flat.');
    expect(s).toContain('great-acting');
    expect(s).toContain('weak-ending');
    expect(s).not.toContain('bad-acting');
  });
  test('slow and too long', () => {
    expect(suggestTags('Way too slow, and too long')).toEqual(expect.arrayContaining(['slow-pacing', 'too-long']));
  });
  test('nothing from empty', () => {
    expect(suggestTags('')).toEqual([]);
  });
});

import { combineProfiles } from '../recommend/profile';
describe('household: combined taste', () => {
  test('averages likes, but a strong dislike by either person wins', () => {
    const me = buildProfile([entry(windRiver, { rating: 9 }), entry(sicario, { rating: 9 }), entry(romCom, { rating: 1 })]);
    const her = buildProfile([entry(romCom, { rating: 9 }), entry(sicario, { rating: 2 }), entry(hellOrHigh, { rating: 2 })]);
    const both = combineProfiles(me, her);
    expect(both.features['genre:Crime'].effective).toBeLessThan(me.features['genre:Crime'].effective);
    // She strongly dislikes Westerns; I have no opinion -> stays negative.
    expect(both.features['genre:Western'].effective).toBeLessThan(-0.3);
    expect(both.liked.map((l) => l.title).sort()).toEqual(['Rom Com', 'Sicario', 'Wind River'].sort());
  });
});

import { buildProfile } from '../recommend/profile';
import { EMPTY_INTENT, parseIntent } from '../search/intent';

// A stand-in for the phone's built-in AI: answers are queued per test.
const answers: (string | Error)[] = [];
const prompts: string[] = [];
let status = 'available';
jest.mock('../../../modules/on-device-ai', () => ({
  OnDeviceAi: {
    status: jest.fn(async () => status),
    download: jest.fn(async () => 'available'),
    generate: jest.fn(async (prompt: string) => {
      prompts.push(prompt);
      const a = answers.shift() ?? '';
      if (a instanceof Error) throw a;
      return a;
    }),
  },
}));

// eslint-disable-next-line import/first
import { extractJson, mergePhoneIntent, phoneAiReady, phoneAnalyzeProfile, phoneInterpret, phoneSelect } from '../ai/phone';

const fake = (id: number) =>
  ({
    key: `movie:${id}`,
    detail: { id, title: `T${id}`, year: 2020, mediaType: 'movie', genres: [{ id: 80, name: 'Crime' }], runtime: 100, directors: [], cast: [], keywords: [], overview: 'A heist.', tmdbRating: 7, tmdbVotes: 10 },
    availability: { best: 'included', includedProviders: ['Netflix'] },
    breakdown: { score: 70 },
    explanation: [],
    ratings: null,
  }) as never;

beforeEach(() => {
  answers.length = 0;
  prompts.length = 0;
  status = 'available';
});

describe('phone AI', () => {
  test('reads JSON even when wrapped in code fences or extra words', () => {
    expect(extractJson('Sure!\n```json\n{"a": 1}\n```')).toEqual({ a: 1 });
    expect(extractJson('no json here')).toBeNull();
    expect(extractJson('{broken')).toBeNull();
  });

  test('its filters are merged with the built-in reader, dropping anything unknown', () => {
    const base = parseIntent('a funny movie');
    const out = mergePhoneIntent(base, { genres: ['Sci-Fi', 'Made Up'], traits: ['twisty', 'nope'], runtimeMax: 120, yearFrom: 3000, count: 99, mediaType: 'tv' });
    expect(out.genres).toEqual(['Science Fiction']);
    expect(out.traits).toEqual(['twisty']);
    expect(out.runtimeMax).toBe(120);
    expect(out.yearFrom).toBe(base.yearFrom); // 3000 is not a real year: ignored
    expect(out.count).toBe(base.count); // out of range: ignored
    expect(out.mediaType).toBe('tv');
    expect(mergePhoneIntent(base, null)).toBe(base);
  });

  test('understands a request (one short prompt with the request in it)', async () => {
    answers.push('{"genres": ["Crime"], "runtimeMax": 120, "keywords": ["heist"]}');
    const it = await phoneInterpret('a heist movie under 2 hours', { ...EMPTY_INTENT }, null);
    expect(it.genres).toEqual(['Crime']);
    expect(it.keywords).toEqual(['heist']);
    expect(prompts[0]).toContain('Request: a heist movie under 2 hours');
    expect(prompts[0].length).toBeLessThan(4000);
  });

  test('picks only from the real candidates', async () => {
    answers.push('{"intro": "Heists!", "picks": [{"id": "c2", "reason": "fits"}, {"id": "c9", "reason": "made up"}]}');
    const r = await phoneSelect('heist', { ...EMPTY_INTENT, count: 3 }, [fake(1), fake(2)], buildProfile([]));
    expect(r.picks.map((p) => p.title.key)).toEqual(['movie:2']);
    expect(r.dropped).toBe(1);
    expect(r.intro).toBe('Heists!');
  });

  test('when Google’s filter refuses, it asks again without the wording or plot summaries', async () => {
    answers.push(new Error('GenAiException: [ErrorCode 4] Request doesn\'t pass certain policy check.'));
    answers.push('{"intro": "Two picks", "picks": [{"id": "c1", "reason": "fits"}]}');
    const r = await phoneSelect('a sexy thriller', { ...EMPTY_INTENT, count: 3 }, [fake(1), fake(2)], buildProfile([]));
    expect(r.picks.map((p) => p.title.key)).toEqual(['movie:1']);
    expect(prompts[1]).not.toContain('sexy');
    expect(prompts[1]).not.toContain('A heist.');
  });

  test('a second refusal says so plainly', async () => {
    answers.push(new Error('[ErrorCode 4] policy check'), new Error('[ErrorCode 4] policy check'));
    await expect(phoneSelect('x', { ...EMPTY_INTENT, count: 3 }, [fake(1)], buildProfile([]))).rejects.toThrow(/content filter/);
  });

  test('"or" between genres means either one', async () => {
    answers.push('{"genres": ["Thriller", "Horror"]}');
    const out = await phoneInterpret('a sexy thriller or horror movie', parseIntent('a sexy thriller or horror movie'), null);
    expect(out.genreMode).toBe('any');
    expect(out.traits).toContain('sexual');
  });

  test('an unreadable answer is an error (the app then falls back)', async () => {
    answers.push('I think T1 is great.');
    await expect(phoneSelect('heist', { ...EMPTY_INTENT, count: 3 }, [fake(1)], buildProfile([]))).rejects.toThrow(/couldn’t read/);
  });

  test('taste review: summary plus only real feature suggestions', async () => {
    const p = buildProfile([]);
    p.features['genre:Crime'] = { feature: 'genre:Crime', effective: 0.6, support: 3, positive: [], negative: [] } as never;
    answers.push('You like crime stories.');
    answers.push('{"suggestions": [{"feature": "genre:Crime", "direction": "reduce", "reason": "too strong"}, {"feature": "genre:Bogus", "direction": "boost"}]}');
    const a = await phoneAnalyzeProfile(p, []);
    expect(a.summary).toBe('You like crime stories.');
    expect(a.suggestions).toEqual([{ feature: 'genre:Crime', direction: 'reduce', reason: 'too strong' }]);
  });

  test('ready only when the phone has it', async () => {
    expect(await phoneAiReady()).toBe(true);
    status = 'unavailable';
    expect(await phoneAiReady()).toBe(false);
    status = 'downloadable';
    expect(await phoneAiReady()).toBe(true); // the (stand-in) download finishes
  });
});

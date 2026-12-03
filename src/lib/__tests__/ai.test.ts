import { interpret, selectAndExplain } from '../ai/assistant';
import { buildProfile } from '../recommend/profile';

/** Fake Messages API: captures the request and returns the given JSON text as the answer. */
function mockAnthropic(answer: unknown, stop_reason = 'end_turn') {
  const calls: { url: string; headers: Record<string, string>; body: Record<string, unknown> }[] = [];
  const fetchMock = jest.fn(async (url: string, init: RequestInit) => {
    const headers: Record<string, string> = {};
    new Headers(init.headers as HeadersInit).forEach((v, k) => (headers[k] = v));
    calls.push({ url: String(url), headers, body: JSON.parse(String(init.body)) });
    return new Response(
      JSON.stringify({
        id: 'msg_1',
        type: 'message',
        role: 'assistant',
        model: 'claude-opus-5-5',
        content: [{ type: 'text', text: JSON.stringify(answer) }],
        stop_reason,
        usage: { input_tokens: 10, output_tokens: 10 },
      }),
      { status: 200, headers: { 'content-type': 'application/json', 'request-id': 'req_1' } },
    );
  });
  (globalThis as { fetch: unknown }).fetch = fetchMock;
  return calls;
}

const intentAnswer = {
  mediaType: 'movie', genres: ['Crime', 'Bogus'], excludeGenres: [], keywords: ['neo-noir'], traits: ['dark-tone', 'nope'], avoidTraits: [],
  yearFrom: 2011, yearTo: null, runtimeMax: 120, runtimeMin: null, minImdb: 7, minRating: null, people: [], similarTo: [],
  similarToTopRated: null, language: null, includeWatched: false, broadAppeal: false, count: 40, notes: [],
};

describe('Claude client (mocked HTTP)', () => {
  test('interpret sends structured-output request with fallbacks and sanitizes the answer', async () => {
    const calls = mockAnthropic(intentAnswer);
    const it = await interpret('sk-ant-api03-test', 'claude-opus-5-5', 'gritty crime after 2010 under 2h imdb 7+', buildProfile([]), null);
    expect(calls).toHaveLength(1);
    const c = calls[0];
    expect(c.url).toBe('https://api.anthropic.com/v1/messages');
    expect(c.headers['authorization']).toBe('Bearer sk-ant-api03-test');
    expect(c.headers['anthropic-beta']).toContain('server-side-fallback-2026-07-01');
    expect(c.body.model).toBe('claude-opus-5-5');
    expect(c.body.fallbacks).toBe('default');
    expect((c.body.output_config as { format: { type: string } }).format.type).toBe('json_schema');
    // Unknown genres/traits dropped, count clamped.
    expect(it.genres).toEqual(['Crime']);
    expect(it.traits).toEqual(['dark-tone']);
    expect(it.count).toBe(25);
  });

  test('haiku requests omit server-side fallbacks', async () => {
    const calls = mockAnthropic(intentAnswer);
    await interpret('sk-ant-api03-test', 'claude-haiku-5-5', 'x', buildProfile([]), null);
    expect(calls[0].body.fallbacks).toBeUndefined();
  });

  test('selection keeps only real candidates', async () => {
    mockAnthropic({ intro: 'ok', picks: [{ id: 'c2', reason: 'fits' }, { id: 'c9', reason: 'made up' }] });
    const fake = (id: number) =>
      ({
        key: `movie:${id}`,
        detail: { id, title: `T${id}`, year: 2020, mediaType: 'movie', genres: [], directors: [], cast: [], keywords: [], overview: '', tmdbRating: 7, tmdbVotes: 10 },
        availability: { best: 'included', includedProviders: ['Netflix'] },
        breakdown: { score: 70 },
        explanation: [],
        ratings: null,
      }) as never;
    const r = await selectAndExplain('sk-ant-api03-test', 'claude-opus-5-5', 'q', { ...intentAnswer, count: 5 } as never, [fake(1), fake(2)], buildProfile([]));
    expect(r.picks).toHaveLength(1);
    expect(r.picks[0].title.key).toBe('movie:2');
    expect(r.dropped).toBe(1);
  });

  test('refusal surfaces as an error, not as data', async () => {
    mockAnthropic(intentAnswer, 'refusal');
    await expect(interpret('sk-ant-api03-test', 'claude-opus-5-5', 'x', buildProfile([]), null)).rejects.toThrow(/declined/);
  });
});

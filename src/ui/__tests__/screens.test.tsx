/**
 * Render smoke tests: every screen renders with realistic data and with empty data,
 * using the real engine/recommender over a fake data layer (no network, no SQLite).
 */
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import React from 'react';

// ---------- fake data layer ----------
jest.mock('expo-router', () => {
  const React = require('react');
  return {
    router: { push: jest.fn(), back: jest.fn(), replace: jest.fn(), canGoBack: () => true },
    useLocalSearchParams: () => (global as any).__params ?? {},
    useRootNavigationState: () => ({ key: 'root' }),
    Link: ({ children }: any) => children,
    Stack: Object.assign(({ children }: any) => React.createElement(React.Fragment, null, children), { Screen: () => null }),
    Tabs: Object.assign(({ children }: any) => React.createElement(React.Fragment, null, children), { Screen: () => null }),
    DarkTheme: { colors: {} },
    ThemeProvider: ({ children }: any) => children,
  };
});

jest.mock('@/lib/updatesIo', () => ({
  checkNow: jest.fn(async () => null),
  currentVersion: () => '0.1.1',
  downloadAndInstall: jest.fn(),
}));

jest.mock('@/lib/secrets', () => {
  const actual = jest.requireActual('@/lib/secrets');
  return { ...actual, getSecret: jest.fn(async (n: string) => (n === 'tmdb' ? 'eyJtest' : null)), setSecret: jest.fn() };
});

jest.mock('@/lib/db', () => ({ getDb: jest.fn(async () => ({})), pruneCache: jest.fn(async () => {}), clearCache: jest.fn(async () => {}), sqliteCache: { get: async () => null, set: async () => {} } }));

jest.mock('@/lib/db/repo', () => {
  const actual = jest.requireActual('@/lib/db/repo');
  const { emitChange } = jest.requireActual('@/lib/events');
  // Always read the current fake state (tests replace it between runs).
  const S = () => (global as any).__repo;
  return {
    AI_MODELS: actual.AI_MODELS,
    DEFAULT_SETTINGS: actual.DEFAULT_SETTINGS,
    getSettings: async () => S().settings,
    updateSettings: async (p: any) => {
      S().settings = { ...S().settings, ...p };
      emitChange('settings');
      return S().settings;
    },
    invalidateSettingsCache: () => {},
    getSubscriptions: async () => S().subs,
    setSubscribed: async (s: any, on: boolean) => {
      S().subs = on ? [...S().subs, s] : S().subs.filter((x: any) => x.providerId !== s.providerId);
      emitChange('subscriptions');
    },
    getUserTitle: async (mt: string, id: number) => S().users.find((u: any) => u.mediaType === mt && u.id === id) ?? null,
    getAllUserTitles: async () => S().users,
    upsertUserTitle: async (mt: string, id: number, patch: any) => {
      const cur = S().users.find((u: any) => u.mediaType === mt && u.id === id);
      const next = { ...(cur ?? { mediaType: mt, id }), ...patch };
      S().users = [...S().users.filter((u: any) => u !== cur), next];
      emitChange('user');
      return next;
    },
    getHistory: async () => [{ id: 1, mediaType: 'movie', tmdbId: 1, title: 'Wind River', event: 'rating', value: 9, at: '2026-12-01T00:00:00Z' }],
    saveTitleFeatures: async () => {},
    getAllTitleFeatures: async () => S().features,
    getOverrides: async () => [],
    setOverride: async () => {},
    getSavedSearches: async () => [],
    saveSearch: async () => {},
    deleteSavedSearch: async () => {},
    getAssistantMessages: async () => [],
    addAssistantMessage: async () => {},
    clearAssistantMessages: async () => {},
    getEpisodesSeen: async (tvId: number) => new Set(S().episodes.filter((e: any) => e.tvId === tvId).map((e: any) => `${e.season}:${e.episode}`)),
    getEpisodeCounts: async () => {
      const m = new Map();
      for (const e of S().episodes) m.set(e.tvId, { count: (m.get(e.tvId)?.count ?? 0) + 1, lastAt: '2026-12-01' });
      return m;
    },
    setEpisodesSeen: async (tvId: number, eps: any[], seen: boolean) => {
      const k = (e: any) => `${tvId}:${e.season}:${e.episode}`;
      const drop = new Set(eps.map(k));
      S().episodes = S().episodes.filter((e: any) => !drop.has(`${e.tvId}:${e.season}:${e.episode}`));
      if (seen) S().episodes = [...S().episodes, ...eps.map((e) => ({ tvId, season: e.season, episode: e.episode }))];
      emitChange('user');
    },
    getPeople: async () => S().people,
    addPerson: async (name: string) => {
      S().people = [...S().people, { id: S().people.length + 1, name }];
      emitChange('profile');
    },
    renamePerson: async () => {},
    removePerson: async () => {},
    getPersonRatings: async () => S().personRatings,
    setPersonRating: async (personId: number, mediaType: string, id: number, title: string, rating: number | null, thumb: number) => {
      S().personRatings = [...S().personRatings.filter((r: any) => !(r.personId === personId && r.id === id)), { personId, mediaType, id, title, rating, thumb }];
      emitChange('user');
    },
  };
});

jest.mock('@/lib/services', () => {
  const { normalizeDetail, normalizeProviders, normalizeSummary } = jest.requireActual('@/lib/api/tmdb');
  const raw = (id: number, title: string, genres: [number, string][], extra: any = {}) => ({
    id,
    title,
    release_date: '2017-08-04',
    overview: `${title} overview`,
    poster_path: '/p.jpg',
    backdrop_path: '/b.jpg',
    genres: genres.map(([gid, name]) => ({ id: gid, name })),
    genre_ids: genres.map(([gid]) => gid),
    runtime: 107,
    vote_average: 7.7,
    vote_count: 5000,
    popularity: 30,
    original_language: 'en',
    imdb_id: `tt${id}`,
    credits: { cast: [{ id: 10 + id, name: 'Jeremy Renner', character: 'Cory' }], crew: [{ id: 20 + id, name: 'Taylor Sheridan', job: 'Director', department: 'Directing' }] },
    keywords: { keywords: [{ id: 1, name: 'fbi' }, { id: 2, name: 'snow' }] },
    videos: { results: [{ key: 'abc', site: 'YouTube', type: 'Trailer', name: 'Trailer' }] },
    release_dates: { results: [{ iso_3166_1: 'US', release_dates: [{ certification: 'R' }] }] },
    'watch/providers': {
      results: {
        US: {
          link: 'https://tmdb/watch',
          flatrate: [{ provider_id: 528, provider_name: 'AMC+ Amazon Channel', logo_path: '/a.jpg' }],
          rent: [{ provider_id: 10, provider_name: 'Amazon Video', logo_path: '/v.jpg' }],
          ...extra,
        },
      },
    },
  });
  const catalog: Record<number, any> = {
    1: { ...raw(1, 'Wind River', [[80, 'Crime'], [53, 'Thriller']]), seasons: [{ season_number: 1, name: 'Season 1', episode_count: 3 }] },
    2: raw(2, 'Sicario', [[80, 'Crime'], [18, 'Drama']]),
    3: raw(3, 'Free Movie', [[37, 'Western']], { ads: [{ provider_id: 73, provider_name: 'Tubi TV', logo_path: '/t.jpg' }] }),
  };
  const list = (mt = 'movie') => Object.values(catalog).map((r) => normalizeSummary({ ...r, media_type: mt }, mt));
  const page = (mt = 'movie') => ({ page: 1, totalPages: 1, totalResults: 3, results: list(mt) });
  return {
    tmdb: {
      hasKey: async () => true,
      testKey: async () => true,
      genres: async () => [{ id: 80, name: 'Crime' }, { id: 53, name: 'Thriller' }, { id: 18, name: 'Drama' }, { id: 37, name: 'Western' }],
      providers: async () => [
        { provider_id: 526, provider_name: 'AMC+', logo_path: '/a.jpg', display_priority: 1 },
        { provider_id: 2100, provider_name: 'Amazon Prime Video with Ads', logo_path: '/p.jpg', display_priority: 2 },
        { provider_id: 350, provider_name: 'Apple TV', logo_path: '/ap.jpg', display_priority: 3 },
        { provider_id: 528, provider_name: 'AMC+ Amazon Channel', logo_path: '/a.jpg', display_priority: 50 },
        { provider_id: 73, provider_name: 'Tubi TV', logo_path: '/t.jpg', display_priority: 9 },
      ],
      regions: async () => [{ iso_3166_1: 'US', english_name: 'United States' }],
      search: async () => page(),
      discover: async (mt: string) => page(mt),
      detail: async (mt: string, id: number, region: string) => {
        const r = catalog[id] ?? catalog[1];
        return { detail: normalizeDetail(r, mt === 'tv' ? 'tv' : 'movie', region), availability: normalizeProviders(r['watch/providers'], region, Date.now()) };
      },
      watchProviders: async (_mt: string, id: number, region: string) => normalizeProviders(catalog[id]['watch/providers'], region),
      recommendations: async () => list(),
      similar: async () => list(),
      searchKeyword: async (q: string) => [{ id: 99, name: q }],
      searchPerson: async (q: string) => [{ id: 77, name: q }],
      trending: async () => list(),
      season: async (_tvId: number, season: number) =>
        [1, 2, 3].map((n) => ({ season, episode: n, name: `Episode ${n}`, overview: '', airDate: '2020-01-01', runtime: 45, stillPath: null })),
      findByImdbId: async (imdbId: string) => (imdbId === 'tt1' ? normalizeSummary({ ...catalog[1], media_type: 'movie' }, 'movie') : null),
    },
    omdb: { hasKey: async () => false, ratings: async () => null, testKey: async () => true },
    streamingAvailability: { hasKey: async () => false, lookup: async () => null },
  };
});

const { DEFAULT_SETTINGS } = jest.requireActual('@/lib/db/repo');

function resetRepo(kind: 'full' | 'empty') {
  (global as any).__repo = {
    settings: { ...DEFAULT_SETTINGS, onboarded: true },
    subs:
      kind === 'full'
        ? [
            { providerId: 526, name: 'AMC+', isChannel: false },
            { providerId: 73, name: 'Tubi TV', isChannel: false },
          ]
        : [],
    users:
      kind === 'full'
        ? [
            { mediaType: 'movie', id: 2, title: 'Sicario', rating: 9, watched: true, tags: ['great-acting'], feedback: 'Loved the acting' },
            { mediaType: 'movie', id: 3, title: 'Free Movie', watchlist: true, watchlistAddedAt: '2026-12-01' },
          ]
        : [],
    features: new Map(),
    people: [],
    personRatings: [],
    episodes: [],
  };
  // Drop the app's in-memory caches so each test starts from this data.
  jest.requireActual('@/lib/events').emitChange('restore');
}

async function settle() {
  await act(async () => {
    await new Promise((r) => setTimeout(r, 50));
  });
}

const SCREENS: [string, () => React.ComponentType, Record<string, string>][] = [
  ['Home', () => require('@/app/(tabs)/index').default, {}],
  ['Search', () => require('@/app/(tabs)/search').default, {}],
  ['Assistant', () => require('@/app/(tabs)/assistant').default, {}],
  ['Watchlist', () => require('@/app/(tabs)/watchlist').default, {}],
  ['Library', () => require('@/app/(tabs)/library').default, {}],
  ['Settings', () => require('@/app/(tabs)/settings').default, {}],
  ['Title', () => require('@/app/title/[type]/[id]').default, { type: 'movie', id: '1' }],
  ['Feedback', () => require('@/app/feedback/[type]/[id]').default, { type: 'movie', id: '1' }],
  ['Services', () => require('@/app/settings/services').default, {}],
  ['Keys', () => require('@/app/settings/keys').default, {}],
  ['Profile', () => require('@/app/settings/profile').default, {}],
  ['Weights', () => require('@/app/settings/weights').default, {}],
  ['Backup', () => require('@/app/settings/backup').default, {}],
  ['About', () => require('@/app/settings/about').default, {}],
  ['Setup', () => require('@/app/setup').default, {}],
  ['QuickRate', () => require('@/app/quickrate').default, {}],
  ['Pick', () => require('@/app/pick').default, {}],
  ['Import', () => require('@/app/settings/import').default, {}],
  ['Household', () => require('@/app/settings/household').default, {}],
  ['Episodes', () => require('@/app/episodes/[id]/[season]').default, { id: '1', season: '1' }],
];

jest.setTimeout(20000);

describe.each(['full', 'empty'] as const)('screens render (%s data)', (kind) => {
  beforeEach(() => resetRepo(kind));
  test.each(SCREENS)('%s', async (_name, load, params) => {
    (global as any).__params = params;
    const Screen = load();
    const errors: unknown[] = [];
    const spy = jest.spyOn(console, 'error').mockImplementation((...a) => errors.push(a.map((x) => (x instanceof Error ? `${x.message}\n${x.stack?.split('\n').slice(0, 4).join('\n')}` : String(x))).join(' ').slice(0, 600)));
    await render(<Screen />);
    await settle();
    await settle();
    spy.mockRestore();
    expect(screen.toJSON()).toBeTruthy();
    const real = (errors as string[]).filter((e) => !e.includes('not wrapped in act'));
    expect(real).toEqual([]);
  });
});

describe('key flows', () => {
  beforeEach(() => resetRepo('full'));

  test('title page shows AMC+ (not the Amazon channel name) as included', async () => {
    (global as any).__params = { type: 'movie', id: '1' };
    const Title = require('@/app/title/[type]/[id]').default;
    await render(<Title />);
    await waitFor(() => expect(screen.getByText('Included with AMC+')).toBeTruthy());
    expect(screen.queryByText(/AMC\+ Amazon Channel/)).toBeNull();
  });

  test('watchlist shows a free Tubi title as included', async () => {
    const Watchlist = require('@/app/(tabs)/watchlist').default;
    await render(<Watchlist />);
    await waitFor(() => expect(screen.getByText('Free Movie')).toBeTruthy());
    // Free Tubi title counts as yours: shown by service name with a match score.
    expect(screen.getAllByText(/^(AMC\+|Tubi TV)$/).length).toBeGreaterThan(0);
  });

  test('assistant answers without AI using real titles', async () => {
    const Assistant = require('@/app/(tabs)/assistant').default;
    await render(<Assistant />);
    await settle();
    await fireEvent.press(screen.getByText('Find five gritty crime movies'));
    await waitFor(() => expect(screen.getByText(/best matches/)).toBeTruthy(), { timeout: 4000 });
    expect(screen.getAllByText(/Wind River/).length).toBeGreaterThan(0);
  });

  test('rating from the feedback screen saves', async () => {
    (global as any).__params = { type: 'movie', id: '1' };
    const Feedback = require('@/app/feedback/[type]/[id]').default;
    await render(<Feedback />);
    await waitFor(() => expect(screen.getByText('Wind River')).toBeTruthy());
    await fireEvent.press(screen.getByText('8'));
    await fireEvent.press(screen.getByText('Save'));
    await settle();
    const u = (global as any).__repo.users.find((x: any) => x.id === 1);
    expect(u.rating).toBe(8);
    expect(u.watched).toBe(true);
  });

  test('Seen it? button on a search result marks it seen, and it shows in the Diary tab', async () => {
    const Search = require('@/app/(tabs)/search').default;
    await render(<Search />);
    await waitFor(() => expect(screen.getAllByText('Seen it?').length).toBeGreaterThan(0));
    // Wind River is not seen yet in the fake data; mark the first unseen result.
    await fireEvent.press(screen.getAllByText('Seen it?')[0]);
    await waitFor(() => expect((global as any).__repo.users.some((u: any) => u.watched && u.id !== 2)).toBe(true));
    const marked = (global as any).__repo.users.find((u: any) => u.watched && u.id !== 2);
    const Library = require('@/app/(tabs)/library').default;
    await render(<Library />);
    await waitFor(() => expect(screen.getByText(marked.title)).toBeTruthy());
    expect(screen.getByText('Sicario')).toBeTruthy(); // rated earlier = seen
  });

  test('Search: "Seen" chip shows only seen titles, "Not seen" hides them', async () => {
    const Search = require('@/app/(tabs)/search').default;
    await render(<Search />);
    await waitFor(() => expect(screen.getByText('Wind River')).toBeTruthy());
    expect(screen.queryByText('Sicario')).toBeNull(); // rated = seen, hidden by default
    await fireEvent.press(screen.getByText('Seen'));
    await waitFor(() => expect(screen.getByText('Sicario')).toBeTruthy());
    expect(screen.queryByText('Wind River')).toBeNull();
    await fireEvent.press(screen.getByText('All'));
    await waitFor(() => expect(screen.getByText('Wind River')).toBeTruthy());
    expect(screen.getByText('Sicario')).toBeTruthy();
  });

  test('Movie page: title on the image, Seen check toggles, description comes before ratings', async () => {
    (global as any).__params = { type: 'movie', id: '1' };
    const Title = require('@/app/title/[type]/[id]').default;
    await render(<Title />);
    await waitFor(() => expect(screen.getByText('Seen it?')).toBeTruthy());
    await fireEvent.press(screen.getByText('Seen it?'));
    await waitFor(() => expect((global as any).__repo.users.find((u: any) => u.id === 1)?.watched).toBe(true));
    // Order of sections: About (description) before Where to watch and Ratings.
    // Collect visible text in screen order.
    const texts: string[] = [];
    const walk = (n: any) => {
      if (n == null) return;
      if (typeof n === 'string') return void texts.push(n);
      if (Array.isArray(n)) return n.forEach(walk);
      walk(n.children);
    };
    walk(screen.toJSON());
    const all = texts.join(' | ');
    const at = (x: string) => all.indexOf(x);
    expect(at('Wind River overview')).toBeGreaterThan(-1);
    expect(at('Wind River overview')).toBeLessThan(at('Where to watch'));
    expect(at('Where to watch')).toBeLessThan(at('Ratings'));
  });

  test('Search: Seen chip + typed title searches your seen list by name', async () => {
    const Search = require('@/app/(tabs)/search').default;
    await render(<Search />);
    await fireEvent.press(await screen.findByText('Seen'));
    await waitFor(() => expect(screen.getByText('Sicario')).toBeTruthy());
    await fireEvent.changeText(screen.getByPlaceholderText(/Title, or leave empty/), 'zzz-no-match');
    await fireEvent(screen.getByPlaceholderText(/Title, or leave empty/), 'submitEditing');
    await waitFor(() => expect(screen.queryByText('Sicario')).toBeNull());
  });

  test('Home: Not seen / Seen / Both selector changes the rows; TV rows appear', async () => {
    const Home = require('@/app/(tabs)/index').default;
    await render(<Home />);
    await waitFor(() => expect(screen.getByText('Shows for You')).toBeTruthy());
    expect(screen.getByText('Not seen')).toBeTruthy();
    expect(screen.getByText('All')).toBeTruthy();
    await fireEvent.press(screen.getByText('Seen'));
    await waitFor(() => expect(screen.getAllByText('Sicario').length).toBeGreaterThan(0));
  });

  test('Quick pick: Not tonight moves on, Add to Watchlist adds to the watchlist', async () => {
    // Two eligible titles: Wind River (AMC+) and Free Movie (Tubi, taken off the watchlist here).
    (global as any).__repo.users = (global as any).__repo.users.filter((u: any) => u.id !== 3);
    jest.requireActual('@/lib/events').emitChange('restore');
    const Pick = require('@/app/pick').default;
    await render(<Pick />);
    await waitFor(() => expect(screen.getByText(/Pick 1$/)).toBeTruthy());
    await fireEvent.press(screen.getByText('Not tonight'));
    await waitFor(() => expect(screen.getByText(/Pick 2$/)).toBeTruthy());
    await fireEvent.press(screen.getByText('Add to Watchlist'));
    await waitFor(() => expect(screen.getByText(/to your Watchlist/)).toBeTruthy());
    expect((global as any).__repo.users.some((u: any) => u.skipped)).toBe(true);
  });

  test('Import: IMDb ratings are matched, saved as seen+rated, existing ratings kept', async () => {
    const { runImport } = require('@/lib/importIo');
    const { parseImport } = require('@/lib/importRatings');
    const parsed = parseImport(
      'Const,Your Rating,Date Rated,Title,Title Type,Year\ntt1,9,2023-01-02,Wind River,Movie,2017\ntt999,7,2023-01-02,Nowhere,Movie,2001',
    );
    const progress: number[] = [];
    const r = await runImport(parsed, (p: any) => progress.push(p.done));
    expect(r.imported).toBe(1);
    expect(r.notFound).toEqual(['Nowhere (2001)']);
    expect(progress[progress.length - 1]).toBe(2);
    const wr = (global as any).__repo.users.find((u: any) => u.id === 1);
    expect(wr).toMatchObject({ rating: 9, watched: true });
    // Import again: nothing overwritten.
    const again = await runImport(parsed, () => {});
    expect(again.alreadyHad).toBe(1);
  });

  test('Household: rate as the other person, then Home picks for you and Jen together', async () => {
    (global as any).__repo.people = [{ id: 1, name: 'Jen' }];
    jest.requireActual('@/lib/events').emitChange('restore');
    (global as any).__params = { type: 'movie', id: '1' };
    const Feedback = require('@/app/feedback/[type]/[id]').default;
    await render(<Feedback />);
    await fireEvent.press(await screen.findByText('Jen'));
    expect(screen.getByText('Jen’s rating')).toBeTruthy();
    expect(screen.queryByText('Favorite')).toBeNull(); // personal-only fields hidden
    await fireEvent.press(screen.getByText('9'));
    await fireEvent.press(screen.getByText('Save'));
    await waitFor(() => expect((global as any).__repo.personRatings).toEqual([expect.objectContaining({ personId: 1, id: 1, rating: 9 })]));
    // My own rating was not touched.
    expect((global as any).__repo.users.find((u: any) => u.id === 1)).toBeUndefined();

    const Home = require('@/app/(tabs)/index').default;
    await render(<Home />);
    await screen.findByText('Who’s watching?');
    await fireEvent.press(screen.getAllByText('Jen')[0]);
    await waitFor(() => expect(screen.getByText('Recommended for You and Jen')).toBeTruthy());
    // Jen has seen the movie Wind River, so it's left out of "both of us" picks.
    const { buildHome } = require('@/lib/engine');
    const both = await buildHome('unwatched', 'both');
    expect(both.rows.flatMap((r: any) => r.items.map((t: any) => t.key))).not.toContain('movie:1');
    const mine = await buildHome('unwatched', 'me');
    expect(mine.rows.flatMap((r: any) => r.items.map((t: any) => t.key))).toContain('movie:1');
  });

  test('Episodes: check off episodes; progress and Continue Watching follow', async () => {
    (global as any).__params = { id: '1', season: '1' };
    const Episodes = require('@/app/episodes/[id]/[season]').default;
    await render(<Episodes />);
    await waitFor(() => expect(screen.getByText('0 of 3 episodes seen · Next up: S1 E1')).toBeTruthy());
    await fireEvent.press(screen.getAllByLabelText('Tap to mark seen')[0]);
    await waitFor(() => expect(screen.getByText('1 of 3 episodes seen · Next up: S1 E2')).toBeTruthy());
    const { buildHome } = require('@/lib/engine');
    const home = await buildHome();
    expect(home.rows[0]).toMatchObject({ id: 'continue', title: 'Continue Watching' });
    await fireEvent.press(screen.getByText('Mark all of season 1 seen'));
    await waitFor(() => expect(screen.getByText('3 of 3 episodes seen · All caught up')).toBeTruthy());
    const after = await buildHome();
    expect(after.rows.find((r: any) => r.id === 'continue')).toBeUndefined();
  });

  test('Invite: share menu opens with a working download link', async () => {
    const { Share } = require('react-native');
    const spy = jest.spyOn(Share, 'share').mockResolvedValue({ action: 'sharedAction' } as any);
    const Household = require('@/app/settings/household').default;
    await render(<Household />);
    await fireEvent.press(await screen.findByText('Invite someone to Family Feature'));
    await waitFor(() => expect(spy).toHaveBeenCalled());
    const msg = (spy.mock.calls[0][0] as any).message as string;
    expect(msg).toContain('https://github.com/brianjhaase-ai/haasewald.movies/releases/latest/download/family-feature.apk');
    expect(msg).toContain('Join me on Family Feature');
    spy.mockRestore();
  });
});


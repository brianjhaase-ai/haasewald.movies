import { describeCriteria, monetizationFor, toDiscoverParams } from '../search/criteria';
import { mentionsName, parseIntent, sameName, wantsEveryone, wantsWatchlist, withExplicit } from '../search/intent';
import { parseOmdb } from '../api/omdb';
import { normalizeDetail } from '../api/tmdb';
import { validatePicks } from '../ai/assistant';
import { checkBackupVersion, exportData, importData, validateBackup } from '../backup';

const NOW = new Date('2026-12-02T12:00:00Z');

describe('rule-based request parser', () => {
  test('the spec example', () => {
    const it = parseIntent('Find me a gritty crime thriller released after 2010, rated at least 7.0 on IMDb, under two hours', NOW);
    expect(it.genres).toEqual(expect.arrayContaining(['Crime', 'Thriller']));
    expect(it.yearFrom).toBe(2011);
    expect(it.minImdb).toBe(7);
    expect(it.runtimeMax).toBe(120);
    expect(it.traits).toContain('dark-tone');
    expect(it.mediaType).toBe('movie');
  });
  test('count and genre', () => {
    const it = parseIntent('Find five gritty crime movies', NOW);
    expect(it.count).toBe(5);
    expect(it.genres).toEqual(['Crime']);
  });
  test('similar to a title', () => {
    const it = parseIntent('Find something similar to Hell or High Water', NOW);
    expect(it.similarTo).toEqual(['Hell or High Water']);
    expect(it.genres).toEqual([]);
  });
  test('exclusions', () => {
    const it = parseIntent('Find a good movie tonight without comedy', NOW);
    expect(it.excludeGenres).toEqual(['Comedy']);
    expect(it.genres).not.toContain('Comedy');
  });
  test('historical drama not romanticized', () => {
    const it = parseIntent("Find a historical drama that isn't overly romanticized", NOW);
    expect(it.genres).toEqual(expect.arrayContaining(['History', 'Drama']));
    expect(it.avoidTraits).toContain('romanticized');
  });
  test('top rated + partner', () => {
    const a = parseIntent('Find movies similar to my top five rated movies', NOW);
    expect(a.similarToTopRated).toBe(5);
    const b = parseIntent('Find a movie that both my wife and I might enjoy', NOW);
    expect(b.broadAppeal).toBe(true);
    expect(b.notes.length).toBeGreaterThan(0);
  });
  test('years, decades, tv', () => {
    expect(parseIntent('crime shows from the 90s', NOW)).toMatchObject({ mediaType: 'tv', yearFrom: 1990, yearTo: 1999 });
    expect(parseIntent('thrillers between 2000 and 2010', NOW)).toMatchObject({ yearFrom: 2000, yearTo: 2010 });
    expect(parseIntent('movies released after 2015', NOW).yearFrom).toBe(2016);
    expect(parseIntent('a thriller under 100 minutes', NOW).runtimeMax).toBe(100);
  });
  test('highly rated + unwatched default', () => {
    const it = parseIntent("Find something I haven't watched that is rated highly", NOW);
    expect(it.minRating).toBe(7);
    expect(it.includeWatched).toBe(false);
  });
});

describe('discover params', () => {
  test('combination filter', () => {
    const p = toDiscoverParams(
      { mediaType: 'movie', genreIds: [80, 53], yearFrom: 2010, yearTo: 2026, minTmdb: 7, runtimeMax: 120 },
      'movie',
      { region: 'US', providerIds: [8, 9], monetization: ['flatrate'], page: 1, now: NOW },
    );
    expect(p.with_genres).toBe('80,53');
    expect(p['primary_release_date.gte']).toBe('2010-01-01');
    expect(p['primary_release_date.lte']).toBe('2026-12-31');
    expect(p['with_runtime.lte']).toBe('120');
    expect(p.with_watch_providers).toBe('8|9');
    expect(p.with_watch_monetization_types).toBe('flatrate');
    expect(p.watch_region).toBe('US');
  });
  test('genre OR mode, TV dates, any availability', () => {
    const p = toDiscoverParams({ mediaType: 'tv', genreIds: [80, 18], genreMode: 'any', yearFrom: 2020, anyAvailability: true }, 'tv', {
      region: 'US',
      providerIds: [8],
      monetization: ['flatrate'],
      page: 2,
      now: NOW,
    });
    expect(p.with_genres).toBe('80|18');
    expect(p['first_air_date.gte']).toBe('2020-01-01');
    expect(p.with_watch_providers).toBeUndefined();
    expect(p.page).toBe('2');
  });
  test('trait keywords: any of the looked-for ones, none of the avoided ones', () => {
    const p = toDiscoverParams({ mediaType: 'movie', keywordIds: [1, 2], excludeKeywordIds: [3, 4] }, 'movie', { region: 'US', providerIds: [], monetization: [], page: 1, now: NOW });
    expect(p.with_keywords).toBe('1|2');
    expect(p.without_keywords).toBe('3,4');
  });
  test('decades: asks for the whole span, and says which decades', () => {
    const c = { mediaType: 'movie' as const, decades: [1980, 1990] };
    const p = toDiscoverParams(c, 'movie', { region: 'US', providerIds: [], monetization: [], page: 1, now: NOW });
    expect(p['primary_release_date.gte']).toBe('1980-01-01');
    expect(p['primary_release_date.lte']).toBe('1999-12-31');
    expect(describeCriteria({ ...c, decades: [1990, 1980] }, () => '')).toContain('1980s, 1990s');
  });
  test('monetization mapping', () => {
    expect(monetizationFor(['included']).sort()).toEqual(['ads', 'flatrate', 'free']);
    expect(monetizationFor(['included', 'free_ads', 'rent']).sort()).toEqual(['ads', 'flatrate', 'free', 'rent']);
  });
});

describe('API normalizers', () => {
  test('OMDb parsing keeps sources separate', () => {
    const r = parseOmdb({ Response: 'True', imdbRating: '7.7', imdbVotes: '301,123', Ratings: [{ Source: 'Rotten Tomatoes', Value: '87%' }] });
    expect(r.imdbRating).toBe(7.7);
    expect(r.imdbVotes).toBe(301123);
    expect(r.rottenTomatoes).toBe('87%');
    expect(parseOmdb({ Response: 'True', imdbRating: 'N/A' }).imdbRating).toBeNull();
    expect(() => parseOmdb({ Response: 'False', Error: 'Request limit reached!' })).toThrow(/limit/);
  });
  test('TMDB TV detail normalization', () => {
    const d = normalizeDetail(
      {
        id: 1396,
        name: 'Breaking Bad',
        first_air_date: '2008-01-20',
        genres: [{ id: 18, name: 'Drama' }],
        episode_run_time: [47],
        created_by: [{ id: 66633, name: 'Vince Gilligan' }],
        number_of_seasons: 5,
        seasons: [{ season_number: 1, name: 'Season 1', episode_count: 7 }],
        keywords: { results: [{ id: 1, name: 'drug dealer' }] },
        content_ratings: { results: [{ iso_3166_1: 'US', rating: 'TV-MA' }] },
        external_ids: { imdb_id: 'tt0903747' },
        origin_country: ['US'],
      },
      'tv',
    );
    expect(d.title).toBe('Breaking Bad');
    expect(d.year).toBe(2008);
    expect(d.runtime).toBe(47);
    expect(d.certification).toBe('TV-MA');
    expect(d.imdbId).toBe('tt0903747');
    expect(d.creators[0].name).toBe('Vince Gilligan');
    expect(d.keywords[0].name).toBe('drug dealer');
    expect(d.seasons?.[0].episodeCount).toBe(7);
  });
});

describe('AI grounding', () => {
  test('hallucinated ids are dropped', () => {
    const fake = (n: number) => ({ key: `movie:${n}` }) as never;
    const byId = new Map([
      ['c1', fake(1)],
      ['c2', fake(2)],
    ]);
    const r = validatePicks(
      { intro: 'x', picks: [{ id: 'c2', reason: 'a' }, { id: 'c99', reason: 'invented' }, { id: 'c2', reason: 'dup' }, { id: 'c1', reason: 'b' }] },
      byId,
      10,
    );
    expect(r.picks.map((p) => p.reason)).toEqual(['a', 'b']);
    expect(r.dropped).toBe(2);
  });
});

describe('backup round trip', () => {
  class FakeDb {
    tables: Record<string, Record<string, unknown>[]> = {
      settings: [{ key: 'weights', value: '{}' }],
      subscriptions: [{ provider_id: 8, name: 'Netflix', logo_path: null, is_channel: 0, added_at: 'x' }],
      user_titles: [{ media_type: 'movie', tmdb_id: 1, title: 'Wind River', rating: 9 }],
      history: [{ id: 1, media_type: 'movie', tmdb_id: 1, title: 'Wind River', event: 'rating', value: '9', at: 'x' }],
      feature_overrides: [],
      saved_searches: [],
      title_features: [],
    };
    async getAllAsync<T>(sql: string): Promise<T[]> {
      const t = sql.replace('SELECT * FROM ', '');
      return (this.tables[t] ?? []) as T[];
    }
    async runAsync(sql: string, ...params: unknown[]) {
      const del = sql.match(/^DELETE FROM (\w+)/);
      if (del) {
        this.tables[del[1]] = [];
        return;
      }
      const ins = sql.match(/INSERT OR REPLACE INTO (\w+) \(([^)]+)\)/);
      if (ins) {
        const cols = ins[2].split(',');
        this.tables[ins[1]].push(Object.fromEntries(cols.map((c, i) => [c, params[i]])));
      }
    }
    async withTransactionAsync(fn: () => Promise<void>) {
      await fn();
    }
  }
  test('export -> validate -> replace import restores rows; keys are never included', async () => {
    const src = new FakeDb();
    const backup = await exportData(src, 1);
    const json = JSON.parse(JSON.stringify(backup));
    expect(JSON.stringify(json)).not.toMatch(/apikey/i);
    const dst = new FakeDb();
    dst.tables.user_titles = [{ media_type: 'movie', tmdb_id: 2, title: 'Other' }];
    const counts = await importData(dst, validateBackup(json), 'replace');
    expect(counts.user_titles).toBe(1);
    expect(dst.tables.user_titles).toEqual([{ media_type: 'movie', tmdb_id: 1, title: 'Wind River', rating: 9 }]);
  });
  test('refuses backups from a newer app version', () => {
    const b = { app: 'haasewald-movies', format: 1, exportedAt: '', schemaVersion: 5, tables: {} } as never;
    expect(() => checkBackupVersion(b, 1)).toThrow(/newer version/);
    expect(() => checkBackupVersion(b, 5)).not.toThrow();
  });
  test('rejects foreign files', () => {
    expect(() => validateBackup({ foo: 1 })).toThrow(/not a Family Feature/);
  });
});

describe('slimDetail (smaller saved title info)', () => {
  const { slimDetail, normalizeDetail } = require('@/lib/api/tmdb');
  const full = {
    id: 1,
    title: 'Example',
    genres: [{ id: 18, name: 'Drama' }],
    credits: {
      cast: Array.from({ length: 40 }, (_, i) => ({ id: i, name: `Actor ${i}`, character: 'X', profile_path: null, popularity: 3 })),
      crew: [
        { id: 900, name: 'Dee Rector', job: 'Director', department: 'Directing' },
        { id: 901, name: 'Wri Ter', job: 'Screenplay', department: 'Writing' },
        { id: 902, name: 'Grip', job: 'Key Grip', department: 'Crew' },
      ],
    },
    release_dates: { results: [{ iso_3166_1: 'US', release_dates: [{ certification: 'PG-13' }] }, { iso_3166_1: 'DE', release_dates: [] }] },
    videos: { results: [{ key: 'abc', site: 'YouTube', type: 'Trailer', name: 'T' }, { key: 'v', site: 'Vimeo', type: 'Trailer', name: 'V' }] },
    'watch/providers': { results: { US: { flatrate: [{ provider_id: 8 }] }, GB: { flatrate: [] } } },
  };

  test('keeps what the app shows and drops the rest', () => {
    const slim = slimDetail(full, 'US');
    expect(slim.credits.cast).toHaveLength(15);
    expect(slim.credits.crew.map((c: { name: string }) => c.name)).toEqual(['Dee Rector', 'Wri Ter']);
    expect(slim.release_dates.results).toHaveLength(1);
    expect(slim.videos.results).toHaveLength(1);
    expect(Object.keys(slim['watch/providers'].results)).toEqual(['US']);
    expect(normalizeDetail(slim, 'movie', 'US')).toEqual(normalizeDetail(full, 'movie', 'US'));
  });
});

test('a gritty Western with a lot of gore: Western, dark and violent', () => {
  const t = 'I want a gritty Western with a lot of gore';
  const it = withExplicit(parseIntent(t), t);
  expect(it.genres).toEqual(['Western']);
  expect(it.traits).toEqual(expect.arrayContaining(['dark-tone', 'violent']));
  expect(parseIntent('a western without gore').traits).not.toContain('violent');
});

test('wantsWatchlist spots requests about the shared watchlist', () => {
  expect(wantsWatchlist('find me a movie that is both on mine and Jamie’s watch list')).toBe(true);
  expect(wantsWatchlist('something from our watchlist tonight')).toBe(true);
  expect(wantsWatchlist('a movie on my list')).toBe(true);
  expect(wantsWatchlist('a gritty Western with a lot of gore')).toBe(false);
});

test('names typed slightly differently still match', () => {
  expect(sameName('Jaime', 'Jamie')).toBe(true);
  expect(sameName('Casey', 'Jamie')).toBe(false);
  expect(mentionsName('a movie on mine and Jamie’s watch list', 'Jaime')).toBe(true);
  expect(mentionsName('a movie for casey', 'Jaime')).toBe(false);
});

describe('name and watchlist matching (review fixes)', () => {
  test('everyday words never point at a short household name', () => {
    expect(mentionsName('something dark', 'Mark')).toBe(false);
    expect(mentionsName('I have two hours', 'Dave')).toBe(false);
    expect(mentionsName('something like Heat', 'Mike')).toBe(false);
    expect(mentionsName('a movie I haven’t seen', 'Sean')).toBe(false);
    expect(mentionsName('that will make me laugh', 'Will')).toBe(false);
    expect(mentionsName('exercise my brain', 'Brian')).toBe(false);
    expect(mentionsName('came out late 90s', 'Kate')).toBe(false);
  });
  test('real mentions still count, even misspelled', () => {
    expect(mentionsName('something Jamie would like', 'Jaime')).toBe(true);
    expect(mentionsName('a movie for casey', 'Casey')).toBe(true);
    expect(mentionsName('a movie Will would like', 'Will')).toBe(true);
    expect(mentionsName('for Mark and me', 'Mark')).toBe(true);
  });
  test('wantsWatchlist is not fooled by other lists', () => {
    expect(wantsWatchlist('a classic from the AFI list')).toBe(false);
    expect(wantsWatchlist('best picture winners from the Oscar list')).toBe(false);
    expect(wantsWatchlist('something on my list of favorites')).toBe(false);
    expect(wantsWatchlist('a movie I added to the queue')).toBe(false);
    expect(wantsWatchlist('something from our watchlist')).toBe(true);
    expect(wantsWatchlist('a movie on my list')).toBe(true);
  });
  test('wantsEveryone needs a real phrase, not "we" or "US"', () => {
    expect(wantsEveryone('a film about the US Civil War')).toBe(false);
    expect(wantsEveryone('something we can stream')).toBe(false);
    expect(wantsEveryone('a thriller none of us have seen')).toBe(true);
    expect(wantsEveryone('something for the whole family')).toBe(true);
  });
});

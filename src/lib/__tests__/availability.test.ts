import { DEFAULT_AVAILABILITY_PREFS, allowedClasses, isWatchable, summarizeAvailability, verifyAgainst , expandProviderIds } from '../availability';
import { normalizeProviders } from '../api/tmdb';
import { parseStreamingAvailability } from '../api/streamingAvailability';
import { displayServiceName, familyKey, isChannelProvider, isUsualService, providerSearchLink } from '../providers';
import type { Subscription } from '../types';


// Shape of TMDB /movie/{id}/watch/providers (data by JustWatch).
const tmdbProviders = {
  id: 1,
  results: {
    US: {
      link: 'https://www.themoviedb.org/movie/1/watch?locale=US',
      flatrate: [
        { provider_id: 528, provider_name: 'AMC+ Amazon Channel', logo_path: '/a.jpg', display_priority: 20 },
        { provider_id: 1854, provider_name: 'AMC Plus Apple TV Channel ', logo_path: '/b.jpg', display_priority: 30 },
      ],
      ads: [{ provider_id: 2100, provider_name: 'Amazon Prime Video with Ads', logo_path: '/c.jpg', display_priority: 5 }],
      free: [{ provider_id: 73, provider_name: 'Tubi TV', logo_path: '/d.jpg', display_priority: 10 }],
      rent: [{ provider_id: 10, provider_name: 'Amazon Video', logo_path: '/e.jpg', display_priority: 1 }],
      buy: [{ provider_id: 2, provider_name: 'Apple TV', logo_path: '/f.jpg', display_priority: 2 }],
    },
    GB: { flatrate: [{ provider_id: 8, provider_name: 'Netflix', logo_path: '/n.jpg' }] },
  },
};

const prime: Subscription = { providerId: 9, name: 'Amazon Prime Video', isChannel: false };
const amcStandalone: Subscription = { providerId: 526, name: 'AMC+', isChannel: false };
const amcAmazon: Subscription = { providerId: 528, name: 'AMC+ Amazon Channel', isChannel: true };
const netflix: Subscription = { providerId: 8, name: 'Netflix', isChannel: false };

describe('provider names', () => {
  test('channel detection', () => {
    expect(isChannelProvider('AMC+ Amazon Channel')).toBe(true);
    expect(isChannelProvider('Starz Apple TV Channel')).toBe(true);
    expect(isChannelProvider('MGM Plus Roku Premium Channel')).toBe(true);
    expect(isChannelProvider('The Roku Channel')).toBe(false); // standalone free service
    expect(isChannelProvider('The Criterion Channel')).toBe(false);
    expect(isChannelProvider('Amazon Prime Video')).toBe(false);
  });
  test('family keys unify tiers and channel variants', () => {
    expect(familyKey('Netflix basic with Ads')).toBe('netflix');
    expect(familyKey('AMC+ Amazon Channel')).toBe('amc+');
    expect(familyKey('AMC Plus Apple TV Channel ')).toBe('amc+');
    expect(familyKey('Paramount Plus')).toBe('paramount+');
    expect(familyKey('Amazon Prime Video with Ads')).toBe('amazonprimevideo');
    expect(familyKey('Amazon Video')).toBe('amazonvideo');
    expect(familyKey('HBO Max')).toBe('max');
    expect(familyKey('Peacock Premium Plus')).toBe('peacock');
  });
  test('usual services preset picks your services, never channels or stores', () => {
    for (const n of ['Amazon Prime Video', 'Amazon Prime Video with Ads', 'AMC+', 'Shudder', 'Paramount Plus', 'Peacock Premium', 'Hulu', 'Disney Plus', 'HBO Max', 'Starz', 'Apple TV Plus', 'Apple TV', 'Tubi TV', 'Plex', 'The Roku Channel', 'Pluto TV', 'Crackle', 'Fandango At Home Free']) {
      expect([n, isUsualService(n)]).toEqual([n, true]);
    }
    for (const n of ['Amazon Video', 'AMC+ Amazon Channel', 'Starz Amazon Channel', 'Apple TV Store', 'Netflix', 'Kanopy', 'Hoopla', 'Xumo Play']) {
      expect([n, isUsualService(n)]).toEqual([n, false]);
    }
  });
  test('display names drop ad-tier suffixes and old Apple branding', () => {
    expect(displayServiceName('Amazon Prime Video with Ads')).toBe('Amazon Prime Video');
    expect(displayServiceName('Netflix basic with Ads')).toBe('Netflix');
    expect(displayServiceName('Apple TV Plus')).toBe('Apple TV');
    expect(displayServiceName('Apple TV+')).toBe('Apple TV');
    expect(displayServiceName('Apple TV Store')).toBe('Apple TV Store');
    expect(displayServiceName('AMC+')).toBe('AMC+');
  });
  test('search links are labelled as searches', () => {
    expect(providerSearchLink('Netflix', 'Wind River').url).toBe('https://www.netflix.com/search?q=Wind%20River');
    expect(providerSearchLink('AMC+ Amazon Channel', 'X').label).toBe('Search Prime Video');
    expect(providerSearchLink('Obscure Service', 'X').label).toMatch(/Web search/);
  });
});

describe('classification', () => {
  const raw = normalizeProviders(tmdbProviders, 'US', 1000);

  test('Prime member without AMC+: AMC+ channel title is NOT included; rental stays rental', () => {
    const s = summarizeAvailability(raw, [prime], DEFAULT_AVAILABILITY_PREFS);
    const byName = Object.fromEntries(s.offers.map((o) => [`${o.providerName.trim()}|${o.monetization}`, o.cls]));
    expect(byName['AMC+ Amazon Channel|flatrate']).toBe('channel');
    expect(byName['Amazon Video|rent']).toBe('rent');
    expect(byName['Apple TV|buy']).toBe('buy');
    const strictNoPrime = summarizeAvailability(raw, [], DEFAULT_AVAILABILITY_PREFS);
    expect(strictNoPrime.best).toBe('free_ads');
    expect(isWatchable(strictNoPrime, allowedClasses(DEFAULT_AVAILABILITY_PREFS))).toBe(false);
  });

  test('strict mode: AMC+ standalone does not include the Amazon Channel listing', () => {
    const s = summarizeAvailability(raw, [amcStandalone], { ...DEFAULT_AVAILABILITY_PREFS, channelEquivalence: false });
    expect(s.best).toBe('free_ads');
    expect(s.offers.find((o) => o.providerId === 528)?.cls).toBe('channel');
  });

  test('default: AMC+ standalone counts the channel listing, shown simply as "AMC+"', () => {
    const s = summarizeAvailability(raw, [amcStandalone], DEFAULT_AVAILABILITY_PREFS);
    expect(s.best).toBe('included');
    expect(s.includedProviders).toEqual(['AMC+']); // both AMC+ listings collapse to one
    expect(s.offers.filter((o) => o.cls === 'included')).toHaveLength(1);
    expect(s.offers[0].reason).toBe('Included with your AMC+ subscription');
    expect(providerSearchLink(s.offers[0].displayName!, 'X').url).toContain('amcplus.com');
  });

  test('channel equivalence never covers a service you do not pay for', () => {
    const r = normalizeProviders({ results: { US: { flatrate: [{ provider_id: 1855, provider_name: 'Starz Amazon Channel' }] } } }, 'US');
    expect(summarizeAvailability(r, [prime, amcStandalone], DEFAULT_AVAILABILITY_PREFS).best).toBe('channel');
  });

  test('free services you picked count as yours; others stay free_ads', () => {
    const tubi: Subscription = { providerId: 73, name: 'Tubi TV', isChannel: false };
    const s = summarizeAvailability(raw, [tubi], DEFAULT_AVAILABILITY_PREFS);
    expect(s.best).toBe('included');
    expect(s.includedProviders).toEqual(['Tubi TV']);
    expect(s.offers.find((o) => o.providerName === 'Amazon Prime Video with Ads')?.cls).toBe('free_ads');
  });

  test('Apple TV (renamed Apple TV+) subscription counts; Apple rentals stay rentals', () => {
    const apple: Subscription = { providerId: 350, name: 'Apple TV', isChannel: false };
    const r = normalizeProviders(
      { results: { US: { flatrate: [{ provider_id: 350, provider_name: 'Apple TV Plus' }], rent: [{ provider_id: 2, provider_name: 'Apple TV Store' }] } } },
      'US',
    );
    const s = summarizeAvailability(r, [apple], DEFAULT_AVAILABILITY_PREFS);
    expect(s.best).toBe('included');
    expect(s.includedProviders).toEqual(['Apple TV']);
    expect(s.offers.find((o) => o.providerId === 2)?.cls).toBe('rent');
    // Old name on the subscription, new name in the data: still the same service.
    const old: Subscription = { providerId: 999, name: 'Apple TV Plus', isChannel: false };
    const r2 = normalizeProviders({ results: { US: { flatrate: [{ provider_id: 350, provider_name: 'Apple TV' }] } } }, 'US');
    expect(summarizeAvailability(r2, [old], DEFAULT_AVAILABILITY_PREFS).best).toBe('included');
  });

  test('Prime member: Prime-with-ads listing counts as Prime', () => {
    const s = summarizeAvailability(raw, [prime], DEFAULT_AVAILABILITY_PREFS);
    expect(s.offers.find((o) => o.providerId === 2100)?.cls).toBe('included');
    expect(s.includedProviders).toEqual(['Amazon Prime Video']);
  });

  test('Subscribed to the AMC+ Amazon Channel itself => included', () => {
    const s = summarizeAvailability(raw, [prime, amcAmazon], DEFAULT_AVAILABILITY_PREFS);
    expect(s.best).toBe('included');
    expect(s.includedProviders).toEqual(['Amazon Prime Video', 'AMC+ Amazon Channel']);
  });

  test('tier equivalence: Netflix subscriber, listed under "Netflix basic with Ads"', () => {
    const r = normalizeProviders({ results: { US: { flatrate: [{ provider_id: 1796, provider_name: 'Netflix basic with Ads', logo_path: null }] } } }, 'US');
    const s = summarizeAvailability(r, [netflix], DEFAULT_AVAILABILITY_PREFS);
    expect(s.best).toBe('included');
  });

  test('service you do not have => not_subscribed', () => {
    const r = normalizeProviders({ results: { US: { flatrate: [{ provider_id: 15, provider_name: 'Hulu', logo_path: null }] } } }, 'US');
    expect(summarizeAvailability(r, [netflix], DEFAULT_AVAILABILITY_PREFS).best).toBe('not_subscribed');
  });

  test('region matters and missing region is unknown', () => {
    const gb = summarizeAvailability(normalizeProviders(tmdbProviders, 'GB'), [netflix], DEFAULT_AVAILABILITY_PREFS);
    expect(gb.best).toBe('included');
    const de = summarizeAvailability(normalizeProviders(tmdbProviders, 'DE'), [netflix], DEFAULT_AVAILABILITY_PREFS);
    expect(de.best).toBe('unknown');
  });

  test('allowed classes follow settings', () => {
    expect([...allowedClasses(DEFAULT_AVAILABILITY_PREFS)]).toEqual(['included']);
    const all = allowedClasses({ ...DEFAULT_AVAILABILITY_PREFS, includeFreeAds: true, includeRent: true, includeBuy: true, includeChannels: true });
    expect(all.size).toBe(5);
  });
});

describe('Streaming Availability second source', () => {
  const sa = {
    streamingOptions: {
      us: [
        { service: { id: 'prime', name: 'Prime Video' }, type: 'subscription', link: 'https://www.amazon.com/gp/video/detail/X' },
        { service: { id: 'prime', name: 'Prime Video' }, type: 'addon', addon: { id: 'amcplus', name: 'AMC+' }, link: 'https://a' },
        { service: { id: 'apple', name: 'Apple TV' }, type: 'rent', price: { formatted: '$3.99' }, link: 'https://b' },
        { service: { id: 'x' }, type: 'weird' },
      ],
    },
  };
  test('parses types, add-ons as channels, and deep links', () => {
    const raw = parseStreamingAvailability(sa, 'US');
    expect(raw.offers).toHaveLength(3);
    const s = summarizeAvailability(raw, [prime], DEFAULT_AVAILABILITY_PREFS);
    expect(s.best).toBe('included');
    expect(s.offers.find((o) => o.providerName.startsWith('AMC+'))?.cls).toBe('channel');
    expect(s.offers.find((o) => o.cls === 'rent')?.price).toBe('$3.99');
    expect(s.offers[0].link).toContain('amazon.com');
  });
  test('verification compares included families', () => {
    const a = summarizeAvailability(parseStreamingAvailability(sa, 'US'), [prime], DEFAULT_AVAILABILITY_PREFS);
    const b = summarizeAvailability(
      normalizeProviders({ results: { US: { flatrate: [{ provider_id: 9, provider_name: 'Amazon Prime Video' }] } } }, 'US'),
      [prime],
      DEFAULT_AVAILABILITY_PREFS,
    );
    expect(verifyAgainst(b, a).verification).toBe('verified');
    const none = summarizeAvailability(normalizeProviders({ results: {} }, 'US'), [prime], DEFAULT_AVAILABILITY_PREFS);
    expect(verifyAgainst(none, a).verification).toBe('disagree');
  });
  test('garbage input yields no offers rather than a crash', () => {
    expect(parseStreamingAvailability(null, 'US').offers).toEqual([]);
    expect(parseStreamingAvailability({ streamingOptions: { us: 'nope' } }, 'US').offers).toEqual([]);
  });
});
describe('search pre-filter covers every listing of your services', () => {
  const all = [
    { provider_id: 9, provider_name: 'Amazon Prime Video' },
    { provider_id: 2100, provider_name: 'Amazon Prime Video with Ads' },
    { provider_id: 10, provider_name: 'Amazon Video' },
    { provider_id: 526, provider_name: 'AMC+' },
    { provider_id: 528, provider_name: 'AMC+ Amazon Channel' },
    { provider_id: 1854, provider_name: 'AMC Plus Apple TV Channel ' },
    { provider_id: 1855, provider_name: 'Starz Amazon Channel' },
    { provider_id: 8, provider_name: 'Netflix' },
  ];
  const subs = [
    { providerId: 2100, name: 'Amazon Prime Video with Ads', isChannel: false },
    { providerId: 526, name: 'AMC+', isChannel: false },
  ];
  test('adds tier variants and channel listings of direct subscriptions, nothing else', () => {
    const ids = expandProviderIds([2100, 526], subs, all, DEFAULT_AVAILABILITY_PREFS).sort((a, b) => a - b);
    expect(ids).toEqual([9, 526, 528, 1854, 2100]);
  });
  test('strict mode leaves channels out', () => {
    const ids = expandProviderIds([526], subs, all, { ...DEFAULT_AVAILABILITY_PREFS, channelEquivalence: false });
    expect(ids).toEqual([526]);
  });
});

describe('new on your services (Streaming Availability changes)', () => {
  const { parseChanges, serviceIdsFor } = jest.requireActual('../api/streamingAvailability');
  test('maps your service names to the service ids', () => {
    expect(serviceIdsFor(['Netflix', 'Max', 'Amazon Prime Video', 'Disney Plus', 'Hulu']).sort()).toEqual(['disney', 'hbo', 'hulu', 'netflix', 'prime']);
  });
  test('parses new arrivals, skipping rentals and shows without a TMDB id', () => {
    const json = {
      changes: [
        { showId: '1', service: { id: 'netflix', name: 'Netflix' }, streamingOptionType: 'subscription', timestamp: 100 },
        { showId: '2', service: { id: 'prime', name: 'Prime Video' }, streamingOptionType: 'rent', timestamp: 90 },
        { showId: '3', service: { id: 'hbo', name: 'Max' }, streamingOptionType: 'subscription', timestamp: 80 },
        { showId: '4', service: { id: 'hulu', name: 'Hulu' }, streamingOptionType: 'subscription', timestamp: 70 },
      ],
      shows: { '1': { tmdbId: 'movie/550', title: 'Fight Club' }, '2': { tmdbId: 'movie/1', title: 'X' }, '3': { tmdbId: 'tv/1399', title: 'Game of Thrones' }, '4': { title: 'No id' } },
    };
    expect(parseChanges(json)).toEqual([
      { mediaType: 'movie', tmdbId: 550, title: 'Fight Club', service: 'Netflix', at: 100 },
      { mediaType: 'tv', tmdbId: 1399, title: 'Game of Thrones', service: 'Max', at: 80 },
    ]);
    expect(parseChanges(null)).toEqual([]);
  });
});

describe('services that do not work for you', () => {
  const { summarizeAvailability, blockableServices, withBlocked, isBlockedOffer, DEFAULT_AVAILABILITY_PREFS } = jest.requireActual('../availability');
  const raw = {
    source: 'tmdb-justwatch' as const,
    region: 'US',
    fetchedAt: 1,
    pageLink: null,
    offers: [
      { providerId: 212, providerName: 'Hoopla', monetization: 'free' as const, logoPath: null },
      { providerId: 73, providerName: 'Tubi TV', monetization: 'ads' as const, logoPath: null },
      { providerId: 2, providerName: 'Apple TV', monetization: 'rent' as const, logoPath: null },
    ],
  };
  test('a blocked service disappears from the title', () => {
    const prefs = { ...DEFAULT_AVAILABILITY_PREFS, includeFreeAds: true, blockedServices: [{ providerId: 212, name: 'Hoopla' }] };
    const s = summarizeAvailability(raw, [], prefs);
    expect(s.offers.map((o: { providerName: string }) => o.providerName)).toEqual(['Tubi TV', 'Apple TV']);
  });
  test('all sources blocked leaves nothing to watch', () => {
    const prefs = { ...DEFAULT_AVAILABILITY_PREFS, blockedServices: withBlocked([], [{ providerId: 212, name: 'Hoopla' }, { providerId: 73, name: 'Tubi TV' }, { providerId: 2, name: 'Apple TV' }]) };
    expect(summarizeAvailability(raw, [], prefs).best).toBe('unknown');
  });
  test('blockable services skip rentals and your own; duplicates merged; matched by name too', () => {
    const s = summarizeAvailability(raw, [], { ...DEFAULT_AVAILABILITY_PREFS, includeFreeAds: true });
    expect(blockableServices(s).map((b: { name: string }) => b.name)).toEqual(['Hoopla', 'Tubi TV']);
    expect(withBlocked([{ providerId: 212, name: 'Hoopla' }], [{ providerId: 212, name: 'Hoopla' }])).toHaveLength(1);
    expect(isBlockedOffer({ providerId: 999, providerName: 'Hoopla' }, [{ providerId: 212, name: 'Hoopla' }])).toBe(true);
    expect(isBlockedOffer({ providerId: 73, providerName: 'Tubi TV' }, [])).toBe(false);
  });
});

/**
 * Provider name helpers. TMDB/JustWatch provider ids are fetched live from TMDB
 * (/watch/providers/{movie|tv}); we never rely on a hardcoded id list for correctness.
 * Name-based rules are only used for: channel detection, tier/channel "family"
 * equivalence, and provider search links.
 */

const CHANNEL_RE = /\b(amazon|apple tv|roku premium)\s+channels?\b/i;

/** True for add-on channels sold inside another platform (e.g. "AMC+ Amazon Channel"). */
export function isChannelProvider(name: string): boolean {
  return CHANNEL_RE.test(name);
}

/** Storefronts that only rent/sell (never subscription-included). */
export function isStorefront(name: string): boolean {
  const n = name.toLowerCase().trim();
  return (
    n === 'amazon video' ||
    // Note: plain "Apple TV" is NOT a store any more: Apple renamed Apple TV+ to "Apple TV" (2025).
    n === 'apple tv store' ||
    n === 'google play movies' ||
    n === 'youtube' ||
    n === 'fandango at home' ||
    n === 'vudu' ||
    n === 'microsoft store'
  );
}

const ALIASES: Record<string, string> = {
  hbomax: 'max',
  hbo: 'max',
  epix: 'mgm+',
  mgmplus: 'mgm+',
  amcplus: 'amc+',
  disneyplus: 'disney+',
  paramountplus: 'paramount+',
  appletvplus: 'appletv',
  'appletv+': 'appletv', // Apple TV+ was renamed "Apple TV"
  peacock: 'peacock',
  'peacock+': 'peacock',
  'paramount+withshowtime': 'paramount+',
  'paramount+essential': 'paramount+',
  starzplay: 'starz',
  primevideo: 'amazonprimevideo',
  tubitv: 'tubi',
};

/**
 * Normalizes a provider name to a "family" key so tiers and channel variants of the
 * same service compare equal: "Netflix basic with Ads" -> "netflix",
 * "AMC+ Amazon Channel" -> "amc+", "Paramount Plus Apple TV Channel" -> "paramount+".
 */
export function familyKey(name: string): string {
  let s = name.toLowerCase();
  s = s.replace(/\b(amazon|apple tv|roku premium)\s+channels?\b/g, ' ');
  s = s.replace(/\b(standard|basic)?\s*with ads\b/g, ' ');
  s = s.replace(/\bpremium plus\b/g, ' ');
  s = s.replace(/\b(premium|standard|basic|essential)\b/g, ' ');
  s = s.replace(/\bplus\b/g, '+');
  s = s.replace(/[^a-z0-9+]/g, '');
  return ALIASES[s] ?? s;
}

/** Same service, different tier (e.g. "Netflix" vs "Netflix basic with Ads"), excluding channels. */
export function sameServiceTier(a: string, b: string): boolean {
  if (isChannelProvider(a) || isChannelProvider(b)) return false;
  if (isStorefront(a) || isStorefront(b)) return false;
  return familyKey(a) === familyKey(b);
}

const SEARCH_URLS: Record<string, (q: string) => string> = {
  netflix: (q) => `https://www.netflix.com/search?q=${q}`,
  amazonprimevideo: (q) => `https://www.amazon.com/s?k=${q}&i=instant-video`,
  amazonvideo: (q) => `https://www.amazon.com/s?k=${q}&i=instant-video`,
  hulu: (q) => `https://www.hulu.com/search?q=${q}`,
  'disney+': (q) => `https://www.disneyplus.com/search?q=${q}`,
  max: (q) => `https://play.max.com/search?q=${q}`,
  peacock: (q) => `https://www.peacocktv.com/search?q=${q}`,
  'paramount+': (q) => `https://www.paramountplus.com/search/?q=${q}`,
  'appletv+': (q) => `https://tv.apple.com/search?term=${q}`,
  appletv: (q) => `https://tv.apple.com/search?term=${q}`,
  tubi: (q) => `https://tubitv.com/search/${q}`,
  plutotv: (q) => `https://pluto.tv/search/details?query=${q}`,
  therokuchannel: (q) => `https://therokuchannel.roku.com/search/${q}`,
  youtube: (q) => `https://www.youtube.com/results?search_query=${q}`,
  youtubepremium: (q) => `https://www.youtube.com/results?search_query=${q}`,
  britbox: (q) => `https://www.britbox.com/us/search?q=${q}`,
  starz: (q) => `https://www.starz.com/us/en/search?q=${q}`,
  'mgm+': (q) => `https://www.mgmplus.com/search?q=${q}`,
  'amc+': (q) => `https://www.amcplus.com/search?q=${q}`,
  shudder: (q) => `https://www.shudder.com/search?q=${q}`,
  plex: (q) => `https://watch.plex.tv/search?q=${q}`,
  kanopy: (q) => `https://www.kanopy.com/search?query=${q}`,
  mubi: (q) => `https://mubi.com/search/films?query=${q}`,
  criterionchannel: (q) => `https://www.criterionchannel.com/search?q=${q}`,
};

/**
 * A search link on the provider (not a verified deep link). For channels sold through
 * Amazon/Apple, link to the host platform's search.
 */
export function providerSearchLink(providerName: string, title: string): { url: string; label: string } {
  const q = encodeURIComponent(title);
  const lower = providerName.toLowerCase();
  if (/amazon channel/.test(lower)) {
    return { url: SEARCH_URLS.amazonprimevideo(q), label: `Search Prime Video` };
  }
  if (/apple tv channel/.test(lower)) {
    return { url: SEARCH_URLS.appletv(q), label: `Search Apple TV` };
  }
  const fn = SEARCH_URLS[familyKey(providerName)];
  if (fn) return { url: fn(q), label: `Search ${providerName}` };
  return {
    url: `https://www.google.com/search?q=${encodeURIComponent(`watch ${title} on ${providerName}`)}`,
    label: `Web search: ${providerName}`,
  };
}

/**
 * Clean display name for a service: drops ad-tier suffixes and old brand names, so
 * "Amazon Prime Video with Ads" shows as "Amazon Prime Video" and "Apple TV Plus" as "Apple TV".
 */
export function displayServiceName(name: string): string {
  let s = name.trim().replace(/\s+(standard\s+|basic\s+)?with\s+ads$/i, '');
  if (/^apple tv(\s*\+|\s+plus)$/i.test(s)) s = 'Apple TV';
  return s;
}

/** Names of the most common US services, used to sort the settings list. */
export const POPULAR_FAMILIES = [
  'netflix',
  'amazonprimevideo',
  'hulu',
  'disney+',
  'max',
  'peacock',
  'paramount+',
  'appletv',
  'amc+',
  'mgm+',
  'starz',
  'britbox',
  'youtubepremium',
  'tubi',
  'plutotv',
  'therokuchannel',
  'plex',
  'kanopy',
  'hoopla',
  'criterionchannel',
  'shudder',
  'mubi',
];

/**
 * Your usual services, pre-selected on first setup (by family, so tier variants such as
 * "Amazon Prime Video with Ads" come along). Add-on channels and stores are never included.
 */
export const MY_USUAL_SERVICES = [
  'amazonprimevideo',
  'amc+',
  'shudder',
  'paramount+',
  'peacock',
  'hulu',
  'disney+',
  'max',
  'starz',
  'appletv',
  'tubi',
  'plex',
  'therokuchannel',
  'plutotv',
  'crackle',
  'fandangoathomefree',
];

export function isUsualService(name: string): boolean {
  return !isChannelProvider(name) && !isStorefront(name) && MY_USUAL_SERVICES.includes(familyKey(name));
}

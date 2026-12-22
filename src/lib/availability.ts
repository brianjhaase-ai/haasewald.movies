import { displayServiceName, familyKey, isChannelProvider, isStorefront, sameServiceTier } from './providers';
import type {
  AvailabilityClass,
  AvailabilityPrefs,
  AvailabilitySummary,
  BlockedService,
  ClassifiedOffer,
  ProviderOffer,
  RawAvailability,
  Subscription,
} from './types';

export const DEFAULT_AVAILABILITY_PREFS: AvailabilityPrefs = {
  region: 'US',
  includeFreeAds: false,
  includeChannels: false,
  includeRent: false,
  includeBuy: false,
  channelEquivalence: true,
  blockedServices: [],
};

/** True when an offer is on a service you said doesn't work for you (same id, or the same service name). */
export function isBlockedOffer(o: { providerId: number; providerName: string }, blocked: BlockedService[] | undefined): boolean {
  if (!blocked?.length) return false;
  const name = displayServiceName(o.providerName).toLowerCase();
  return blocked.some((b) => b.providerId === o.providerId || displayServiceName(b.name).toLowerCase() === name);
}

/** The blocked list with these services added (no duplicates). */
export function withBlocked(blocked: BlockedService[] | undefined, add: BlockedService[]): BlockedService[] {
  const out = [...(blocked ?? [])];
  for (const a of add) if (!isBlockedOffer({ providerId: a.providerId, providerName: a.name }, out)) out.push({ providerId: a.providerId, name: displayServiceName(a.name) });
  return out;
}

/**
 * Services a title is offered on that you could say don't work for you: free, add-on and paid
 * offers that aren't yours (yours are already in your services list), one per service.
 */
export function blockableServices(summary: Pick<AvailabilitySummary, 'offers'> | null | undefined): BlockedService[] {
  const out: BlockedService[] = [];
  for (const o of summary?.offers ?? []) {
    if (o.cls === 'included' || o.cls === 'rent' || o.cls === 'buy') continue;
    const name = displayServiceName(o.providerName);
    if (!out.some((x) => x.providerId === o.providerId || x.name.toLowerCase() === name.toLowerCase())) out.push({ providerId: o.providerId, name });
  }
  return out;
}

/** Lower = better for the viewer. */
export const CLASS_RANK: Record<AvailabilityClass, number> = {
  included: 0,
  free_ads: 1,
  channel: 2,
  not_subscribed: 3,
  rent: 4,
  buy: 5,
  unknown: 6,
};

export const CLASS_LABEL: Record<AvailabilityClass, string> = {
  included: 'Included with your subscription',
  free_ads: 'Free with ads',
  channel: 'Requires an add-on channel',
  not_subscribed: 'On a service you don’t have',
  rent: 'Rent',
  buy: 'Buy',
  unknown: 'Availability unknown',
};

export const CLASS_SHORT: Record<AvailabilityClass, string> = {
  included: 'Included',
  free_ads: 'Free w/ ads',
  channel: 'Add-on channel',
  not_subscribed: 'Not subscribed',
  rent: 'Rent',
  buy: 'Buy',
  unknown: 'Unknown',
};

function isChannel(o: ProviderOffer): boolean {
  return o.channel ?? isChannelProvider(o.providerName);
}

function findSubscriptionMatch(
  offer: ProviderOffer,
  subs: Subscription[],
  prefs: AvailabilityPrefs,
): { sub: Subscription; how: 'exact' | 'tier' | 'channel-equivalence' } | null {
  for (const s of subs) if (s.providerId === offer.providerId) return { sub: s, how: 'exact' };
  for (const s of subs) if (sameServiceTier(s.name, offer.providerName)) return { sub: s, how: 'tier' };
  if (prefs.channelEquivalence && isChannel(offer)) {
    const key = familyKey(offer.providerName);
    for (const s of subs) {
      if (!s.isChannel && familyKey(s.name) === key) return { sub: s, how: 'channel-equivalence' };
    }
  }
  return null;
}

export function classifyOffer(
  offer: ProviderOffer,
  subs: Subscription[],
  prefs: AvailabilityPrefs,
): ClassifiedOffer {
  const name = offer.providerName;
  switch (offer.monetization) {
    case 'rent':
      return { ...offer, cls: 'rent', reason: `Rental on ${name}` };
    case 'buy':
      return { ...offer, cls: 'buy', reason: `Purchase on ${name}` };
    case 'free':
    case 'ads': {
      // A free service you picked (Tubi, Pluto, Prime's free-with-ads…) counts as yours.
      const match = findSubscriptionMatch(offer, subs, prefs);
      if (match) {
        return {
          ...offer,
          cls: 'included',
          displayName: displayServiceName(match.sub.name),
          displayLogo: match.sub.logoPath ?? offer.logoPath,
          reason: offer.monetization === 'ads' ? `Free with ads on ${displayServiceName(match.sub.name)}` : `Free on ${displayServiceName(match.sub.name)}`,
        };
      }
      return { ...offer, cls: 'free_ads', reason: offer.monetization === 'ads' ? `Free with ads on ${name}` : `Free on ${name}` };
    }
    case 'flatrate': {
      if (isStorefront(name)) {
        // A storefront listed as "subscription" is ambiguous; never claim it is included.
        return { ...offer, cls: 'not_subscribed', reason: `${name} is a store; subscription status unclear` };
      }
      const match = findSubscriptionMatch(offer, subs, prefs);
      if (match) {
        // Always show the service you actually pay for (e.g. "AMC+", not "AMC+ Amazon Channel").
        return {
          ...offer,
          cls: 'included',
          displayName: displayServiceName(match.sub.name),
          displayLogo: match.sub.logoPath ?? offer.logoPath,
          reason: `Included with your ${displayServiceName(match.sub.name)} subscription`,
        };
      }
      if (isChannel(offer)) {
        return { ...offer, cls: 'channel', reason: `Needs the ${name} add-on, which you haven\u2019t added` };
      }
      return { ...offer, cls: 'not_subscribed', reason: `Subscription on ${name}, which you don\u2019t have` };
    }
  }
}

/** Name to show for an offer: your service's name when it's one of yours. */
export function offerName(o: ClassifiedOffer): string {
  return o.displayName ?? displayServiceName(o.providerName);
}

export function summarizeAvailability(
  raw: RawAvailability | null | undefined,
  subs: Subscription[],
  prefs: AvailabilityPrefs,
): AvailabilitySummary {
  // Services you said don't work for you are left out everywhere, as if they didn't carry the title.
  if (raw && prefs.blockedServices?.length) raw = { ...raw, offers: raw.offers.filter((o) => !isBlockedOffer(o, prefs.blockedServices)) };
  if (!raw || raw.offers.length === 0) {
    return {
      best: 'unknown',
      offers: [],
      includedProviders: [],
      source: raw?.source ?? 'tmdb-justwatch',
      region: raw?.region ?? prefs.region,
      fetchedAt: raw?.fetchedAt ?? 0,
      pageLink: raw?.pageLink ?? null,
    };
  }
  const offers = raw.offers
    .map((o) => classifyOffer(o, subs, prefs))
    .sort(
      (a, b) =>
        CLASS_RANK[a.cls] - CLASS_RANK[b.cls] || (a.displayPriority ?? 999) - (b.displayPriority ?? 999),
    );
  // De-duplicate: same service + class shown once (e.g. "AMC+" and its Amazon listing).
  const seen = new Set<string>();
  const deduped = offers.filter((o) => {
    const k = o.cls === 'included' ? `name:${offerName(o)}` : `${o.providerId}:${o.cls}`;
    if (seen.has(k)) return false;
    seen.add(k);
    return true;
  });
  const includedProviders = Array.from(
    new Set(deduped.filter((o) => o.cls === 'included').map((o) => offerName(o))),
  );
  return {
    best: deduped[0]?.cls ?? 'unknown',
    offers: deduped,
    includedProviders,
    source: raw.source,
    region: raw.region,
    fetchedAt: raw.fetchedAt,
    pageLink: raw.pageLink,
  };
}

/** Which classes the user's preferences allow through filters. */
export function allowedClasses(prefs: AvailabilityPrefs): Set<AvailabilityClass> {
  const s = new Set<AvailabilityClass>(['included']);
  if (prefs.includeFreeAds) s.add('free_ads');
  if (prefs.includeChannels) s.add('channel');
  if (prefs.includeRent) s.add('rent');
  if (prefs.includeBuy) s.add('buy');
  return s;
}

/** True if any offer is in an allowed class. */
export function isWatchable(summary: AvailabilitySummary, allowed: Set<AvailabilityClass>): boolean {
  return summary.offers.some((o) => allowed.has(o.cls));
}

/** 0..1 availability score used by the recommender. */
export function availabilityScore(best: AvailabilityClass): number {
  switch (best) {
    case 'included':
      return 1;
    case 'free_ads':
      return 0.8;
    case 'channel':
      return 0.3;
    case 'unknown':
      return 0.2;
    case 'not_subscribed':
      return 0.1;
    default:
      return 0;
  }
}

/**
 * Compare a primary summary with a second source. Both are reduced to the set of
 * provider families that are "included" for this user.
 */
export function verifyAgainst(
  primary: AvailabilitySummary,
  secondary: AvailabilitySummary,
): Pick<AvailabilitySummary, 'verification' | 'verificationNote'> {
  const fam = (s: AvailabilitySummary) =>
    new Set(s.offers.filter((o) => o.cls === 'included').map((o) => familyKey(o.providerName)));
  const a = fam(primary);
  const b = fam(secondary);
  if (a.size === 0 && b.size === 0) {
    return { verification: 'verified', verificationNote: 'Neither source shows it included with your services.' };
  }
  const onlyA = [...a].filter((x) => !b.has(x));
  const onlyB = [...b].filter((x) => !a.has(x));
  if (onlyA.length === 0 && onlyB.length === 0) {
    return { verification: 'verified', verificationNote: 'Confirmed by two independent sources.' };
  }
  const parts: string[] = [];
  if (onlyA.length) parts.push(`JustWatch only: ${onlyA.join(', ')}`);
  if (onlyB.length) parts.push(`Streaming Availability only: ${onlyB.join(', ')}`);
  return { verification: 'disagree', verificationNote: `Sources disagree. ${parts.join('; ')}` };
}

/**
 * Provider ids to ask TMDB for when filtering by your services. TMDB/JustWatch list the same
 * service under several ids ("Amazon Prime Video" and "... with Ads"; "AMC+" and
 * "AMC+ Amazon Channel"), so a search restricted to the exact ids you picked would miss titles.
 * Expands each chosen service to its tier variants, and (with channel equivalence on) to the
 * channel listings of services you pay for directly. Results are still classified per title.
 */
export function expandProviderIds(
  chosen: number[],
  subs: Subscription[],
  all: { provider_id: number; provider_name: string }[],
  prefs: AvailabilityPrefs,
): number[] {
  const out = new Set<number>(chosen);
  for (const id of chosen) {
    const sub = subs.find((s) => s.providerId === id);
    const name = sub?.name ?? all.find((p) => p.provider_id === id)?.provider_name;
    if (!name) continue;
    const key = familyKey(name);
    for (const p of all) {
      if (out.has(p.provider_id)) continue;
      if (sameServiceTier(name, p.provider_name)) out.add(p.provider_id);
      else if (prefs.channelEquivalence && !sub?.isChannel && isChannelProvider(p.provider_name) && familyKey(p.provider_name) === key) {
        out.add(p.provider_id);
      }
    }
  }
  return [...out];
}

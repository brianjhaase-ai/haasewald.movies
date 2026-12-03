import { Ionicons } from '@expo/vector-icons';
import { Image } from 'expo-image';
import React, { useState } from 'react';
import { Linking, Pressable, View } from 'react-native';
import { Text } from './Text';
import { CLASS_LABEL, offerName } from '@/lib/availability';
import { imageUrl } from '@/lib/api/tmdb';
import { providerSearchLink } from '@/lib/providers';
import type { AvailabilityClass, AvailabilitySummary, ClassifiedOffer } from '@/lib/types';
import { Card } from './components';
import { AVAIL_COLOR, C, T } from './theme';

function ago(ts: number): string {
  if (!ts) return 'unknown time';
  const m = Math.round((Date.now() - ts) / 60000);
  if (m < 2) return 'just now';
  if (m < 60) return `${m} min ago`;
  const h = Math.round(m / 60);
  if (h < 48) return `${h} h ago`;
  return `${Math.round(h / 24)} days ago`;
}

const HEADLINE: Record<AvailabilityClass, { icon: React.ComponentProps<typeof Ionicons>['name']; text: (s: AvailabilitySummary) => string }> = {
  included: { icon: 'checkmark-circle', text: (s) => `Included with ${s.includedProviders.join(', ')}` },
  free_ads: { icon: 'pricetag', text: () => 'Free with ads' },
  channel: { icon: 'add-circle', text: () => 'Needs an add-on channel you don’t have' },
  not_subscribed: { icon: 'close-circle', text: () => 'Not on your services' },
  rent: { icon: 'cash', text: () => 'Not on your services: rent only' },
  buy: { icon: 'cash', text: () => 'Not on your services: purchase only' },
  unknown: { icon: 'help-circle', text: (s) => `No streaming data for region ${s.region}` },
};

function OfferRow({ o, title }: { o: ClassifiedOffer; title: string }) {
  const link = o.link ? { url: o.link, label: 'Open' } : providerSearchLink(offerName(o), title);
  return (
    <Pressable
      onPress={() => Linking.openURL(link.url).catch(() => {})}
      style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', paddingVertical: 8, opacity: pressed ? 0.6 : 1 })}
    >
      {(o.displayLogo ?? o.logoPath) ? (
        <Image source={{ uri: imageUrl(o.displayLogo ?? o.logoPath, 'w92') }} style={{ width: 34, height: 34, borderRadius: 8 }} />
      ) : (
        <View style={{ width: 34, height: 34, borderRadius: 8, backgroundColor: C.card, alignItems: 'center', justifyContent: 'center' }}>
          <Ionicons name="tv-outline" size={16} color={C.muted} />
        </View>
      )}
      <View style={{ flex: 1, marginLeft: 10 }}>
        <Text style={{ color: C.text, fontWeight: '600' }}>
          {offerName(o)}
          {o.price ? `  ${o.price}` : ''}
        </Text>
        <Text style={[T.small, { color: AVAIL_COLOR[o.cls] }]}>{o.reason}</Text>
      </View>
      <View style={{ flexDirection: 'row', alignItems: 'center' }}>
        <Text style={{ color: C.accent, fontSize: 12, fontWeight: '600', marginRight: 2 }}>{o.link ? 'Open' : 'Search'}</Text>
        <Ionicons name="open-outline" size={14} color={C.accent} />
      </View>
    </Pressable>
  );
}

export function AvailabilityPanel({
  summary,
  title,
  secondaryError,
  hasSecondaryKey,
  leaving,
}: {
  summary: AvailabilitySummary;
  title: string;
  secondaryError?: string | null;
  hasSecondaryKey: boolean;
  /** e.g. "Leaves Netflix in 5 days" */
  leaving?: string | null;
}) {
  const [showAll, setShowAll] = useState(false);
  const color = AVAIL_COLOR[summary.best];
  const head = HEADLINE[summary.best];
  const primary = summary.offers.filter((o) => o.cls === summary.best);
  const others = summary.offers.filter((o) => o.cls !== summary.best);
  return (
    <Card style={{ borderColor: `${color}88`, backgroundColor: `${color}10` }}>
      <View style={{ flexDirection: 'row', alignItems: 'center' }}>
        <Ionicons name={head.icon} size={26} color={color} />
        <Text style={[T.h3, { marginLeft: 8, flex: 1, color, fontSize: 17 }]}>{head.text(summary)}</Text>
      </View>
      {leaving ? (
        <View style={{ flexDirection: 'row', alignItems: 'center', marginTop: 6 }}>
          <Ionicons name="time-outline" size={16} color={C.warn} />
          <Text style={[T.small, { color: C.warn, marginLeft: 6, fontWeight: '700' }]}>{leaving}</Text>
        </View>
      ) : null}
      {summary.best !== 'included' && summary.best !== 'unknown' && (
        <Text style={[T.small, { marginTop: 4 }]}>{CLASS_LABEL[summary.best]}. Additional payment or subscription required.</Text>
      )}
      {primary.map((o) => (
        <OfferRow key={`${o.providerId}-${o.monetization}`} o={o} title={title} />
      ))}
      {others.length > 0 && (
        <Pressable onPress={() => setShowAll((s) => !s)} style={{ paddingVertical: 6 }}>
          <Text style={{ color: C.textDim, fontWeight: '600' }}>
            {showAll ? 'Hide' : 'Show'} {others.length} other option{others.length > 1 ? 's' : ''} (rent, buy, other services)
          </Text>
        </Pressable>
      )}
      {showAll && others.map((o) => <OfferRow key={`${o.providerId}-${o.monetization}`} o={o} title={title} />)}
      <View style={{ borderTopWidth: 1, borderTopColor: C.border, marginTop: 8, paddingTop: 8 }}>
        <Text style={T.small}>
          Source: JustWatch via TMDB · region {summary.region} · checked {ago(summary.fetchedAt)}
        </Text>
        {summary.verification === 'verified' && <Text style={[T.small, { color: C.ok }]}>✓ {summary.verificationNote}</Text>}
        {summary.verification === 'disagree' && <Text style={[T.small, { color: C.warn }]}>⚠ {summary.verificationNote}</Text>}
        {summary.verification === 'unverified' && (
          <Text style={T.small}>
            {secondaryError
              ? `Second source unavailable: ${secondaryError}`
              : hasSecondaryKey
                ? 'Not independently verified.'
                : 'Single source. Add a Streaming Availability key to cross-check and get direct links.'}
          </Text>
        )}
        <Text style={[T.small, { marginTop: 2 }]}>“Search” links open the provider’s search, not a guaranteed direct link.</Text>
        {summary.pageLink ? (
          <Pressable onPress={() => Linking.openURL(summary.pageLink!).catch(() => {})}>
            <Text style={[T.small, { color: C.accent, marginTop: 4 }]}>All watch options on TMDB ›</Text>
          </Pressable>
        ) : null}
      </View>
    </Card>
  );
}

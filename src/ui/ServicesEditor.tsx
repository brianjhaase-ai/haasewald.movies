import { Ionicons } from '@expo/vector-icons';
import { Image } from 'expo-image';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Pressable, View } from 'react-native';
import { Text } from './Text';
import { imageUrl } from '@/lib/api/tmdb';
import { getSettings, getSubscriptions, setSubscribed, unblockService, updateSettings } from '@/lib/db/repo';
import { POPULAR_FAMILIES, displayServiceName, familyKey, isChannelProvider, isUsualService } from '@/lib/providers';
import { tmdb } from '@/lib/services';
import type { Subscription } from '@/lib/types';
import { Card, Chip, ErrorBox, Input, Loading, SectionTitle, ToggleRow } from './components';
import { useAsync } from './hooks';
import { C, T } from './theme';

interface ProviderRow {
  id: number;
  name: string;
  logo: string | null;
  priority: number;
  channel: boolean;
}

export function ServicesEditor({ compact, preselect }: { compact?: boolean; preselect?: boolean }) {
  const [filter, setFilter] = useState('');
  const [showChannels, setShowChannels] = useState(false);
  const [regionOpen, setRegionOpen] = useState(false);
  const [regionFilter, setRegionFilter] = useState('');

  const base = useAsync(async () => {
    const [settings, subs] = await Promise.all([getSettings(), getSubscriptions()]);
    return { settings, subs };
  }, [], ['settings', 'subscriptions']);
  const region = base.data?.settings.availability.region ?? 'US';

  const providers = useAsync(async () => {
    const [m, t] = await Promise.all([tmdb.providers('movie', region), tmdb.providers('tv', region)]);
    const map = new Map<number, ProviderRow>();
    for (const p of [...m, ...t]) {
      const prio = p.display_priorities?.[region] ?? p.display_priority ?? 999;
      const cur = map.get(p.provider_id);
      if (!cur || prio < cur.priority) map.set(p.provider_id, { id: p.provider_id, name: p.provider_name, logo: p.logo_path, priority: prio, channel: isChannelProvider(p.provider_name) });
    }
    const rank = (r: ProviderRow) => {
      const i = POPULAR_FAMILIES.indexOf(familyKey(r.name));
      return i === -1 || r.channel ? 1000 + r.priority : i;
    };
    return [...map.values()].sort((a, b) => rank(a) - rank(b));
  }, [region]);

  // First setup: pre-select your usual services once, so you only review them.
  const presetDone = useRef(false);
  useEffect(() => {
    if (!preselect || presetDone.current || !base.data || !providers.data) return;
    presetDone.current = true;
    if (base.data.subs.length) return;
    for (const p of providers.data) {
      if (isUsualService(p.name)) setSubscribed({ providerId: p.id, name: p.name, logoPath: p.logo, isChannel: false }, true);
    }
  }, [preselect, base.data, providers.data]);

  const regions = useAsync(() => (regionOpen ? tmdb.regions() : Promise.resolve([])), [regionOpen]);

  const subs = base.data?.subs ?? [];
  const subIds = new Set(subs.map((s) => s.providerId));
  const rows = useMemo(() => {
    const all = providers.data ?? [];
    const f = filter.trim().toLowerCase();
    return all.filter((p) => {
      if (subIds.has(p.id)) return false;
      if (f) return p.name.toLowerCase().includes(f);
      return showChannels ? true : !p.channel;
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [providers.data, filter, showChannels, subs.length]);

  if (!base.data) return <Loading />;
  const prefs = base.data.settings.availability;
  const setPref = (p: Partial<typeof prefs>) => updateSettings({ availability: { ...prefs, ...p } });
  const toggle = (p: ProviderRow | Subscription, on: boolean) => {
    const sub: Subscription = 'providerId' in p ? p : { providerId: p.id, name: p.name, logoPath: p.logo, isChannel: p.channel };
    setSubscribed(sub, on);
  };

  return (
    <View>
      <SectionTitle style={{ marginTop: 0 }}>Region</SectionTitle>
      <Pressable onPress={() => setRegionOpen((o) => !o)}>
        <Card style={{ flexDirection: 'row', alignItems: 'center' }}>
          <Ionicons name="globe-outline" size={20} color={C.accent} />
          <Text style={{ color: C.text, fontWeight: '600', marginLeft: 10, flex: 1 }}>{region}</Text>
          <Text style={T.small}>{regionOpen ? 'Close' : 'Change'}</Text>
        </Card>
      </Pressable>
      {regionOpen && (
        <View style={{ marginTop: 8 }}>
          <Input value={regionFilter} onChangeText={setRegionFilter} placeholder="Filter countries" />
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginTop: 8 }}>
            {(regions.data ?? [])
              .filter((r) => !regionFilter || r.english_name.toLowerCase().includes(regionFilter.toLowerCase()) || r.iso_3166_1.toLowerCase() === regionFilter.toLowerCase())
              .slice(0, 40)
              .map((r) => (
                <Chip
                  key={r.iso_3166_1}
                  label={`${r.english_name} (${r.iso_3166_1})`}
                  selected={r.iso_3166_1 === region}
                  onPress={() => {
                    setPref({ region: r.iso_3166_1 });
                    setRegionOpen(false);
                  }}
                />
              ))}
          </View>
          <Text style={[T.small, { marginTop: 6 }]}>Provider ids are the same across regions, but catalogs differ. Review your services after changing region.</Text>
        </View>
      )}

      <SectionTitle>What counts as watchable</SectionTitle>
      <Card>
        <ToggleRow label="Included with my subscriptions" help="Always on" value onChange={() => {}} />
        <ToggleRow label="Free with ads" help="Tubi, Pluto, Roku Channel, Prime Video's free-with-ads titles…" value={prefs.includeFreeAds} onChange={(v) => setPref({ includeFreeAds: v })} />
        <ToggleRow label="Add-on channels I don't have" help="e.g. 'Starz Amazon Channel' when you don't pay for it" value={prefs.includeChannels} onChange={(v) => setPref({ includeChannels: v })} />
        <ToggleRow label="Rentals" value={prefs.includeRent} onChange={(v) => setPref({ includeRent: v })} />
        <ToggleRow label="Purchases" value={prefs.includeBuy} onChange={(v) => setPref({ includeBuy: v })} />
        <ToggleRow
          label="Treat channel listings as my standalone sub"
          help="If you pay for AMC+ directly, count titles listed only under 'AMC+ Amazon Channel' as included. Off = strict."
          value={prefs.channelEquivalence}
          onChange={(v) => setPref({ channelEquivalence: v })}
        />
      </Card>

      {prefs.blockedServices?.length ? (
        <>
          <SectionTitle>Services that don’t work for me</SectionTitle>
          <Card>
            <Text style={T.small}>Nothing on these is suggested. Tap one to allow it again.</Text>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginTop: 8 }}>
              {prefs.blockedServices.map((b) => (
                <Chip key={b.providerId} label={`${b.name}  ✕`} selected color={C.danger} onPress={() => unblockService(b.providerId)} />
              ))}
            </View>
          </Card>
        </>
      ) : null}

      <SectionTitle>My services ({subs.length})</SectionTitle>
      {subs.length === 0 && <Text style={[T.small, { marginBottom: 8 }]}>Tap services below to add them.</Text>}
      {subs.map((s) => (
        <ProviderItem key={s.providerId} name={s.name} logo={s.logoPath ?? null} channel={s.isChannel} selected onPress={() => toggle(s, false)} />
      ))}
      {!compact && (
        <Card style={{ marginTop: 8 }}>
          <Text style={[T.small, { color: C.textDim }]}>
            <Text style={{ fontWeight: '700', color: C.text }}>Amazon:</Text> add “Amazon Prime Video” for titles included with Prime. Titles only under “Amazon Video” are rent/buy. Each “… Amazon Channel” (e.g. AMC+, Starz, MGM+) is a separate paid add-on: add it only if you pay for it.
            {'\n'}
            <Text style={{ fontWeight: '700', color: C.text }}>Third-party access:</Text> if you get a service through another platform (e.g. AMC+ via Prime Video Channels), turn on “Show add-on channels” below and add that channel.
          </Text>
        </Card>
      )}

      <SectionTitle>Add services</SectionTitle>
      <Input value={filter} onChangeText={setFilter} placeholder="Search providers (e.g. Criterion, Starz Amazon Channel)" />
      <View style={{ marginTop: 8 }}>
        <ToggleRow label="Show add-on channels" help="Amazon, Apple TV and Roku channel subscriptions" value={showChannels} onChange={setShowChannels} />
      </View>
      {providers.loading && <Loading />}
      {providers.error && <ErrorBox error={providers.error} onRetry={providers.reload} />}
      {rows.slice(0, compact && !filter ? 30 : 400).map((p) => (
        <ProviderItem key={p.id} name={p.name} logo={p.logo} channel={p.channel} selected={false} onPress={() => toggle(p, true)} />
      ))}
    </View>
  );
}

function ProviderItem({ name, logo, channel, selected, onPress }: { name: string; logo: string | null; channel: boolean; selected: boolean; onPress: () => void }) {
  return (
    <Pressable onPress={onPress} style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', paddingVertical: 8, opacity: pressed ? 0.6 : 1 })}>
      {logo ? <Image source={{ uri: imageUrl(logo, 'w92') }} style={{ width: 36, height: 36, borderRadius: 8 }} /> : <View style={{ width: 36, height: 36, borderRadius: 8, backgroundColor: C.card }} />}
      <View style={{ flex: 1, marginLeft: 12 }}>
        <Text style={{ color: C.text, fontWeight: '600' }}>{displayServiceName(name)}</Text>
        {channel ? <Text style={[T.small, { color: C.warn }]}>Add-on channel</Text> : null}
      </View>
      <Ionicons name={selected ? 'checkmark-circle' : 'add-circle-outline'} size={26} color={selected ? C.ok : C.muted} />
    </Pressable>
  );
}

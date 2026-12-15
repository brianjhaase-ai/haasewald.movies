import { Ionicons } from '@expo/vector-icons';
import { Image } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import { router } from 'expo-router';
import React, { useEffect, useState } from 'react';
import { IS_WEB } from '@/lib/platform';
import { AppState, PixelRatio, Pressable, RefreshControl, ScrollView, StyleSheet, View, useWindowDimensions } from 'react-native';
import { Text } from '@/ui/Text';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { imageUrl } from '@/lib/api/tmdb';
import { sqliteCache } from '@/lib/db';
import { getPeople, getSettings, updateSettings } from '@/lib/db/repo';
import { newOnYourServices } from '@/lib/newOnServices';
import { daysLeft, leavingLabel, leavingSoon } from '@/lib/leavingSoon';
import { streamingAvailability } from '@/lib/services';
import { buildHome, loadCtx, whoLabel, type ForWhom } from '@/lib/engine';
import { Button, Card, ProviderBadge, Empty, ErrorBox, Loading, Notes, PublicRatings, ScoreBadge, SeenSegment, TitleRow, openTitle, titleMenu, type SeenMode } from '@/ui/components';
import { useAsync } from '@/ui/hooks';
import { WhoChips } from '@/ui/WhoChips';
import { useInHousehold } from '@/ui/pollActions';
import { C, S, T } from '@/ui/theme';

type HomeData = Awaited<ReturnType<typeof buildHome>>;

export default function Home() {
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const [refreshing, setRefreshing] = useState(false);
  const [seen, setSeen] = useState<SeenMode>('unwatched');
  const [who, setWho] = useState<ForWhom>('me');
  const inHousehold = useInHousehold();
  // Weekly notice: what arrived on your services this week (hidden for a week once dismissed).
  const fresh = useAsync(async () => {
    const s = await getSettings();
    if (s.newNoticeDismissed && Date.now() - Date.parse(s.newNoticeDismissed) < 7 * 24 * 3600_000) return null;
    const r = await newOnYourServices();
    return r.items.length ? r : null;
  }, [], ['subscriptions', 'restore']);
  const [freshHidden, setFreshHidden] = useState(false);
  // Watchlist titles leaving your services within two weeks.
  const leaving = useAsync(async () => {
    const r = await leavingSoon();
    return r.items.filter((i) => daysLeft(i.leavesAt) <= 14);
  }, [], ['user', 'subscriptions', 'keys', 'restore']);
  const hasSA = useAsync(() => streamingAvailability.hasKey(), [], ['keys']);
  const people = useAsync(getPeople, [], ['profile', 'restore']);
  const topics = ['settings', 'subscriptions', 'user', 'profile', 'restore', 'keys'] as const;
  // Instant Home: show the last Home for this choice right away, then swap in the fresh one when it's ready.
  const homeKey = `home:v1:${seen}:${JSON.stringify(who)}`;
  const cached = useAsync(async () => {
    const hit = await sqliteCache.get<HomeData>(homeKey, 14 * 24 * 3600_000);
    return hit ? { ...hit.data, key: homeKey } : null;
  }, [homeKey]);
  const home = useAsync(async () => {
    const h = await buildHome(seen, who);
    if (h.rows.length) {
      const slim: HomeData = { notes: [], rows: h.rows.map((r) => ({ ...r, items: r.items.map((t) => ({ ...t, features: {} })) })) };
      sqliteCache.set(homeKey, slim).catch(() => {});
    }
    return { ...h, key: homeKey };
  }, [homeKey], [...topics]);
  const ctxState = useAsync(loadCtx, [], [...topics]);
  // Back in the app after a while: refresh Home quietly (the last picks stay on screen meanwhile).
  const reloadHome = home.reload;
  useEffect(() => {
    let leftAt = 0;
    const sub = AppState.addEventListener('change', (st) => {
      if (st === 'background') leftAt = Date.now();
      if (st === 'active' && leftAt && Date.now() - leftAt > 30 * 60_000) reloadHome();
    });
    return () => sub.remove();
  }, [reloadHome]);
  const shown = home.data?.key === homeKey ? home.data : cached.data?.key === homeKey ? cached.data : home.data;
  const updating = home.loading && !!shown;

  const onRefresh = async () => {
    setRefreshing(true);
    home.reload();
    setTimeout(() => setRefreshing(false), 600);
  };

  const hero = shown?.rows[0]?.items[0];
  const ctx = ctxState.data;

  return (
    <ScrollView
      style={{ flex: 1, backgroundColor: C.bg }}
      contentContainerStyle={{ paddingBottom: 30 }}
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={C.accent} colors={[C.accent]} progressBackgroundColor={C.card} />}
    >
      {hero ? (
        <Pressable onPress={() => openTitle(hero.detail.mediaType, hero.detail.id)} onLongPress={() => titleMenu(hero)}>
          <View style={{ height: Math.min(width * 0.82, 360) }}>
            <Image source={{ uri: imageUrl(hero.detail.backdropPath ?? hero.detail.posterPath, width * PixelRatio.get() > 800 ? 'w1280' : 'w780') }} style={{ position: 'absolute', width: '100%', height: '100%' }} contentFit="cover" transition={250} />
            <LinearGradient colors={['#020A2600', '#020A2666', '#020A26EE', C.bg]} locations={[0, 0.45, 0.82, 1]} style={{ position: 'absolute', width: '100%', height: '100%' }} />
            <View style={{ position: 'absolute', top: insets.top + 12, left: S.pad, right: S.pad, flexDirection: 'row', alignItems: 'center' }}>
              <Wordmark />
            </View>
            <View style={{ position: 'absolute', bottom: 18, left: S.pad, right: S.pad }}>
              <Text style={[T.label, { color: C.accent }]}>{who === 'me' || !ctx ? 'Top pick for you' : `Top pick for ${whoLabel(ctx, who)}`}</Text>
              <PublicRatings t={hero} style={{ marginTop: 6 }} />
              <Text style={[T.display, { marginTop: 6 }]} numberOfLines={2}>
                {hero.detail.title}
              </Text>
              <Text style={[T.small, { marginTop: 4, color: C.textDim }]}>
                {[hero.detail.year, hero.detail.mediaType === 'tv' ? 'Series' : hero.detail.runtime ? `${hero.detail.runtime} min` : null, hero.detail.genres.slice(0, 2).map((g) => g.name).join(' / ')]
                  .filter(Boolean)
                  .join('  ·  ')}
              </Text>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, marginTop: 10, flexWrap: 'wrap' }}>
                <ProviderBadge t={hero} />
                <ScoreBadge score={hero.breakdown.score} />
              </View>
            </View>
          </View>
        </Pressable>
      ) : (
        <View style={{ paddingTop: insets.top + 16, paddingHorizontal: S.pad, paddingBottom: 8 }}>
          <Wordmark />
        </View>
      )}

      {ctx && ctx.subs.length === 0 && (
        <Card style={{ margin: S.pad }}>
          <Text style={T.h3}>Pick your streaming services</Text>
          <Text style={[T.body, { marginTop: 4 }]}>Recommendations only count titles included with services you have.</Text>
          <Button label="Choose services" icon="tv-outline" style={{ marginTop: 12, alignSelf: 'flex-start' }} onPress={() => router.push('/settings/services')} />
        </Card>
      )}
      {ctx && ctx.profile.feedbackCount < 5 && (
        <Pressable onPress={() => router.push('/quickrate')}>
          <Card style={{ marginHorizontal: S.pad, marginBottom: 18, flexDirection: 'row', alignItems: 'center' }}>
            <Ionicons name="star-half-outline" size={26} color={C.accent} />
            <View style={{ flex: 1, marginLeft: 12 }}>
              <Text style={T.h3}>Teach it your taste</Text>
              <Text style={T.small}>Rate a few titles you’ve seen. {ctx.profile.feedbackCount}/5 so far.</Text>
            </View>
            <Ionicons name="chevron-forward" size={20} color={C.muted} />
          </Card>
        </Pressable>
      )}

      {fresh.data && !freshHidden ? (
        <Pressable onPress={() => router.push('/new')} accessibilityRole="button">
          <Card style={{ marginHorizontal: S.pad, marginBottom: 16, borderColor: C.accent }}>
            <View style={{ flexDirection: 'row', alignItems: 'center' }}>
              <Ionicons name="sparkles" size={22} color={C.accent} />
              <Text style={[T.h3, { flex: 1, marginLeft: 10 }]}>New on your services this week</Text>
              <Pressable
                hitSlop={10}
                accessibilityRole="button"
                accessibilityLabel="Hide for a week"
                onPress={() => {
                  setFreshHidden(true);
                  void updateSettings({ newNoticeDismissed: new Date().toISOString() });
                }}
              >
                <Ionicons name="close" size={20} color={C.muted} />
              </Pressable>
            </View>
            <Text style={[T.small, { marginTop: 6 }]}>
              {fresh.data.items.length} for you, including {fresh.data.items.slice(0, 3).map((t) => t.detail.title).join(', ')}. Tap to see them all.
            </Text>
          </Card>
        </Pressable>
      ) : null}

      {leaving.data?.length ? (
        <Pressable onPress={() => router.push('/leaving')} accessibilityRole="button">
          <Card style={{ marginHorizontal: S.pad, marginBottom: 16, borderColor: C.warn }}>
            <View style={{ flexDirection: 'row', alignItems: 'center' }}>
              <Ionicons name="time" size={22} color={C.warn} />
              <Text style={[T.h3, { flex: 1, marginLeft: 10 }]}>Leaving soon from your watchlist</Text>
              <Ionicons name="chevron-forward" size={20} color={C.muted} />
            </View>
            <Text style={[T.small, { marginTop: 6 }]}>
              {leaving.data
                .slice(0, 3)
                .map((i) => `${i.title} (${leavingLabel(i).replace(/^Leaves /, '')})`)
                .join(' · ')}
              {leaving.data.length > 3 ? ` · and ${leaving.data.length - 3} more` : ''}
            </Text>
          </Card>
        </Pressable>
      ) : null}

      {/* Primary discovery actions */}
      <View style={{ marginHorizontal: S.pad, marginBottom: 16, gap: 10 }}>
        <Pressable
          onPress={() => router.push('/pick')}
          accessibilityRole="button"
          style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', backgroundColor: C.accent, borderRadius: 16, paddingVertical: 16, paddingHorizontal: 18, opacity: pressed ? 0.85 : 1 })}
        >
          <Ionicons name="shuffle" size={24} color="#1A1200" />
          <View style={{ flex: 1, marginLeft: 12 }}>
            <Text style={{ color: '#1A1200', fontSize: 17, fontWeight: '800' }}>Pick Something for Tonight</Text>
            <Text style={{ color: '#3A2C0E', fontSize: 13, fontWeight: '500', marginTop: 1 }}>Your best unseen matches, one at a time</Text>
          </View>
          <Ionicons name="chevron-forward" size={20} color="#1A1200" />
        </Pressable>
        {IS_WEB ? null : (
        <Pressable
          onPress={() => router.push('/assistant')}
          accessibilityRole="button"
          style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', backgroundColor: C.surface, borderRadius: 16, paddingVertical: 14, paddingHorizontal: 18, borderWidth: StyleSheet.hairlineWidth, borderColor: '#FFFFFF1A', opacity: pressed ? 0.8 : 1 })}
        >
          <Ionicons name="sparkles-outline" size={22} color={C.accent} />
          <View style={{ flex: 1, marginLeft: 12 }}>
            <Text style={{ color: C.text, fontSize: 15.5, fontWeight: '700' }}>Ask for something specific</Text>
            <Text style={T.small}>“A gritty western under two hours”</Text>
          </View>
          <Ionicons name="chevron-forward" size={20} color={C.muted} />
        </Pressable>
        )}
        {inHousehold ? (
          <Pressable
            onPress={() => router.push('/poll')}
            accessibilityRole="button"
            style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', backgroundColor: C.surface, borderRadius: 16, paddingVertical: 14, paddingHorizontal: 18, borderWidth: StyleSheet.hairlineWidth, borderColor: '#FFFFFF1A', opacity: pressed ? 0.8 : 1 })}
          >
            <Ionicons name="podium-outline" size={22} color={C.accent} />
            <View style={{ flex: 1, marginLeft: 12 }}>
              <Text style={{ color: C.text, fontSize: 15.5, fontWeight: '700' }}>Movie night poll</Text>
              <Text style={T.small}>Everyone votes on their own phone</Text>
            </View>
            <Ionicons name="chevron-forward" size={20} color={C.muted} />
          </Pressable>
        ) : null}
        {people.data?.length ? (
          <Pressable
            onPress={() => router.push('/stats')}
            accessibilityRole="button"
            style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', backgroundColor: C.surface, borderRadius: 16, paddingVertical: 14, paddingHorizontal: 18, borderWidth: StyleSheet.hairlineWidth, borderColor: '#FFFFFF1A', opacity: pressed ? 0.8 : 1 })}
          >
            <Ionicons name="stats-chart-outline" size={22} color={C.accent} />
            <View style={{ flex: 1, marginLeft: 12 }}>
              <Text style={{ color: C.text, fontSize: 15.5, fontWeight: '700' }}>Family stats</Text>
              <Text style={T.small}>What everyone watched, and where you agree</Text>
            </View>
            <Ionicons name="chevron-forward" size={20} color={C.muted} />
          </Pressable>
        ) : null}
      </View>
      <WhoChips people={people.data ?? []} value={who} onChange={setWho} style={{ marginHorizontal: S.pad, marginBottom: 10 }} />
      <SeenSegment value={seen} onChange={setSeen} style={{ marginHorizontal: S.pad, marginBottom: 18 }} />
      {home.loading && !shown && <Loading label="Finding things you can watch…" />}
      {updating && <Text style={[T.small, { color: C.textDim, textAlign: 'center', marginTop: 6 }]}>Updating…</Text>}
      {home.error && !shown && <ErrorBox error={home.error} onRetry={home.reload} />}
      {shown && <Notes notes={shown.notes} />}
      {shown?.rows.map((r) => (
        <TitleRow key={r.id} title={r.title} subtitle={r.subtitle} items={r.id === 'recommended' ? r.items.slice(1) : r.items} />
      ))}
      {home.data && !home.loading && home.data.rows.length === 0 && !home.error && (
        <Empty
          icon="tv-outline"
          title="Nothing to show yet"
          body="Select your streaming services and make sure your TMDB key is set. If you only allow 'included' titles, try enabling free-with-ads in Streaming Services."
        />
      )}
      <Text style={[T.small, { textAlign: 'center', marginTop: 8, paddingHorizontal: S.pad }]}>
        Data: TMDB · Streaming availability: JustWatch{hasSA.data ? ', checked with Streaming Availability' : ''}{ctx?.hasOmdb ? ' · IMDb ratings via OMDb' : ''}
      </Text>
    </ScrollView>
  );
}

/** "Family Feature" wordmark in the display serif. */
function Wordmark() {
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center' }}>
      <Image source={require('../../../assets/images/family-feature-logo.png')} style={{ width: 30, height: 30, marginRight: 8 }} contentFit="contain" accessibilityIgnoresInvertColors />
      <Text style={T.brand}>
        Family <Text style={[T.brand, { color: C.text }]}>Feature</Text>
      </Text>
    </View>
  );
}

import { Ionicons } from '@expo/vector-icons';
import { Image } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import { router } from 'expo-router';
import React, { useState } from 'react';
import { Pressable, RefreshControl, ScrollView, Text, View, useWindowDimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { imageUrl } from '@/lib/api/tmdb';
import { getPeople } from '@/lib/db/repo';
import { buildHome, loadCtx, type ForWhom } from '@/lib/engine';
import { AvailabilityPill, Button, Card, Chip, Empty, ErrorBox, Loading, Notes, ScoreBadge, SeenSegment, TitleRow, openTitle, type SeenMode } from '@/ui/components';
import { useAsync } from '@/ui/hooks';
import { C, S, T } from '@/ui/theme';

export default function Home() {
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const [refreshing, setRefreshing] = useState(false);
  const [seen, setSeen] = useState<SeenMode>('unwatched');
  const [who, setWho] = useState<ForWhom>('me');
  const people = useAsync(getPeople, [], ['profile', 'restore']);
  const home = useAsync(async () => {
    const [h, ctx] = await Promise.all([buildHome(seen, who), loadCtx()]);
    return { ...h, ctx };
  }, [seen, who], ['settings', 'subscriptions', 'user', 'profile', 'restore', 'keys']);

  const onRefresh = async () => {
    setRefreshing(true);
    home.reload();
    setTimeout(() => setRefreshing(false), 600);
  };

  const hero = home.data?.rows[0]?.items[0];
  const ctx = home.data?.ctx;

  return (
    <ScrollView
      style={{ flex: 1, backgroundColor: C.bg }}
      contentContainerStyle={{ paddingBottom: 30 }}
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={C.accent} colors={[C.accent]} progressBackgroundColor={C.card} />}
    >
      {hero ? (
        <Pressable onPress={() => openTitle(hero.detail.mediaType, hero.detail.id)}>
          <View style={{ height: width * 1.05 }}>
            <Image source={{ uri: imageUrl(hero.detail.backdropPath ?? hero.detail.posterPath, 'w1280') }} style={{ position: 'absolute', width: '100%', height: '100%' }} contentFit="cover" transition={250} />
            <LinearGradient colors={['#09090D00', '#09090D66', '#09090DEE', C.bg]} locations={[0, 0.45, 0.82, 1]} style={{ position: 'absolute', width: '100%', height: '100%' }} />
            <View style={{ position: 'absolute', top: insets.top + 12, left: S.pad, right: S.pad, flexDirection: 'row', alignItems: 'center' }}>
              <Text style={{ color: C.accent, fontWeight: '900', fontSize: 15, letterSpacing: 3 }}>HAASEWALD</Text>
              <Text style={{ color: C.text, fontWeight: '300', fontSize: 15, letterSpacing: 3, marginLeft: 6 }}>MOVIES</Text>
            </View>
            <View style={{ position: 'absolute', bottom: 18, left: S.pad, right: S.pad }}>
              <Text style={T.label}>Top pick for you</Text>
              <Text style={[T.display, { marginTop: 6 }]} numberOfLines={2}>
                {hero.detail.title}
              </Text>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 8 }}>
                <ScoreBadge score={hero.breakdown.score} />
                <AvailabilityPill cls={hero.availability.best} />
                <Text style={T.small}>
                  {[hero.detail.year, hero.detail.genres.slice(0, 2).map((g) => g.name).join(' / ')].filter(Boolean).join(' · ')}
                </Text>
              </View>
              {hero.explanation[0] ? (
                <Text style={[T.body, { marginTop: 8 }]} numberOfLines={2}>
                  {hero.explanation[0]}
                </Text>
              ) : null}
            </View>
          </View>
        </Pressable>
      ) : (
        <View style={{ paddingTop: insets.top + 16, paddingHorizontal: S.pad, paddingBottom: 8 }}>
          <Text style={{ color: C.accent, fontWeight: '900', fontSize: 15, letterSpacing: 3 }}>
            HAASEWALD <Text style={{ color: C.text, fontWeight: '300' }}>MOVIES</Text>
          </Text>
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

      <Pressable onPress={() => router.push('/pick')}>
        <Card style={{ marginHorizontal: S.pad, marginBottom: 14, flexDirection: 'row', alignItems: 'center', borderColor: `${C.accent}88` }}>
          <Ionicons name="shuffle" size={26} color={C.accent} />
          <View style={{ flex: 1, marginLeft: 12 }}>
            <Text style={T.h3}>Pick Something for Tonight</Text>
            <Text style={T.small}>Your best unseen matches, one at a time</Text>
          </View>
          <Ionicons name="chevron-forward" size={20} color={C.muted} />
        </Card>
      </Pressable>
      {people.data?.length ? (
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, marginHorizontal: S.pad, marginBottom: 10, flexWrap: 'wrap' }}>
          <Text style={[T.label, { marginRight: 4 }]}>For</Text>
          <Chip label="Me" selected={who === 'me'} onPress={() => setWho('me')} />
          {people.data.map((p) => (
            <Chip key={p.id} label={p.name} selected={who === p.id} onPress={() => setWho(p.id)} />
          ))}
          <Chip label={`Both of us`} icon="people-outline" selected={who === 'both'} onPress={() => setWho('both')} />
        </View>
      ) : null}
      <SeenSegment value={seen} onChange={setSeen} style={{ marginHorizontal: S.pad, marginBottom: 18 }} />
      {home.loading && <Loading label="Finding things you can watch…" />}
      {home.error && <ErrorBox error={home.error} onRetry={home.reload} />}
      {home.data && <Notes notes={home.data.notes} />}
      {home.data?.rows.map((r) => (
        <TitleRow key={r.id} title={r.title} subtitle={r.subtitle} items={r.id === 'recommended' ? r.items.slice(1) : r.items} />
      ))}
      {home.data && home.data.rows.length === 0 && !home.error && (
        <Empty
          icon="tv-outline"
          title="Nothing to show yet"
          body="Select your streaming services and make sure your TMDB key is set. If you only allow 'included' titles, try enabling free-with-ads in Streaming Services."
        />
      )}
      <Text style={[T.small, { textAlign: 'center', marginTop: 8, paddingHorizontal: S.pad }]}>
        Data: TMDB · Streaming availability: JustWatch{ctx?.hasOmdb ? ' · IMDb ratings via OMDb' : ''}
      </Text>
    </ScrollView>
  );
}

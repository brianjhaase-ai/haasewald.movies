import { Ionicons } from '@expo/vector-icons';
import { Image } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import { router } from 'expo-router';
import React, { useState } from 'react';
import { Pressable, ScrollView, View, useWindowDimensions } from 'react-native';
import { Text } from '@/ui/Text';
import { imageUrl } from '@/lib/api/tmdb';
import { upsertUserTitle } from '@/lib/db/repo';
import { loadCtx, rememberFeatures, runSearch, setSeen, sortResults, type ScoredTitle } from '@/lib/engine';
import type { MediaType } from '@/lib/types';
import { Chip, Empty, ErrorBox, Loading, ProviderBadge, ScoreBadge, openTitle } from '@/ui/components';
import { useAsync } from '@/ui/hooks';
import { C, S, T } from '@/ui/theme';

/**
 * Quick pick: one title at a time from your best unseen matches on your services.
 * "Not tonight" moves on (a very light signal), "Seen it" marks it seen, "Save" adds to the
 * Watchlist, "Watch this" opens the title page with where to watch.
 */
export default function Pick() {
  const { width } = useWindowDimensions();
  const [mt, setMt] = useState<MediaType>('movie');
  const [short, setShort] = useState(false);
  const [index, setIndex] = useState(0);
  const [flash, setFlash] = useState<string | null>(null);

  const q = useAsync(
    async () => {
      const ctx = await loadCtx();
      const r = await runSearch(
        { mediaType: mt, watched: 'unwatched', sort: 'personal', minTmdb: 6, minVotes: 150, runtimeMax: short && mt === 'movie' ? 120 : undefined },
        { pages: 3 },
      );
      // Skip titles you've already passed on with "Not tonight".
      const fresh = r.results.filter((t) => !ctx.users.get(t.key)?.skipped && !ctx.users.get(t.key)?.watchlist);
      return sortResults(fresh).slice(0, 40);
    },
    [mt, short],
  );

  const list = q.data ?? [];
  const t: ScoredTitle | undefined = list[index];

  const next = (msg?: string) => {
    setFlash(msg ?? null);
    setIndex((i) => i + 1);
  };
  const remember = async (fn: () => Promise<unknown>) => {
    if (!t) return;
    await rememberFeatures(t.detail);
    await fn();
  };

  const notTonight = () =>
    remember(() => upsertUserTitle(t!.detail.mediaType, t!.detail.id, { title: t!.detail.title, posterPath: t!.detail.posterPath, year: t!.detail.year, skipped: true })).then(() =>
      next(),
    );
  const seenIt = () => remember(() => setSeen(t!.detail, true)).then(() => next(`Marked “${t!.detail.title}” as seen`));
  const save = () =>
    remember(() => upsertUserTitle(t!.detail.mediaType, t!.detail.id, { title: t!.detail.title, posterPath: t!.detail.posterPath, year: t!.detail.year, watchlist: true })).then(() =>
      next(`Saved “${t!.detail.title}” to your Watchlist`),
    );

  return (
    <ScrollView style={{ flex: 1, backgroundColor: C.bg }} contentContainerStyle={{ padding: S.pad, paddingBottom: 40 }}>
      <View style={{ flexDirection: 'row', gap: 8, flexWrap: 'wrap' }}>
        <Chip label="Movies" selected={mt === 'movie'} onPress={() => { setMt('movie'); setIndex(0); }} />
        <Chip label="TV shows" selected={mt === 'tv'} onPress={() => { setMt('tv'); setIndex(0); }} />
        {mt === 'movie' && <Chip label="Under 2 hours" icon="time-outline" selected={short} onPress={() => { setShort((s) => !s); setIndex(0); }} />}
      </View>

      {q.loading && <Loading label="Finding your best matches…" />}
      {q.error && <ErrorBox error={q.error} onRetry={q.reload} />}
      {flash ? <Text style={[T.small, { color: C.ok, marginTop: 12 }]}>{flash}</Text> : null}

      {!q.loading && q.data && !t && (
        <Empty
          icon="checkmark-done-outline"
          title="That’s everything for now"
          body="You’ve gone through today’s best matches. Try TV shows, turn off “Under 2 hours”, or check Search."
          action={<Chip label="Start over" icon="refresh" onPress={() => { setIndex(0); q.reload(); }} />}
        />
      )}

      {t && (
        <View style={{ marginTop: 14, backgroundColor: C.surface, borderRadius: 18, overflow: 'hidden', borderWidth: 1, borderColor: C.border }}>
          <Pressable onPress={() => openTitle(t.detail.mediaType, t.detail.id)}>
            <View style={{ height: (width - S.pad * 2) * 1.28 }}>
              <Image
                source={{ uri: imageUrl(t.detail.posterPath ?? t.detail.backdropPath, 'w780') }}
                style={{ width: '100%', height: '100%' }}
                contentFit="cover"
                transition={200}
              />
              <LinearGradient colors={['#09090D00', '#09090DEE']} locations={[0.5, 1]} style={{ position: 'absolute', width: '100%', height: '100%' }} />
              <View style={{ position: 'absolute', left: 14, right: 14, bottom: 12 }}>
                <Text style={[T.label, { color: C.accent }]}>Pick {index + 1} of {list.length}</Text>
                <Text style={[T.display, { marginTop: 4 }]} numberOfLines={2}>{t.detail.title}</Text>
                <Text style={[T.small, { color: C.textDim }]}>
                  {[t.detail.year, t.detail.runtime ? `${t.detail.runtime} min` : null, t.detail.genres.slice(0, 3).map((g) => g.name).join(' · ')].filter(Boolean).join(' · ')}
                </Text>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, marginTop: 10, flexWrap: 'wrap' }}>
                  <ProviderBadge t={t} />
                  <ScoreBadge score={t.breakdown.score} />
                </View>
              </View>
            </View>
          </Pressable>
          <View style={{ padding: 14 }}>
            <Text style={T.body} numberOfLines={4}>{t.detail.overview}</Text>
            {t.explanation[0] ? (
              <View style={{ marginTop: 12, padding: 12, borderRadius: 12, backgroundColor: `${C.accent}12` }}>
                <Text style={[T.label, { color: C.accent, marginBottom: 4 }]}>Why this pick</Text>
                <Text style={[T.small, { color: C.textDim }]} numberOfLines={3}>
                  {t.explanation[0]}
                </Text>
              </View>
            ) : null}
          </View>
          <View style={{ flexDirection: 'row', borderTopWidth: 1, borderTopColor: C.border }}>
            <PickButton icon="close" label="Not tonight" color={C.muted} onPress={notTonight} />
            <PickButton icon="eye-outline" label="Seen it" color={C.ok} onPress={seenIt} />
            <PickButton icon="bookmark-outline" label="Save" color={C.info} onPress={save} />
            <PickButton icon="play" label="Watch this" color={C.accent} onPress={() => openTitle(t.detail.mediaType, t.detail.id)} />
          </View>
        </View>
      )}
      <Pressable onPress={() => router.back()} style={{ marginTop: 16, alignSelf: 'center' }}>
        <Text style={T.small}>Done</Text>
      </Pressable>
    </ScrollView>
  );
}

function PickButton({ icon, label, color, onPress }: { icon: React.ComponentProps<typeof Ionicons>['name']; label: string; color: string; onPress: () => void }) {
  return (
    <Pressable onPress={onPress} accessibilityRole="button" style={({ pressed }) => ({ flex: 1, alignItems: 'center', justifyContent: 'center', minHeight: 72, paddingVertical: 14, opacity: pressed ? 0.6 : 1 })}>
      <Ionicons name={icon} size={26} color={color} />
      <Text style={{ color, fontSize: 13, fontWeight: '700', marginTop: 4 }}>{label}</Text>
    </Pressable>
  );
}

import { Ionicons } from '@expo/vector-icons';
import { Stack, useLocalSearchParams } from 'expo-router';
import React, { useState } from 'react';
import { FlatList, Pressable, ScrollView, View } from 'react-native';
import { Text } from '@/ui/Text';
import { getEpisodesSeen, getSettings, setEpisodesSeen } from '@/lib/db/repo';
import { epLabel, showProgress } from '@/lib/episodes';
import { tmdb } from '@/lib/services';
import { Button, Chip, ErrorBox, Loading } from '@/ui/components';
import { useAsync } from '@/ui/hooks';
import { C, S, T } from '@/ui/theme';

export default function Episodes() {
  const params = useLocalSearchParams<{ id: string; season: string }>();
  const tvId = parseInt(params.id, 10);
  const [season, setSeason] = useState(parseInt(params.season, 10) || 1);
  const [expanded, setExpanded] = useState<number | null>(null);

  const show = useAsync(async () => {
    const s = await getSettings();
    return (await tmdb.detail('tv', tvId, s.availability.region)).detail;
  }, [tvId]);
  const eps = useAsync(() => tmdb.season(tvId, season), [tvId, season]);
  const seen = useAsync(() => getEpisodesSeen(tvId), [tvId], ['user']);

  const seenSet = seen.data ?? new Set<string>();
  const progress = show.data ? showProgress(show.data.seasons, seenSet) : null;
  const today = new Date().toISOString().slice(0, 10);
  const aired = (eps.data ?? []).filter((e) => !e.airDate || e.airDate <= today);
  const allSeen = aired.length > 0 && aired.every((e) => seenSet.has(`${e.season}:${e.episode}`));

  const toggle = (e: { season: number; episode: number }) => setEpisodesSeen(tvId, [e], !seenSet.has(`${e.season}:${e.episode}`));

  return (
    <View style={{ flex: 1, backgroundColor: C.bg }}>
      <Stack.Screen options={{ title: show.data ? show.data.title : 'Episodes' }} />
      <View style={{ padding: S.pad, paddingBottom: 6 }}>
        {progress ? (
          <Text style={T.small}>
            {progress.seen} of {progress.total} episodes seen
            {progress.next ? ` · Next up: ${epLabel(progress.next.season, progress.next.episode)}` : progress.total ? ' · All caught up' : ''}
          </Text>
        ) : null}
        <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginTop: 10 }} contentContainerStyle={{ gap: 6 }}>
          {(show.data?.seasons ?? [])
            .filter((s) => s.seasonNumber > 0)
            .map((s) => (
              <Chip key={s.seasonNumber} label={`Season ${s.seasonNumber}`} selected={season === s.seasonNumber} onPress={() => setSeason(s.seasonNumber)} />
            ))}
        </ScrollView>
        {aired.length > 0 && (
          <Button
            label={allSeen ? `Mark season ${season} not seen` : `Mark all of season ${season} seen`}
            kind="secondary"
            icon={allSeen ? 'remove-circle-outline' : 'checkmark-done-outline'}
            onPress={() => setEpisodesSeen(tvId, aired, !allSeen)}
            style={{ marginTop: 10 }}
          />
        )}
      </View>
      {eps.loading && <Loading />}
      {eps.error && <ErrorBox error={eps.error} onRetry={eps.reload} />}
      <FlatList
        data={eps.data ?? []}
        keyExtractor={(e) => `${e.season}:${e.episode}`}
        contentContainerStyle={{ paddingHorizontal: S.pad, paddingBottom: 40 }}
        renderItem={({ item: e }) => {
          const isSeen = seenSet.has(`${e.season}:${e.episode}`);
          const future = !!e.airDate && e.airDate > today;
          return (
            <View style={{ flexDirection: 'row', alignItems: 'flex-start', paddingVertical: 10, borderBottomWidth: 1, borderBottomColor: C.border, opacity: future ? 0.5 : 1 }}>
              <Pressable onPress={() => toggle(e)} disabled={future} hitSlop={10} accessibilityLabel={isSeen ? 'Seen. Tap to mark not seen' : 'Tap to mark seen'}>
                <Ionicons name={isSeen ? 'checkmark-circle' : 'ellipse-outline'} size={28} color={isSeen ? C.ok : C.muted} />
              </Pressable>
              <Pressable style={{ flex: 1, marginLeft: 12 }} onPress={() => setExpanded(expanded === e.episode ? null : e.episode)}>
                <Text style={{ color: C.text, fontWeight: '700' }}>
                  {e.episode}. {e.name}
                </Text>
                <Text style={T.small}>
                  {[e.airDate ? (future ? `Airs ${e.airDate}` : e.airDate) : null, e.runtime ? `${e.runtime} min` : null].filter(Boolean).join(' · ')}
                </Text>
                {expanded === e.episode && e.overview ? <Text style={[T.body, { marginTop: 6 }]}>{e.overview}</Text> : null}
              </Pressable>
            </View>
          );
        }}
      />
    </View>
  );
}

import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import React, { useMemo, useState } from 'react';
import { FlatList, Pressable, ScrollView, View } from 'react-native';
import { Text } from '@/ui/Text';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { allowedClasses, isWatchable } from '@/lib/availability';
import { upsertUserTitle } from '@/lib/db/repo';
import { enrich, keyOf, loadCtx, type ScoredTitle } from '@/lib/engine';
import { Chip, Empty, ErrorBox, Loading, TitleListItem } from '@/ui/components';
import { useAsync } from '@/ui/hooks';
import { C, S, T } from '@/ui/theme';

type Sort = 'added' | 'score' | 'rating' | 'runtime' | 'title';
type Filter = 'all' | 'now' | 'movie' | 'tv';

export default function Watchlist() {
  const insets = useSafeAreaInsets();
  const [sort, setSort] = useState<Sort>('added');
  const [filter, setFilter] = useState<Filter>('all');

  const q = useAsync(async () => {
    const ctx = await loadCtx();
    const wl = [...ctx.users.values()].filter((u) => u.watchlist);
    const items = await enrich(
      wl.map((u) => ({ mediaType: u.mediaType, id: u.id, title: u.title, posterPath: u.posterPath, year: u.year, genreIds: [] })),
      ctx,
    );
    // Keep entries even if the network failed for them.
    const got = new Set(items.map((i) => i.key));
    const missing = wl.filter((u) => !got.has(keyOf(u)));
    return { items, missing, allowed: allowedClasses(ctx.settings.availability) };
  }, [], ['user', 'subscriptions', 'settings', 'restore']);

  const shown = useMemo(() => {
    if (!q.data) return [];
    let list: ScoredTitle[] = q.data.items;
    if (filter === 'now') list = list.filter((t) => isWatchable(t.availability, q.data!.allowed));
    if (filter === 'movie' || filter === 'tv') list = list.filter((t) => t.detail.mediaType === filter);
    const by: Record<Sort, (a: ScoredTitle, b: ScoredTitle) => number> = {
      added: (a, b) => (b.user?.watchlistAddedAt ?? '').localeCompare(a.user?.watchlistAddedAt ?? ''),
      score: (a, b) => b.breakdown.score - a.breakdown.score,
      rating: (a, b) => (b.ratings?.imdbRating ?? b.detail.tmdbRating ?? 0) - (a.ratings?.imdbRating ?? a.detail.tmdbRating ?? 0),
      runtime: (a, b) => (a.detail.runtime ?? 999) - (b.detail.runtime ?? 999),
      title: (a, b) => a.detail.title.localeCompare(b.detail.title),
    };
    return [...list].sort(by[sort]);
  }, [q.data, sort, filter]);

  return (
    <View style={{ flex: 1, backgroundColor: C.bg, paddingTop: insets.top + 8 }}>
      <Text style={[T.h1, { paddingHorizontal: S.pad }]}>Watchlist</Text>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ flexGrow: 0, marginTop: 10 }} contentContainerStyle={{ paddingHorizontal: S.pad, gap: 6 }}>
        {(['all', 'now', 'movie', 'tv'] as Filter[]).map((f) => (
          <Chip key={f} label={{ all: 'All', now: 'On my services now', movie: 'Movies', tv: 'TV' }[f]} selected={filter === f} onPress={() => setFilter(f)} />
        ))}
      </ScrollView>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ flexGrow: 0, marginTop: 8, marginBottom: 8 }} contentContainerStyle={{ paddingHorizontal: S.pad, gap: 6 }}>
        {(['added', 'score', 'rating', 'runtime', 'title'] as Sort[]).map((s) => (
          <Chip key={s} icon="swap-vertical" label={{ added: 'Recently added', score: 'Best match', rating: 'Rating', runtime: 'Shortest', title: 'A–Z' }[s]} selected={sort === s} onPress={() => setSort(s)} />
        ))}
      </ScrollView>
      {q.loading && !q.data && <Loading label="Checking where your watchlist is streaming…" />}
      {q.error && <ErrorBox error={q.error} onRetry={q.reload} />}
      <FlatList
        data={shown}
        keyExtractor={(t) => t.key}
        renderItem={({ item }) => (
          <TitleListItem
            t={item}
            footer={
              <View style={{ flexDirection: 'row', gap: 16, marginTop: 8 }}>
                <Action icon="star-outline" label="Rate it" onPress={() => router.push({ pathname: '/feedback/[type]/[id]', params: { type: item.detail.mediaType, id: String(item.detail.id) } })} />
                <Action icon="trash-outline" label="Remove" onPress={() => upsertUserTitle(item.detail.mediaType, item.detail.id, { title: item.detail.title, watchlist: false })} />
              </View>
            }
          />
        )}
        ListEmptyComponent={
          q.data ? (
            <Empty icon="bookmark-outline" title={q.data.items.length ? 'Nothing matches this filter' : 'Your watchlist is empty'} body="Tap the bookmark on any title to save it here." />
          ) : undefined
        }
        ListFooterComponent={
          q.data?.missing.length ? (
            <Text style={[T.small, { paddingHorizontal: S.pad }]}>
              {q.data.missing.length} item(s) couldn’t be refreshed (offline?): {q.data.missing.map((m) => m.title).join(', ')}
            </Text>
          ) : undefined
        }
      />
    </View>
  );
}

function Action({ icon, label, onPress }: { icon: React.ComponentProps<typeof Ionicons>['name']; label: string; onPress: () => void }) {
  return (
    <Pressable onPress={onPress} hitSlop={8} style={{ flexDirection: 'row', alignItems: 'center' }}>
      <Ionicons name={icon} size={16} color={C.accent} />
      <Text style={{ color: C.accent, fontSize: 13, fontWeight: '600', marginLeft: 4 }}>{label}</Text>
    </Pressable>
  );
}

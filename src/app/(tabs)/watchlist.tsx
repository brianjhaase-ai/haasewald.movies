import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import React, { useMemo, useState } from 'react';
import { Pressable, ScrollView, SectionList, View } from 'react-native';
import { Text } from '@/ui/Text';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { allowedClasses, isWatchable } from '@/lib/availability';
import { getSettings, upsertUserTitle } from '@/lib/db/repo';
import { enrich, keyOf, loadCtx, type ScoredTitle } from '@/lib/engine';
import { Chip, Empty, ErrorBox, Loading, TitleListItem } from '@/ui/components';
import { useAsync } from '@/ui/hooks';
import { addToPollWithFeedback, useInHousehold } from '@/ui/pollActions';
import { leavingLabel, leavingSoon } from '@/lib/leavingSoon';
import { C, S, T } from '@/ui/theme';

type Sort = 'added' | 'score' | 'rating' | 'runtime' | 'title';
type Filter = 'all' | 'movie' | 'tv';

export default function Watchlist() {
  const insets = useSafeAreaInsets();
  const [sort, setSort] = useState<Sort>('added');
  const [filter, setFilter] = useState<Filter>('all');
  const inHousehold = useInHousehold();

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
    // Family: who added each item and who has already seen it.
    const hh = (await getSettings()).household;
    const names = new Map(ctx.people.map((p) => [p.id, p.name]));
    const family = new Map<string, string>();
    for (const t of items) {
      const by = hh?.watchlistBy?.[`${t.detail.mediaType === 'tv' ? 't' : 'm'}${t.detail.id}`];
      const seenBy = (ctx.personRatings.get(t.key) ?? []).filter((r) => r.watched || r.rating != null || r.thumb !== 0).map((r) => names.get(r.personId)).filter(Boolean);
      const parts = [by && by !== hh?.myName ? `Added by ${by}` : null, seenBy.length ? `Seen by ${seenBy.join(', ')}` : null].filter(Boolean);
      if (parts.length) family.set(t.key, parts.join(' · '));
    }
    return { items, missing, family, allowed: allowedClasses(ctx.settings.availability) };
  }, [], ['user', 'subscriptions', 'settings', 'restore', 'household']);

  const leaving = useAsync(async () => new Map((await leavingSoon()).items.map((i) => [i.key, leavingLabel(i)])), [], ['user', 'subscriptions', 'keys', 'restore']);

  const shown = useMemo(() => {
    if (!q.data) return [];
    let list: ScoredTitle[] = q.data.items;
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

  // Group by what you can do tonight: watch now, needs another service, rent/buy, or not streaming.
  const sections = useMemo(() => {
    if (!q.data) return [];
    const groups: { key: string; title: string; data: ScoredTitle[] }[] = [
      { key: 'now', title: 'On your services', data: [] },
      { key: 'other', title: 'On other services', data: [] },
      { key: 'pay', title: 'Rent or buy', data: [] },
      { key: 'none', title: 'Not streaming right now', data: [] },
    ];
    for (const t of shown) {
      const b = t.availability.best;
      const g = isWatchable(t.availability, q.data.allowed) ? 0 : b === 'rent' || b === 'buy' ? 2 : b === 'unknown' ? 3 : 1;
      groups[g].data.push(t);
    }
    return groups.filter((g) => g.data.length);
  }, [shown, q.data]);

  return (
    <View style={{ flex: 1, backgroundColor: C.bg, paddingTop: insets.top + 8 }}>
      <Text style={[T.h1, { paddingHorizontal: S.pad }]}>Watchlist</Text>
      <View style={{ flexDirection: 'row', gap: 6, paddingHorizontal: S.pad, marginTop: 12 }}>
        {(['all', 'movie', 'tv'] as Filter[]).map((f) => (
          <Chip key={f} label={{ all: 'All', movie: 'Movies', tv: 'TV' }[f]} selected={filter === f} onPress={() => setFilter(f)} />
        ))}
      </View>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ flexGrow: 0, marginTop: 10, marginBottom: 4 }} contentContainerStyle={{ paddingHorizontal: S.pad, gap: 6, alignItems: 'center' }}>
        <Text style={[T.label, { marginRight: 4 }]}>Sort</Text>
        {(['added', 'score', 'rating', 'runtime', 'title'] as Sort[]).map((s) => (
          <Chip key={s} label={{ added: 'Recently added', score: 'Best match', rating: 'Rating', runtime: 'Shortest', title: 'A–Z' }[s]} selected={sort === s} onPress={() => setSort(s)} />
        ))}
      </ScrollView>
      {q.loading && !q.data && <Loading label="Checking where your watchlist is streaming…" />}
      {q.error && <ErrorBox error={q.error} onRetry={q.reload} />}
      <SectionList
        sections={sections}
        keyExtractor={(t) => t.key}
        stickySectionHeadersEnabled={false}
        renderSectionHeader={({ section }) => (
          <View style={{ flexDirection: 'row', alignItems: 'baseline', paddingHorizontal: S.pad, paddingTop: 16, paddingBottom: 8 }}>
            <Text style={[T.h3, { color: section.key === 'now' ? C.ok : C.text }]}>{section.title}</Text>
            <Text style={[T.small, { marginLeft: 8 }]}>{section.data.length}</Text>
          </View>
        )}
        renderItem={({ item }) => (
          <TitleListItem
            t={item}
            footer={
              <View style={{ marginTop: 8 }}>
              {leaving.data?.get(item.key) ? <Text style={[T.small, { color: C.warn, fontWeight: '700', marginBottom: 6 }]}>{leaving.data.get(item.key)}</Text> : null}
              {q.data?.family.get(item.key) ? <Text style={[T.small, { color: C.accent, marginBottom: 6 }]}>{q.data.family.get(item.key)}</Text> : null}
              <View style={{ flexDirection: 'row', gap: 16 }}>
                <Action icon="star-outline" label="Rate it" onPress={() => router.push({ pathname: '/feedback/[type]/[id]', params: { type: item.detail.mediaType, id: String(item.detail.id) } })} />
                {inHousehold ? <Action icon="podium-outline" label="Add to poll" onPress={() => addToPollWithFeedback(item.detail)} /> : null}
                <Action icon="trash-outline" label="Remove" onPress={() => upsertUserTitle(item.detail.mediaType, item.detail.id, { title: item.detail.title, watchlist: false })} />
              </View>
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

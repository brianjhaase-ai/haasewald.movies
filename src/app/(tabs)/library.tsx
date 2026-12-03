import { Ionicons } from '@expo/vector-icons';
import React, { useMemo, useState } from 'react';
import { FlatList, Pressable, ScrollView, View } from 'react-native';
import { Text } from '@/ui/Text';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { getAllUserTitles, getHistory, type HistoryEntry } from '@/lib/db/repo';
import { ASPECT_BY_KEY } from '@/lib/recommend/features';
import type { UserTitle } from '@/lib/types';
import { isSeen } from '@/lib/seen';
import { Chip, Empty, Input, Poster, openTitle } from '@/ui/components';
import { useAsync } from '@/ui/hooks';
import { C, S, T } from '@/ui/theme';

type Tab = 'seen' | 'rated' | 'favorites' | 'liked' | 'disliked' | 'notinterested' | 'history';
const TABS: { key: Tab; label: string }[] = [
  { key: 'seen', label: 'All seen' },
  { key: 'rated', label: 'Rated' },
  { key: 'favorites', label: 'Favorites' },
  { key: 'liked', label: 'Thumbs up' },
  { key: 'disliked', label: 'Thumbs down' },
  { key: 'notinterested', label: 'Not interested' },
  { key: 'history', label: 'History' },
];

export default function Library() {
  const insets = useSafeAreaInsets();
  const [tab, setTab] = useState<Tab>('seen');
  const [filter, setFilter] = useState('');
  const q = useAsync(async () => ({ users: await getAllUserTitles(), history: await getHistory() }), [], ['user', 'restore']);

  const list = useMemo(() => {
    const f = filter.trim().toLowerCase();
    const u = (q.data?.users ?? []).filter((x) => !f || x.title.toLowerCase().includes(f));
    switch (tab) {
      case 'seen':
        return u.filter(isSeen).sort((a, b) => (b.watchedAt ?? b.updatedAt ?? '').localeCompare(a.watchedAt ?? a.updatedAt ?? ''));
      case 'rated':
        return u.filter((x) => x.rating).sort((a, b) => (b.rating ?? 0) - (a.rating ?? 0));
      case 'favorites':
        return u.filter((x) => x.favorite);
      case 'liked':
        return u.filter((x) => x.thumb === 1);
      case 'disliked':
        return u.filter((x) => x.thumb === -1);
      case 'notinterested':
        return u.filter((x) => x.notInterested);
      default:
        return [];
    }
  }, [q.data, tab, filter]);

  const stats = q.data
    ? {
        rated: q.data.users.filter((x) => x.rating).length,
        seen: q.data.users.filter(isSeen).length,
        avg: (() => {
          const r = q.data.users.filter((x) => x.rating).map((x) => x.rating!);
          return r.length ? (r.reduce((a, b) => a + b, 0) / r.length).toFixed(1) : '—';
        })(),
      }
    : null;

  return (
    <View style={{ flex: 1, backgroundColor: C.bg, paddingTop: insets.top + 8 }}>
      <Text style={[T.h1, { paddingHorizontal: S.pad }]}>Diary</Text>
      <Text style={[T.body, { paddingHorizontal: S.pad, marginTop: 4 }]}>Everything you’ve seen and rated. Your ratings shape your picks.</Text>
      {stats && (
        <Text style={[T.small, { paddingHorizontal: S.pad, marginTop: 4 }]}>
          {stats.seen} seen · {stats.rated} rated · average {stats.avg}/10
        </Text>
      )}
      {tab !== 'history' && (
        <View style={{ paddingHorizontal: S.pad, marginTop: 10 }}>
          <Input value={filter} onChangeText={setFilter} placeholder="Find in your list" autoCorrect={false} />
        </View>
      )}
      <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ flexGrow: 0, marginVertical: 10 }} contentContainerStyle={{ paddingHorizontal: S.pad, gap: 6 }}>
        {TABS.map((t) => (
          <Chip key={t.key} label={t.label} selected={tab === t.key} onPress={() => setTab(t.key)} />
        ))}
      </ScrollView>
      {tab === 'history' ? (
        <FlatList
          data={q.data?.history ?? []}
          keyExtractor={(h) => String(h.id)}
          renderItem={({ item }) => <HistoryRow h={item} />}
          ListEmptyComponent={<Empty icon="time-outline" title="No history yet" />}
        />
      ) : (
        <FlatList
          data={list}
          keyExtractor={(u) => `${u.mediaType}:${u.id}`}
          renderItem={({ item }) => <UserRow u={item} />}
          ListEmptyComponent={
            q.data ? (
              <Empty
                icon="eye-outline"
                title={filter ? 'No matches' : 'Nothing here yet'}
                body={filter ? undefined : 'Tap “Seen it?” on any movie in Search or your Watchlist, or use Settings → Rate Some Titles to mark many at once.'}
              />
            ) : undefined
          }
        />
      )}
    </View>
  );
}

function UserRow({ u }: { u: UserTitle }) {
  return (
    <Pressable onPress={() => openTitle(u.mediaType, u.id)} style={({ pressed }) => ({ flexDirection: 'row', marginHorizontal: S.pad, marginBottom: 10, padding: 12, backgroundColor: pressed ? C.cardHi : C.surface, borderRadius: 16 })}>
      <Poster path={u.posterPath} width={52} />
      <View style={{ flex: 1, marginLeft: 12 }}>
        <Text style={T.h3} numberOfLines={1}>{u.title}</Text>
        <Text style={T.small}>{[u.year, u.mediaType === 'tv' ? 'Series' : 'Movie', u.watchedAt ? `seen ${new Date(u.watchedAt).toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' })}` : null].filter(Boolean).join(' · ')}</Text>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 4 }}>
          {u.rating ? <Text style={{ color: C.accent, fontWeight: '800' }}>★ {u.rating}/10</Text> : null}
          {u.thumb === 1 && <Ionicons name="thumbs-up" size={14} color={C.ok} />}
          {u.thumb === -1 && <Ionicons name="thumbs-down" size={14} color={C.danger} />}
          {u.favorite && <Ionicons name="heart" size={14} color={C.danger} />}
        </View>
        {u.tags?.length ? <Text style={[T.small, { marginTop: 3 }]} numberOfLines={1}>{u.tags.map((t) => ASPECT_BY_KEY[t]?.label ?? t).join(' · ')}</Text> : null}
        {u.feedback ? <Text style={[T.small, { marginTop: 3, color: C.textDim }]} numberOfLines={2}>“{u.feedback}”</Text> : null}
      </View>
    </Pressable>
  );
}

const EVENT_LABEL: Record<string, (v: unknown) => string> = {
  rating: (v) => (v ? `Rated ${v}/10` : 'Removed rating'),
  thumb: (v) => (v === 1 ? 'Thumbs up' : v === -1 ? 'Thumbs down' : 'Cleared thumbs'),
  favorite: (v) => (v ? 'Favorited' : 'Unfavorited'),
  watched: (v) => (v ? 'Marked watched' : 'Marked unwatched'),
  watchlist: (v) => (v ? 'Added to watchlist' : 'Removed from watchlist'),
  notInterested: (v) => (v ? 'Not interested' : 'Interested again'),
  skipped: (v) => (v ? 'Skipped' : 'Unskipped'),
};

function HistoryRow({ h }: { h: HistoryEntry }) {
  return (
    <Pressable onPress={() => openTitle(h.mediaType, h.tmdbId)} style={{ paddingHorizontal: S.pad, paddingVertical: 10, borderBottomWidth: 1, borderBottomColor: C.border }}>
      <Text style={{ color: C.text, fontWeight: '600' }}>{h.title}</Text>
      <Text style={T.small}>
        {(EVENT_LABEL[h.event] ?? ((v: unknown) => `${h.event}: ${String(v)}`))(h.value)} · {new Date(h.at).toLocaleString()}
      </Text>
    </Pressable>
  );
}

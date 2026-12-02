import { Ionicons } from '@expo/vector-icons';
import React, { useEffect, useMemo, useState } from 'react';
import { Alert, FlatList, Pressable, ScrollView, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { deleteSavedSearch, getSavedSearches, saveSearch } from '@/lib/db/repo';
import { runSearch } from '@/lib/engine';
import { DEFAULT_CRITERIA, describeCriteria, type SearchCriteria } from '@/lib/search/criteria';
import { tmdb } from '@/lib/services';
import { Button, Chip, Empty, ErrorBox, Input, Loading, Notes, TitleListItem } from '@/ui/components';
import { FilterSheet } from '@/ui/FilterSheet';
import { useAsync } from '@/ui/hooks';
import { C, S, T } from '@/ui/theme';

export default function Search() {
  const insets = useSafeAreaInsets();
  const [text, setText] = useState('');
  const [criteria, setCriteria] = useState<SearchCriteria>(DEFAULT_CRITERIA);
  // Seen filter: "auto" = Not seen when browsing, All when looking up a title by name.
  const [seenPick, setSeenPick] = useState<'auto' | 'unwatched' | 'watched' | 'any'>('auto');
  const seenEffective = seenPick === 'auto' ? (criteria.query ? 'any' : 'unwatched') : seenPick;
  const effective = useMemo(() => ({ ...criteria, watched: seenEffective }), [criteria, seenEffective]);
  const [pages, setPages] = useState(1);
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [genreNames, setGenreNames] = useState<Record<number, string>>({});

  useEffect(() => {
    Promise.all([tmdb.genres('movie'), tmdb.genres('tv')])
      .then(([a, b]) => setGenreNames(Object.fromEntries([...b, ...a].map((g) => [g.id, g.name]))))
      .catch(() => {});
  }, []);

  const saved = useAsync(getSavedSearches, [], ['searches']);
  const results = useAsync(() => runSearch(effective, { pages }), [JSON.stringify(effective), pages], ['subscriptions', 'settings']);
  const summary = useMemo(() => describeCriteria(effective, (id) => genreNames[id] ?? `#${id}`), [effective, genreNames]);

  const submitText = () => {
    setPages(1);
    setCriteria((c) => ({ ...c, query: text.trim() || undefined }));
  };

  const doSave = () => {
    const name = summary.slice(0, 60);
    Alert.alert('Save search', `Save "${name}"?`, [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Save', onPress: () => saveSearch(name, effective) },
    ]);
  };

  return (
    <View style={{ flex: 1, backgroundColor: C.bg, paddingTop: insets.top + 8 }}>
      <View style={{ paddingHorizontal: S.pad }}>
        <Text style={[T.h1, { marginBottom: 12 }]}>Search</Text>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
          <View style={{ flex: 1 }}>
            <Input
              value={text}
              onChangeText={setText}
              placeholder="Title, or leave empty to browse with filters"
              returnKeyType="search"
              onSubmitEditing={submitText}
              autoCorrect={false}
            />
            {text ? (
              <Pressable onPress={() => { setText(''); setCriteria((c) => ({ ...c, query: undefined })); }} style={{ position: 'absolute', right: 10, top: 11 }} hitSlop={8}>
                <Ionicons name="close-circle" size={20} color={C.muted} />
              </Pressable>
            ) : null}
          </View>
          <Pressable onPress={() => setFiltersOpen(true)} style={({ pressed }) => ({ padding: 11, borderRadius: 12, backgroundColor: C.card, borderWidth: 1, borderColor: C.border, opacity: pressed ? 0.7 : 1 })}>
            <Ionicons name="options-outline" size={22} color={C.accent} />
          </Pressable>
        </View>
        <View style={{ flexDirection: 'row', alignItems: 'center', marginTop: 10 }}>
          <Text style={[T.small, { flex: 1 }]} numberOfLines={2}>
            {summary}
          </Text>
          <Pressable onPress={doSave} hitSlop={8}>
            <Text style={{ color: C.accent, fontWeight: '600', fontSize: 13 }}>Save</Text>
          </Pressable>
        </View>
      </View>
      <View style={{ flexDirection: 'row', gap: 6, paddingHorizontal: S.pad, marginTop: 10 }}>
        {(
          [
            ['unwatched', 'Not seen'],
            ['watched', 'Seen'],
            ['any', 'All'],
          ] as const
        ).map(([k, label]) => (
          <Chip
            key={k}
            label={label}
            icon={k === 'watched' ? 'eye' : k === 'unwatched' ? 'eye-off-outline' : undefined}
            selected={seenEffective === k}
            onPress={() => {
              setPages(1);
              setSeenPick(k);
            }}
          />
        ))}
      </View>
      {saved.data?.length ? (
        <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ flexGrow: 0, marginTop: 8 }} contentContainerStyle={{ paddingHorizontal: S.pad, gap: 6 }}>
          {saved.data.map((s) => (
            <Chip
              key={s.id}
              label={s.name}
              icon="bookmark-outline"
              onPress={() => {
                setPages(1);
                setText(s.criteria.query ?? '');
                setCriteria(s.criteria);
                setSeenPick(s.criteria.watched ?? 'auto');
              }}
              onLongPress={() =>
                Alert.alert('Delete saved search?', s.name, [
                  { text: 'Cancel', style: 'cancel' },
                  { text: 'Delete', style: 'destructive', onPress: () => deleteSavedSearch(s.id) },
                ])
              }
            />
          ))}
        </ScrollView>
      ) : null}

      <FlatList
        style={{ marginTop: 10 }}
        data={results.data?.results ?? []}
        keyExtractor={(t) => t.key}
        renderItem={({ item }) => <TitleListItem t={item} />}
        ListHeaderComponent={
          <>
            {results.error && <ErrorBox error={results.error} onRetry={results.reload} />}
            {results.data && <Notes notes={results.data.notes} />}
            {results.loading && <Loading label="Searching and checking availability…" />}
          </>
        }
        ListEmptyComponent={
          !results.loading && !results.error ? (
            <Empty
              icon="search-outline"
              title="No matches"
              body="Try loosening filters, allowing free-with-ads titles, or turning on 'Ignore streaming availability'."
            />
          ) : undefined
        }
        ListFooterComponent={
          results.data && !results.data.exhausted && !results.loading ? (
            <Button label="Load more" kind="secondary" icon="chevron-down" style={{ marginHorizontal: S.pad, marginBottom: 20 }} onPress={() => setPages((p) => p + 1)} />
          ) : undefined
        }
      />
      <FilterSheet
        visible={filtersOpen}
        value={effective}
        onClose={() => setFiltersOpen(false)}
        onApply={(c) => {
          setFiltersOpen(false);
          setPages(1);
          setCriteria({ ...c, query: text.trim() || undefined });
          if (c.watched) setSeenPick(c.watched);
        }}
      />
    </View>
  );
}

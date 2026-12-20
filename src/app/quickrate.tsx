import { Ionicons } from '@expo/vector-icons';
import React, { useEffect, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, View } from 'react-native';
import { Text } from '@/ui/Text';
import { getSettings, updateSettings, upsertUserTitle } from '@/lib/db/repo';
import { loadCtx, rememberFeatures } from '@/lib/engine';
import { isSeen } from '@/lib/seen';
import { tmdb } from '@/lib/services';
import type { MediaType, TitleSummary } from '@/lib/types';
import { Button, Chip, ErrorBox, Input, Poster } from '@/ui/components';
import { C, S, T } from '@/ui/theme';

const PAGES_PER_BATCH = 3;
/**
 * Never run out: start with the best-known titles (most ratings on TMDB), and when that list is used up
 * continue with less-known ones. TMDB lists up to 500 pages per step.
 */
const TIERS = [1500, 300, 50, 0];

/**
 * Fast way to teach the app your taste: rate titles you've already seen.
 * Pick genres you like, or search for favorites by name. It keeps loading more well-known titles,
 * and never shows again what you've rated, marked seen or marked "Haven't seen it".
 */
export default function QuickRate() {
  const [mt, setMt] = useState<MediaType>('movie');
  const [genre, setGenre] = useState<number | null>(null);
  const [genres, setGenres] = useState<{ id: number; name: string }[]>([]);
  const [text, setText] = useState('');
  const [query, setQuery] = useState('');
  const [items, setItems] = useState<TitleSummary[]>([]);
  const [nextPage, setNextPage] = useState(1);
  const [tier, setTier] = useState(0);
  const [exhausted, setExhausted] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<Error | null>(null);
  const [done, setDone] = useState<Record<string, string>>({});

  useEffect(() => {
    tmdb.genres(mt).then(setGenres).catch(() => setGenres([]));
  }, [mt]);

  // Load the first batch whenever the type, genre or search changes.
  useEffect(() => {
    let cancelled = false;
    load(1, true, () => cancelled, 0);
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mt, genre, query]);

  async function load(from: number, reset: boolean, cancelled: () => boolean = () => false, tierIdx: number = tier, depth = 0): Promise<void> {
    setLoading(true);
    setError(null);
    if (reset) {
      setItems([]);
      setExhausted(false);
    }
    try {
      const [ctx, settings] = await Promise.all([loadCtx(), getSettings()]);
      const hidden = new Set(settings.quickrateHidden ?? []);
      const fetchPage = (p: number) =>
        query
          ? tmdb.search(query, mt, p)
          : tmdb.discover(mt, {
              sort_by: 'vote_count.desc',
              'vote_count.gte': String(TIERS[tierIdx]),
              include_adult: 'false',
              ...(genre ? { with_genres: String(genre) } : {}),
              page: String(p),
            });
      const pages = await Promise.all(Array.from({ length: query ? 1 : PAGES_PER_BATCH }, (_, i) => fetchPage(from + i).catch(() => null)));
      if (cancelled()) return;
      const got = pages.flatMap((p) => p?.results ?? []);
      const last = pages[pages.length - 1];
      const end = !got.length || !last || from + pages.length - 1 >= (last.totalPages ?? 1);
      const once = new Set<string>();
      const fresh = got.filter((t) => {
        const k = `${t.mediaType}:${t.id}`;
        if (once.has(k)) return false;
        once.add(k);
        const u = ctx.users.get(k);
        return !hidden.has(k) && !u?.rating && !isSeen(u) && !u?.notInterested;
      });
      setItems((prev) => {
        const have = new Set((reset ? [] : prev).map((t) => `${t.mediaType}:${t.id}`));
        return [...(reset ? [] : prev), ...fresh.filter((t) => !have.has(`${t.mediaType}:${t.id}`))];
      });
      const lastPage = Math.min(500, last?.totalPages ?? 1);
      let nTier = tierIdx;
      let nPage = from + pages.length;
      let nEnd = end || nPage > lastPage;
      if (!query && nEnd && tierIdx < TIERS.length - 1) {
        // This step is used up: carry on with less-known titles.
        nTier = tierIdx + 1;
        nPage = 1;
        nEnd = false;
      }
      setTier(nTier);
      setNextPage(nPage);
      setExhausted(nEnd);
      // Everything in this batch was already rated or skipped: keep going so the list never looks empty.
      if (!fresh.length && !nEnd && !query && depth < 8) return await load(nPage, false, cancelled, nTier, depth + 1);
    } catch (e) {
      if (!cancelled()) setError(e as Error);
    } finally {
      if (!cancelled()) setLoading(false);
    }
  }

  const rate = async (t: TitleSummary, r: number | 'seen' | 'unseen') => {
    const k = `${t.mediaType}:${t.id}`;
    setDone((d) => ({ ...d, [k]: r === 'unseen' ? 'Not seen' : r === 'seen' ? 'Seen' : `Seen · ★ ${r}` }));
    try {
      if (r === 'unseen') {
        const s = await getSettings();
        await updateSettings({ quickrateHidden: [...(s.quickrateHidden ?? []), k].slice(-3000) });
        return;
      }
      const settings = (await loadCtx()).settings;
      const { detail } = await tmdb.detail(t.mediaType, t.id, settings.availability.region);
      await rememberFeatures(detail);
      await upsertUserTitle(t.mediaType, t.id, { title: t.title, posterPath: t.posterPath, year: t.year, watched: true, watchlist: false, ...(r === 'seen' ? {} : { rating: r }) });
    } catch (e) {
      setDone((d) => ({ ...d, [k]: `Not saved: ${(e as Error).message}` }));
    }
  };

  const remaining = items.filter((t) => !done[`${t.mediaType}:${t.id}`]).length;

  return (
    <ScrollView
      style={{ flex: 1, backgroundColor: C.bg }}
      contentContainerStyle={{ padding: S.pad, paddingBottom: 60 }}
      keyboardShouldPersistTaps="handled"
      scrollEventThrottle={250}
      onScroll={({ nativeEvent: e }) => {
        // Endless list: fetch the next batch when you get near the bottom.
        if (!loading && !exhausted && !error && !query && e.layoutMeasurement.height + e.contentOffset.y >= e.contentSize.height - 900) load(nextPage, false);
      }}
    >
      <Text style={T.body}>Rate what you’ve seen, especially in the genres you like. Twenty or so ratings make recommendations much better.</Text>
      <View style={{ flexDirection: 'row', gap: 8, marginTop: 12 }}>
        <Chip label="Movies" selected={mt === 'movie'} onPress={() => { setMt('movie'); setGenre(null); }} />
        <Chip label="TV" selected={mt === 'tv'} onPress={() => { setMt('tv'); setGenre(null); }} />
      </View>
      <View style={{ marginTop: 10 }}>
        <Input
          value={text}
          onChangeText={setText}
          placeholder="Search a movie you loved or hated"
          returnKeyType="search"
          onSubmitEditing={() => setQuery(text.trim())}
          autoCorrect={false}
        />
        {text ? (
          <Pressable onPress={() => { setText(''); setQuery(''); }} style={{ position: 'absolute', right: 10, top: 11 }} hitSlop={12} accessibilityRole="button" accessibilityLabel="Clear search">
            <Ionicons name="close-circle" size={20} color={C.muted} />
          </Pressable>
        ) : null}
      </View>
      {!query && genres.length ? (
        <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginTop: 10, marginHorizontal: -S.pad }} contentContainerStyle={{ paddingHorizontal: S.pad, gap: 6 }}>
          <Chip label="All genres" selected={genre == null} onPress={() => setGenre(null)} />
          {genres.map((g) => (
            <Chip key={g.id} label={g.name} selected={genre === g.id} onPress={() => setGenre(g.id)} />
          ))}
        </ScrollView>
      ) : null}
      <View style={{ height: 14 }} />

      {error && <ErrorBox error={error} onRetry={() => load(1, true)} />}
      {items.map((t) => {
        const k = `${t.mediaType}:${t.id}`;
        return (
          <View key={k} style={{ flexDirection: 'row', marginBottom: 14, opacity: done[k] ? 0.45 : 1 }}>
            <Poster path={t.posterPath} width={62} />
            <View style={{ flex: 1, marginLeft: 12 }}>
              <Text style={T.h3} numberOfLines={1}>{t.title}</Text>
              <Text style={T.small}>{t.year}</Text>
              {done[k] ? (
                <Text style={{ color: C.accent, marginTop: 8, fontWeight: '700' }}>{done[k]}</Text>
              ) : (
                <>
                  <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 4, marginTop: 6 }}>
                    {[1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map((n) => (
                      <Pressable key={n} onPress={() => rate(t, n)} accessibilityRole="button" accessibilityLabel={`Rate ${n}`} style={{ width: 32, height: 32, borderRadius: 8, backgroundColor: C.card, borderWidth: 1, borderColor: C.border, alignItems: 'center', justifyContent: 'center' }}>
                        <Text style={{ color: C.text, fontWeight: '700' }}>{n}</Text>
                      </Pressable>
                    ))}
                  </View>
                  <View style={{ flexDirection: 'row', gap: 18, marginTop: 8 }}>
                    <Pressable onPress={() => rate(t, 'seen')} hitSlop={6}>
                      <Text style={{ color: C.ok, fontSize: 13, fontWeight: '700' }}>Seen it (no rating)</Text>
                    </Pressable>
                    <Pressable onPress={() => rate(t, 'unseen')} hitSlop={6}>
                      <Text style={T.small}>Haven’t seen it</Text>
                    </Pressable>
                  </View>
                </>
              )}
            </View>
          </View>
        );
      })}

      {loading ? <ActivityIndicator color={C.accent} style={{ marginVertical: 20 }} /> : null}
      {!loading && !error && !items.length ? (
        <Text style={[T.small, { textAlign: 'center', marginVertical: 20 }]}>{query ? 'No matches. Try another title.' : 'Nothing left here. Try another genre.'}</Text>
      ) : null}
      {!loading && !exhausted && !query && remaining < 5 ? (
        <Button label="Load more titles" kind="secondary" icon="chevron-down" onPress={() => load(nextPage, false)} />
      ) : null}
    </ScrollView>
  );
}

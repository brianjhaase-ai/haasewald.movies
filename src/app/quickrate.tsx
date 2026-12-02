import React, { useState } from 'react';
import { Pressable, ScrollView, View } from 'react-native';
import { Text } from '@/ui/Text';
import { upsertUserTitle } from '@/lib/db/repo';
import { loadCtx, rememberFeatures } from '@/lib/engine';
import { tmdb } from '@/lib/services';
import type { MediaType, TitleSummary } from '@/lib/types';
import { Chip, ErrorBox, Loading, Poster } from '@/ui/components';
import { useAsync } from '@/ui/hooks';
import { C, S, T } from '@/ui/theme';

/** Fast cold-start: rate well-known titles you've already seen. */
export default function QuickRate() {
  const [mt, setMt] = useState<MediaType>('movie');
  const [done, setDone] = useState<Record<string, string>>({});
  const q = useAsync(async () => {
    const ctx = await loadCtx();
    const params = { sort_by: 'vote_count.desc', 'vote_count.gte': '3000', include_adult: 'false' };
    const pages = await Promise.all([1, 2, 3].map((p) => tmdb.discover(mt, { ...params, page: String(p) })));
    const seen = new Set<number>();
    // Pages can overlap when popularity shifts between requests; keep each title once.
    const all = pages
      .flatMap((p) => p.results)
      .filter((t) => (seen.has(t.id) ? false : (seen.add(t.id), true)))
      .filter((t) => !ctx.users.get(`${t.mediaType}:${t.id}`)?.rating);
    // Shuffle a little so it isn't always the same list.
    return all.sort(() => Math.random() - 0.5).slice(0, 40);
  }, [mt]);

  const rate = async (t: TitleSummary, r: number | 'seen' | 'unseen') => {
    setDone((d) => ({ ...d, [t.id]: r === 'unseen' ? 'Not seen' : r === 'seen' ? 'Seen' : `Seen · ★ ${r}` }));
    if (r === 'unseen') return;
    try {
      const settings = (await loadCtx()).settings;
      const { detail } = await tmdb.detail(t.mediaType, t.id, settings.availability.region);
      await rememberFeatures(detail);
      await upsertUserTitle(t.mediaType, t.id, { title: t.title, posterPath: t.posterPath, year: t.year, watched: true, watchlist: false, ...(r === 'seen' ? {} : { rating: r }) });
    } catch (e) {
      setDone((d) => ({ ...d, [t.id]: `Not saved: ${(e as Error).message}` }));
    }
  };

  return (
    <ScrollView style={{ flex: 1, backgroundColor: C.bg }} contentContainerStyle={{ padding: S.pad, paddingBottom: 60 }}>
      <Text style={T.body}>Mark what you’ve seen. Add a rating if you remember how you liked it; ten or so ratings make recommendations noticeably better.</Text>
      <View style={{ flexDirection: 'row', gap: 8, marginVertical: 12 }}>
        <Chip label="Movies" selected={mt === 'movie'} onPress={() => setMt('movie')} />
        <Chip label="TV" selected={mt === 'tv'} onPress={() => setMt('tv')} />
      </View>
      {q.loading && <Loading />}
      {q.error && <ErrorBox error={q.error} onRetry={q.reload} />}
      {q.data?.map((t) => (
        <View key={t.id} style={{ flexDirection: 'row', marginBottom: 14, opacity: done[t.id] ? 0.45 : 1 }}>
          <Poster path={t.posterPath} width={62} />
          <View style={{ flex: 1, marginLeft: 12 }}>
            <Text style={T.h3} numberOfLines={1}>{t.title}</Text>
            <Text style={T.small}>{t.year}</Text>
            {done[t.id] ? (
              <Text style={{ color: C.accent, marginTop: 8, fontWeight: '700' }}>{done[t.id]}</Text>
            ) : (
              <>
                <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 4, marginTop: 6 }}>
                  {[2, 4, 5, 6, 7, 8, 9, 10].map((n) => (
                    <Pressable key={n} onPress={() => rate(t, n)} style={{ width: 32, height: 32, borderRadius: 8, backgroundColor: C.card, borderWidth: 1, borderColor: C.border, alignItems: 'center', justifyContent: 'center' }}>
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
      ))}
    </ScrollView>
  );
}

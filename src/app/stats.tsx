import { router } from 'expo-router';
import React from 'react';
import { Pressable, ScrollView, View } from 'react-native';
import { Text } from '@/ui/Text';
import { getAllTitleFeatures, getAllUserTitles, getPeople, getPersonRatings, getSettings } from '@/lib/db/repo';
import { genresFromFeatures, pairStats, personStats, type PersonInput, type PersonStats, type PairStats } from '@/lib/stats';
import type { MediaType } from '@/lib/types';
import { Card, Empty, ErrorBox, Loading, SectionTitle } from '@/ui/components';
import { useAsync } from '@/ui/hooks';
import { C, S, T } from '@/ui/theme';

async function loadStats(): Promise<{ people: PersonStats[]; pairs: PairStats[] }> {
  const [settings, users, people, ratings, feats] = await Promise.all([getSettings(), getAllUserTitles(), getPeople(), getPersonRatings(), getAllTitleFeatures()]);
  const me: PersonInput = {
    name: settings.household?.myName?.trim() || 'You',
    entries: users.map((u) => ({ key: `${u.mediaType}:${u.id}`, title: u.title, rating: u.rating ?? null, thumb: u.thumb ?? 0, watched: !!u.watched, watchedAt: u.watchedAt })),
  };
  const others: PersonInput[] = people.map((p) => ({
    name: p.name,
    entries: ratings
      .filter((r) => r.personId === p.id)
      .map((r) => ({ key: `${r.mediaType}:${r.id}`, title: r.title, rating: r.rating, thumb: r.thumb, watched: !!r.watched, watchedAt: r.watchedAt })),
  }));
  const genresOf = (key: string) => genresFromFeatures(feats.get(key)?.features);
  const all = [me, ...others];
  return { people: all.map((p) => personStats(p, genresOf)), pairs: others.map((o) => pairStats(me, o)) };
}

const open = (key: string) => {
  const [mt, id] = key.split(':');
  router.push({ pathname: '/title/[type]/[id]', params: { type: mt as MediaType, id } });
};

function TitleLinks({ items, max = 6 }: { items: { key: string; title: string }[]; max?: number }) {
  return (
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginTop: 6 }}>
      {items.slice(0, max).map((t) => (
        <Pressable key={t.key} onPress={() => open(t.key)} style={{ backgroundColor: C.cardHi, borderRadius: 14, paddingHorizontal: 10, paddingVertical: 5 }}>
          <Text style={[T.small, { color: C.text }]} numberOfLines={1}>
            {t.title || 'Untitled'}
          </Text>
        </Pressable>
      ))}
      {items.length > max ? <Text style={[T.small, { alignSelf: 'center' }]}>+{items.length - max} more</Text> : null}
    </View>
  );
}

const monthName = () => new Date().toLocaleDateString(undefined, { month: 'long' });

/** What each of you watched this month, favorite genres, and where you agree and disagree. */
export default function FamilyStatsScreen() {
  const q = useAsync(loadStats, [], ['user', 'profile', 'household', 'restore']);
  const d = q.data;
  if (q.loading && !d) return <Loading label="Adding things up…" />;
  if (q.error && !d) return <ErrorBox error={q.error} onRetry={q.reload} />;
  if (!d) return null;
  return (
    <ScrollView style={{ flex: 1, backgroundColor: C.bg }} contentContainerStyle={{ padding: S.pad, paddingBottom: 40 }}>
      <SectionTitle style={{ marginTop: 4 }}>{`Watched in ${monthName()}`}</SectionTitle>
      {d.people.map((p) => (
        <Card key={p.name} style={{ marginBottom: 10 }}>
          <Text style={T.h3}>{p.name}</Text>
          <Text style={T.small}>
            {p.thisMonth.length === 1 ? '1 title this month' : `${p.thisMonth.length} titles this month`} · {p.seenTotal} seen in all · {p.ratedTotal} rated
            {p.avgRating != null ? ` · average ${p.avgRating}/10` : ''}
          </Text>
          {p.thisMonth.length ? <TitleLinks items={p.thisMonth} /> : null}
          {p.topGenres.length ? (
            <Text style={[T.body, { marginTop: 8 }]}>
              Favorite genres: <Text style={{ color: C.text }}>{p.topGenres.map((g) => g.genre).join(', ')}</Text>
            </Text>
          ) : (
            <Text style={[T.small, { marginTop: 8 }]}>Like a few titles to see favorite genres.</Text>
          )}
        </Card>
      ))}
      {d.people.length > 1 && d.people.slice(1).every((p) => !p.thisMonth.length) ? (
        <Text style={[T.small, { marginBottom: 6 }]}>Titles others watched show up here once their phones have the latest version.</Text>
      ) : null}

      {d.pairs.length ? <SectionTitle>Where you agree</SectionTitle> : null}
      {d.pairs.map((p) => (
        <Card key={p.b} style={{ marginBottom: 10 }}>
          <Text style={T.h3}>
            {p.a} and {p.b}
          </Text>
          {p.agreePct == null ? (
            <Text style={T.small}>No titles you’ve both rated yet.</Text>
          ) : (
            <>
              <Text style={[T.h2, { color: p.agreePct >= 60 ? C.ok : p.agreePct >= 40 ? C.accent : C.warn, marginTop: 4 }]}>{p.agreePct}% in agreement</Text>
              <Text style={T.small}>
                Across {p.shared} {p.shared === 1 ? 'title' : 'titles'} you’ve both rated.
              </Text>
              {p.bothLoved.length ? (
                <>
                  <Text style={[T.body, { marginTop: 10, color: C.text }]}>You both loved</Text>
                  <TitleLinks items={p.bothLoved} />
                </>
              ) : null}
              {p.disagree.length ? (
                <>
                  <Text style={[T.body, { marginTop: 10, color: C.text }]}>You disagreed on</Text>
                  {p.disagree.slice(0, 6).map((x) => (
                    <Pressable key={x.key} onPress={() => open(x.key)}>
                      <Text style={[T.small, { marginTop: 4 }]}>
                        <Text style={{ color: C.text }}>{x.title}</Text> · {x.aLiked ? `${p.a} liked it, ${p.b} didn’t` : `${p.b} liked it, ${p.a} didn’t`}
                      </Text>
                    </Pressable>
                  ))}
                </>
              ) : null}
            </>
          )}
        </Card>
      ))}
      {!d.pairs.length ? (
        <Empty icon="people-outline" title="Just you so far" body="Join a household (Profile › Household) to compare tastes with your family." />
      ) : null}
    </ScrollView>
  );
}

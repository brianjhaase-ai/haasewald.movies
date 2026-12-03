import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import React, { useEffect, useState } from 'react';
import { Alert, Pressable, ScrollView, View } from 'react-native';
import { Text } from '@/ui/Text';
import { getSettings } from '@/lib/db/repo';
import { diversify, loadCtx, othersSaw, profileFor, runSearch, sortResults } from '@/lib/engine';
import { POLL_MAX, tallyPoll } from '@/lib/household/model';
import { addToPoll, endPoll, getPoll, voteInPoll } from '@/lib/household/syncIo';
import { isSeen } from '@/lib/seen';
import { Button, Card, Empty, ErrorBox, Loading, Poster, openTitle } from '@/ui/components';
import { useAsync } from '@/ui/hooks';
import { C, S, T } from '@/ui/theme';

/**
 * Movie night poll: up to 5 options, everyone in the household votes on their own phone, and the
 * winner shows once all have voted. Refreshes every few seconds while open.
 */
export default function PollScreen() {
  const inHousehold = useAsync(async () => !!(await getSettings()).household, [], ['household', 'settings']);
  const q = useAsync(getPoll, [], []);
  const [busy, setBusy] = useState<string | null>(null);

  useEffect(() => {
    const t = setInterval(() => q.reload(), 8000);
    return () => clearInterval(t);
  }, [q.reload]);

  if (inHousehold.data === false) {
    return (
      <View style={{ flex: 1, backgroundColor: C.bg, padding: S.pad }}>
        <Empty icon="people-outline" title="Polls are for households" body="Start or join a household first, so everyone can vote on their own phone." action={<Button label="Household & Invites" onPress={() => router.replace('/settings/household')} />} />
      </View>
    );
  }

  const run = async (label: string, fn: () => Promise<unknown>) => {
    setBusy(label);
    try {
      await fn();
      q.reload();
    } catch (e) {
      Alert.alert('Couldn’t update the poll', (e as Error).message);
    } finally {
      setBusy(null);
    }
  };

  // Fill the poll with the best picks for everyone in the household.
  const suggest = () =>
    run('suggest', async () => {
      const ctx = await loadCtx();
      const everyone = { me: true, ids: ctx.people.filter((p) => p.remoteUid).map((p) => p.id) };
      const r = await runSearch({ mediaType: 'movie', watched: 'unwatched', sort: 'personal', minTmdb: 6.5, minVotes: 200 }, { pages: 2, profile: profileFor(ctx, everyone) });
      const picks = diversify(sortResults(r.results), 1)
        .filter((t) => !othersSaw(ctx, everyone, t.key) && !isSeen(t.user) && !t.user?.notInterested)
        .slice(0, Math.max(0, POLL_MAX - (q.data?.poll?.options.length ?? 0)));
      for (const t of picks) await addToPoll({ ...t.detail });
    });

  const data = q.data;
  const poll = data?.poll;
  const tally = poll && data ? tallyPoll(poll, data.memberCount) : null;
  const myVote = poll && data ? poll.votes[data.myUid] : undefined;

  return (
    <ScrollView style={{ flex: 1, backgroundColor: C.bg }} contentContainerStyle={{ padding: S.pad, paddingBottom: 60 }}>
      {q.loading && !data ? <Loading label="Loading the poll…" /> : null}
      {q.error && !data ? <ErrorBox error={q.error} onRetry={q.reload} /> : null}

      {data && (!poll || !poll.options.length) ? (
        <Card>
          <Text style={T.h3}>Start a movie night poll</Text>
          <Text style={[T.small, { marginTop: 6 }]}>
            Add up to {POLL_MAX} options. Everyone votes on their own phone, and the winner shows once all of you have voted.
          </Text>
          <Button label="Suggest picks for all of us" icon="sparkles-outline" onPress={suggest} loading={busy === 'suggest'} style={{ marginTop: 12 }} />
          <Text style={[T.small, { marginTop: 10 }]}>Or add titles yourself: open any title and tap “Add to poll”, or use “Add to poll” in your Watchlist.</Text>
        </Card>
      ) : null}

      {poll && poll.options.length && tally && data ? (
        <>
          <Text style={T.small}>
            Started by {poll.by || 'someone'} · {Object.keys(poll.votes).length} of {data.memberCount} voted
          </Text>
          {tally.winner ? (
            <Card style={{ marginTop: 12, borderColor: C.accent }}>
              <Text style={[T.label, { color: C.accent }]}>Tonight’s winner</Text>
              <Text style={[T.h2, { marginTop: 4 }]}>{poll.options.find((o) => o.key === tally.winner)?.title}</Text>
            </Card>
          ) : tally.allVoted ? (
            <Text style={[T.small, { color: C.accent, marginTop: 8 }]}>It’s a tie. Someone can change their vote to break it.</Text>
          ) : null}

          {poll.options.map((o) => {
            const n = tally.counts.get(o.key) ?? 0;
            const voters = Object.entries(poll.votes)
              .filter(([, k]) => k === o.key)
              .map(([uid]) => data.names[uid] ?? 'Someone');
            const mine = myVote === o.key;
            return (
              <Card key={o.key} style={{ marginTop: 12, flexDirection: 'row', borderColor: mine ? C.accent : C.border }}>
                <Pressable onPress={() => openTitle(o.mediaType, o.id)}>
                  <Poster path={o.posterPath} width={64} />
                </Pressable>
                <View style={{ flex: 1, marginLeft: 12 }}>
                  <Text style={T.h3} numberOfLines={2}>
                    {o.title}
                    {o.year ? <Text style={T.small}>  {o.year}</Text> : null}
                  </Text>
                  <Text style={[T.small, { marginTop: 4 }]}>
                    {n} vote{n === 1 ? '' : 's'}
                    {voters.length ? ` · ${voters.join(', ')}` : ''}
                  </Text>
                  <Pressable
                    onPress={() => run(o.key, () => voteInPoll(o.key))}
                    disabled={!!busy}
                    accessibilityRole="button"
                    style={{ flexDirection: 'row', alignItems: 'center', marginTop: 10 }}
                  >
                    <Ionicons name={mine ? 'checkmark-circle' : 'ellipse-outline'} size={22} color={mine ? C.accent : C.textDim} />
                    <Text style={{ color: mine ? C.accent : C.text, fontWeight: '700', marginLeft: 6 }}>{mine ? 'Your vote' : 'Vote for this'}</Text>
                  </Pressable>
                </View>
              </Card>
            );
          })}

          {poll.options.length < POLL_MAX ? (
            <Button label="Suggest more picks" kind="secondary" icon="sparkles-outline" onPress={suggest} loading={busy === 'suggest'} style={{ marginTop: 16 }} />
          ) : null}
          <Button
            label="End poll and start over"
            kind="secondary"
            icon="refresh"
            style={{ marginTop: 10 }}
            onPress={() =>
              Alert.alert('End this poll?', 'Everyone’s votes are cleared.', [
                { text: 'Cancel', style: 'cancel' },
                { text: 'End poll', style: 'destructive', onPress: () => run('end', endPoll) },
              ])
            }
          />
        </>
      ) : null}
    </ScrollView>
  );
}

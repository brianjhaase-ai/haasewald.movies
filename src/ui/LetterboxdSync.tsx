import React, { useEffect, useState } from 'react';
import { View } from 'react-native';
import { Text } from './Text';
import { Button, Card, Input } from './components';
import { C, T } from './theme';
import { getSettings, type LetterboxdLink } from '@/lib/db/repo';
import { onChange } from '@/lib/events';
import { normalizeUsername } from '@/lib/letterboxd';
import { linkLetterboxd, syncLetterboxd, targetFor, unlinkLetterboxd } from '@/lib/letterboxdIo';

/** Link a Letterboxd username (for you or someone added on this phone) and keep their ratings in step. */
export function LetterboxdSync({ personId, personName }: { personId: number | null; personName?: string }) {
  const target = targetFor(personId);
  const [link, setLink] = useState<LetterboxdLink | null>(null);
  const [typed, setTyped] = useState('');
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);

  useEffect(() => {
    let live = true;
    const load = () => getSettings().then((s) => live && setLink(s.letterboxd?.[target] ?? null)).catch(() => {});
    load();
    const off = onChange((topic) => {
      if (topic === 'household' || topic === 'settings') load();
    });
    return () => {
      live = false;
      off();
    };
  }, [target]);

  const run = async () => {
    setBusy(true);
    setMsg(null);
    try {
      setMsg(await syncLetterboxd(target));
    } catch (e) {
      setMsg((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const connect = async () => {
    const user = normalizeUsername(typed);
    if (!user) {
      setMsg('That doesn’t look like a Letterboxd username (letters, numbers and _ only).');
      return;
    }
    await linkLetterboxd(target, user);
    setTyped('');
    await run();
  };

  const who = personId == null ? 'your' : `${personName ?? 'their'}’s`;
  const when = link?.last ? new Date(link.last).toLocaleString([], { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }) : null;

  return (
    <Card>
      {link ? (
        <>
          <Text style={T.h3}>Linked to letterboxd.com/{link.user}</Text>
          <Text style={[T.small, { marginTop: 4 }]}>
            New ratings come in by themselves when the app opens (checked every few hours). {when ? `Last checked ${when}.` : ''}
          </Text>
          {link.error ? (
            <Text style={[T.small, { color: C.danger, marginTop: 6 }]}>{link.error}</Text>
          ) : link.summary ? (
            <Text style={[T.small, { color: C.ok, marginTop: 6 }]}>{link.summary}</Text>
          ) : null}
          <View style={{ flexDirection: 'row', gap: 8, marginTop: 12 }}>
            <Button label={busy ? 'Syncing…' : 'Sync now'} icon="sync-outline" onPress={run} disabled={busy} style={{ flex: 1 }} />
            <Button label="Unlink" kind="secondary" onPress={() => unlinkLetterboxd(target)} disabled={busy} style={{ flex: 1 }} />
          </View>
        </>
      ) : (
        <>
          <Text style={T.body}>
            Type {who} Letterboxd username once. From then on, each new rating logged on Letterboxd comes into the app by itself. No password needed; the profile must be public.
          </Text>
          <Input value={typed} onChangeText={setTyped} placeholder="Letterboxd username" autoCapitalize="none" autoCorrect={false} style={{ marginTop: 10 }} onSubmitEditing={connect} />
          <Button label={busy ? 'Connecting…' : 'Link and sync'} icon="link-outline" onPress={connect} disabled={busy || !typed.trim()} style={{ marginTop: 10 }} />
        </>
      )}
      {msg && msg !== link?.summary && msg !== link?.error ? <Text style={[T.small, { marginTop: 8 }]}>{msg}</Text> : null}
      <Text style={[T.small, { marginTop: 10 }]}>
        The feed only holds recent entries (about the last 50). For the full history, also import ratings.csv once (below). Ratings changed in this app are never overwritten.
      </Text>
    </Card>
  );
}

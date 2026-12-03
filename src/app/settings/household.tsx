import { Ionicons } from '@expo/vector-icons';
import * as Clipboard from 'expo-clipboard';
import { useLocalSearchParams } from 'expo-router';
import React, { useEffect, useState } from 'react';
import { ActivityIndicator, Alert, Pressable, ScrollView, Share, View } from 'react-native';
import { Text } from '@/ui/Text';
import { addPerson, getPeople, getPersonRatings, getSettings, removePerson, renamePerson } from '@/lib/db/repo';
import { codeFromClipboard, formatCode, parseCode } from '@/lib/household/model';
import { createHousehold, joinHousehold, leaveHousehold, renameMe, switchHousehold, syncAvailable, syncHousehold } from '@/lib/household/syncIo';
import { inviteMessage } from '@/lib/invite';
import { Button, Card, Input, SectionTitle } from '@/ui/components';
import { useAsync } from '@/ui/hooks';
import { C, S, T } from '@/ui/theme';

export default function Household() {
  const params = useLocalSearchParams<{ code?: string }>();
  const q = useAsync(
    async () => ({ people: await getPeople(), ratings: await getPersonRatings(), hh: (await getSettings()).household }),
    [],
    ['profile', 'user', 'restore', 'settings', 'household'],
  );
  const [name, setName] = useState('');
  const [editing, setEditing] = useState<number | null>(null);
  const [editName, setEditName] = useState('');
  const hh = q.data?.hh ?? null;
  // Inviting before there's a household: start one first, so the invite carries the join code.
  const [startThenInvite, setStartThenInvite] = useState<string | null>(null);

  const share = async (to: string | undefined, myName: string | undefined, code: string | undefined) => {
    try {
      await Share.share({ message: inviteMessage(myName, to, code), title: 'Join me on Family Feature' });
    } catch {
      // Share sheet closed or unavailable; nothing to do.
    }
  };
  const invite = (to?: string) => {
    if (hh || !syncAvailable()) return share(to, hh?.myName, hh?.code);
    setStartThenInvite(to ?? '');
  };

  const add = async () => {
    const n = name.trim();
    if (!n) return;
    await addPerson(n);
    setName('');
    Alert.alert(`Invite ${n}?`, `Send ${n} a link to install Family Feature on their own phone${hh ? ' and join your household' : ''}.`, [
      { text: 'Not now', style: 'cancel' },
      { text: 'Send invite', onPress: () => invite(n) },
    ]);
  };

  const local = q.data?.people.filter((p) => !p.remoteUid) ?? [];
  const synced = q.data?.people.filter((p) => p.remoteUid) ?? [];
  const count = (id: number) => q.data?.ratings.filter((r) => r.personId === id && (r.rating != null || r.thumb !== 0)).length ?? 0;
  const seenCount = (id: number) => q.data?.ratings.filter((r) => r.personId === id && r.watched).length ?? 0;

  return (
    <ScrollView style={{ flex: 1, backgroundColor: C.bg }} contentContainerStyle={{ padding: S.pad, paddingBottom: 60 }} keyboardShouldPersistTaps="handled">
      {syncAvailable() ? (
        q.data ? (
          hh ? (
            <InHousehold hh={hh} onInvite={() => invite()} syncedCount={synced.length} invitedCode={params.code} />
          ) : (
            <NoHousehold
              key={`${params.code ?? ''}|${startThenInvite ?? ''}`}
              initialCode={params.code}
              startForInvite={startThenInvite != null}
              onStarted={(code, myName) => {
                const to = startThenInvite;
                setStartThenInvite(null);
                if (to != null) void share(to || undefined, myName, code);
              }}
            />
          )
        ) : null
      ) : (
        <Card>
          <Text style={T.h3}>Share across phones</Text>
          <Text style={[T.small, { marginTop: 6 }]}>Household sync isn’t switched on in this build yet. It arrives with the next app update.</Text>
        </Card>
      )}

      {!hh ? (
        <>
          <Button label="Invite someone to Family Feature" icon="paper-plane-outline" onPress={() => invite()} style={{ marginTop: 16 }} />
          <Text style={[T.small, { marginTop: 8 }]}>Starts your household if needed, then opens your share menu with a link that installs the app and joins them to it.</Text>
        </>
      ) : null}

      {synced.length ? (
        <>
          <SectionTitle>On their own phones</SectionTitle>
          {synced.map((p) => (
            <Card key={p.id} style={{ marginBottom: 10 }}>
              <View style={{ flexDirection: 'row', alignItems: 'center' }}>
                <Ionicons name="phone-portrait-outline" size={24} color={C.accent} />
                <View style={{ flex: 1, marginLeft: 10 }}>
                  <Text style={T.h3}>{p.name}</Text>
                  <Text style={T.small}>
                    {count(p.id)} rating{count(p.id) === 1 ? '' : 's'} · {seenCount(p.id)} seen · synced
                  </Text>
                </View>
              </View>
            </Card>
          ))}
        </>
      ) : null}

      <SectionTitle>{hh ? 'People without the app' : 'People'}</SectionTitle>
      <Text style={[T.small, { marginBottom: 10 }]}>
        Add someone you watch with who doesn’t use their own phone. You rate for them (pick their name when rating), and Home can recommend for them or for both of you.
      </Text>
      {local.length === 0 && <Text style={T.small}>Nobody added yet.</Text>}
      {local.map((p) => (
        <Card key={p.id} style={{ marginBottom: 10 }}>
          {editing === p.id ? (
            <View style={{ flexDirection: 'row', gap: 8 }}>
              <Input value={editName} onChangeText={setEditName} style={{ flex: 1 }} autoFocus />
              <Button
                label="Save"
                onPress={async () => {
                  if (editName.trim()) await renamePerson(p.id, editName);
                  setEditing(null);
                }}
              />
            </View>
          ) : (
            <View style={{ flexDirection: 'row', alignItems: 'center' }}>
              <Ionicons name="person-circle-outline" size={28} color={C.accent} />
              <View style={{ flex: 1, marginLeft: 10 }}>
                <Text style={T.h3}>{p.name}</Text>
                <Text style={T.small}>
                  {count(p.id)} rating{count(p.id) === 1 ? '' : 's'}
                </Text>
              </View>
              <Pressable hitSlop={8} onPress={() => invite(p.name)} style={{ marginRight: 14 }} accessibilityRole="button" accessibilityLabel={`Invite ${p.name}`}>
                <Ionicons name="paper-plane-outline" size={20} color={C.accent} />
              </Pressable>
              <Pressable
                hitSlop={8}
                onPress={() => {
                  setEditing(p.id);
                  setEditName(p.name);
                }}
                style={{ marginRight: 14 }}
                accessibilityRole="button"
                accessibilityLabel={`Rename ${p.name}`}
              >
                <Ionicons name="create-outline" size={20} color={C.textDim} />
              </Pressable>
              <Pressable
                hitSlop={8}
                accessibilityRole="button"
                accessibilityLabel={`Remove ${p.name}`}
                onPress={() =>
                  Alert.alert(`Remove ${p.name}?`, `This deletes ${p.name}’s ${count(p.id)} rating${count(p.id) === 1 ? '' : 's'}. Your own ratings are not affected.`, [
                    { text: 'Cancel', style: 'cancel' },
                    { text: 'Remove', style: 'destructive', onPress: () => removePerson(p.id) },
                  ])
                }
              >
                <Ionicons name="trash-outline" size={20} color={C.danger} />
              </Pressable>
            </View>
          )}
        </Card>
      ))}

      <View style={{ flexDirection: 'row', gap: 8, marginTop: 6 }}>
        <Input value={name} onChangeText={setName} placeholder="Name" style={{ flex: 1 }} onSubmitEditing={add} returnKeyType="done" />
        <Button label="Add" icon="person-add-outline" onPress={add} disabled={!name.trim()} />
      </View>
      <Text style={[T.small, { marginTop: 14 }]}>
        “Both of us” on Home uses the first person listed: it favors what you both like, avoids anything either of you dislikes, and leaves out what either of you has seen. A title page shows the family rating, the average of everyone’s ratings, once two or more of you have rated it.
      </Text>
    </ScrollView>
  );
}

function NoHousehold({ initialCode, startForInvite, onStarted }: { initialCode?: string; startForInvite?: boolean; onStarted?: (code: string, myName: string) => void }) {
  const [myName, setMyName] = useState('');
  const [mode, setMode] = useState<'start' | 'join' | null>(initialCode ? 'join' : startForInvite ? 'start' : null);
  const [code, setCode] = useState(initialCode ?? '');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Opened after installing from an invite: the join page left the code on the clipboard.
  useEffect(() => {
    if (initialCode || startForInvite) return;
    Clipboard.getStringAsync()
      .then((text) => {
        const c = codeFromClipboard(text);
        if (c) {
          setCode(formatCode(c));
          setMode('join');
        }
      })
      .catch(() => {});
  }, [initialCode, startForInvite]);

  const go = async () => {
    setError(null);
    if (!myName.trim()) return setError('Enter your name so the others know who rated what.');
    setBusy(true);
    try {
      if (mode === 'start') {
        const newCode = await createHousehold(myName);
        onStarted?.(newCode, myName.trim());
      } else {
        const c = parseCode(code);
        if (!c) throw new Error('That code doesn’t look right. It has 20 letters and numbers, like ABCD-EFGH-JKMN-PQRS-TUVW.');
        const { restored } = await joinHousehold(c, myName);
        Alert.alert('You’re in', `Ratings, seen movies and the watchlist are now shared with your household.${restored ? `\n\nWelcome back: ${restored} of your ratings and seen movies were restored.` : ''}`);
      }
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Card>
      <Text style={T.h3}>{mode === 'join' && code ? 'Join your family’s household' : startForInvite ? 'First, start your household' : 'Share across phones'}</Text>
      <Text style={[T.small, { marginTop: 6 }]}>
        {startForInvite ? 'Enter your name and tap Start. Then the invite opens, with a link that joins them to your household. ' : ''}Everyone in a household sees each other’s ratings and seen marks, a family rating on each title, and one shared watchlist. Each phone keeps its own streaming services, notes and keys.
      </Text>
      {mode == null ? (
        <View style={{ gap: 8, marginTop: 14 }}>
          <Button label="Start a household" icon="home-outline" onPress={() => setMode('start')} />
          <Button label="Join with a code" kind="secondary" icon="enter-outline" onPress={() => setMode('join')} />
        </View>
      ) : (
        <View style={{ marginTop: 14, gap: 8 }}>
          <Input value={myName} onChangeText={setMyName} placeholder="Your name (as the others will see it)" autoCapitalize="words" />
          {mode === 'join' && <Input value={code} onChangeText={setCode} placeholder="Household code" autoCapitalize="characters" autoCorrect={false} />}
          {error ? <Text style={[T.small, { color: C.danger }]}>{error}</Text> : null}
          <View style={{ flexDirection: 'row', gap: 8 }}>
            <Button label="Cancel" kind="secondary" onPress={() => setMode(null)} style={{ flex: 1 }} />
            <Button label={busy ? 'Working…' : mode === 'start' ? 'Start' : 'Join'} onPress={go} disabled={busy} style={{ flex: 1 }} />
          </View>
          {mode === 'start' ? <Text style={T.small}>Your current watchlist becomes the shared one.</Text> : null}
        </View>
      )}
    </Card>
  );
}

function InHousehold({ hh, onInvite, syncedCount, invitedCode }: { hh: NonNullable<Awaited<ReturnType<typeof getSettings>>['household']>; onInvite: () => void; syncedCount: number; invitedCode?: string }) {
  const other = invitedCode ? parseCode(invitedCode) : null;
  const switchTo = other && other !== hh.code ? other : null;
  const [busy, setBusy] = useState(false);
  const [renaming, setRenaming] = useState(false);
  const [newName, setNewName] = useState(hh.myName);

  const sync = async () => {
    setBusy(true);
    try {
      await syncHousehold();
    } catch {
      // The error is saved in settings and shown below.
    } finally {
      setBusy(false);
    }
  };

  const when = hh.lastSync ? new Date(hh.lastSync).toLocaleString([], { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }) : 'not yet';

  return (
    <Card>
      <View style={{ flexDirection: 'row', alignItems: 'center' }}>
        <Ionicons name="home" size={20} color={C.accent} />
        <Text style={[T.h3, { marginLeft: 8, flex: 1 }]}>Your household</Text>
        {busy ? <ActivityIndicator color={C.accent} /> : null}
      </View>
      {switchTo ? (
        <View style={{ marginTop: 10, padding: 12, borderRadius: 12, backgroundColor: `${C.accent}18` }}>
          <Text style={T.h3}>You were invited to a different household</Text>
          <Text style={[T.small, { marginTop: 4 }]}>Switch to it? You’ll leave this one. Your own ratings, seen marks and watchlist stay on this phone.</Text>
          <Button
            label={busy ? 'Switching…' : 'Join the household I was invited to'}
            disabled={busy}
            style={{ marginTop: 10 }}
            onPress={async () => {
              setBusy(true);
              try {
                await switchHousehold(switchTo, hh.myName);
                Alert.alert('You’re in', 'You’ve joined the household you were invited to.');
              } catch (e) {
                Alert.alert('Couldn’t switch', (e as Error).message);
              } finally {
                setBusy(false);
              }
            }}
          />
        </View>
      ) : null}
      <Text style={[T.small, { marginTop: 6 }]}>
        {syncedCount ? `You and ${syncedCount} other${syncedCount === 1 ? '' : 's'} share ratings, seen movies and one watchlist.` : 'Nobody else has joined yet. Send them an invite.'}
      </Text>

      <Text style={[T.label, { marginTop: 14 }]}>Household code</Text>
      <Pressable
        onPress={() => Clipboard.setStringAsync(formatCode(hh.code)).then(() => Alert.alert('Code copied'))}
        accessibilityRole="button"
        accessibilityLabel="Copy household code"
        style={{ flexDirection: 'row', alignItems: 'center', marginTop: 4 }}
      >
        <Text style={{ color: C.text, fontSize: 17, fontWeight: '700', letterSpacing: 1 }}>{formatCode(hh.code)}</Text>
        <Ionicons name="copy-outline" size={18} color={C.accent} style={{ marginLeft: 8 }} />
      </Pressable>
      <Text style={[T.small, { marginTop: 4 }]}>Anyone with this code can join, so share it only with family.</Text>

      <Button label="Invite someone to the household" icon="paper-plane-outline" onPress={onInvite} style={{ marginTop: 14 }} />

      <View style={{ flexDirection: 'row', alignItems: 'center', marginTop: 14 }}>
        <Text style={[T.small, { flex: 1 }]}>
          You appear as <Text style={{ color: C.text, fontWeight: '700' }}>{hh.myName}</Text> · last synced {when}
        </Text>
        <Pressable onPress={sync} hitSlop={10} accessibilityRole="button" disabled={busy}>
          <Text style={{ color: C.accent, fontWeight: '700' }}>Sync now</Text>
        </Pressable>
      </View>
      {hh.lastError ? <Text style={[T.small, { color: C.danger, marginTop: 6 }]}>{hh.lastError}</Text> : null}

      {renaming ? (
        <View style={{ flexDirection: 'row', gap: 8, marginTop: 12 }}>
          <Input value={newName} onChangeText={setNewName} style={{ flex: 1 }} autoFocus />
          <Button
            label="Save"
            onPress={async () => {
              setRenaming(false);
              if (newName.trim()) await renameMe(newName).catch(() => {});
            }}
          />
        </View>
      ) : null}

      <View style={{ flexDirection: 'row', gap: 20, marginTop: 14 }}>
        <Pressable onPress={() => setRenaming(true)} hitSlop={8} accessibilityRole="button">
          <Text style={{ color: C.textDim, fontWeight: '600' }}>Change my name</Text>
        </Pressable>
        <Pressable
          hitSlop={8}
          accessibilityRole="button"
          onPress={() =>
            Alert.alert('Leave the household?', 'The others stop seeing your ratings, and you stop seeing theirs. Your own ratings, seen marks and watchlist stay on this phone.', [
              { text: 'Cancel', style: 'cancel' },
              { text: 'Leave', style: 'destructive', onPress: () => leaveHousehold().catch(() => {}) },
            ])
          }
        >
          <Text style={{ color: C.danger, fontWeight: '600' }}>Leave household</Text>
        </Pressable>
      </View>
    </Card>
  );
}

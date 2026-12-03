import { router, useLocalSearchParams } from 'expo-router';
import * as Clipboard from 'expo-clipboard';
import React, { useEffect, useState } from 'react';
import { Alert, ScrollView, View } from 'react-native';
import { Text } from '@/ui/Text';
import { getSettings, getSubscriptions, updateSettings } from '@/lib/db/repo';
import { getSecret } from '@/lib/secrets';
import { codeFromClipboard, formatCode, parseCode } from '@/lib/household/model';
import { joinHousehold, syncAvailable } from '@/lib/household/syncIo';
import { Button, Card, Input } from '@/ui/components';
import { useAsync } from '@/ui/hooks';
import { KeyRow, KeysExplainer } from '@/ui/KeysEditor';
import { ServicesEditor } from '@/ui/ServicesEditor';
import { C, S, T } from '@/ui/theme';

export default function Setup() {
  const params = useLocalSearchParams<{ code?: string }>();
  const [step, setStep] = useState<1 | 2 | null>(null);
  const state = useAsync(
    async () => ({ tmdb: !!(await getSecret('tmdb')), subs: (await getSubscriptions()).length, inHousehold: !!(await getSettings()).household }),
    [],
    ['keys', 'subscriptions', 'settings', 'household'],
  );
  // Offer to join on either step: with the family's shared keys a new phone skips step 1 entirely.
  const joinCard = syncAvailable() && state.data && !state.data.inHousehold ? <JoinFirst onJoined={() => setStep(2)} initialCode={params.code} /> : null;
  // Keys already there (e.g. shared by the family): go straight to choosing services.
  const shown = step ?? (state.data ? (state.data.tmdb ? 2 : 1) : null);

  const finish = async () => {
    await updateSettings({ onboarded: true });
    if (router.canGoBack()) router.back();
    else router.replace('/');
  };

  return (
    <ScrollView style={{ flex: 1, backgroundColor: C.bg }} contentContainerStyle={{ padding: S.pad, paddingBottom: 60 }} keyboardShouldPersistTaps="handled">
      <Text style={[T.brand, { fontSize: 26 }]}>
        Family <Text style={[T.brand, { fontSize: 26, color: C.text }]}>Feature</Text>
      </Text>
      {shown == null ? null : shown === 1 ? (
        <>
          {joinCard}
          <Text style={[T.h1, { marginTop: 16 }]}>Step 1 of 2 · Connect data sources</Text>
          <Text style={[T.body, { marginVertical: 10 }]}>
            Only the TMDB key is required (free). It provides all movie/TV data and streaming availability (from JustWatch). The Streaming Availability key (free) double-checks where titles are streaming and adds direct links. OMDb (free) adds IMDb ratings. Optional keys can be added later in Settings.
          </Text>
          <KeysExplainer />
          <KeyRow name="tmdb" />
          <KeyRow name="rapidapi" />
          <KeyRow name="omdb" />
          <Button label="Next: choose your services" icon="arrow-forward" disabled={!state.data?.tmdb} onPress={() => setStep(2)} />
          {!state.data?.tmdb && <Text style={[T.small, { marginTop: 8, textAlign: 'center' }]}>Add a working TMDB key to continue.</Text>}
        </>
      ) : (
        <>
          {joinCard}
          <Text style={[T.h1, { marginTop: 16 }]}>Step 2 of 2 · Your streaming services</Text>
          <Text style={[T.body, { marginVertical: 10 }]}>Your usual services are already selected. Check the list, tap any to remove, and add others below. You can change this any time.</Text>
          <ServicesEditor compact preselect />
          <View style={{ height: 16 }} />
          <Button label={state.data?.subs ? 'Done' : 'Skip for now'} icon="checkmark" onPress={finish} />
        </>
      )}
    </ScrollView>
  );
}

/** Family members: join the household first and the app takes its data keys from there. */
function JoinFirst({ onJoined, initialCode }: { onJoined: () => void; initialCode?: string }) {
  const [open, setOpen] = useState(!!initialCode);
  const [name, setName] = useState('');
  const [code, setCode] = useState(initialCode ?? '');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Installed from an invite: the join page put the code on the clipboard.
  useEffect(() => {
    if (initialCode) return;
    Clipboard.getStringAsync()
      .then((text) => {
        const c = codeFromClipboard(text);
        if (c) {
          setCode(formatCode(c));
          setOpen(true);
        }
      })
      .catch(() => {});
  }, [initialCode]);

  const join = async () => {
    setError(null);
    const c = parseCode(code);
    if (!name.trim()) return setError('Enter your name.');
    if (!c) return setError('That code doesn’t look right. It has 20 letters and numbers.');
    setBusy(true);
    try {
      const { restored } = await joinHousehold(c, name);
      if (restored) Alert.alert('Welcome back', `${restored} of your ratings and seen movies were restored from your household.`);
      if (await getSecret('tmdb')) onJoined();
      else setError('You joined, but nobody in the household has a TMDB key yet. Add one below.');
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Card style={{ marginTop: 16 }}>
      <Text style={T.h3}>{code ? 'Join your family’s household' : 'Invited by family?'}</Text>
      <Text style={[T.small, { marginTop: 4 }]}>{code ? 'Your invite code is filled in. Add your name and tap Join.' : 'Join their household to share ratings, seen movies and the watchlist.'}</Text>
      {open ? (
        <View style={{ gap: 8, marginTop: 10 }}>
          <Input value={name} onChangeText={setName} placeholder="Your name" autoCapitalize="words" autoFocus={!!code} />
          <Input value={code} onChangeText={setCode} placeholder="Household code" autoCapitalize="characters" autoCorrect={false} />
          {error ? <Text style={[T.small, { color: C.danger }]}>{error}</Text> : null}
          <Button label={busy ? 'Joining…' : 'Join'} onPress={join} disabled={busy} />
        </View>
      ) : (
        <Button label="Join with a code" kind="secondary" icon="enter-outline" onPress={() => setOpen(true)} style={{ marginTop: 10 }} />
      )}
    </Card>
  );
}

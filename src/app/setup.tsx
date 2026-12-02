import { router } from 'expo-router';
import React, { useState } from 'react';
import { ScrollView, Text, View } from 'react-native';
import { getSubscriptions, updateSettings } from '@/lib/db/repo';
import { getSecret } from '@/lib/secrets';
import { Button } from '@/ui/components';
import { useAsync } from '@/ui/hooks';
import { KeyRow, KeysExplainer } from '@/ui/KeysEditor';
import { ServicesEditor } from '@/ui/ServicesEditor';
import { C, S, T } from '@/ui/theme';

export default function Setup() {
  const [step, setStep] = useState<1 | 2>(1);
  const state = useAsync(async () => ({ tmdb: !!(await getSecret('tmdb')), subs: (await getSubscriptions()).length }), [], ['keys', 'subscriptions']);

  const finish = async () => {
    await updateSettings({ onboarded: true });
    if (router.canGoBack()) router.back();
    else router.replace('/');
  };

  return (
    <ScrollView style={{ flex: 1, backgroundColor: C.bg }} contentContainerStyle={{ padding: S.pad, paddingBottom: 60 }} keyboardShouldPersistTaps="handled">
      <Text style={{ color: C.accent, fontWeight: '900', fontSize: 16, letterSpacing: 3 }}>
        HAASEWALD <Text style={{ color: C.text, fontWeight: '300' }}>MOVIES</Text>
      </Text>
      {step === 1 ? (
        <>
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

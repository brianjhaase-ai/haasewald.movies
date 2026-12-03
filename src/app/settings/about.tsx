import Constants from 'expo-constants';
import React, { useState } from 'react';
import { Linking, Pressable, ScrollView, View } from 'react-native';
import { Image } from 'expo-image';
import { Text } from '@/ui/Text';
import type { UpdateInfo } from '@/lib/updates';
import { checkNow, currentVersion, downloadAndInstall } from '@/lib/updatesIo';
import { Button, Card, SectionTitle } from '@/ui/components';
import { C, S, T } from '@/ui/theme';

function Link({ url, label }: { url: string; label: string }) {
  return (
    <Pressable onPress={() => Linking.openURL(url)}>
      <Text style={[T.small, { color: C.accent, marginTop: 4 }]}>{label} ›</Text>
    </Pressable>
  );
}

function UpdateCard() {
  const [busy, setBusy] = useState<'check' | 'download' | null>(null);
  const [info, setInfo] = useState<UpdateInfo | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const check = async () => {
    setBusy('check');
    setMsg(null);
    try {
      const found = await checkNow();
      setInfo(found);
      if (!found) setMsg('You have the latest version.');
    } catch (e) {
      setMsg(`Couldn’t check: ${(e as Error).message}`);
    } finally {
      setBusy(null);
    }
  };
  const update = async () => {
    if (!info) return;
    setBusy('download');
    setMsg(null);
    try {
      await downloadAndInstall(info);
    } catch (e) {
      setMsg(`Download failed: ${(e as Error).message}`);
    } finally {
      setBusy(null);
    }
  };
  return (
    <Card style={{ marginTop: 14 }}>
      <Text style={T.h3}>Updates</Text>
      <Text style={[T.small, { marginTop: 2 }]}>Installed: {currentVersion()}{info ? ` · Available: ${info.version}` : ''}</Text>
      {info ? (
        <Button label={`Update now to ${info.version}`} icon="download-outline" onPress={update} loading={busy === 'download'} style={{ marginTop: 10 }} />
      ) : (
        <Button label="Check for updates" kind="secondary" icon="refresh" onPress={check} loading={busy === 'check'} style={{ marginTop: 10 }} />
      )}
      {msg ? <Text style={[T.small, { marginTop: 6 }]}>{msg}</Text> : null}
    </Card>
  );
}

export default function About() {
  return (
    <ScrollView style={{ flex: 1, backgroundColor: C.bg }} contentContainerStyle={{ padding: S.pad, paddingBottom: 60 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center' }}>
        <Image source={require('../../../assets/images/family-feature-logo.png')} style={{ width: 64, height: 64, marginRight: 14 }} contentFit="contain" />
        <Text style={[T.h2, { flex: 1 }]}>Family Feature {Constants.expoConfig?.version ?? ''}</Text>
      </View>
      <Text style={[T.body, { marginTop: 8 }]}>A personal, non-commercial app. No account and no tracking. Your data stays on your phone, except what you choose to share with your household.</Text>
      <UpdateCard />

      <SectionTitle>Data sources</SectionTitle>
      <Card>
        <Text style={T.h3}>TMDB</Text>
        <Text style={T.body}>This product uses the TMDB API but is not endorsed or certified by TMDB. Movie & TV metadata, images, TMDB ratings.</Text>
        <Link url="https://www.themoviedb.org" label="themoviedb.org" />
      </Card>
      <Card style={{ marginTop: 10 }}>
        <Text style={T.h3}>JustWatch</Text>
        <Text style={T.body}>Streaming availability data is provided by JustWatch (via TMDB). It’s typically updated daily and may lag provider catalogs.</Text>
        <Link url="https://www.justwatch.com" label="justwatch.com" />
      </Card>
      <Card style={{ marginTop: 10 }}>
        <Text style={T.h3}>OMDb (optional)</Text>
        <Text style={T.body}>IMDb ratings and vote counts via the OMDb API. IMDb and TMDB ratings are always labeled separately.</Text>
      </Card>
      <Card style={{ marginTop: 10 }}>
        <Text style={T.h3}>Streaming Availability API (optional)</Text>
        <Text style={T.body}>Second availability source and direct app links, by Movie of the Night via RapidAPI.</Text>
      </Card>
      <Card style={{ marginTop: 10 }}>
        <Text style={T.h3}>Anthropic Claude (optional)</Text>
        <Text style={T.body}>Interprets assistant requests and explains picks. It can only choose from titles the app fetched; availability and ratings always come from the sources above.</Text>
      </Card>

      <SectionTitle>Known limitations</SectionTitle>
      <Text style={T.body}>
        • No source offers “date added to a service”, so the home row shows new releases on your services instead.{'\n'}
        • Provider links open the provider’s search unless the Streaming Availability key supplies a direct link.{'\n'}
        • Pacing, tone and endings aren’t in any database. They’re learned from your tags and inferred loosely from TMDB keywords.{'\n'}
        • Free OMDb keys allow 1,000 lookups/day; IMDb filters on large searches are limited accordingly.
      </Text>

      <SectionTitle>Privacy</SectionTitle>
      <Text style={T.body}>
        Your data stays in a local database on this phone. API keys are kept in encrypted storage. Requests go directly from your phone to each service. Only the AI assistant sends anything personal (your request and a short taste summary) and only when you’ve added an Anthropic key.
      </Text>
    </ScrollView>
  );
}

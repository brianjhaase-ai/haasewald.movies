import React, { useEffect, useState } from 'react';
import { ScrollView, View } from 'react-native';
import { Text } from '@/ui/Text';
import type { ParsedImport } from '@/lib/importRatings';
import { pickImportFile, runImport, type ImportResult } from '@/lib/importIo';
import { Button, Card, Chip, SectionTitle } from '@/ui/components';
import { getPeople, type Person } from '@/lib/db/repo';
import { IS_WEB } from '@/lib/platform';
import { LetterboxdSync } from '@/ui/LetterboxdSync';
import { C, S, T } from '@/ui/theme';

const KIND_LABEL: Record<ParsedImport['kind'], string> = {
  ratings: 'ratings',
  watched: 'movies you’ve watched',
  watchlist: 'watchlist titles',
  reviews: 'reviews (kept as your notes)',
};

export default function ImportScreen() {
  const [parsed, setParsed] = useState<ParsedImport | null>(null);
  const [progress, setProgress] = useState<{ done: number; total: number } | null>(null);
  const [result, setResult] = useState<ImportResult | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [people, setPeople] = useState<Person[]>([]);
  const [forId, setForId] = useState<number | null>(null); // null = me
  useEffect(() => {
    getPeople().then((p) => setPeople(p.filter((x) => !x.remoteUid))).catch(() => {});
  }, []);
  const forName = people.find((p) => p.id === forId)?.name;

  const choose = async () => {
    setError(null);
    setResult(null);
    try {
      const p = await pickImportFile();
      if (p) setParsed(p);
    } catch (e) {
      setError((e as Error).message);
    }
  };

  const start = async () => {
    if (!parsed) return;
    setBusy(true);
    setError(null);
    setProgress({ done: 0, total: parsed.rows.length });
    try {
      setResult(await runImport(parsed, setProgress, forId ?? undefined));
      setParsed(null);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <ScrollView style={{ flex: 1, backgroundColor: C.bg }} contentContainerStyle={{ padding: S.pad, paddingBottom: 60 }}>
      <Text style={T.body}>
        Bring in ratings you’ve already made elsewhere. Every imported rating counts as seen and teaches the app your taste right away. Anything you’ve already rated here is never overwritten.
      </Text>

      {people.length ? (
        <>
          <SectionTitle>Import for</SectionTitle>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
            <Chip label="Me" selected={forId == null} onPress={() => setForId(null)} />
            {people.map((p) => (
              <Chip key={p.id} label={p.name} selected={forId === p.id} onPress={() => setForId(p.id)} />
            ))}
          </View>
          {forId != null ? <Text style={[T.small, { marginTop: 6 }]}>Only ratings are kept for {forName} (use ratings.csv). Their ratings build their taste profile for “Both of us” and Ask.</Text> : null}
        </>
      ) : null}

      {!IS_WEB ? (
        <>
          <SectionTitle>Keep in sync with Letterboxd</SectionTitle>
          <LetterboxdSync key={forId ?? 'me'} personId={forId} personName={forName} />
        </>
      ) : null}

      <SectionTitle>From IMDb</SectionTitle>
      <Card>
        <Text style={T.body}>
          1. On imdb.com (in a browser), open <Text style={{ color: C.text, fontWeight: '700' }}>Your Ratings</Text>.{'\n'}
          2. Open the <Text style={{ color: C.text, fontWeight: '700' }}>⋯</Text> menu and choose <Text style={{ color: C.text, fontWeight: '700' }}>Export</Text>. IMDb prepares the file under <Text style={{ color: C.text, fontWeight: '700' }}>Your exports</Text>; download it to this phone.{'\n'}
          3. Tap <Text style={{ color: C.text, fontWeight: '700' }}>Choose file</Text> below and pick it. Your IMDb Watchlist export works too.
        </Text>
      </Card>

      <SectionTitle>Full history from Letterboxd (once)</SectionTitle>
      <Card>
        <Text style={T.body}>
          1. On letterboxd.com: <Text style={{ color: C.text, fontWeight: '700' }}>Settings → Data → Export your data</Text>. You get a .zip file.{'\n'}
          2. Open the .zip in your phone’s Files app and extract it.{'\n'}
          3. Tap <Text style={{ color: C.text, fontWeight: '700' }}>Choose file</Text> and pick a file. Import each one you want, one at a time:{'\n'}• <Text style={{ color: C.text, fontWeight: '700' }}>ratings.csv</Text>: star ratings (they teach the app your taste).{'\n'}• <Text style={{ color: C.text, fontWeight: '700' }}>watched.csv</Text>: every film logged as seen, rated or not (kept out of suggestions).{'\n'}• <Text style={{ color: C.text, fontWeight: '700' }}>reviews.csv</Text>: written reviews, saved as private notes on each title.{'\n'}• <Text style={{ color: C.text, fontWeight: '700' }}>watchlist.csv</Text>: your Letterboxd watchlist.
        </Text>
      </Card>

      <Button label="Choose file" icon="document-text-outline" kind="secondary" onPress={choose} disabled={busy} style={{ marginTop: 18 }} />

      {parsed && !busy && (
        <Card style={{ marginTop: 14 }}>
          <Text style={T.h3}>
            Found {parsed.rows.length} {KIND_LABEL[parsed.kind]} from {parsed.source === 'imdb' ? 'IMDb' : 'Letterboxd'}
          </Text>
          <Text style={[T.small, { marginTop: 4 }]}>
            Each title is looked up on TMDB. Large files take a few minutes; keep the app open.
          </Text>
          <Button label={`Import ${parsed.rows.length} titles`} icon="cloud-download-outline" onPress={start} style={{ marginTop: 12 }} />
        </Card>
      )}

      {busy && progress && (
        <Card style={{ marginTop: 14 }}>
          <Text style={T.h3}>
            Importing… {progress.done} / {progress.total}
          </Text>
          <View style={{ height: 8, backgroundColor: C.card, borderRadius: 4, marginTop: 10 }}>
            <View style={{ height: 8, borderRadius: 4, backgroundColor: C.accent, width: `${progress.total ? Math.round((progress.done / progress.total) * 100) : 0}%` }} />
          </View>
        </Card>
      )}

      {result && (
        <Card style={{ marginTop: 14, borderColor: `${C.ok}88` }}>
          <Text style={[T.h3, { color: C.ok }]}>Import finished</Text>
          <Text style={[T.body, { marginTop: 6 }]}>
            Added {result.imported}. Already in the app: {result.alreadyHad}. Couldn’t match: {result.notFound.length}.
          </Text>
          {result.notFound.length ? (
            <Text style={[T.small, { marginTop: 6 }]} numberOfLines={8}>
              Not matched: {result.notFound.slice(0, 25).join(', ')}
              {result.notFound.length > 25 ? ` and ${result.notFound.length - 25} more` : ''}
            </Text>
          ) : null}
        </Card>
      )}

      {error ? <Text style={[T.body, { color: C.danger, marginTop: 14 }]}>{error}</Text> : null}
    </ScrollView>
  );
}

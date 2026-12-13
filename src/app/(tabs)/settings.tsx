import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import React from 'react';
import { Pressable, ScrollView, View, Alert } from 'react-native';
import { Text } from '@/ui/Text';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { AI_MODELS, getSettings, getSubscriptions, updateSettings } from '@/lib/db/repo';
import { clearCache } from '@/lib/db';
import { displayServiceName } from '@/lib/providers';
import { getSecret } from '@/lib/secrets';
import { currentVersion } from '@/lib/updatesIo';
import { Button, Card, Chip, SectionTitle, ToggleRow, type IconName } from '@/ui/components';
import { useAsync } from '@/ui/hooks';
import { phoneAiDetails, phoneAiRetry, phoneAiStatus, type PhoneAiDetails, type PhoneAiStatus } from '@/lib/ai/phone';
import { C, S, T } from '@/ui/theme';

function codeWords(code: number): string {
  return code === 0 ? 'not available (0)' : code === 1 ? 'can be downloaded (1)' : code === 2 ? 'downloading (2)' : code === 3 ? 'ready (3)' : 'no answer (error)';
}

/** What the phone said about its AI, with a Try again button, while it isn't ready. */
function PhoneAiDiagnostics() {
  const [details, setDetails] = React.useState<PhoneAiDetails | null | undefined>(undefined);
  const [busy, setBusy] = React.useState(false);
  const [result, setResult] = React.useState<string | null>(null);
  React.useEffect(() => {
    phoneAiDetails().then(setDetails);
  }, []);
  const retry = async () => {
    setBusy(true);
    setResult(null);
    const r = await phoneAiRetry();
    setResult(r);
    setDetails(await phoneAiDetails());
    setBusy(false);
  };
  if (details === undefined) return null;
  return (
    <View style={{ marginTop: 10 }}>
      <Text style={[T.small, { marginBottom: 2 }]}>What the phone says</Text>
      {details ? (
        <>
          <Text style={T.small} selectable>Answer: {codeWords(details.code)}</Text>
          {details.error ? <Text style={T.small} selectable>Reason: {details.error}</Text> : null}
          <Text style={T.small} selectable>AICore version: {details.aicore}</Text>
          <Text style={T.small} selectable>Phone: {details.device}</Text>
        </>
      ) : (
        <Text style={T.small}>This copy of the app has no connection to the phone’s AI.</Text>
      )}
      {result ? <Text style={[T.small, { marginTop: 6, color: C.text }]} selectable>{result}</Text> : null}
      <Button label="Try again" icon="refresh-outline" kind="secondary" loading={busy} onPress={retry} style={{ marginTop: 10 }} />
    </View>
  );
}

function phoneAiHelp(s: PhoneAiStatus, hasKey: boolean): string {
  if (hasKey) return 'Your Anthropic key is saved, so Claude can answer (switch below).';
  if (s === 'available') return 'Uses your phone’s built-in AI: free, private, works offline.';
  if (s === 'downloadable' || s === 'downloading') return 'Your phone’s built-in AI is getting ready (a one-time download by Android).';
  return hasKey ? 'This phone has no built-in AI; using your Anthropic key (paid).' : 'This phone has no built-in AI; the app uses its own request reader.';
}

export default function Settings() {
  const insets = useSafeAreaInsets();
  const q = useAsync(
    async () => {
      const [settings, subs, tmdbKey, omdbKey, aiKey, saKey, phoneAi] = await Promise.all([
        getSettings(),
        getSubscriptions(),
        getSecret('tmdb'),
        getSecret('omdb'),
        getSecret('anthropic'),
        getSecret('rapidapi'),
        phoneAiStatus(),
      ]);
      return { settings, subs, phoneAi, keys: { tmdb: !!tmdbKey, omdb: !!omdbKey, ai: !!aiKey, sa: !!saKey } };
    },
    [],
    ['settings', 'subscriptions', 'keys', 'restore'],
  );
  const d = q.data;

  return (
    <ScrollView style={{ flex: 1, backgroundColor: C.bg }} contentContainerStyle={{ paddingTop: insets.top + 8, paddingHorizontal: S.pad, paddingBottom: 40 }}>
      <Text style={T.h1}>Profile</Text>

      <SectionTitle>Streaming</SectionTitle>
      <Item icon="tv-outline" title="Streaming Services" sub={d ? (d.subs.length ? Array.from(new Set(d.subs.map((s) => displayServiceName(s.name)))).join(', ') : 'None selected') : ''} onPress={() => router.push('/settings/services')} />

      <SectionTitle>Household & Taste</SectionTitle>
      <Item icon="people-outline" title="Household & Invites" sub="Add someone you watch with, or invite them to install the app" onPress={() => router.push('/settings/household')} />
      <Item icon="stats-chart-outline" title="Family Stats" sub="What everyone watched this month, and where you agree" onPress={() => router.push('/stats')} />
      <Item icon="time-outline" title="Leaving Soon" sub="Watchlist titles about to leave your services" onPress={() => router.push('/leaving')} />
      <Item icon="person-circle-outline" title="Taste Profile" sub="See and correct what the app has learned" onPress={() => router.push('/settings/profile')} />
      <Item icon="eye-outline" title="Mark What You’ve Seen" sub="Quickly mark and rate movies you’ve watched" onPress={() => router.push('/quickrate')} />
      <Item icon="cloud-upload-outline" title="Import from IMDb or Letterboxd" sub="Bring in ratings, watched and watchlist" onPress={() => router.push('/settings/import')} />

      <SectionTitle>Recommendations</SectionTitle>
      <Item icon="options-outline" title="Recommendation Weights" sub="How much each factor counts" onPress={() => router.push('/settings/weights')} />
      {d && (
        <Card style={{ marginTop: 6 }}>
          <Text style={T.h3}>Home & search defaults</Text>
          <View style={{ flexDirection: 'row', gap: 8, marginTop: 10 }}>
            {(['movie', 'tv'] as const).map((m) => (
              <Chip key={m} label={m === 'movie' ? 'Movies' : 'TV'} selected={d.settings.defaultMediaType === m} onPress={() => updateSettings({ defaultMediaType: m })} />
            ))}
          </View>
          <Text style={[T.h3, { marginTop: 16 }]}>Languages</Text>
          <View style={{ flexDirection: 'row', gap: 8, marginTop: 10 }}>
            <Chip label="All languages" selected={!d.settings.englishOnly} onPress={() => updateSettings({ englishOnly: false })} />
            <Chip label="English only" selected={d.settings.englishOnly} onPress={() => updateSettings({ englishOnly: true })} />
          </View>
          <Text style={[T.small, { marginTop: 8 }]}>
            {d.settings.englishOnly
              ? 'Suggestions, Quick pick, Ask and Search show only titles made in English. Picking a language in Search filters, or typing a title, still works.'
              : 'Titles in any language can be suggested.'}
          </Text>
        </Card>
      )}

      <SectionTitle>App</SectionTitle>
      <Item icon="key-outline" title="API Keys" sub={d ? `TMDB ${d.keys.tmdb ? '✓' : '✗'} · OMDb ${d.keys.omdb ? '✓' : '–'} · Anthropic ${d.keys.ai ? '✓' : '–'} · Streaming Availability ${d.keys.sa ? '✓' : '–'}` : ''} onPress={() => router.push('/settings/keys')} />
      {d && (
        <Card style={{ marginBottom: 8 }}>
          <Text style={[T.h3, { marginBottom: 4 }]}>AI Assistant</Text>
          <ToggleRow label="Use AI for “Ask” and the taste review" help={phoneAiHelp(d.phoneAi, d.keys.ai)} value={d.settings.aiEnabled} onChange={(v) => updateSettings({ aiEnabled: v })} />
          {d.keys.ai ? (
            <>
              <ToggleRow
                label="Use Claude (your Anthropic key)"
                help={d.settings.aiProvider !== 'phone' ? 'Claude answers Ask, Help me choose and the taste review. Small charge per request to your Anthropic account.' : 'Off: the phone’s free built-in AI answers instead.'}
                value={d.settings.aiProvider !== 'phone'}
                onChange={(v) => updateSettings({ aiProvider: v ? 'claude' : 'phone' })}
              />
              {d.settings.aiProvider !== 'phone' ? (
                <>
                  <ToggleRow
                    label="Claude re-sorts Pick for tonight after 3 skips"
                    help={d.settings.aiAutoSort ? 'On: happens by itself, about 2¢ each time.' : 'Off: Claude is only asked when you tap Help me choose. Search is always free.'}
                    value={d.settings.aiAutoSort}
                    onChange={(v) => updateSettings({ aiAutoSort: v })}
                  />
                  <Text style={[T.small, { marginTop: 10, marginBottom: 6 }]}>Claude model</Text>
                  {AI_MODELS.map((m) => (
                    <Pressable key={m.id} onPress={() => updateSettings({ aiModel: m.id })} style={{ flexDirection: 'row', alignItems: 'center', paddingVertical: 8 }}>
                      <Ionicons name={d.settings.aiModel === m.id ? 'radio-button-on' : 'radio-button-off'} size={20} color={d.settings.aiModel === m.id ? C.accent : C.muted} />
                      <View style={{ marginLeft: 10, flex: 1 }}>
                        <Text style={{ color: C.text, fontWeight: '600' }}>{m.label}</Text>
                        <Text style={T.small}>{m.note}</Text>
                      </View>
                    </Pressable>
                  ))}
                  <Text style={[T.small, { marginTop: 6 }]}>
                    Sent to Anthropic per request: your message, a short summary of your taste (top likes and dislikes, up to 10 rated titles, what you never want shown) and the candidate titles’ public details. Never your private notes, history or keys. If Claude can’t be reached, the app falls back to the phone’s AI or its own request reader.
                  </Text>
                </>
              ) : null}
            </>
          ) : null}
          {d.phoneAi !== 'available' && (!d.keys.ai || d.settings.aiProvider === 'phone') ? <PhoneAiDiagnostics /> : null}
        </Card>
      )}

      <Item icon="cloud-download-outline" title="Backup & Restore" sub="Export or import your ratings, lists and settings" onPress={() => router.push('/settings/backup')} />
      <Item
        icon="refresh-outline"
        title="Clear cached data"
        sub="Forces fresh metadata and availability (keeps your data)"
        onPress={() =>
          Alert.alert('Clear cache?', 'Your ratings, lists and settings are kept.', [
            { text: 'Cancel', style: 'cancel' },
            { text: 'Clear', onPress: () => clearCache().then(() => Alert.alert('Cache cleared')) },
          ])
        }
      />
      <Item icon="information-circle-outline" title="About & Data Sources" sub="Attribution, limitations, privacy" onPress={() => router.push('/settings/about')} />
      <Text style={[T.small, { textAlign: 'center', marginTop: 12 }]}>Family Feature version {currentVersion()}</Text>
    </ScrollView>
  );
}

function Item({ icon, title, sub, onPress }: { icon: IconName; title: string; sub?: string; onPress: () => void }) {
  return (
    <Pressable onPress={onPress} accessibilityRole="button" style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', minHeight: 64, paddingHorizontal: 16, paddingVertical: 12, marginBottom: 8, backgroundColor: pressed ? C.cardHi : C.surface, borderRadius: 16 })}>
      <View style={{ width: 36, height: 36, borderRadius: 10, backgroundColor: `${C.accent}1A`, alignItems: 'center', justifyContent: 'center' }}>
        <Ionicons name={icon} size={20} color={C.accent} />
      </View>
      <View style={{ flex: 1, marginLeft: 12 }}>
        <Text style={{ color: C.text, fontSize: 15, fontWeight: '600' }}>{title}</Text>
        {sub ? <Text style={T.small} numberOfLines={2}>{sub}</Text> : null}
      </View>
      <Ionicons name="chevron-forward" size={18} color={C.muted} />
    </Pressable>
  );
}

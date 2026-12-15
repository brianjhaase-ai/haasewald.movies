import { Ionicons } from '@expo/vector-icons';
import React, { useMemo, useState } from 'react';
import { Pressable, ScrollView, View } from 'react-native';
import { Text } from '@/ui/Text';
import { analyzeProfile, type ProfileAnalysis } from '@/lib/ai/assistant';
import { phoneAiReady, phoneAnalyzeProfile } from '@/lib/ai/phone';
import { setOverride } from '@/lib/db/repo';
import { loadCtx } from '@/lib/engine';
import { ASPECTS, ASPECT_BY_KEY, BLOCKABLE, FEATURE_KIND_LABEL, blockFeature, blockLabel, featureKind, featureLabel } from '@/lib/recommend/features';
import type { FeatureStat } from '@/lib/recommend/profile';
import { IS_WEB } from '@/lib/platform';
import { claudeKey } from '@/lib/ai/which';
import { Button, Card, Chip, Empty, Loading, SectionTitle } from '@/ui/components';
import { useAsync } from '@/ui/hooks';
import { C, S, T } from '@/ui/theme';

const GROUPS: { kinds: string[]; title: string }[] = [
  { kinds: ['aspect'], title: 'Traits (pacing, tone, story)' },
  { kinds: ['genre'], title: 'Genres' },
  { kinds: ['kw'], title: 'Themes' },
  { kinds: ['director', 'writer', 'creator', 'cast'], title: 'People' },
  { kinds: ['rated', 'decade', 'runtime', 'lang', 'country', 'type'], title: 'Rating, era, length, language' },
];

const clamp = (x: number) => Math.max(-1.5, Math.min(1.5, x));

export default function ProfileScreen() {
  const q = useAsync(loadCtx, [], ['user', 'profile', 'restore']);
  const [showAll, setShowAll] = useState<Record<string, boolean>>({});
  const [ai, setAi] = useState<ProfileAnalysis | null>(null);
  const [aiBusy, setAiBusy] = useState(false);
  const [aiErr, setAiErr] = useState<string | null>(null);

  const grouped = useMemo(() => {
    if (!q.data) return [];
    const feats = Object.values(q.data.profile.features).filter((f) => Math.abs(f.effective) > 0.02 || f.override);
    return GROUPS.map((g) => ({
      ...g,
      items: feats.filter((f) => g.kinds.includes(featureKind(f.feature))).sort((a, b) => Math.abs(b.effective) - Math.abs(a.effective)),
    }));
  }, [q.data]);

  if (!q.data) return <View style={{ flex: 1, backgroundColor: C.bg }}><Loading /></View>;
  const p = q.data.profile;

  const runAi = async () => {
    setAiBusy(true);
    setAiErr(null);
    try {
      const notes = [...q.data!.users.values()].filter((u) => u.feedback).map((u) => `${u.title}: ${u.feedback}`);
      // Your Anthropic key (Claude) when one is saved; the phone's own AI (free) otherwise.
      const key = await claudeKey(q.data!.settings);
      if (key) {
        setAi(await analyzeProfile(key, q.data!.settings.aiModel, p, notes));
        return;
      }
      if (await phoneAiReady()) {
        setAi(await phoneAnalyzeProfile(p, notes));
        return;
      }
      throw new Error('No AI is ready: save an Anthropic key in Settings › API Keys, or wait for the phone’s built-in AI to finish getting ready.');
    } catch (e) {
      setAiErr((e as Error).message);
    } finally {
      setAiBusy(false);
    }
  };

  return (
    <ScrollView style={{ flex: 1, backgroundColor: C.bg }} contentContainerStyle={{ padding: S.pad, paddingBottom: 60 }}>
      <Text style={T.body}>
        Learned from {p.feedbackCount} titles you rated, liked, saved or dismissed. It is rebuilt from your feedback each time, so nothing changes silently. Adjust anything that looks wrong: overrides are kept separately and win over what was learned.
      </Text>
      {p.runtimeRange && (
        <Text style={[T.small, { marginTop: 8 }]}>
          Movies you like usually run {Math.round(p.runtimeRange[0])}–{Math.round(p.runtimeRange[1])} min
          {p.yearRange ? ` and were released ${Math.round(p.yearRange[0])}–${Math.round(p.yearRange[1])}` : ''}.
        </Text>
      )}

      {IS_WEB ? null : (
      <Card style={{ marginTop: 14 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center' }}>
          <Ionicons name="sparkles" size={18} color={C.accent} />
          <Text style={[T.h3, { marginLeft: 6, flex: 1 }]}>AI profile review (optional)</Text>
        </View>
        <Text style={[T.small, { marginTop: 4 }]}>Sends your feature weights and written feedback to Anthropic for a plain-language summary and suggested corrections. You decide what to apply.</Text>
        {ai ? (
          <View style={{ marginTop: 10 }}>
            <Text style={T.body}>{ai.summary}</Text>
            {ai.suggestions.map((s) => (
              <View key={s.feature} style={{ marginTop: 10, flexDirection: 'row', alignItems: 'center' }}>
                <View style={{ flex: 1 }}>
                  <Text style={{ color: C.text, fontWeight: '600' }}>
                    {s.direction === 'boost' ? '↑' : s.direction === 'reduce' ? '↓' : '⊘'} {featureLabel(s.feature)}
                  </Text>
                  <Text style={T.small}>{s.reason}</Text>
                </View>
                <Chip
                  label="Apply"
                  onPress={() => {
                    const cur = p.features[s.feature]?.effective ?? 0;
                    if (s.direction === 'mute') setOverride({ feature: s.feature, muted: true });
                    else setOverride({ feature: s.feature, weight: clamp(cur + (s.direction === 'boost' ? 0.3 : -0.3)) });
                  }}
                />
              </View>
            ))}
          </View>
        ) : null}
        {aiErr ? <Text style={[T.small, { color: C.danger, marginTop: 6 }]}>{aiErr}</Text> : null}
        <Button label={ai ? 'Run again' : 'Review my profile'} kind="secondary" icon="sparkles-outline" onPress={runAi} loading={aiBusy} style={{ marginTop: 10, alignSelf: 'flex-start' }} />
      </Card>
      )}

      <SectionTitle>Never show me</SectionTitle>
      <Text style={[T.small, { marginBottom: 8 }]}>
        Ticked kinds are left out of Home, Quick pick, Ask and suggestions (you can still find them by typing a title or picking that genre in Search). The app also ticks a kind by itself when you keep turning it down; tap to untick.
      </Text>
      {[
        { title: 'Content ratings', keys: Object.keys(BLOCKABLE).filter((k) => k.startsWith('rated-')) },
        { title: 'Kinds of film', keys: Object.keys(BLOCKABLE).filter((k) => !k.startsWith('rated-')) },
      ].map((row) => (
        <View key={row.title} style={{ marginBottom: 10 }}>
          <Text style={[T.label, { marginBottom: 6 }]}>{row.title}</Text>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
            {row.keys.map((k) => {
              const a = p.avoid.find((x) => x.trait === k);
              const label = blockLabel(k);
              return (
                <Chip
                  key={k}
                  label={a ? `🚫 ${label}${a.why === 'learned' ? ' (learned)' : ''}` : label}
                  selected={!!a}
                  color={C.danger}
                  onPress={() => setOverride({ feature: blockFeature(k), weight: a ? 0 : -0.8 })}
                />
              );
            })}
          </View>
        </View>
      ))}

      <SectionTitle>Tell it directly</SectionTitle>
      <Text style={[T.small, { marginBottom: 8 }]}>Tap a trait to cycle: like → dislike → no preference.</Text>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
        {ASPECTS.filter((a) => a.sentiment === 0).map((a) => {
          const k = `aspect:${a.key}`;
          const ov = p.features[k]?.override;
          const state = ov?.weight != null ? (ov.weight > 0 ? 'like' : 'dislike') : 'none';
          return (
            <Chip
              key={a.key}
              label={`${state === 'like' ? '👍 ' : state === 'dislike' ? '👎 ' : ''}${a.label}`}
              selected={state !== 'none'}
              color={state === 'dislike' ? C.danger : C.ok}
              onPress={() => {
                if (state === 'none') setOverride({ feature: k, weight: 0.7 });
                else if (state === 'like') setOverride({ feature: k, weight: -0.8 });
                else setOverride({ feature: k, remove: true });
              }}
            />
          );
        })}
      </View>

      {p.feedbackCount === 0 && <Empty icon="person-circle-outline" title="No feedback yet" body="Rate titles you've seen and your profile will appear here." />}

      {grouped.map((g) =>
        g.items.length ? (
          <View key={g.title}>
            <SectionTitle>{g.title}</SectionTitle>
            {(showAll[g.title] ? g.items : g.items.slice(0, 8)).map((f) => (
              <FeatureRow key={f.feature} f={f} />
            ))}
            {g.items.length > 8 && (
              <Pressable onPress={() => setShowAll((s) => ({ ...s, [g.title]: !s[g.title] }))}>
                <Text style={{ color: C.accent, fontWeight: '600', marginTop: 4 }}>{showAll[g.title] ? 'Show less' : `Show all ${g.items.length}`}</Text>
              </Pressable>
            )}
          </View>
        ) : null,
      )}
    </ScrollView>
  );
}

function FeatureRow({ f }: { f: FeatureStat }) {
  const [open, setOpen] = useState(false);
  const w = f.effective;
  const pct = Math.min(1, Math.abs(w)) * 50;
  const color = w >= 0 ? C.ok : C.danger;
  const kind = featureKind(f.feature);
  return (
    <View style={{ paddingVertical: 8, borderBottomWidth: 1, borderBottomColor: C.border }}>
      <Pressable onPress={() => setOpen((o) => !o)} style={{ flexDirection: 'row', alignItems: 'center' }}>
        <View style={{ flex: 1 }}>
          <Text style={{ color: f.override?.muted ? C.muted : C.text, fontWeight: '600' }}>
            {featureLabel(f.feature)}
            {f.override?.muted ? ' (muted)' : f.override?.weight != null ? ' (adjusted)' : ''}
          </Text>
          <Text style={T.small}>
            {FEATURE_KIND_LABEL[kind] ?? kind} · {f.support} title{f.support === 1 ? '' : 's'}
          </Text>
        </View>
        <View style={{ width: 110, height: 8, backgroundColor: C.card, borderRadius: 4, flexDirection: 'row' }}>
          <View style={{ width: 55, alignItems: 'flex-end' }}>{w < 0 && <View style={{ width: pct, height: 8, backgroundColor: color, borderRadius: 4 }} />}</View>
          <View style={{ width: 55 }}>{w > 0 && <View style={{ width: pct, height: 8, backgroundColor: color, borderRadius: 4 }} />}</View>
        </View>
        <Text style={[T.small, { width: 42, textAlign: 'right', color }]}>{w > 0 ? '+' : ''}{w.toFixed(2)}</Text>
      </Pressable>
      {open && (
        <View style={{ marginTop: 8 }}>
          {f.positive.length ? <Text style={[T.small, { color: C.ok }]}>Up from: {f.positive.slice(0, 8).join(', ')}</Text> : null}
          {f.negative.length ? <Text style={[T.small, { color: C.danger }]}>Down from: {f.negative.slice(0, 8).join(', ')}</Text> : null}
          <Text style={[T.small, { marginTop: 2 }]}>Learned {f.learned.toFixed(2)}{f.override ? ` · your override ${f.override.muted ? 'muted' : f.override.weight?.toFixed(2)}` : ''}</Text>
          <View style={{ flexDirection: 'row', gap: 6, marginTop: 8, flexWrap: 'wrap' }}>
            <Chip label="More" icon="arrow-up" onPress={() => setOverride({ feature: f.feature, weight: clamp(w + 0.25) })} />
            <Chip label="Less" icon="arrow-down" onPress={() => setOverride({ feature: f.feature, weight: clamp(w - 0.25) })} />
            <Chip label={f.override?.muted ? 'Unmute' : 'Ignore'} icon="eye-off-outline" onPress={() => setOverride(f.override?.muted ? { feature: f.feature, remove: true } : { feature: f.feature, muted: true })} />
            {f.override && <Chip label="Reset" icon="refresh" onPress={() => setOverride({ feature: f.feature, remove: true })} />}
          </View>
        </View>
      )}
    </View>
  );
}

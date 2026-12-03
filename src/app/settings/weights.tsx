import React from 'react';
import { ScrollView, View } from 'react-native';
import { Text } from '@/ui/Text';
import { getSettings, updateSettings } from '@/lib/db/repo';
import { DEFAULT_WEIGHTS, WEIGHT_LABELS, type ScoreWeights } from '@/lib/recommend/score';
import { Button, Loading, Stepper } from '@/ui/components';
import { useAsync } from '@/ui/hooks';
import { C, S, T } from '@/ui/theme';

export default function Weights() {
  const q = useAsync(getSettings, [], ['settings']);
  if (!q.data) return <View style={{ flex: 1, backgroundColor: C.bg }}><Loading /></View>;
  const w = q.data.weights;
  const total = (Object.keys(w) as (keyof ScoreWeights)[]).filter((k) => k !== 'dislike').reduce((s, k) => s + w[k], 0) || 1;
  const set = (k: keyof ScoreWeights, v: number | undefined) => updateSettings({ weights: { ...w, [k]: v ?? 0 } });

  return (
    <ScrollView style={{ flex: 1, backgroundColor: C.bg }} contentContainerStyle={{ padding: S.pad, paddingBottom: 60 }}>
      <Text style={[T.body, { marginBottom: 12 }]}>
        Each recommendation’s 0–100 match score blends these factors. Relative size is what matters; percentages show each factor’s current share.
      </Text>
      {(Object.keys(WEIGHT_LABELS) as (keyof ScoreWeights)[]).map((k) => (
        <View key={k} style={{ flexDirection: 'row', alignItems: 'center', paddingVertical: 10, borderBottomWidth: 1, borderBottomColor: C.border }}>
          <View style={{ flex: 1, paddingRight: 8 }}>
            <Text style={{ color: C.text, fontWeight: '600' }}>
              {WEIGHT_LABELS[k].label}
              <Text style={T.small}>{k === 'dislike' ? '  (penalty)' : `  ${Math.round((w[k] / total) * 100)}%`}</Text>
            </Text>
            <Text style={T.small}>{WEIGHT_LABELS[k].help}</Text>
          </View>
          <Stepper value={w[k]} onChange={(v) => set(k, v)} min={0} max={1} step={0.05} format={(v) => v.toFixed(2)} />
        </View>
      ))}
      <Button label="Reset to defaults" kind="secondary" icon="refresh" style={{ marginTop: 20 }} onPress={() => updateSettings({ weights: DEFAULT_WEIGHTS })} />
    </ScrollView>
  );
}

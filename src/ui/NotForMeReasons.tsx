import React, { useState } from 'react';
import { Pressable, View } from 'react-native';
import { Chip } from '@/ui/components';
import { Text } from '@/ui/Text';
import { NOT_FOR_ME_GROUPS, NOT_FOR_ME_LABEL } from '@/lib/notForMe';
import { C, T } from '@/ui/theme';

export { NOT_FOR_ME_GROUPS, NOT_FOR_ME_LABEL };

/** Pick any number of reasons, then Save; "Just not interested" saves with none. */
export function NotForMeReasons({ initial = [], onDone, onCancel }: { initial?: string[]; onDone: (reasons: string[]) => void; onCancel: () => void }) {
  const [picked, setPicked] = useState<string[]>(initial.filter((k) => NOT_FOR_ME_LABEL[k]));
  const toggle = (k: string) => setPicked((p) => (p.includes(k) ? p.filter((x) => x !== k) : [...p, k]));
  return (
    <View>
      <Text style={[T.h3, { marginBottom: 2 }]}>What puts you off?</Text>
      <Text style={[T.small, { marginBottom: 6 }]}>Pick as many as fit. The app shows you less of these.</Text>
      {NOT_FOR_ME_GROUPS.map((g) => (
        <View key={g.title} style={{ marginTop: 8 }}>
          <Text style={[T.small, { marginBottom: 6 }]}>{g.title}</Text>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
            {g.items.map((i) => (
              <Chip key={i.key} label={i.label} selected={picked.includes(i.key)} color={C.warn} onPress={() => toggle(i.key)} />
            ))}
          </View>
        </View>
      ))}
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 18, marginTop: 14, flexWrap: 'wrap' }}>
        <Pressable onPress={() => onDone(picked)} hitSlop={8} accessibilityRole="button" style={({ pressed }) => ({ backgroundColor: C.warn, borderRadius: 12, paddingVertical: 10, paddingHorizontal: 16, opacity: pressed ? 0.8 : 1 })}>
          <Text style={{ color: '#1A1200', fontWeight: '800' }}>{picked.length ? `Not for me (${picked.length})` : 'Just not interested'}</Text>
        </Pressable>
        <Pressable onPress={onCancel} hitSlop={8} accessibilityRole="button">
          <Text style={T.small}>Cancel</Text>
        </Pressable>
      </View>
    </View>
  );
}

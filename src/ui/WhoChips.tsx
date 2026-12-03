import React from 'react';
import { View, type ViewStyle } from 'react-native';
import type { Person } from '@/lib/db/repo';
import type { ForWhom } from '@/lib/engine';
import { Chip } from './components';
import { Text } from './Text';
import { T } from './theme';

/**
 * "Who's watching?": tap any mix of people. One person gets their own picks; several get picks you'd
 * all like, leaving out anything one of you dislikes or has seen.
 */
export function WhoChips({ people, value, onChange, style }: { people: Person[]; value: ForWhom; onChange: (w: ForWhom) => void; style?: ViewStyle }) {
  if (!people.length) return null;
  const sel = toSet(value, people);
  const toggle = (k: 'me' | number) => {
    const next = { me: sel.me, ids: [...sel.ids] };
    if (k === 'me') next.me = !next.me;
    else next.ids = next.ids.includes(k) ? next.ids.filter((x) => x !== k) : [...next.ids, k];
    onChange(fromSet(next));
  };
  return (
    <View style={[{ flexDirection: 'row', alignItems: 'center', gap: 6, flexWrap: 'wrap' }, style]}>
      <Text style={[T.label, { marginRight: 4 }]}>Who’s watching?</Text>
      <Chip label="Me" selected={sel.me} onPress={() => toggle('me')} />
      {people.map((p) => (
        <Chip key={p.id} label={p.name} selected={sel.ids.includes(p.id)} onPress={() => toggle(p.id)} />
      ))}
    </View>
  );
}

function toSet(w: ForWhom, people: Person[]): { me: boolean; ids: number[] } {
  if (w === 'me') return { me: true, ids: [] };
  if (w === 'both') {
    const p = people.find((x) => x.remoteUid) ?? people[0];
    return { me: true, ids: p ? [p.id] : [] };
  }
  if (typeof w === 'number') return { me: false, ids: [w] };
  return w;
}

function fromSet(s: { me: boolean; ids: number[] }): ForWhom {
  if (!s.ids.length) return 'me'; // nobody selected means just you
  if (!s.me && s.ids.length === 1) return s.ids[0];
  return { me: s.me, ids: s.ids };
}

import { Image } from 'expo-image';
import { router } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import React, { useState } from 'react';
import { Modal, Pressable, ScrollView, View } from 'react-native';
import { imageUrl } from '@/lib/api/tmdb';
import type { Person } from '@/lib/types';
import { Text } from '@/ui/Text';
import { C, S, T } from '@/ui/theme';

const SIZE = 76;

const initials = (name: string) =>
  name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0]!.toUpperCase())
    .join('');

function Face({ p, size }: { p: Person; size: number }) {
  const photo = imageUrl(p.profilePath, 'w185');
  return (
    <View style={{ width: size, height: size, borderRadius: size / 2, overflow: 'hidden', backgroundColor: C.card, borderWidth: 1, borderColor: C.border, alignItems: 'center', justifyContent: 'center' }}>
      {photo ? (
        <Image source={{ uri: photo }} style={{ width: size, height: size }} contentFit="cover" contentPosition="top" transition={150} />
      ) : (
        <Text style={{ color: C.muted, fontSize: size * 0.3, fontWeight: '700' }}>{initials(p.name)}</Text>
      )}
    </View>
  );
}

const openPerson = (p: Person) => router.push({ pathname: '/search', params: { q: p.name } });

/** The Cast heading with a "See all" button that pops out the whole cast, then the row of faces. */
export function CastSection({ cast }: { cast: Person[] }) {
  const [open, setOpen] = useState(false);
  if (!cast.length) return null;
  return (
    <>
      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: S.pad, marginTop: 22, marginBottom: 10 }}>
        <Text style={T.label}>Cast</Text>
        <Pressable onPress={() => setOpen(true)} hitSlop={10} accessibilityRole="button" accessibilityLabel="See the whole cast" style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', opacity: pressed ? 0.6 : 1 })}>
          <Ionicons name="people-outline" size={18} color={C.accent} />
          <Text style={{ color: C.accent, fontWeight: '700', marginLeft: 6 }}>See all</Text>
        </Pressable>
      </View>
      <CastStrip cast={cast} />
      <CastPopup cast={cast} visible={open} onClose={() => setOpen(false)} />
    </>
  );
}

/** The whole cast in a pop-out panel: bigger photos, names and who they play. */
export function CastPopup({ cast, visible, onClose }: { cast: Person[]; visible: boolean; onClose: () => void }) {
  return (
    <Modal transparent animationType="fade" visible={visible} onRequestClose={onClose}>
      <Pressable onPress={onClose} accessibilityLabel="Close" style={{ flex: 1, backgroundColor: 'rgba(0,0,0,0.6)', justifyContent: 'flex-end' }}>
        <Pressable onPress={() => {}} style={{ backgroundColor: C.bg, borderTopLeftRadius: 22, borderTopRightRadius: 22, maxHeight: '82%', borderWidth: 1, borderColor: C.border, paddingBottom: 24 }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', padding: S.pad, paddingBottom: 8 }}>
            <Text style={[T.h2, { flex: 1 }]}>Cast</Text>
            <Pressable onPress={onClose} hitSlop={12} accessibilityRole="button" accessibilityLabel="Close cast">
              <Ionicons name="close" size={26} color={C.text} />
            </Pressable>
          </View>
          <ScrollView contentContainerStyle={{ paddingHorizontal: S.pad, paddingBottom: 8 }}>
            {cast.map((p) => (
              <Pressable
                key={`${p.id}:${p.role ?? ''}`}
                onPress={() => {
                  onClose();
                  openPerson(p);
                }}
                accessibilityRole="button"
                accessibilityLabel={`${p.name}${p.role ? ` as ${p.role}` : ''}. Show their other titles`}
                style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', paddingVertical: 8, borderBottomWidth: 1, borderBottomColor: C.border, opacity: pressed ? 0.6 : 1 })}
              >
                <Face p={p} size={64} />
                <View style={{ flex: 1, marginLeft: 14 }}>
                  <Text style={[T.h3]}>{p.name}</Text>
                  {p.role ? <Text style={[T.small, { marginTop: 2 }]}>as {p.role}</Text> : null}
                </View>
                <Ionicons name="chevron-forward" size={20} color={C.muted} />
              </Pressable>
            ))}
            <Text style={[T.small, { marginTop: 10 }]}>Tap someone to see their other films and shows.</Text>
          </ScrollView>
        </Pressable>
      </Pressable>
    </Modal>
  );
}

/**
 * The main cast with their photos (from TMDB), side by side; swipe for more. Tapping someone
 * searches for their other films and shows.
 */
export function CastStrip({ cast }: { cast: Person[] }) {
  if (!cast.length) return null;
  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ paddingHorizontal: S.pad, gap: 12 }}>
      {cast.slice(0, 15).map((p) => (
        <Pressable
          key={`${p.id}:${p.role ?? ''}`}
          onPress={() => openPerson(p)}
          accessibilityRole="button"
          accessibilityLabel={`${p.name}${p.role ? ` as ${p.role}` : ''}. Show their other titles`}
          style={({ pressed }) => ({ width: SIZE + 12, alignItems: 'center', opacity: pressed ? 0.6 : 1 })}
        >
          <Face p={p} size={SIZE} />
          <Text style={[T.small, { color: C.text, fontWeight: '700', textAlign: 'center', marginTop: 6 }]} numberOfLines={2}>
            {p.name}
          </Text>
          {p.role ? (
            <Text style={[T.small, { textAlign: 'center', fontSize: 12 }]} numberOfLines={2}>
              {p.role}
            </Text>
          ) : null}
        </Pressable>
      ))}
    </ScrollView>
  );
}

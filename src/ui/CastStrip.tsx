import { Image } from 'expo-image';
import { router } from 'expo-router';
import React from 'react';
import { Pressable, ScrollView, View } from 'react-native';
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

/**
 * The main cast with their photos (from TMDB), side by side; swipe for more. Tapping someone
 * searches for their other films and shows.
 */
export function CastStrip({ cast }: { cast: Person[] }) {
  if (!cast.length) return null;
  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ paddingHorizontal: S.pad, gap: 12 }}>
      {cast.slice(0, 15).map((p) => {
        const photo = imageUrl(p.profilePath, 'w185');
        return (
          <Pressable
            key={`${p.id}:${p.role ?? ''}`}
            onPress={() => router.push({ pathname: '/search', params: { q: p.name } })}
            accessibilityRole="button"
            accessibilityLabel={`${p.name}${p.role ? ` as ${p.role}` : ''}. Show their other titles`}
            style={({ pressed }) => ({ width: SIZE + 12, alignItems: 'center', opacity: pressed ? 0.6 : 1 })}
          >
            <View style={{ width: SIZE, height: SIZE, borderRadius: SIZE / 2, overflow: 'hidden', backgroundColor: C.card, borderWidth: 1, borderColor: C.border, alignItems: 'center', justifyContent: 'center' }}>
              {photo ? (
                <Image source={{ uri: photo }} style={{ width: SIZE, height: SIZE }} contentFit="cover" contentPosition="top" transition={150} />
              ) : (
                <Text style={{ color: C.muted, fontSize: 22, fontWeight: '700' }}>{initials(p.name)}</Text>
              )}
            </View>
            <Text style={[T.small, { color: C.text, fontWeight: '700', textAlign: 'center', marginTop: 6 }]} numberOfLines={2}>
              {p.name}
            </Text>
            {p.role ? (
              <Text style={[T.small, { textAlign: 'center', fontSize: 12 }]} numberOfLines={2}>
                {p.role}
              </Text>
            ) : null}
          </Pressable>
        );
      })}
    </ScrollView>
  );
}

import { Ionicons } from '@expo/vector-icons';
import { Image } from 'expo-image';
import { router } from 'expo-router';
import React, { useEffect, useState } from 'react';
import { ActivityIndicator, Modal, Pressable, ScrollView, View, useWindowDimensions } from 'react-native';
import { imageUrl, type PersonCredits } from '@/lib/api/tmdb';
import { getAllUserTitles } from '@/lib/db/repo';
import { isSeen } from '@/lib/seen';
import { tmdb } from '@/lib/services';
import type { Person, TitleSummary } from '@/lib/types';
import { Poster, openTitle } from '@/ui/components';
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
  const photo = imageUrl(p.profilePath, size > 100 ? 'w342' : 'w185');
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

const label = (p: Person) => `${p.name}${p.role ? ` as ${p.role}` : ''}`;

/**
 * The Cast heading with "See all", then the row of faces. Tapping a face (or someone in the pop-out)
 * shows that person's other films and shows with their posters; "See all" pops out the whole cast.
 */
export function CastSection({ cast, current }: { cast: Person[]; current?: string }) {
  const [open, setOpen] = useState(false);
  const [person, setPerson] = useState<Person | null>(null);
  if (!cast.length) return null;
  const show = (p: Person | null) => {
    setPerson(p);
    setOpen(true);
  };
  return (
    <>
      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: S.pad, marginTop: 22, marginBottom: 10 }}>
        <Text style={T.label}>Cast</Text>
        <Pressable onPress={() => show(null)} hitSlop={10} accessibilityRole="button" accessibilityLabel="See the whole cast" style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', opacity: pressed ? 0.6 : 1 })}>
          <Ionicons name="people-outline" size={18} color={C.accent} />
          <Text style={{ color: C.accent, fontWeight: '700', marginLeft: 6 }}>See all</Text>
        </Pressable>
      </View>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ paddingHorizontal: S.pad, gap: 12 }}>
        {cast.slice(0, 15).map((p) => (
          <Pressable
            key={`${p.id}:${p.role ?? ''}`}
            onPress={() => show(p)}
            accessibilityRole="button"
            accessibilityLabel={`${label(p)}. Show their other titles`}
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
      <CastPopup cast={cast} current={current} visible={open} person={person} onPerson={setPerson} onClose={() => setOpen(false)} />
    </>
  );
}

/** The pop-out panel: the whole cast, or one person's other titles. */
export function CastPopup({
  cast,
  current,
  visible,
  person,
  onPerson,
  onClose,
}: {
  cast: Person[];
  current?: string;
  visible: boolean;
  person: Person | null;
  onPerson: (p: Person | null) => void;
  onClose: () => void;
}) {
  // Back from a person goes to the cast list; from the list it closes.
  const back = () => (person ? onPerson(null) : onClose());
  return (
    <Modal transparent animationType="fade" visible={visible} onRequestClose={back}>
      <Pressable onPress={onClose} accessibilityLabel="Close" style={{ flex: 1, backgroundColor: 'rgba(0,0,0,0.6)', justifyContent: 'flex-end' }}>
        <Pressable onPress={() => {}} style={{ backgroundColor: C.bg, borderTopLeftRadius: 22, borderTopRightRadius: 22, height: '86%', borderWidth: 1, borderColor: C.border, paddingBottom: 16 }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', padding: S.pad, paddingBottom: 8 }}>
            {person ? (
              <Pressable onPress={() => onPerson(null)} hitSlop={12} accessibilityRole="button" accessibilityLabel="Back to the whole cast" style={{ flexDirection: 'row', alignItems: 'center', flex: 1 }}>
                <Ionicons name="chevron-back" size={24} color={C.text} />
                <Text style={[T.h3, { marginLeft: 4 }]}>All cast</Text>
              </Pressable>
            ) : (
              <Text style={[T.h2, { flex: 1 }]}>Cast</Text>
            )}
            <Pressable onPress={onClose} hitSlop={12} accessibilityRole="button" accessibilityLabel="Close cast">
              <Ionicons name="close" size={26} color={C.text} />
            </Pressable>
          </View>
          {person ? (
            <PersonTitles p={person} current={current} onClose={onClose} />
          ) : (
            <ScrollView contentContainerStyle={{ paddingHorizontal: S.pad, paddingBottom: 8 }}>
              {cast.map((p) => (
                <Pressable
                  key={`${p.id}:${p.role ?? ''}`}
                  onPress={() => onPerson(p)}
                  accessibilityRole="button"
                  accessibilityLabel={`${label(p)}. Show their other titles`}
                  style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', paddingVertical: 8, borderBottomWidth: 1, borderBottomColor: C.border, opacity: pressed ? 0.6 : 1 })}
                >
                  <Face p={p} size={64} />
                  <View style={{ flex: 1, marginLeft: 14 }}>
                    <Text style={T.h3}>{p.name}</Text>
                    {p.role ? <Text style={[T.small, { marginTop: 2 }]}>as {p.role}</Text> : null}
                  </View>
                  <Ionicons name="chevron-forward" size={20} color={C.muted} />
                </Pressable>
              ))}
              <Text style={[T.small, { marginTop: 10 }]}>Tap someone to see their other films and shows.</Text>
            </ScrollView>
          )}
        </Pressable>
      </Pressable>
    </Modal>
  );
}

/** One person: photo, name, then posters of what they directed and acted in (most popular first). */
function PersonTitles({ p, current, onClose }: { p: Person; current?: string; onClose: () => void }) {
  const { width } = useWindowDimensions();
  const [credits, setCredits] = useState<PersonCredits | null>(null);
  const [failed, setFailed] = useState(false);
  const [seen, setSeen] = useState<Set<string>>(new Set());
  useEffect(() => {
    let live = true;
    // eslint-disable-next-line react-hooks/set-state-in-effect -- loading a new person
    setCredits(null);
    setFailed(false);
    (tmdb.personCredits ? tmdb.personCredits(p.id) : Promise.reject(new Error('no credits')))
      .then((c) => live && setCredits(c))
      .catch(() => live && setFailed(true));
    getAllUserTitles()
      .then((all) => live && setSeen(new Set(all.filter(isSeen).map((u) => `${u.mediaType}:${u.id}`))))
      .catch(() => {});
    return () => {
      live = false;
    };
  }, [p.id]);

  const cols = 3;
  const gap = 10;
  // A little slack for the panel border, so three always fit across.
  const w = Math.floor((Math.min(width, 600) - S.pad * 2 - gap * (cols - 1) - 6) / cols);
  const notThis = (t: TitleSummary) => `${t.mediaType}:${t.id}` !== current;
  const directed = (credits?.directed ?? []).filter(notThis).slice(0, 12);
  const acted = (credits?.acted ?? []).filter(notThis).slice(0, 30);

  const grid = (title: string, items: TitleSummary[]) =>
    items.length ? (
      <View style={{ marginTop: 18 }}>
        <Text style={[T.label, { marginBottom: 10 }]}>{title}</Text>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap }}>
          {items.map((t) => (
            <Pressable
              key={`${t.mediaType}:${t.id}`}
              onPress={() => {
                onClose();
                openTitle(t.mediaType, t.id);
              }}
              accessibilityRole="button"
              accessibilityLabel={`${t.title}${t.year ? `, ${t.year}` : ''}`}
              style={({ pressed }) => ({ width: w, opacity: pressed ? 0.6 : 1 })}
            >
              <View>
                <Poster path={t.posterPath} width={w} />
                {seen.has(`${t.mediaType}:${t.id}`) ? (
                  <View style={{ position: 'absolute', top: 6, left: 6, backgroundColor: 'rgba(0,0,0,0.7)', borderRadius: 10, paddingHorizontal: 6, paddingVertical: 2, flexDirection: 'row', alignItems: 'center' }}>
                    <Ionicons name="checkmark-circle" size={13} color={C.ok} />
                    <Text style={{ color: C.text, fontSize: 11, fontWeight: '700', marginLeft: 3 }}>Seen</Text>
                  </View>
                ) : null}
              </View>
              <Text style={[T.small, { color: C.text, fontWeight: '700', marginTop: 5 }]} numberOfLines={2}>
                {t.title}
              </Text>
              <Text style={[T.small, { fontSize: 12 }]}>
                {[t.year, t.mediaType === 'tv' ? 'TV' : ''].filter(Boolean).join(' · ')}
              </Text>
            </Pressable>
          ))}
        </View>
      </View>
    ) : null;

  return (
    <ScrollView contentContainerStyle={{ paddingHorizontal: S.pad, paddingBottom: 12 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center' }}>
        <Face p={p} size={110} />
        <View style={{ flex: 1, marginLeft: 16 }}>
          <Text style={T.h2}>{p.name}</Text>
          {p.role ? <Text style={[T.small, { marginTop: 3 }]}>Here as {p.role}</Text> : null}
          <Pressable
            onPress={() => {
              onClose();
              router.push({ pathname: '/search', params: { q: p.name } });
            }}
            accessibilityRole="button"
            style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', marginTop: 10, opacity: pressed ? 0.6 : 1 })}
          >
            <Ionicons name="search" size={16} color={C.accent} />
            <Text style={{ color: C.accent, fontWeight: '700', marginLeft: 6 }}>On my services</Text>
          </Pressable>
        </View>
      </View>
      {!credits && !failed ? <ActivityIndicator color={C.accent} style={{ marginTop: 30 }} /> : null}
      {failed ? <Text style={[T.body, { marginTop: 20 }]}>Couldn’t load their films right now. Check your connection and try again.</Text> : null}
      {grid('Directed', directed)}
      {grid(directed.length ? 'Acted in' : 'Known for', acted)}
      {credits && !directed.length && !acted.length ? <Text style={[T.body, { marginTop: 20 }]}>No other films or shows listed.</Text> : null}
    </ScrollView>
  );
}

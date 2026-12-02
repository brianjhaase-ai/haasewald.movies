import { router, useLocalSearchParams } from 'expo-router';
import React, { useEffect, useState } from 'react';
import { Pressable, ScrollView, View } from 'react-native';
import { Text } from '@/ui/Text';
import { getPeople, getPersonRatings, getSettings, getUserTitle, setPersonRating, upsertUserTitle, type Person } from '@/lib/db/repo';
import { rememberFeatures } from '@/lib/engine';
import { ASPECTS, ASPECT_BY_KEY, suggestTags } from '@/lib/recommend/features';
import { tmdb } from '@/lib/services';
import type { MediaType, TitleDetail } from '@/lib/types';
import { Button, Chip, Input, Loading, SectionTitle, ToggleRow } from '@/ui/components';
import { C, S, T } from '@/ui/theme';

export default function Feedback() {
  const params = useLocalSearchParams<{ type: string; id: string }>();
  const mediaType = (params.type === 'tv' ? 'tv' : 'movie') as MediaType;
  const id = parseInt(params.id, 10);
  const [detail, setDetail] = useState<TitleDetail | null>(null);
  const [rating, setRating] = useState<number | null>(null);
  const [thumb, setThumb] = useState<-1 | 0 | 1>(0);
  const [favorite, setFavorite] = useState(false);
  const [watched, setWatched] = useState(true);
  const [tags, setTags] = useState<string[]>([]);
  const [notes, setNotes] = useState('');
  const [feedback, setFeedback] = useState('');
  const [saving, setSaving] = useState(false);
  // Household: whose opinion is being entered ('me' or another person's id).
  const [people, setPeople] = useState<Person[]>([]);
  const [whose, setWhose] = useState<'me' | number>('me');
  const [mine, setMine] = useState<{ rating: number | null; thumb: -1 | 0 | 1 }>({ rating: null, thumb: 0 });
  const [theirs, setTheirs] = useState<Record<number, { rating: number | null; thumb: -1 | 0 | 1 }>>({});

  useEffect(() => {
    (async () => {
      const s = await getSettings();
      const [{ detail: d }, u, ppl, pr] = await Promise.all([
        tmdb.detail(mediaType, id, s.availability.region),
        getUserTitle(mediaType, id),
        getPeople(),
        getPersonRatings(),
      ]);
      setDetail(d);
      // People synced from their own phone rate there; only people without a phone are rated here.
      setPeople(ppl.filter((p) => !p.remoteUid));
      setTheirs(
        Object.fromEntries(pr.filter((r) => r.mediaType === mediaType && r.id === id).map((r) => [r.personId, { rating: r.rating, thumb: r.thumb }])),
      );
      if (u) {
        setRating(u.rating ?? null);
        setThumb(u.thumb ?? 0);
        setMine({ rating: u.rating ?? null, thumb: u.thumb ?? 0 });
        setFavorite(!!u.favorite);
        setWatched(u.watched ?? true);
        setTags(u.tags ?? []);
        setNotes(u.notes ?? '');
        setFeedback(u.feedback ?? '');
      }
    })().catch(() => {});
  }, [mediaType, id]);

  if (!detail) return <View style={{ flex: 1, backgroundColor: C.bg }}><Loading /></View>;

  const toggleTag = (k: string) => setTags((t) => (t.includes(k) ? t.filter((x) => x !== k) : [...t, k]));
  const switchTo = (w: 'me' | number) => {
    // Keep each person's entry while switching back and forth.
    const cur = { rating, thumb };
    const newMine = whose === 'me' ? cur : mine;
    const newTheirs = whose === 'me' ? theirs : { ...theirs, [whose]: cur };
    setMine(newMine);
    setTheirs(newTheirs);
    const next = w === 'me' ? newMine : (newTheirs[w] ?? { rating: null, thumb: 0 });
    setRating(next.rating);
    setThumb(next.thumb);
    setWhose(w);
  };
  const personName = whose === 'me' ? null : (people.find((p) => p.id === whose)?.name ?? 'Them');
  const save = async () => {
    setSaving(true);
    try {
      await rememberFeatures(detail);
      if (whose !== 'me') {
        await setPersonRating(whose, mediaType, id, detail.title, rating, rating ? (rating >= 7 ? 1 : rating <= 4 ? -1 : 0) : thumb);
        router.back();
        return;
      }
      await upsertUserTitle(mediaType, id, {
        title: detail.title,
        posterPath: detail.posterPath,
        year: detail.year,
        rating,
        thumb: rating ? (rating >= 7 ? 1 : rating <= 4 ? -1 : 0) : thumb,
        favorite,
        watched,
        ...(watched ? { watchlist: false } : {}),
        tags,
        notes: notes.trim() || null,
        feedback: feedback.trim() || null,
      });
      router.back();
    } finally {
      setSaving(false);
    }
  };

  const positive = ASPECTS.filter((a) => a.sentiment > 0);
  const negative = ASPECTS.filter((a) => a.sentiment < 0);
  const neutral = ASPECTS.filter((a) => a.sentiment === 0);

  return (
    <ScrollView style={{ flex: 1, backgroundColor: C.bg }} contentContainerStyle={{ padding: S.pad, paddingBottom: 40 }} keyboardShouldPersistTaps="handled">
      <Text style={T.h1}>{detail.title}</Text>
      <Text style={T.small}>{detail.year}</Text>

      {people.length > 0 && (
        <>
          <SectionTitle>Whose rating?</SectionTitle>
          <View style={{ flexDirection: 'row', gap: 8, flexWrap: 'wrap' }}>
            <Chip label="Me" selected={whose === 'me'} onPress={() => switchTo('me')} />
            {people.map((p) => (
              <Chip key={p.id} label={p.name} selected={whose === p.id} onPress={() => switchTo(p.id)} />
            ))}
          </View>
        </>
      )}
      <SectionTitle>{personName ? `${personName}’s rating` : 'Your rating'}</SectionTitle>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
        {Array.from({ length: 10 }, (_, i) => i + 1).map((n) => (
          <Pressable
            key={n}
            onPress={() => setRating(rating === n ? null : n)}
            style={{
              width: 44,
              height: 44,
              borderRadius: 10,
              alignItems: 'center',
              justifyContent: 'center',
              backgroundColor: rating && n <= rating ? `${C.accent}${n === rating ? 'FF' : '55'}` : C.card,
              borderWidth: 1,
              borderColor: rating === n ? C.accent : C.border,
            }}
          >
            <Text style={{ color: rating === n ? '#1A1407' : C.text, fontWeight: '800' }}>{n}</Text>
          </Pressable>
        ))}
      </View>
      {!rating && (
        <View style={{ flexDirection: 'row', gap: 8, marginTop: 10 }}>
          <Chip label="👍 Liked it" selected={thumb === 1} onPress={() => setThumb(thumb === 1 ? 0 : 1)} color={C.ok} />
          <Chip label="👎 Didn't like it" selected={thumb === -1} onPress={() => setThumb(thumb === -1 ? 0 : -1)} color={C.danger} />
        </View>
      )}

      {whose === 'me' && (
        <>
      <View style={{ marginTop: 8 }}>
        <ToggleRow label="Watched" value={watched} onChange={setWatched} />
        <ToggleRow label="Favorite" value={favorite} onChange={setFavorite} />
      </View>

      <SectionTitle>What stood out? (optional)</SectionTitle>
      <Text style={[T.small, { marginBottom: 8 }]}>
        Tags explain why. A dislike tagged “Slow pacing” mostly teaches the app about pacing, not about the genre.
      </Text>
      <Text style={[T.small, { color: C.ok, marginBottom: 6 }]}>Positives</Text>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
        {positive.map((a) => <Chip key={a.key} label={a.label} selected={tags.includes(a.key)} onPress={() => toggleTag(a.key)} color={C.ok} />)}
      </View>
      <Text style={[T.small, { color: C.danger, marginBottom: 6, marginTop: 12 }]}>Negatives</Text>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
        {negative.map((a) => <Chip key={a.key} label={a.label} selected={tags.includes(a.key)} onPress={() => toggleTag(a.key)} color={C.danger} />)}
      </View>
      <Text style={[T.small, { marginBottom: 6, marginTop: 12 }]}>Describe it (counts as a plus if you liked it, a minus if you didn’t)</Text>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
        {neutral.map((a) => <Chip key={a.key} label={a.label} selected={tags.includes(a.key)} onPress={() => toggleTag(a.key)} />)}
      </View>

      <SectionTitle>Why? (optional)</SectionTitle>
      <Input value={feedback} onChangeText={setFeedback} placeholder="e.g. Loved the acting but the ending fell flat" multiline style={{ minHeight: 70, textAlignVertical: 'top' }} />
      {suggestTags(feedback).filter((k) => !tags.includes(k)).length > 0 && (
        <View style={{ marginTop: 8 }}>
          <Text style={[T.small, { marginBottom: 6 }]}>Suggested from what you wrote (tap to add):</Text>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
            {suggestTags(feedback)
              .filter((k) => !tags.includes(k))
              .map((k) => (
                <Chip key={k} label={`+ ${ASPECT_BY_KEY[k].label}`} onPress={() => toggleTag(k)} />
              ))}
          </View>
        </View>
      )}
      <SectionTitle>Private notes</SectionTitle>
      <Input value={notes} onChangeText={setNotes} placeholder="Anything you want to remember" multiline style={{ minHeight: 60, textAlignVertical: 'top' }} />

        </>
      )}
      <Button label="Save" icon="checkmark" onPress={save} loading={saving} style={{ marginTop: 20 }} />
    </ScrollView>
  );
}

import { Ionicons } from '@expo/vector-icons';
import { Image } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import { router } from 'expo-router';
import React, { useEffect, useRef, useState } from 'react';
import { Pressable, ScrollView, View, useWindowDimensions } from 'react-native';
import { Text } from '@/ui/Text';
import { imageUrl } from '@/lib/api/tmdb';
import { blockServices, getPeople, getSettings, getUserTitle, upsertUserTitle } from '@/lib/db/repo';
import { allowedClasses, blockableServices, isBlockedOffer } from '@/lib/availability';
import { HOME_MIN_SCORE, PICK_TIERS, diversify, soloOrder, loadCtx, othersSaw, pickRound, profileFor, rememberFeatures, setSeen, sortResults, type ForWhom, type ScoredTitle } from '@/lib/engine';
import type { BlockedService, MediaType } from '@/lib/types';
import { Chip, Empty, ErrorBox, Loading, ProviderBadge, PublicRatings, ScoreBadge, openTitle } from '@/ui/components';
import { useAsync } from '@/ui/hooks';
import { C, S, T } from '@/ui/theme';
import { WhoChips } from '@/ui/WhoChips';
import { NOT_FOR_ME_LABEL, NotForMeReasons } from '@/ui/NotForMeReasons';
import type { AiPick } from '@/lib/ai/assistant';
import { narrowDown, pickAssistMessage, type PickNote } from '@/lib/ai/pickAssist';
import { claudeKey } from '@/lib/ai/which';

/**
 * Quick pick: one title at a time from your best unseen matches on your services.
 * "Not tonight" moves on (a very light signal), "Seen it" marks it seen, "Add to Watchlist" adds to the
 * Watchlist, "Watch this" opens the title page with where to watch.
 */
export default function Pick() {
  const { width } = useWindowDimensions();
  const [mt, setMt] = useState<MediaType>('movie');
  // Length: at most this many minutes (episodes for TV); null = any length.
  const [maxMins, setMaxMins] = useState<number | null>(null);
  const lengths = mt === 'movie' ? [90, 120, 150] : [30, 60];
  const runtimeMax = maxMins && lengths.includes(maxMins) ? maxMins : undefined;
  const [who, setWho] = useState<ForWhom>('me');
  // Watching alone: favour what you'd like and the rest of the family wouldn't.
  const [soloOn, setSolo] = useState(false);
  const solo = soloOn && who === 'me';
  const [soloReasons, setSoloReasons] = useState<Record<string, string>>({});
  const people = useAsync(getPeople, [], ['profile', 'restore']);
  const [index, setIndex] = useState(0);
  const [flash, setFlash] = useState<string | null>(null);
  const [askWhy, setAskWhy] = useState(false);
  // "Help me choose": the AI looks at tonight's skips and moves its picks to the front, with its reasons.
  const [aiBusy, setAiBusy] = useState<string | null>(null);
  const [aiReasons, setAiReasons] = useState<Record<string, string>>({});
  const notes = useRef<PickNote[]>([]);

  const [list, setList] = useState<ScoredTitle[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<Error | null>(null);
  const [done, setDone] = useState(false);
  // Where the next batch comes from. Never runs dry: it pages deeper, then loosens the quality bar,
  // then brings back titles you said "Not tonight" to.
  const cur = useRef({ gen: 0, tier: 0, page: 1, allowSkipped: false, shown: new Set<string>(), busy: false });

  async function loadMore(reset = false) {
    if (reset) {
      cur.current = { gen: cur.current.gen + 1, tier: 0, page: 1, allowSkipped: false, shown: new Set(), busy: false };
      setList([]);
      setIndex(0);
      setDone(false);
      setError(null);
    }
    const st = cur.current;
    if (st.busy) return;
    st.busy = true;
    setLoading(true);
    const gen = st.gen;
    try {
      const ctx = await loadCtx();
      const got: ScoredTitle[] = [];
      for (let tries = 0; tries < 8 && got.length < 10; tries++) {
        const r = await pickRound(profileFor(ctx, who), { mediaType: mt, tier: st.tier, page: st.page, runtimeMax });
        if (gen !== cur.current.gen) return;
        // Weak matches only once the strong ones have run out (last quality bar, or a second time through).
        const strict = st.tier < PICK_TIERS.length - 1 && !st.allowSkipped;
        let ordered = sortResults(r.results);
        if (solo) {
          const so = soloOrder(ctx, ordered);
          ordered = so.items;
          setSoloReasons((m) => ({ ...m, ...Object.fromEntries(so.reasons) }));
        }
        for (const x of diversify(ordered, 3)) {
          if (strict && x.breakdown.score < HOME_MIN_SCORE) continue;
          const u = ctx.users.get(x.key);
          // Watching together: skip anything one of the others has already seen.
          if (othersSaw(ctx, who, x.key)) continue;
          if (st.shown.has(x.key) || u?.watchlist || u?.notInterested || (u?.skipped && !st.allowSkipped)) continue;
          st.shown.add(x.key);
          got.push(x);
        }
        st.page += r.step;
        if (r.exhausted || st.page > 500) {
          st.page = 1;
          st.tier += 1;
          if (st.tier >= PICK_TIERS.length) {
            if (st.allowSkipped) {
              if (!got.length) setDone(true);
              break;
            }
            // Gone through everything: start again, this time including "Not tonight" titles.
            st.tier = 0;
            st.allowSkipped = true;
          }
        }
      }
      if (gen === cur.current.gen) setList((l) => [...l, ...got]);
    } catch (e) {
      if (gen === cur.current.gen) setError(e as Error);
    } finally {
      if (gen === cur.current.gen) {
        st.busy = false;
        setLoading(false);
      }
    }
  }

  // First batch whenever Movies/TV or the length changes; more as you near the end.
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- fetching data when the filters change
    void loadMore(true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mt, runtimeMax, JSON.stringify(who), solo]);
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- fetching the next batch
    if (!done && !error && list.length > 0 && index >= list.length - 6) void loadMore();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [index, list.length, done, error]);
  // Download the next few posters now, so tapping on shows the picture at once.
  useEffect(() => {
    const urls = list
      .slice(index + 1, index + 4)
      .map((x) => imageUrl(x.detail.posterPath ?? x.detail.backdropPath, 'w780'))
      .filter((u): u is string => !!u);
    if (urls.length) Image.prefetch(urls).catch(() => {});
  }, [index, list]);

  const t: ScoredTitle | undefined = list[index];

  // The latest position, for AI answers that arrive after you've moved on.
  const indexRef = useRef(0);
  useEffect(() => {
    indexRef.current = index;
  }, [index]);
  // Claude answers and its automatic re-sort is off: say a tap costs a little.
  const [paidTap, setPaidTap] = useState(false);
  useEffect(() => {
    void getSettings().then(async (s) => setPaidTap(!!(await claudeKey(s)))).catch(() => {});
  }, []);
  const autoBusy = useRef(false);

  const note = (action: PickNote['action'], reasons?: string[]) => {
    if (!t) return;
    notes.current.push({ title: t.detail.title, genres: t.detail.genres.map((g) => g.name), action, reasons });
    // The AI sorts once when Pick opens; after that it reshuffles only when you tap Help me choose.
  };

  /** Puts the AI's picks at position `at` (the rest keep their order) and remembers its reasons. */
  function applyPicks(picks: AiPick[], at: number) {
    const chosen = new Set(picks.map((p) => p.title.key));
    setAiReasons((m) => ({ ...m, ...Object.fromEntries(picks.map((p) => [p.title.key, p.reason])) }));
    setList((l) => {
      const before = l.slice(0, at);
      const done = new Set(before.map((x) => x.key));
      const fresh = picks.map((p) => p.title).filter((x) => !done.has(x.key));
      return [...before, ...fresh, ...l.slice(at).filter((x) => !chosen.has(x.key))];
    });
  }

  async function ask(from: number, auto: boolean) {
    const gen = cur.current.gen;
    const ctx = await loadCtx();
    const pool = list.slice(from, from + 25);
    if (pool.length < 2) return null;
    const msg = pickAssistMessage(notes.current, { maxMins: runtimeMax, tv: mt === 'tv', together: who !== 'me' });
    const r = await narrowDown(pool, profileFor(ctx, who), ctx.settings, msg, auto ? () => {} : setAiBusy, { auto });
    // Movies/TV or who's watching changed meanwhile: the answer is for another list.
    return gen === cur.current.gen ? r : null;
  }

  async function autoAssist() {
    autoBusy.current = true;
    try {
      // Leave the pick on screen alone; re-sort from the one after it.
      const r = await ask(index + 1, true);
      if (!r || 'unavailable' in r || !r.picks.length) return;
      applyPicks(r.picks, indexRef.current + 1);
    } catch {
      // Quiet: Quick pick simply carries on in the app's own order.
    } finally {
      autoBusy.current = false;
    }
  }
  // As soon as the first picks are in, the AI sorts what comes after the one on screen: once per
  // visit to Pick. Changing Movies/TV, length or who's watching afterwards doesn't ask again
  // (Help me choose does).
  const openedOnce = useRef(false);
  useEffect(() => {
    if (list.length < 3 || openedOnce.current || autoBusy.current || aiBusy) return;
    openedOnce.current = true;
    void autoAssist();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [list.length]);

  async function helpMeChoose() {
    if (aiBusy || !t) return;
    setAiBusy('Asking the AI…');
    setFlash(null);
    try {
      const r = await ask(index, false);
      if (!r) return;
      if ('unavailable' in r) {
        setFlash(r.unavailable);
        return;
      }
      if (!r.picks.length) {
        setFlash('The AI couldn’t choose this time. Keep going and try again.');
        return;
      }
      applyPicks(r.picks, indexRef.current);
      setAskWhy(false);
      setFlash(r.intro || `The AI’s top ${r.picks.length} for tonight are next.`);
    } catch (e) {
      setFlash(`The AI couldn’t help this time (${(e as Error).message}).`);
    } finally {
      setAiBusy(null);
    }
  }

  const next = (msg?: string) => {
    setFlash(msg ?? null);
    setAskWhy(false);
    setIndex((i) => i + 1);
  };
  const acting = useRef(false);
  const remember = async (fn: () => Promise<unknown>) => {
    // A quick double tap must not act on (and skip past) two picks: ignore taps while one is saving.
    if (!t || acting.current) return new Promise<never>(() => {});
    acting.current = true;
    try {
      await rememberFeatures(t.detail).catch(() => {});
      await fn();
    } finally {
      acting.current = false;
    }
  };

  const notTonight = () =>
    remember(async () => {
      note('passed');
      await upsertUserTitle(t!.detail.mediaType, t!.detail.id, { title: t!.detail.title, posterPath: t!.detail.posterPath, year: t!.detail.year, skipped: true });
    }).then(() => next());
  // "Not for me": a real dislike (unlike "Not tonight"). Optional reasons teach it what to avoid.
  /** Save the blocked services and drop later picks that could only be watched on them. */
  const blockAndPrune = async (blocked: BlockedService[]) => {
    await blockServices(blocked);
    const allowed = allowedClasses((await getSettings()).availability);
    setList((l) => l.filter((x, i) => i <= index || x.availability.offers.some((o) => allowed.has(o.cls) && !isBlockedOffer(o, blocked))));
  };
  const notForMe = (reasons: string[] = [], blocked: BlockedService[] = []) =>
    blocked.length && !reasons.length
      ? // Only a service ticked: the title is fine, it just can't be watched there.
        remember(() => blockAndPrune(blocked)).then(() =>
          next(`Got it. Nothing on ${blocked.map((b) => b.name).join(' or ')} will be suggested again (Settings → Streaming services to undo).`),
        )
      : notForMeTitle(reasons, blocked);
  const notForMeTitle = (reasons: string[], blocked: BlockedService[]) =>
    remember(async () => {
      if (blocked.length) await blockAndPrune(blocked);
      note('not-for-me', reasons);
      const prev = (await getUserTitle(t!.detail.mediaType, t!.detail.id))?.tags ?? [];
      await upsertUserTitle(t!.detail.mediaType, t!.detail.id, {
        title: t!.detail.title,
        posterPath: t!.detail.posterPath,
        year: t!.detail.year,
        notInterested: true,
        watchlist: false,
        ...(reasons.length ? { tags: Array.from(new Set([...prev, ...reasons])) } : {}),
      });
    }).then(() => {
      const why = reasons.map((r) => NOT_FOR_ME_LABEL[r]?.toLowerCase()).filter(Boolean);
      next(`Got it. Fewer like “${t!.detail.title}”${why.length ? ` (${why.slice(0, 3).join(', ')}${why.length > 3 ? '…' : ''})` : ''}`);
    });
  const seenIt = () => remember(() => setSeen(t!.detail, true)).then(() => next(`Marked “${t!.detail.title}” as seen`));
  const save = () =>
    remember(() => (note('saved'), upsertUserTitle(t!.detail.mediaType, t!.detail.id, { title: t!.detail.title, posterPath: t!.detail.posterPath, year: t!.detail.year, watchlist: true }))).then(() =>
      next(`Saved “${t!.detail.title}” to your Watchlist`),
    );

  return (
    <ScrollView style={{ flex: 1, backgroundColor: C.bg }} contentContainerStyle={{ padding: S.pad, paddingBottom: 40 }}>
      <WhoChips people={people.data ?? []} value={who} onChange={setWho} style={{ marginBottom: 10 }} />
      {who === 'me' && (people.data?.length ?? 0) > 0 ? (
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, marginBottom: 10 }}>
          <Chip label="Watching alone" icon="headset-outline" selected={solo} onPress={() => { setSolo((v) => !v); setIndex(0); }} />
          <Text style={[T.small, { flex: 1 }]} numberOfLines={2}>
            {solo ? `Ones you’d like that ${(people.data ?? []).map((p) => p.name).join(' and ')} wouldn’t pick come first.` : 'Save the ones the family won’t like for when you’re on your own.'}
          </Text>
        </View>
      ) : null}
      <View style={{ flexDirection: 'row', gap: 8, flexWrap: 'wrap' }}>
        <Chip label="Movies" selected={mt === 'movie'} onPress={() => { setMt('movie'); setIndex(0); }} />
        <Chip label="TV shows" selected={mt === 'tv'} onPress={() => { setMt('tv'); setIndex(0); }} />
      </View>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, flexWrap: 'wrap', marginTop: 8 }}>
        <Ionicons name="time-outline" size={18} color={C.muted} />
        <Chip label="Any length" selected={!runtimeMax} onPress={() => { setMaxMins(null); setIndex(0); }} />
        {lengths.map((m) => (
          <Chip key={m} label={mt === 'tv' ? `Episodes ≤ ${m} min` : m % 60 === 0 ? `Under ${m / 60} hours` : m === 150 ? 'Under 2½ hours' : `Under ${m} min`} selected={runtimeMax === m} onPress={() => { setMaxMins(m); setIndex(0); }} />
        ))}
      </View>

      {loading && !t && <Loading label="Finding your best matches…" />}
      {error && !t && <ErrorBox error={error} onRetry={() => void loadMore(true)} />}
      {t ? (
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, marginTop: 12 }}>
          <Chip label={aiBusy ? 'Thinking…' : 'Help me choose'} icon="sparkles-outline" selected={!!aiBusy} onPress={() => void helpMeChoose()} />
          <Text style={[T.small, { flex: 1 }]} numberOfLines={2}>
            {aiBusy ?? (paidTap ? 'Each tap asks Claude (about 2¢) to reshuffle the next 25.' : 'Tap to have the AI reshuffle the next 25.')}
          </Text>
        </View>
      ) : null}
      {flash ? <Text style={[T.small, { color: C.ok, marginTop: 12 }]}>{flash}</Text> : null}

      {!loading && !error && done && !t && (
        <Empty
          icon="checkmark-done-outline"
          title="That’s everything"
          body="You’ve gone through every match on your services. Try TV shows, pick a longer length, or add more services in Settings."
          action={<Chip label="Start over" icon="refresh" onPress={() => void loadMore(true)} />}
        />
      )}

      {t && (
        <View style={{ marginTop: 14, backgroundColor: C.surface, borderRadius: 18, overflow: 'hidden', borderWidth: 1, borderColor: C.border }}>
          <Pressable onPress={() => openTitle(t.detail.mediaType, t.detail.id)}>
            <View style={{ height: (width - S.pad * 2) * 1.28 }}>
              <Image
                source={{ uri: imageUrl(t.detail.posterPath ?? t.detail.backdropPath, 'w780') }}
                style={{ width: '100%', height: '100%' }}
                contentFit="cover"
                transition={200}
              />
              <LinearGradient colors={['#020A2600', '#020A26EE']} locations={[0.5, 1]} style={{ position: 'absolute', width: '100%', height: '100%' }} />
              <View style={{ position: 'absolute', left: 14, right: 14, bottom: 12 }}>
                <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
                  <Text style={[T.label, { color: C.accent }]}>Pick {index + 1}</Text>
                  <PublicRatings t={t} />
                </View>
                <Text style={[T.display, { marginTop: 4 }]} numberOfLines={2}>{t.detail.title}</Text>
                <Text style={[T.small, { color: C.textDim }]}>
                  {[t.detail.year, t.detail.runtime ? `${t.detail.runtime} min` : null, t.detail.genres.slice(0, 3).map((g) => g.name).join(' · ')].filter(Boolean).join(' · ')}
                </Text>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, marginTop: 10, flexWrap: 'wrap' }}>
                  <ProviderBadge t={t} />
                  <ScoreBadge score={t.breakdown.score} />
                </View>
              </View>
            </View>
          </Pressable>
          <View style={{ padding: 14 }}>
            <Text style={T.body} numberOfLines={4}>{t.detail.overview}</Text>
            {aiReasons[t.key] || t.explanation[0] ? (
              <View style={{ marginTop: 12, padding: 12, borderRadius: 12, backgroundColor: `${C.accent}12` }}>
                <Text style={[T.label, { color: C.accent, marginBottom: 4 }]}>{aiReasons[t.key] ? '✨ Why the AI picked this' : 'Why this pick'}</Text>
                <Text style={[T.small, { color: C.textDim }]} numberOfLines={4}>
                  {aiReasons[t.key] ?? t.explanation[0]}
                </Text>
                {solo && soloReasons[t.key] ? (
                  <Text style={[T.small, { color: C.text, marginTop: 6 }]}>🎧 {soloReasons[t.key]}</Text>
                ) : null}
              </View>
            ) : null}
          </View>
          {askWhy ? (
            <View style={{ padding: 14, borderTopWidth: 1, borderTopColor: C.border }}>
              <NotForMeReasons services={blockableServices(t.availability)} onDone={(r, blocked) => (blocked.length ? notForMe(r, blocked) : notForMe(r))} onCancel={() => setAskWhy(false)} />
            </View>
          ) : null}
          <View style={{ flexDirection: 'row', borderTopWidth: 1, borderTopColor: C.border }}>
            <PickButton icon="close" label="Not tonight" color={C.muted} onPress={notTonight} />
            <PickButton icon="ban-outline" label="Not for me" color={C.warn} onPress={() => setAskWhy(true)} />
            <PickButton icon="eye-outline" label="Seen it" color={C.ok} onPress={seenIt} />
            <PickButton icon="bookmark-outline" label="Add to Watchlist" color={C.info} onPress={save} />
            <PickButton icon="play" label="Watch" color={C.accent} onPress={() => openTitle(t.detail.mediaType, t.detail.id)} />
          </View>
        </View>
      )}
      <Pressable onPress={() => router.back()} style={{ marginTop: 16, alignSelf: 'center' }}>
        <Text style={T.small}>Done</Text>
      </Pressable>
    </ScrollView>
  );
}


function PickButton({ icon, label, color, onPress }: { icon: React.ComponentProps<typeof Ionicons>['name']; label: string; color: string; onPress: () => void }) {
  return (
    <Pressable onPress={onPress} accessibilityRole="button" style={({ pressed }) => ({ flex: 1, alignItems: 'center', justifyContent: 'center', minHeight: 72, paddingVertical: 14, opacity: pressed ? 0.6 : 1 })}>
      <Ionicons name={icon} size={26} color={color} />
      <Text style={{ color, fontSize: 12.5, fontWeight: '700', marginTop: 4, textAlign: 'center' }} numberOfLines={2}>{label}</Text>
    </Pressable>
  );
}

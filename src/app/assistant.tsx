import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import React, { useEffect, useRef, useState } from 'react';
import { Alert, FlatList, KeyboardAvoidingView, Pressable, View } from 'react-native';
import { Text } from '@/ui/Text';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { interpret, selectAndExplain } from '@/lib/ai/assistant';
import { PHONE_MAX_PICKS, isPolicyRefusal, phoneAiReady, phoneAiStatus, phoneInterpret, phoneSelect } from '@/lib/ai/phone';
import { addAssistantMessage, clearAssistantMessages, getAssistantMessages } from '@/lib/db/repo';
import { candidatesForIntent, enrich, intentToCriteria, loadCtx, watchlistCandidates, type ForWhom, type ScoredTitle } from '@/lib/engine';
import { matchNotes } from '@/lib/search/noteMatch';
import { describeCriteria } from '@/lib/search/criteria';
import { mentionsName, parseIntent, sameName, wantsEveryone, wantsWatchlist, withExplicit, type Intent } from '@/lib/search/intent';
import { claudeKey } from '@/lib/ai/which';
import { tmdb } from '@/lib/services';
import type { AvailabilityClass, MediaType } from '@/lib/types';
import { AvailabilityPill, Chip, Input, Poster, ScoreBadge, openTitle } from '@/ui/components';
import { C, S, T } from '@/ui/theme';

interface PickSnapshot {
  mediaType: MediaType;
  id: number;
  title: string;
  year?: number | null;
  posterPath?: string | null;
  reason: string;
  score: number;
  best: AvailabilityClass;
  providers: string[];
  imdb?: number | null;
  tmdb?: number | null;
}

interface Msg {
  role: 'user' | 'assistant';
  text: string;
  picks?: PickSnapshot[];
  notes?: string[];
  criteria?: string;
  usedAi?: boolean;
  /** Who actually chose and explained the picks. */
  ranker?: 'claude' | 'phone' | 'local';
  intent?: Intent;
  at?: string;
}

const EXAMPLES = [
  'Find five gritty crime movies',
  'Something similar to Hell or High Water',
  'A western with strong acting and realistic storytelling',
  'A thriller under two hours released after 2015',
  'A good movie tonight without comedy',
  'Movies similar to my top five rated movies',
  'A historical drama that isn’t overly romanticized',
  'Something my wife and I might both enjoy',
];

export default function Assistant() {
  const insets = useSafeAreaInsets();
  const [msgs, setMsgs] = useState<Msg[]>([]);
  const [input, setInput] = useState('');
  const [busy, setBusy] = useState<string | null>(null);
  // Which AI answers: the phone's own (free), Anthropic (paid key), or none (built-in reader).
  const [aiReady, setAiReady] = useState<'phone' | 'claude' | 'off' | null>(null);
  const list = useRef<FlatList<Msg>>(null);

  useEffect(() => {
    getAssistantMessages<Msg>().then((rows) => setMsgs(rows.map((r) => ({ ...r.content, at: r.at })))).catch(() => {});
    (async () => {
      const ctx = await loadCtx();
      if (!ctx.settings.aiEnabled) return setAiReady('off');
      if (await claudeKey(ctx.settings)) return setAiReady('claude');
      setAiReady((await phoneAiStatus()) !== 'unavailable' ? 'phone' : 'off');
    })();
  }, []);

  const lastIntent = [...msgs].reverse().find((m) => m.intent)?.intent ?? null;

  const follow = useRef(true);
  const followTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const followFor = (ms: number) => {
    follow.current = true;
    if (followTimer.current) clearTimeout(followTimer.current);
    followTimer.current = setTimeout(() => { follow.current = false; }, ms);
  };
  useEffect(() => followFor(1500), []);

  const push = async (m: Msg) => {
    followFor(1500);
    setMsgs((x) => [...x, m]);
    await addAssistantMessage(m.role, m).catch(() => {});
    setTimeout(() => list.current?.scrollToEnd({ animated: true }), 100);
  };

  const send = async (raw?: string) => {
    const text = (raw ?? input).trim();
    if (!text || busy) return;
    setInput('');
    await push({ role: 'user', text });
    const notes: string[] = [];
    try {
      const ctx = await loadCtx();
      let intent: Intent;
      let usedAi = false;
      // Your Anthropic key (Claude) when one is saved; otherwise the phone's own AI (free, offline).
      const claude = await claudeKey(ctx.settings);
      let phone = false;
      if (ctx.settings.aiEnabled && !claude) {
        const st = await phoneAiStatus();
        if (st !== 'unavailable') {
          if (st !== 'available') setBusy('Getting your phone’s AI ready (one time)…');
          phone = await phoneAiReady();
          if (!phone) notes.push('Your phone’s AI is still getting ready. Used the built-in reader this time.');
        }
      }
      const key = claude;
      const useAi = !!key;
      setBusy('Understanding your request…');
      if (phone) {
        try {
          intent = await phoneInterpret(text, parseIntent(text), lastIntent);
          usedAi = true;
        } catch (e) {
          notes.push(
            isPolicyRefusal(e)
              ? 'Google’s content filter on your phone declined this wording, so the built-in reader read your request.'
              : `Your phone’s AI couldn’t help this time (${(e as Error).message}). Used the built-in reader instead.`,
          );
          intent = parseIntent(text);
        }
      } else if (useAi) {
        try {
          intent = await interpret(key!, ctx.settings.aiModel, text, ctx.profile, lastIntent);
          usedAi = true;
        } catch (e) {
          notes.push(`AI unavailable (${(e as Error).message}). Used the built-in parser instead.`);
          intent = parseIntent(text);
        }
      } else {
        intent = parseIntent(text);
      }
      intent = withExplicit(intent, text);
      // "A movie Casey would like": titles whose private notes mention Casey come first, and the
      // search looks for more like them. The name is a note, not an actor to look up.
      // A watchlist request names people ("Jamie") to rank for, not to look up in notes.
      const onWatchlist = wantsWatchlist(text);
      const fromNotes = onWatchlist ? { words: [] as string[], titles: [] as ReturnType<typeof matchNotes>['titles'] } : matchNotes(text, ctx.users.values());
      if (fromNotes.words.length) {
        const re = new RegExp(`\\b(${fromNotes.words.join('|')})\\b`, 'i');
        intent = { ...intent, people: intent.people.filter((p) => !re.test(p)) };
        const seeds = fromNotes.titles.filter((u) => intent.mediaType === 'both' || u.mediaType === intent.mediaType).slice(0, 3).map((u) => u.title);
        if (seeds.length && !intent.similarTo.length) intent = { ...intent, similarTo: seeds };
      }
      const notedTitles: ScoredTitle[] = fromNotes.titles.length
        ? await enrich(fromNotes.titles.slice(0, 8).map((u) => ({ mediaType: u.mediaType, id: u.id, title: u.title, genreIds: [] })), ctx, { profile: ctx.profile }).catch(() => [])
        : [];
      setBusy('Searching your services and checking availability…');
      // "On both our watchlists": the household shares one list, so search what is on it instead of the whole catalogue.
      // Who is this for? Family members named in the request ("Jamie, Casey and I"), or everyone for "all of us / none of us / we".
      const named = ctx.people.filter((p) => mentionsName(text, p.name)).map((p) => p.id);
      const everyone = wantsEveryone(text);
      const group: ForWhom | null = named.length ? { me: true, ids: named } : everyone && ctx.people.length ? { me: true, ids: ctx.people.map((p) => p.id) } : intent.broadAppeal && ctx.people.length ? 'both' : null;
      if (onWatchlist) intent = { ...intent, mediaType: /\b(tv|series|shows?|episodes?)\b/i.test(text) ? 'tv' : /\b(movies?|films?)\b/i.test(text) ? 'movie' : 'both', people: intent.people.filter((p) => !ctx.people.some((x) => sameName(x.name, p))) };
      const wl = onWatchlist ? await watchlistCandidates(intent, group) : null;
      const { results, notes: n2, criteria } = wl
        ? { results: wl.results, notes: wl.notes, criteria: (await intentToCriteria(intent, intent.mediaType === 'tv' ? 'tv' : 'movie')).criteria }
        : await candidatesForIntent(intent, group);
      if (wl) {
        notes.push(
          !wl.total
            ? 'Your watchlist is empty, so there is nothing to choose from. Add titles with the bookmark on a title page.'
            : wl.results.length
              ? `Looked only at the ${wl.total} title${wl.total === 1 ? '' : 's'} on your shared watchlist.`
              : `Nothing on your ${wl.total}-title shared watchlist fits that. Try loosening the request.`,
        );
      }
      // In watchlist mode the AI's caveats ("cannot read the watch lists") are out of date: the list is searched directly.
      // Drop AI caveats about the app itself ("cannot read watch histories", "no profile", internal field names): the app does handle those.
      const staleNote = /cannot read|can't read|no profile|broadAppeal|watch histor|watch ?lists?\b/i;
      notes.push(...n2, ...(onWatchlist ? [] : intent.notes.filter((x) => !n2.includes(x) && !staleNote.test(x))));
      const genreList = [...(await tmdb.genres('movie').catch(() => [])), ...(await tmdb.genres('tv').catch(() => []))];
      const criteriaText = onWatchlist ? 'your shared watchlist' : describeCriteria(criteria, (id) => genreList.find((g) => g.id === id)?.name ?? `#${id}`);

      let intro = '';
      let picks: PickSnapshot[] = [];
      let ranker: 'claude' | 'phone' | 'local' = 'local';
      const snap = (t: (typeof results)[number], reason: string): PickSnapshot => ({
        mediaType: t.detail.mediaType,
        id: t.detail.id,
        title: t.detail.title,
        year: t.detail.year,
        posterPath: t.detail.posterPath,
        reason,
        score: t.breakdown.score,
        best: t.availability.best,
        providers: t.availability.includedProviders,
        imdb: t.ratings?.imdbRating ?? null,
        tmdb: t.detail.tmdbRating ?? null,
      });
      if (results.length && usedAi && phone) {
        setBusy('Choosing the best fits…');
        try {
          const sel = await phoneSelect(text, intent, results, ctx.profile);
          if (sel.picks.length) ranker = 'phone';
          intro = sel.intro;
          picks = sel.picks.map((p) => snap(p.title, p.reason));
          // The phone's AI picks a few; the best of the rest follow in the app's own order.
          if (picks.length && intent.count > PHONE_MAX_PICKS) {
            const chosen = new Set(sel.picks.map((p) => p.title.key));
            picks.push(...results.filter((t) => !chosen.has(t.key)).slice(0, intent.count - picks.length).map((t) => snap(t, t.explanation.slice(0, 2).join(' '))));
          }
        } catch (e) {
          const msg = (e as Error).message;
          notes.push(msg.startsWith('Google’s') ? `${msg}.` : `AI ranking unavailable (${msg}). Showing locally ranked results.`);
        }
      } else if (results.length && usedAi) {
        setBusy('Choosing the best fits…');
        try {
          const sel = await selectAndExplain(key!, ctx.settings.aiModel, text, intent, results, ctx.profile);
          if (sel.picks.length) ranker = 'claude';
          intro = sel.intro;
          picks = sel.picks.map((p) => snap(p.title, p.reason));
          if (sel.dropped) notes.push(`${sel.dropped} AI suggestion(s) were discarded because they weren't in the verified candidate list.`);
        } catch (e) {
          notes.push(`AI ranking unavailable (${(e as Error).message}). Showing locally ranked results.`);
        }
      }
      if (!picks.length && results.length) {
        intro = `Here are the best matches I found${usedAi ? '' : ' (local ranking, AI off)'}:`;
        picks = results.slice(0, intent.count).map((t) => snap(t, t.explanation.slice(0, 2).join(' ')));
      }
      if (notedTitles.length) {
        const noteOf = new Map(fromNotes.titles.map((u) => [`${u.mediaType}:${u.id}`, u.notes ?? '']));
        const first = notedTitles.map((t) => snap(t, `Your note: “${noteOf.get(t.key)}”`));
        const keys = new Set(first.map((p) => `${p.mediaType}:${p.id}`));
        picks = [...first, ...picks.filter((p) => !keys.has(`${p.mediaType}:${p.id}`))];
        const who = fromNotes.words.map((w) => w[0]!.toUpperCase() + w.slice(1)).join(', ');
        intro = `${first.length === 1 ? 'The title' : `The ${first.length} titles`} your notes say fit ${who} first, then more like ${first.length === 1 ? 'it' : 'them'}:`;
      } else if (fromNotes.words.length) {
        notes.push('Your notes mention that, but only to say it wasn’t a good fit, so those titles were left out.');
      }
      if (!results.length && !notedTitles.length) {
        intro = 'I couldn’t find anything that matches all of that on your services. Try relaxing a filter, or allow free-with-ads or rentals in Settings → Streaming Services.';
      }
      await push({ role: 'assistant', text: intro, picks, notes: Array.from(new Set(notes)), criteria: criteriaText, usedAi, ranker, intent });
    } catch (e) {
      await push({ role: 'assistant', text: `Sorry, that failed: ${(e as Error).message}`, notes });
    } finally {
      setBusy(null);
    }
  };

  return (
    <KeyboardAvoidingView style={{ flex: 1, backgroundColor: C.bg }} behavior="padding">
      <View style={{ paddingTop: insets.top + 8, paddingBottom: 6, paddingHorizontal: S.pad, flexDirection: 'row', alignItems: 'center', backgroundColor: C.bg, zIndex: 2, elevation: 2 }}>
        <Pressable
          onPress={() => (router.canGoBack() ? router.back() : router.replace('/'))}
          hitSlop={12}
          accessibilityRole="button"
          accessibilityLabel="Back to Home"
          style={{ marginRight: 10, padding: 4 }}
        >
          <Ionicons name="chevron-back" size={26} color={C.text} />
        </Pressable>
        <View style={{ flex: 1 }}>
          <Text style={T.h1}>Ask</Text>
          <Text style={T.small}>
            {aiReady === null
              ? ''
              : aiReady === 'phone'
                ? 'Your phone’s built-in AI (free, private) · only real titles, checked against your services'
                : aiReady === 'claude'
                  ? 'Claude (your Anthropic key) · only real titles, checked against your services'
                  : 'Built-in request reader (this phone has no built-in AI)'}
          </Text>
        </View>
        {msgs.length > 0 && (
          <Pressable
            hitSlop={10}
            accessibilityRole="button"
            accessibilityLabel="Clear conversation"
            onPress={() =>
              Alert.alert('Clear conversation?', undefined, [
                { text: 'Cancel', style: 'cancel' },
                { text: 'Clear', style: 'destructive', onPress: () => clearAssistantMessages().then(() => setMsgs([])) },
              ])
            }
          >
            <Ionicons name="trash-outline" size={22} color={C.muted} />
          </Pressable>
        )}
      </View>
      <FlatList
        ref={list}
        data={msgs}
        keyExtractor={(_, i) => String(i)}
        contentContainerStyle={{ padding: S.pad, paddingBottom: 20 }}
        onContentSizeChange={() => { if (follow.current) list.current?.scrollToEnd({ animated: false }); }}
        onScrollBeginDrag={() => { follow.current = false; }}
        ListEmptyComponent={
          <View>
            <Text style={[T.body, { marginBottom: 12 }]}>Ask for anything. Every suggestion is a real title, filtered to your services and ranked by your taste.</Text>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
              {EXAMPLES.map((e) => (
                <Chip key={e} label={e} onPress={() => send(e)} />
              ))}
            </View>
          </View>
        }
        renderItem={({ item }) => (item.role === 'user' ? <UserBubble text={item.text} /> : <AssistantBubble m={item} />)}
        ListFooterComponent={
          busy ? (
            <View style={{ flexDirection: 'row', alignItems: 'center', marginTop: 8 }}>
              <Ionicons name="sparkles" size={16} color={C.accent} />
              <Text style={[T.small, { marginLeft: 6 }]}>{busy}</Text>
            </View>
          ) : undefined
        }
      />
      <View style={{ flexDirection: 'row', alignItems: 'flex-end', padding: 10, paddingBottom: 10, borderTopWidth: 1, borderTopColor: C.border, backgroundColor: C.surface }}>
        <Input value={input} onChangeText={setInput} placeholder="e.g. a dark thriller with a satisfying ending" multiline style={{ flex: 1, maxHeight: 110 }} onSubmitEditing={() => send()} />
        <Pressable onPress={() => send()} accessibilityRole="button" accessibilityLabel="Send" disabled={!!busy || !input.trim()} style={({ pressed }) => ({ marginLeft: 8, backgroundColor: C.accent, borderRadius: 22, width: 44, height: 44, alignItems: 'center', justifyContent: 'center', opacity: busy || !input.trim() ? 0.4 : pressed ? 0.7 : 1 })}>
          <Ionicons name="arrow-up" size={22} color="#1A1200" />
        </Pressable>
      </View>
    </KeyboardAvoidingView>
  );
}

function UserBubble({ text }: { text: string }) {
  return (
    <View style={{ alignSelf: 'flex-end', maxWidth: '85%', backgroundColor: `${C.accent}26`, borderColor: `${C.accent}66`, borderWidth: 1, borderRadius: 16, borderBottomRightRadius: 4, padding: 12, marginVertical: 8 }}>
      <Text style={{ color: C.text, fontSize: 15 }}>{text}</Text>
    </View>
  );
}

function AssistantBubble({ m }: { m: Msg }) {
  return (
    <View style={{ marginVertical: 8 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', marginBottom: 6 }}>
        <Ionicons name="sparkles" size={14} color={C.accent} />
        <Text style={[T.small, { marginLeft: 5 }]}>{m.ranker === 'claude' ? 'Claude chose these' : m.ranker === 'phone' ? 'Phone AI chose these' : m.usedAi ? 'AI read your request; the app ranked these' : 'Built-in'}{m.at ? ` · ${new Date(m.at).toLocaleString()}` : ''}</Text>
      </View>
      {m.text ? <Text style={[T.body, { color: C.text }]}>{m.text}</Text> : null}
      {m.criteria ? (
        <Pressable onPress={() => router.push('/search')}>
          <Text style={[T.small, { marginTop: 4 }]}>Searched: {m.criteria}</Text>
        </Pressable>
      ) : null}
      {m.notes?.map((n, i) => (
        <Text key={i} style={[T.small, { color: C.warn, marginTop: 3 }]}>• {n}</Text>
      ))}
      {m.picks?.map((p) => (
        <Pressable key={`${p.mediaType}:${p.id}`} onPress={() => openTitle(p.mediaType, p.id)} style={({ pressed }) => ({ flexDirection: 'row', marginTop: 10, backgroundColor: pressed ? C.cardHi : C.surface, borderRadius: 14, padding: 10, borderWidth: 1, borderColor: C.border })}>
          <Poster path={p.posterPath} width={60} />
          <View style={{ flex: 1, marginLeft: 10 }}>
            <View style={{ flexDirection: 'row', alignItems: 'flex-start' }}>
              <Text style={[T.h3, { flex: 1 }]} numberOfLines={2}>{p.title}{p.year ? ` (${p.year})` : ''}</Text>
              <ScoreBadge score={p.score} />
            </View>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 4, flexWrap: 'wrap' }}>
              <AvailabilityPill cls={p.best} />
              {p.providers.length ? <Text style={[T.small, { color: C.ok }]}>{p.providers.slice(0, 2).join(', ')}</Text> : null}
              <Text style={T.small}>{p.imdb ? `IMDb ${p.imdb.toFixed(1)} · ` : ''}{p.tmdb ? `TMDB ${p.tmdb.toFixed(1)}` : ''}</Text>
            </View>
            <Text style={[T.small, { color: C.textDim, marginTop: 5 }]}>{p.reason}</Text>
          </View>
        </Pressable>
      ))}
      {m.picks?.length ? <Text style={[T.small, { marginTop: 6 }]}>Availability shown as of this answer; open a title for live data.</Text> : null}
    </View>
  );
}

import { Ionicons } from '@expo/vector-icons';
import React, { useEffect, useState } from 'react';
import { Modal, Pressable, ScrollView, View } from 'react-native';
import { Text } from './Text';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { CLASS_SHORT } from '@/lib/availability';
import { getSubscriptions } from '@/lib/db/repo';
import { displayServiceName } from '@/lib/providers';
import { SEARCH_TRAITS } from '@/lib/recommend/features';
import type { SearchCriteria, SortKey } from '@/lib/search/criteria';
import { omdb, tmdb } from '@/lib/services';
import type { AvailabilityClass, MediaType, Subscription } from '@/lib/types';
import { Button, Chip, Input, SectionTitle, Stepper, ToggleRow } from './components';
import { C, S, T } from './theme';

const CLASSES: AvailabilityClass[] = ['included', 'free_ads', 'channel', 'rent', 'buy'];
const SORTS: { key: SortKey; label: string }[] = [
  { key: 'personal', label: 'Best match for me' },
  { key: 'popularity', label: 'Popularity' },
  { key: 'tmdb_rating', label: 'TMDB rating' },
  { key: 'imdb_rating', label: 'IMDb rating' },
  { key: 'release_date', label: 'Newest' },
];
const LANGS = [
  ['en', 'English'], ['es', 'Spanish'], ['fr', 'French'], ['de', 'German'], ['it', 'Italian'], ['ja', 'Japanese'],
  ['ko', 'Korean'], ['da', 'Danish'], ['sv', 'Swedish'], ['no', 'Norwegian'], ['hi', 'Hindi'], ['zh', 'Chinese'],
];
const COUNTRIES = [['US', 'USA'], ['GB', 'UK'], ['CA', 'Canada'], ['AU', 'Australia'], ['FR', 'France'], ['DE', 'Germany'], ['KR', 'S. Korea'], ['JP', 'Japan'], ['ES', 'Spain'], ['IE', 'Ireland']];
const MOVIE_CERTS = ['G', 'PG', 'PG-13', 'R', 'NC-17'];
const DECADES = [1950, 1960, 1970, 1980, 1990, 2000, 2010, 2020];
const THIS_YEAR = new Date().getFullYear();

export function FilterSheet({
  visible,
  value,
  onClose,
  onApply,
}: {
  visible: boolean;
  value: SearchCriteria;
  onClose: () => void;
  onApply: (c: SearchCriteria) => void;
}) {
  const insets = useSafeAreaInsets();
  const [c, setC] = useState<SearchCriteria>(value);
  const [genres, setGenres] = useState<{ id: number; name: string }[]>([]);
  const [subs, setSubs] = useState<Subscription[]>([]);
  const [hasOmdb, setHasOmdb] = useState(false);
  const [person, setPerson] = useState(value.personNames?.join(', ') ?? '');
  const [resolving, setResolving] = useState(false);
  const [personError, setPersonError] = useState<string | null>(null);

  // Reset the draft filters each time the sheet opens (deliberate).
  /* eslint-disable react-hooks/set-state-in-effect */
  useEffect(() => {
    if (visible) {
      setC(value);
      setPerson(value.personNames?.join(', ') ?? '');
      getSubscriptions().then(setSubs).catch(() => {});
      omdb.hasKey().then(setHasOmdb).catch(() => {});
    }
  }, [visible, value]);
  /* eslint-enable react-hooks/set-state-in-effect */
  const mt: MediaType = c.mediaType === 'tv' ? 'tv' : 'movie';
  useEffect(() => {
    if (visible) tmdb.genres(mt).then(setGenres).catch(() => setGenres([]));
  }, [visible, mt]);

  // TMDB has no Horror genre for TV, so the Horror chip uses horror keywords instead.
  const tvHorrorOn = !!c.keywordNames?.some((n) => /horror/i.test(n));
  const toggleTvHorror = async () => {
    if (tvHorrorOn) {
      setC((x) => {
        const keep = (x.keywordNames ?? []).map((n, i) => ({ n, id: x.keywordIds?.[i] })).filter((k) => !/horror/i.test(k.n));
        return { ...x, keywordNames: keep.map((k) => k.n), keywordIds: keep.map((k) => k.id!).filter((v) => v != null) };
      });
      return;
    }
    const found: { id: number; name: string }[] = [];
    for (const q of ['horror', 'supernatural horror']) {
      const r = await tmdb.searchKeyword(q).catch(() => []);
      const hit = r.find((k) => k.name.toLowerCase() === q) ?? r[0];
      if (hit && !found.some((f) => f.id === hit.id)) found.push(hit);
    }
    if (!found.length) return;
    setC((x) => ({
      ...x,
      keywordIds: [...(x.keywordIds ?? []), ...found.map((f) => f.id)],
      keywordNames: [...(x.keywordNames ?? []), ...found.map((f) => f.name)],
    }));
  };

  const set = (p: Partial<SearchCriteria>) => setC((x) => ({ ...x, ...p }));
  const toggleIn = (arr: number[] | undefined, v: number) => (arr?.includes(v) ? arr.filter((x) => x !== v) : [...(arr ?? []), v]);

  const apply = async () => {
    let next = c;
    setPersonError(null);
    const names = person.split(',').map((s) => s.trim()).filter(Boolean);
    if (names.length) {
      setResolving(true);
      try {
        const ids: number[] = [];
        const found: string[] = [];
        for (const n of names) {
          const r = await tmdb.searchPerson(n);
          if (r[0]) {
            ids.push(r[0].id);
            found.push(r[0].name);
          }
        }
        if (!ids.length) {
          setPersonError('No matching person found on TMDB.');
          return;
        }
        next = { ...next, personIds: ids, personNames: found };
      } finally {
        setResolving(false);
      }
    } else next = { ...next, personIds: undefined, personNames: undefined };
    onApply(next);
  };

  const classes = c.availability ?? [];
  return (
    <Modal visible={visible} animationType="slide" onRequestClose={onClose} presentationStyle="fullScreen">
      <View style={{ flex: 1, backgroundColor: C.bg, paddingTop: insets.top }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', padding: S.pad }}>
          <Pressable onPress={onClose} hitSlop={10}>
            <Ionicons name="close" size={26} color={C.text} />
          </Pressable>
          <Text style={[T.h2, { flex: 1, marginLeft: 12 }]}>Filters</Text>
          <Pressable onPress={() => setC({ mediaType: c.mediaType, watched: 'unwatched', sort: 'personal', genreMode: 'all', query: c.query })} hitSlop={10}>
            <Text style={{ color: C.accent, fontWeight: '600' }}>Reset</Text>
          </Pressable>
        </View>
        <ScrollView contentContainerStyle={{ paddingHorizontal: S.pad, paddingBottom: 120 }} keyboardShouldPersistTaps="handled">
          <SectionTitle style={{ marginTop: 0 }}>Type</SectionTitle>
          <View style={{ flexDirection: 'row', gap: 8 }}>
            {(['movie', 'tv', 'both'] as const).map((m) => (
              <Chip key={m} label={m === 'movie' ? 'Movies' : m === 'tv' ? 'TV' : 'All'} selected={c.mediaType === m} onPress={() => set({ mediaType: m, genreIds: [], excludeGenreIds: [] })} />
            ))}
          </View>

          <SectionTitle>Genres</SectionTitle>
          <View style={{ flexDirection: 'row', gap: 8, marginBottom: 8 }}>
            <Chip label="Match all" selected={c.genreMode !== 'any'} onPress={() => set({ genreMode: 'all' })} />
            <Chip label="Match any" selected={c.genreMode === 'any'} onPress={() => set({ genreMode: 'any' })} />
          </View>
          {c.mediaType === 'both' ? <Text style={T.small}>Genre ids differ between movies and TV; showing movie genres.</Text> : null}
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
            {genres.map((g) => (
              <Chip key={g.id} label={g.name} selected={c.genreIds?.includes(g.id)} onPress={() => set({ genreIds: toggleIn(c.genreIds, g.id), excludeGenreIds: c.excludeGenreIds?.filter((x) => x !== g.id) })} />
            ))}
            {mt === 'tv' ? <Chip label="Horror" selected={tvHorrorOn} onPress={toggleTvHorror} /> : null}
          </View>
          <Text style={[T.small, { marginTop: 12, marginBottom: 6 }]}>Exclude</Text>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
            {genres.map((g) => (
              <Chip key={g.id} label={g.name} color={C.danger} selected={c.excludeGenreIds?.includes(g.id)} onPress={() => set({ excludeGenreIds: toggleIn(c.excludeGenreIds, g.id), genreIds: c.genreIds?.filter((x) => x !== g.id) })} />
            ))}
          </View>

          <SectionTitle>Traits</SectionTitle>
          <Text style={[T.small, { marginBottom: 8 }]}>Tap to switch: open to it → ✓ looking for it → ✕ avoid it.</Text>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
            {SEARCH_TRAITS.map((tr) => {
              const st = c.wantTraits?.includes(tr.key) ? 'want' : c.avoidTraits?.includes(tr.key) ? 'avoid' : 'open';
              const nextState = st === 'open' ? 'want' : st === 'want' ? 'avoid' : 'open';
              return (
                <Chip
                  key={tr.key}
                  label={st === 'want' ? `✓ ${tr.label}` : st === 'avoid' ? `✕ ${tr.label}` : tr.label}
                  selected={st !== 'open'}
                  color={st === 'avoid' ? C.danger : C.ok}
                  onPress={() =>
                    set({
                      wantTraits: nextState === 'want' ? [...(c.wantTraits ?? []), tr.key] : c.wantTraits?.filter((x) => x !== tr.key),
                      avoidTraits: nextState === 'avoid' ? [...(c.avoidTraits ?? []), tr.key] : c.avoidTraits?.filter((x) => x !== tr.key),
                    })
                  }
                />
              );
            })}
          </View>

          <SectionTitle>Release years</SectionTitle>
          <Text style={[T.small, { marginBottom: 8 }]}>Tap a year to type it, or hold − / + to move fast.</Text>
          <Row label="From">
            <Stepper value={c.yearFrom} onChange={(v) => set({ yearFrom: v, decades: undefined, recentDays: undefined })} min={1920} max={THIS_YEAR} step={1} typeable placeholder="e.g. 1985" />
          </Row>
          <Row label="To">
            <Stepper value={c.yearTo} onChange={(v) => set({ yearTo: v, decades: undefined, recentDays: undefined })} min={1920} max={THIS_YEAR + 1} step={1} typeable placeholder="e.g. 1999" />
          </Row>
          <Text style={[T.small, { marginTop: 6, marginBottom: 6 }]}>Or pick decades (tap as many as you like):</Text>
          <View style={{ flexDirection: 'row', gap: 6, flexWrap: 'wrap' }}>
            {DECADES.map((d) => {
              const on = !!c.decades?.includes(d);
              return (
                <Chip
                  key={d}
                  label={`${d}s`}
                  selected={on}
                  onPress={() => {
                    const next = on ? (c.decades ?? []).filter((x) => x !== d) : [...(c.decades ?? []), d].sort();
                    set({ decades: next.length ? next : undefined, yearFrom: undefined, yearTo: undefined, recentDays: undefined });
                  }}
                />
              );
            })}
          </View>
          <View style={{ flexDirection: 'row', gap: 6, flexWrap: 'wrap', marginTop: 6 }}>
            <Chip label="Last 30 days" selected={c.recentDays === 30} onPress={() => set({ recentDays: c.recentDays === 30 ? undefined : 30, decades: undefined })} />
            <Chip label="Last 90 days" selected={c.recentDays === 90} onPress={() => set({ recentDays: c.recentDays === 90 ? undefined : 90, decades: undefined })} />
          </View>

          <SectionTitle>Ratings</SectionTitle>
          <Row label="Min IMDb" help={hasOmdb ? 'From OMDb' : 'Needs a free OMDb key'}>
            <Stepper value={c.minImdb} onChange={(v) => set({ minImdb: v })} min={5} max={9} step={0.5} format={(v) => v.toFixed(1)} />
          </Row>
          <Row label="Min TMDB" help="TMDB user score">
            <Stepper value={c.minTmdb} onChange={(v) => set({ minTmdb: v })} min={5} max={9} step={0.5} format={(v) => v.toFixed(1)} />
          </Row>
          <Row label="Min votes" help="Higher = more established titles">
            <Stepper value={c.minVotes} onChange={(v) => set({ minVotes: v })} min={50} max={20000} step={250} />
          </Row>
          <Row label="Personal match" help="Your recommendation score">
            <Stepper value={c.minScore} onChange={(v) => set({ minScore: v })} min={40} max={90} step={5} format={(v) => `${v}+`} />
          </Row>

          <SectionTitle>Runtime (minutes)</SectionTitle>
          <Row label="At most">
            <Stepper value={c.runtimeMax} onChange={(v) => set({ runtimeMax: v })} min={60} max={240} step={10} />
          </Row>
          <Row label="At least">
            <Stepper value={c.runtimeMin} onChange={(v) => set({ runtimeMin: v })} min={20} max={200} step={10} />
          </Row>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
            {(c.mediaType === 'tv'
              ? [[undefined, 30, 'Episodes ≤ 30 min'], [undefined, 60, 'Episodes ≤ 60 min']]
              : [[undefined, 90, 'Under 90 min'], [undefined, 120, 'Under 2 hours'], [undefined, 150, 'Under 2½ hours'], [150, undefined, 'Epic (2½ hours+)']]
            ).map(([lo, hi, label]) => (
              <Chip
                key={String(label)}
                label={String(label)}
                selected={c.runtimeMin === lo && c.runtimeMax === hi}
                onPress={() => set(c.runtimeMin === lo && c.runtimeMax === hi ? { runtimeMin: undefined, runtimeMax: undefined } : { runtimeMin: lo as number | undefined, runtimeMax: hi as number | undefined })}
              />
            ))}
          </View>

          <SectionTitle>Where to watch</SectionTitle>
          <ToggleRow label="Ignore streaming availability" help="Search the whole catalog" value={!!c.anyAvailability} onChange={(v) => set({ anyAvailability: v })} />
          {!c.anyAvailability && (
            <>
              <Text style={[T.small, { marginTop: 10, marginBottom: 6 }]}>Allowed availability (none selected = your Streaming Services defaults)</Text>
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
                {CLASSES.map((k) => (
                  <Chip key={k} label={CLASS_SHORT[k]} selected={classes.includes(k)} onPress={() => set({ availability: classes.includes(k) ? classes.filter((x) => x !== k) : [...classes, k] })} />
                ))}
              </View>
              <Text style={[T.small, { marginTop: 12, marginBottom: 6 }]}>Only these services (none = all of yours)</Text>
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
                {subs.map((s) => (
                  <Chip key={s.providerId} label={displayServiceName(s.name)} selected={c.providerIds?.includes(s.providerId)} onPress={() => set({ providerIds: toggleIn(c.providerIds, s.providerId) })} />
                ))}
                {!subs.length && <Text style={T.small}>No services selected yet (Settings → Streaming Services).</Text>}
              </View>
            </>
          )}

          <SectionTitle>People</SectionTitle>
          <Input value={person} onChangeText={setPerson} placeholder="Actor or director, e.g. Denis Villeneuve" />
          {personError ? <Text style={[T.small, { color: C.danger, marginTop: 4 }]}>{personError}</Text> : null}

          <SectionTitle>Language & country</SectionTitle>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
            {LANGS.map(([code, name]) => (
              <Chip key={code} label={name} selected={c.language === code} onPress={() => set({ language: c.language === code ? undefined : code })} />
            ))}
          </View>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginTop: 10 }}>
            {COUNTRIES.map(([code, name]) => (
              <Chip key={code} label={name} icon="flag-outline" selected={c.country === code} onPress={() => set({ country: c.country === code ? undefined : code })} />
            ))}
          </View>

          {c.mediaType !== 'tv' && (
            <>
              <SectionTitle>Content rating (US)</SectionTitle>
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
                {MOVIE_CERTS.map((r) => (
                  <Chip key={r} label={r} selected={c.certification === r} onPress={() => set({ certification: c.certification === r ? undefined : r })} />
                ))}
              </View>
            </>
          )}

          <SectionTitle>My lists</SectionTitle>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
            {(['unwatched', 'any', 'watched'] as const).map((w) => (
              <Chip key={w} label={w === 'any' ? 'Seen or not' : w === 'watched' ? 'Seen only' : 'Not seen only'} selected={(c.watched ?? 'unwatched') === w} onPress={() => set({ watched: w })} />
            ))}
          </View>
          <ToggleRow label="Only my watchlist" value={!!c.onlyWatchlist} onChange={(v) => set({ onlyWatchlist: v })} />
          <ToggleRow label="Only my favorites" value={!!c.onlyFavorites} onChange={(v) => set({ onlyFavorites: v })} />

          <SectionTitle>Sort by</SectionTitle>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
            {SORTS.map((s) => (
              <Chip key={s.key} label={s.label} selected={(c.sort ?? 'personal') === s.key} onPress={() => set({ sort: s.key })} />
            ))}
          </View>
        </ScrollView>
        <View style={{ position: 'absolute', bottom: 0, left: 0, right: 0, padding: S.pad, paddingBottom: insets.bottom + 12, backgroundColor: C.bg, borderTopWidth: 1, borderTopColor: C.border }}>
          <Button label="Show results" icon="search" onPress={apply} loading={resolving} />
        </View>
      </View>
    </Modal>
  );
}

function Row({ label, help, children }: { label: string; help?: string; children: React.ReactNode }) {
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', paddingVertical: 6 }}>
      <View style={{ flex: 1 }}>
        <Text style={{ color: C.text, fontWeight: '600' }}>{label}</Text>
        {help ? <Text style={T.small}>{help}</Text> : null}
      </View>
      {children}
    </View>
  );
}

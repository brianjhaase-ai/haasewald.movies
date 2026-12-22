import { Ionicons } from '@expo/vector-icons';
import { Image } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import { router, useLocalSearchParams } from 'expo-router';
import React, { useState } from 'react';
import { Alert, Pressable, RefreshControl, ScrollView, StyleSheet, View, useWindowDimensions } from 'react-native';
import { Text } from '@/ui/Text';
import { imageUrl } from '@/lib/api/tmdb';
import { blockServices, upsertUserTitle, type UserTitlePatch } from '@/lib/db/repo';
import { blockableServices } from '@/lib/availability';
import { getEpisodesSeen } from '@/lib/db/repo';
import { blockedTrait, enrich, getTitle, languageOk, loadCtx, rememberFeatures, setSeen, type TitleBundle } from '@/lib/engine';
import { epLabel, showProgress } from '@/lib/episodes';
import { isSeen } from '@/lib/seen';
import { featureLabel, languageName } from '@/lib/recommend/features';
import { WEIGHT_LABELS, type ScoreWeights } from '@/lib/recommend/score';
import { streamingAvailability, tmdb } from '@/lib/services';
import type { AvailabilitySummary, MediaType } from '@/lib/types';
import { AvailabilityPanel } from '@/ui/AvailabilityPanel';
import { CastSection } from '@/ui/CastStrip';
import { NotForMeReasons } from '@/ui/NotForMeReasons';
import { Card, ErrorBox, Loading, ProviderBadge, PublicRatings, ScoreBadge, SectionTitle, TitleRow, type IconName } from '@/ui/components';
import { useAsync } from '@/ui/hooks';
import { addToPollWithFeedback, useInHousehold } from '@/ui/pollActions';
import { TrailerPlayer, orderVideos } from '@/ui/TrailerPlayer';
import { leavingFromOffers, leavingLabel } from '@/lib/leavingSoon';
import { C, S, T } from '@/ui/theme';

const leavingNote = (s: AvailabilitySummary | null | undefined) => {
  const l = s ? leavingFromOffers(s.offers) : null;
  return l ? leavingLabel(l) : null;
};

export default function TitleScreen() {
  const params = useLocalSearchParams<{ type: string; id: string }>();
  const mediaType = (params.type === 'tv' ? 'tv' : 'movie') as MediaType;
  const id = parseInt(params.id, 10);
  const { width } = useWindowDimensions();
  const [force, setForce] = useState(0);
  const [showBreakdown, setShowBreakdown] = useState(false);
  const inHousehold = useInHousehold();
  const [trailerOpen, setTrailerOpen] = useState(false);
  const [askWhy, setAskWhy] = useState(false);

  const q = useAsync(
    async () => {
      const [bundle, hasSA] = await Promise.all([getTitle(mediaType, id, { force: force > 0 }), streamingAvailability.hasKey()]);
      return { bundle, hasSA };
    },
    [mediaType, id, force],
    ['user', 'subscriptions', 'settings', 'profile'],
  );
  const similar = useAsync(async () => {
    const ctx = await loadCtx();
    const recs = await tmdb.recommendations(mediaType, id).catch(() => []);
    const list = recs.length ? recs : await tmdb.similar(mediaType, id).catch(() => []);
    const enriched = await enrich(list.slice(0, 14), ctx);
    return enriched.filter((t) => languageOk(ctx, t.detail) && !blockedTrait(t, ctx.profile)).sort((a, b) => b.breakdown.score - a.breakdown.score);
  }, [mediaType, id], ['subscriptions', 'settings', 'profile', 'user']);

  const epsSeen = useAsync(() => (mediaType === 'tv' ? getEpisodesSeen(id) : Promise.resolve(new Set<string>())), [mediaType, id], ['user']);

  if (q.loading && !q.data) return <View style={{ flex: 1, backgroundColor: C.bg, paddingTop: 120 }}><Loading /></View>;
  if (q.error) return <View style={{ flex: 1, backgroundColor: C.bg, paddingTop: 100 }}><ErrorBox error={q.error} onRetry={q.reload} /></View>;
  if (!q.data) return null;

  const b: TitleBundle = q.data.bundle;
  const d = b.detail;
  const t = b.scored;
  const u = t.user;
  const trailer = orderVideos(d.videos)[0];

  const patch = async (p: Omit<UserTitlePatch, 'title'>) => {
    await rememberFeatures(d);
    await upsertUserTitle(d.mediaType, d.id, { title: d.title, posterPath: d.posterPath, year: d.year, ...p });
  };

  return (
    <ScrollView
      style={{ flex: 1, backgroundColor: C.bg }}
      contentContainerStyle={{ paddingBottom: 40 }}
      refreshControl={<RefreshControl refreshing={false} onRefresh={() => setForce((f) => f + 1)} tintColor={C.accent} colors={[C.accent]} progressBackgroundColor={C.card} />}
    >
      {/* Hero: image with the title on it, and the Seen check on the image */}
      <View style={{ height: width * 1.0 }}>
        {d.backdropPath || d.posterPath ? (
          <Image
            source={{ uri: imageUrl(d.backdropPath ?? d.posterPath, d.backdropPath ? 'w1280' : 'w780') }}
            style={{ width: '100%', height: '100%' }}
            contentFit="cover"
            transition={200}
          />
        ) : null}
        <LinearGradient colors={['#020A2666', '#020A2600', '#020A26AA', C.bg]} locations={[0, 0.25, 0.65, 1]} style={{ position: 'absolute', width: '100%', height: '100%' }} />
        <View style={{ position: 'absolute', left: S.pad, right: S.pad, bottom: 14, flexDirection: 'row', alignItems: 'flex-end' }}>
          <View style={{ flex: 1, paddingRight: 10 }}>
            <PublicRatings t={{ ...t, ratings: b.ratings ?? t.ratings }} style={{ marginBottom: 6 }} />
            <Text style={[T.display, { textShadowColor: '#000', textShadowRadius: 8 }]} numberOfLines={3}>
              {d.title}
            </Text>
            {d.originalTitle && d.originalTitle !== d.title ? <Text style={T.small}>{d.originalTitle}</Text> : null}
            <Text style={[T.small, { marginTop: 4, color: C.textDim }]}>
              {[
                d.year,
                d.mediaType === 'tv' ? `TV · ${d.numberOfSeasons ?? '?'} season${d.numberOfSeasons === 1 ? '' : 's'}` : null,
                d.runtime ? `${d.runtime} min${d.mediaType === 'tv' ? '/ep' : ''}` : null,
                d.certification,
              ]
                .filter(Boolean)
                .join('  ·  ')}
            </Text>
            <Text style={[T.small, { color: C.textDim }]} numberOfLines={1}>
              {d.genres.map((g) => g.name).join('  ·  ')}
            </Text>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, marginTop: 10, flexWrap: 'wrap' }}>
              <ProviderBadge t={t} />
              <ScoreBadge score={t.breakdown.score} />
            </View>
          </View>
          <SeenToggle seen={isSeen(u)} rating={u?.rating ?? null} onChange={(v) => setSeen(d, v)} />
        </View>
      </View>

      {/* Your actions: rate first, then five equal buttons */}
      <View style={{ paddingHorizontal: S.pad, marginTop: 16 }}>
        <Pressable
          onPress={() => router.push({ pathname: '/feedback/[type]/[id]', params: { type: d.mediaType, id: String(d.id) } })}
          style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', justifyContent: 'center', backgroundColor: C.accent, borderRadius: 14, paddingVertical: 14, opacity: pressed ? 0.85 : 1 })}
        >
          <Ionicons name="star" size={18} color="#1A1200" />
          <Text style={{ color: '#1A1200', fontWeight: '800', marginLeft: 8, fontSize: 15.5 }}>
            {u?.rating ? `Your rating: ${u.rating}/10` : 'Rate it'}
          </Text>
        </Pressable>
        <View style={{ flexDirection: 'row', marginTop: 10, gap: 8 }}>
          <ActionButton icon={u?.watchlist ? 'bookmark' : 'bookmark-outline'} label="Watchlist" active={!!u?.watchlist} color={C.accent} onPress={() => patch({ watchlist: !u?.watchlist })} />
          <ActionButton icon={u?.thumb === 1 ? 'thumbs-up' : 'thumbs-up-outline'} label="Like" active={u?.thumb === 1} color={C.ok} onPress={() => patch({ thumb: u?.thumb === 1 ? 0 : 1 })} />
          <ActionButton icon={u?.thumb === -1 ? 'thumbs-down' : 'thumbs-down-outline'} label="Dislike" active={u?.thumb === -1} color={C.danger} onPress={() => patch({ thumb: u?.thumb === -1 ? 0 : -1 })} />
          <ActionButton icon={u?.favorite ? 'heart' : 'heart-outline'} label="Favorite" active={!!u?.favorite} color={C.danger} onPress={() => patch({ favorite: !u?.favorite })} />
          <ActionButton icon={u?.notInterested ? 'ban' : 'ban-outline'} label="Not for me" active={!!u?.notInterested} color={C.warn} onPress={() => (u?.notInterested ? patch({ notInterested: false }) : setAskWhy(!askWhy))} />
        </View>
        {askWhy && !u?.notInterested ? (
          <Card style={{ marginTop: 12 }}>
            <NotForMeReasons
              initial={u?.tags ?? []}
              services={blockableServices(b.availability)}
              onCancel={() => setAskWhy(false)}
              onDone={(reasons, blocked) => {
                setAskWhy(false);
                if (blocked.length) void blockServices(blocked);
                // Only a service ticked: the title itself is fine, it just can't be watched there.
                if (blocked.length && !reasons.length) return;
                void patch({ notInterested: true, watchlist: false, ...(reasons.length ? { tags: Array.from(new Set([...(u?.tags ?? []), ...reasons])) } : {}) });
              }}
            />
          </Card>
        ) : null}
        {inHousehold ? (
          <Pressable onPress={() => addToPollWithFeedback(d)} accessibilityRole="button" style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'center', marginTop: 12 }}>
            <Ionicons name="podium-outline" size={18} color={C.accent} />
            <Text style={{ color: C.accent, fontWeight: '700', marginLeft: 6 }}>Add to movie night poll</Text>
          </Pressable>
        ) : null}
      </View>
      {d.mediaType === 'tv' && d.seasons?.length
        ? (() => {
            const p = showProgress(d.seasons, epsSeen.data ?? new Set());
            return (
              <Pressable
                onPress={() =>
                  router.push({ pathname: '/episodes/[id]/[season]', params: { id: String(d.id), season: String(p.next?.season ?? 1) } })
                }
                style={({ pressed }) => ({ marginHorizontal: S.pad, marginTop: 10, opacity: pressed ? 0.7 : 1 })}
              >
                <Card style={{ flexDirection: 'row', alignItems: 'center' }}>
                  <Ionicons name="list-outline" size={22} color={C.accent} />
                  <View style={{ flex: 1, marginLeft: 10 }}>
                    <Text style={T.h3}>{p.seen ? (p.next ? `Next up: ${epLabel(p.next.season, p.next.episode)}` : 'All caught up') : 'Track episodes'}</Text>
                    <Text style={T.small}>{p.seen} of {p.total} episodes seen</Text>
                  </View>
                  <Ionicons name="chevron-forward" size={18} color={C.muted} />
                </Card>
              </Pressable>
            );
          })()
        : null}
      {u?.notes ? <Text style={[T.small, { paddingHorizontal: S.pad, marginTop: 8 }]}>Your notes: {u.notes}</Text> : null}
      {b.family ? (
        <View style={{ flexDirection: 'row', alignItems: 'center', paddingHorizontal: S.pad, marginTop: 10 }}>
          <Ionicons name="people" size={16} color={C.accent} />
          <Text style={{ color: C.accent, fontWeight: '700', marginLeft: 6 }}>Family rating {b.family.avg}/10</Text>
          <Text style={[T.small, { marginLeft: 6 }]}>average of {b.family.count} ratings</Text>
        </View>
      ) : null}
      {b.household.length ? (
        <Text style={[T.small, { paddingHorizontal: S.pad, marginTop: 6, color: C.textDim }]}>
          {b.household
            .map((h) => `${h.name}: ${h.rating ? `${h.rating}/10` : h.thumb === 1 ? 'liked it' : h.thumb === -1 ? 'didn’t like it' : h.watched ? 'seen it' : ''}`)
            .join(' · ')}
        </Text>
      ) : null}

      {/* Overview */}
      <SectionTitle style={{ paddingHorizontal: S.pad }}>About</SectionTitle>
      <View style={{ paddingHorizontal: S.pad }}>
        {d.tagline ? <Text style={[T.body, { fontStyle: 'italic', color: C.text, marginBottom: 6 }]}>“{d.tagline}”</Text> : null}
        <Text style={T.body}>{d.overview || 'No synopsis available.'}</Text>
        {trailer && (
          <Pressable
            onPress={() => setTrailerOpen(true)}
            accessibilityRole="button"
            style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', marginTop: 12, opacity: pressed ? 0.6 : 1 })}
          >
            <Ionicons name="play-circle" size={28} color={C.accent} />
            <Text style={{ color: C.text, fontWeight: '700', marginLeft: 8 }}>Watch trailer</Text>
          </Pressable>
        )}
        {trailer ? <TrailerPlayer title={d.title} videos={d.videos} visible={trailerOpen} onClose={() => setTrailerOpen(false)} /> : null}
      </View>

      <CastSection cast={d.cast} current={`${d.mediaType}:${d.id}`} />

      <SectionTitle style={{ paddingHorizontal: S.pad }}>Where to watch</SectionTitle>
      <View style={{ paddingHorizontal: S.pad }}>
        <AvailabilityPanel summary={b.availability} title={d.title} secondaryError={b.secondaryError} hasSecondaryKey={q.data.hasSA} leaving={leavingNote(b.secondary)} />
      </View>

      {/* Ratings */}
      <SectionTitle style={{ paddingHorizontal: S.pad }}>Ratings</SectionTitle>
      <View style={{ flexDirection: 'row', paddingHorizontal: S.pad, gap: 10 }}>
        <RatingBox label="IMDb" value={b.ratings?.imdbRating?.toFixed(1)} sub={b.ratings?.imdbVotes ? `${b.ratings.imdbVotes.toLocaleString()} votes` : b.ratingsError ?? (d.imdbId ? 'Add OMDb key' : 'No IMDb id')} />
        <RatingBox label="TMDB" value={d.tmdbRating ? d.tmdbRating.toFixed(1) : undefined} sub={d.tmdbVotes ? `${d.tmdbVotes.toLocaleString()} votes` : '—'} />
        {b.ratings?.rottenTomatoes ? <RatingBox label="Rotten Tomatoes" value={b.ratings.rottenTomatoes} sub="critics" /> : null}
      </View>

      {/* Why */}
      <SectionTitle style={{ paddingHorizontal: S.pad }}>Why this score</SectionTitle>
      <Card style={{ marginHorizontal: S.pad }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', marginBottom: 6 }}>
          <ScoreBadge score={t.breakdown.score} />
          <Text style={[T.h3, { marginLeft: 10 }]}>Personal match</Text>
        </View>
        {t.explanation.map((e, i) => (
          <Text key={i} style={[T.body, { marginTop: 4 }]}>• {e}</Text>
        ))}
        <Pressable onPress={() => setShowBreakdown((s) => !s)}>
          <Text style={{ color: C.accent, marginTop: 10, fontWeight: '600' }}>{showBreakdown ? 'Hide' : 'Show'} score breakdown</Text>
        </Pressable>
        {showBreakdown && (
          <View style={{ marginTop: 8 }}>
            {(Object.keys(t.breakdown.components) as (keyof ScoreWeights)[]).map((k) => (
              <View key={k} style={{ flexDirection: 'row', alignItems: 'center', marginVertical: 3 }}>
                <Text style={[T.small, { width: 150 }]}>{WEIGHT_LABELS[k].label}</Text>
                <View style={{ flex: 1, height: 6, backgroundColor: C.card, borderRadius: 3 }}>
                  <View style={{ width: `${Math.round(t.breakdown.components[k] * 100)}%`, height: 6, borderRadius: 3, backgroundColor: k === 'dislike' ? C.danger : C.accent }} />
                </View>
                <Text style={[T.small, { width: 36, textAlign: 'right' }]}>{Math.round(t.breakdown.components[k] * 100)}</Text>
              </View>
            ))}
            {t.breakdown.contributions.slice(0, 8).map((c) => (
              <Text key={c.feature} style={[T.small, { color: c.value > 0 ? C.ok : C.danger }]}>
                {c.value > 0 ? '+' : '−'} {featureLabel(c.feature)} ({c.feature.split(':')[0]})
              </Text>
            ))}
          </View>
        )}
      </Card>

      {/* People */}
      <SectionTitle style={{ paddingHorizontal: S.pad }}>Credits</SectionTitle>
      <View style={{ paddingHorizontal: S.pad }}>
        {d.directors.length ? <Credit label="Director" names={d.directors.map((p) => p.name)} /> : null}
        {d.creators.length ? <Credit label="Created by" names={d.creators.map((p) => p.name)} /> : null}
        {d.writers.length ? <Credit label="Writers" names={d.writers.map((p) => `${p.name}${p.role && p.role !== 'Writer' && p.role !== 'Screenplay' ? ` (${p.role})` : ''}`)} /> : null}
        <Credit label="Language" names={[d.originalLanguage ? languageName(d.originalLanguage) : '', ...d.spokenLanguages].filter((x, i, a) => x && a.indexOf(x) === i)} />
        {d.originCountries.length ? <Credit label="Country" names={d.originCountries} /> : null}
        {d.releaseDate ? <Credit label={d.mediaType === 'tv' ? 'First aired' : 'Released'} names={[d.releaseDate]} /> : null}
        {d.keywords.length ? <Credit label="Themes" names={d.keywords.slice(0, 12).map((k) => k.name)} /> : null}
      </View>

      {d.mediaType === 'tv' && d.seasons?.length ? (
        <>
          <SectionTitle style={{ paddingHorizontal: S.pad }}>Seasons</SectionTitle>
          <View style={{ paddingHorizontal: S.pad }}>
            {d.seasons
              .filter((s) => s.seasonNumber > 0)
              .map((s) => {
                const seenHere = Array.from({ length: s.episodeCount }, (_, i) => i + 1).filter((e) => epsSeen.data?.has(`${s.seasonNumber}:${e}`)).length;
                return (
                  <Pressable
                    key={s.seasonNumber}
                    onPress={() => router.push({ pathname: '/episodes/[id]/[season]', params: { id: String(d.id), season: String(s.seasonNumber) } })}
                    style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', paddingVertical: 10, borderBottomWidth: 1, borderBottomColor: C.border, opacity: pressed ? 0.6 : 1 })}
                  >
                    <Ionicons
                      name={seenHere && seenHere >= s.episodeCount ? 'checkmark-circle' : seenHere ? 'ellipse-outline' : 'ellipse-outline'}
                      size={20}
                      color={seenHere >= s.episodeCount && s.episodeCount > 0 ? C.ok : seenHere ? C.accent : C.muted}
                    />
                    <Text style={[T.body, { flex: 1, marginLeft: 10, color: C.text }]}>
                      {s.name}
                      <Text style={T.small}>
                        {'  '}
                        {seenHere ? `${seenHere}/${s.episodeCount} seen` : `${s.episodeCount} episodes`}
                        {s.airDate ? ` · ${s.airDate.slice(0, 4)}` : ''}
                      </Text>
                    </Text>
                    <Ionicons name="chevron-forward" size={18} color={C.muted} />
                  </Pressable>
                );
              })}
          </View>
        </>
      ) : null}

      <View style={{ marginTop: 26 }}>
        {similar.loading && !similar.data ? <Loading label="Finding similar titles…" /> : null}
        {similar.data?.length ? <TitleRow title="More Like This" subtitle="TMDB recommendations, ranked for you" items={similar.data} /> : null}
      </View>
      <Text style={[T.small, { textAlign: 'center', paddingHorizontal: S.pad }]}>Pull down to refresh data. Metadata: TMDB. Availability: JustWatch.</Text>
    </ScrollView>
  );
}

function RatingBox({ label, value, sub }: { label: string; value?: string; sub: string }) {
  return (
    <Card style={{ flex: 1, padding: 12 }}>
      <Text style={T.label}>{label}</Text>
      <Text style={{ color: value ? C.text : C.muted, fontSize: 22, fontWeight: '800', marginTop: 4 }}>{value ?? '—'}</Text>
      <Text style={T.small} numberOfLines={2}>{sub}</Text>
    </Card>
  );
}

function Credit({ label, names }: { label: string; names: string[] }) {
  if (!names.length) return null;
  return (
    <View style={{ flexDirection: 'row', marginBottom: 8 }}>
      <Text style={[T.small, { width: 92 }]}>{label}</Text>
      <Text style={[T.body, { flex: 1, fontSize: 14 }]}>{names.join(', ')}</Text>
    </View>
  );
}

/** Big Seen check on the movie image. Asks before removing a rating. */
function SeenToggle({ seen, rating, onChange }: { seen: boolean; rating: number | null; onChange: (v: boolean) => Promise<void> }) {
  const [busy, setBusy] = useState(false);
  const run = async (v: boolean) => {
    setBusy(true);
    try {
      await onChange(v);
    } finally {
      setBusy(false);
    }
  };
  const press = () => {
    if (seen && rating) {
      Alert.alert('Mark as not seen?', `This also removes your rating of ${rating}/10.`, [
        { text: 'Cancel', style: 'cancel' },
        { text: 'Mark not seen', style: 'destructive', onPress: () => run(false) },
      ]);
    } else run(!seen);
  };
  return (
    <Pressable
      onPress={press}
      disabled={busy}
      hitSlop={10}
      accessibilityRole="button"
      accessibilityLabel={seen ? 'Seen. Tap to mark not seen' : 'Not seen. Tap to mark seen'}
      style={({ pressed }) => ({
        // Subtle: a small translucent pill that sits on the image without competing with the title.
        flexDirection: 'row',
        alignItems: 'center',
        gap: 5,
        minHeight: 34,
        paddingHorizontal: 11,
        borderRadius: 999,
        backgroundColor: '#00000073',
        borderWidth: StyleSheet.hairlineWidth,
        borderColor: seen ? `${C.ok}AA` : '#FFFFFF59',
        opacity: pressed || busy ? 0.6 : 1,
      })}
    >
      <Ionicons name={seen ? 'checkmark-circle' : 'eye-outline'} size={16} color={seen ? C.ok : '#FFFFFFD9'} />
      <Text style={{ color: seen ? C.ok : '#FFFFFFD9', fontSize: 12, fontWeight: '600' }}>{seen ? 'Seen' : 'Seen it?'}</Text>
    </Pressable>
  );
}

/** Equal-width action button (icon over label). */
function ActionButton({ icon, label, active, color, onPress }: { icon: IconName; label: string; active: boolean; color: string; onPress: () => void }) {
  const c = active ? color : C.textDim;
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityState={{ selected: active }}
      style={({ pressed }) => ({
        flex: 1,
        alignItems: 'center',
        paddingVertical: 10,
        borderRadius: 12,
        backgroundColor: active ? `${color}1F` : C.surface,
        opacity: pressed ? 0.6 : 1,
      })}
    >
      <Ionicons name={icon} size={21} color={c} />
      <Text style={{ color: c, fontSize: 10.5, fontWeight: '600', marginTop: 4 }} numberOfLines={1}>
        {label}
      </Text>
    </Pressable>
  );
}

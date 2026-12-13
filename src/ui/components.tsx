import { Ionicons } from '@expo/vector-icons';
import { Image } from 'expo-image';
import { router } from 'expo-router';
import React from 'react';
import { ActivityIndicator, Alert, FlatList, Pressable, StyleSheet, Switch, TextInput, View, type StyleProp, type TextInputProps, type ViewStyle } from 'react-native';
import { Text } from './Text';
import { CLASS_SHORT } from '@/lib/availability';
import { ApiError } from '@/lib/cache';
import { imageUrl } from '@/lib/api/tmdb';
import { upsertUserTitle } from '@/lib/db/repo';
import { rememberFeatures, setSeen, type ScoredTitle } from '@/lib/engine';
import { isSeen } from '@/lib/seen';
import type { AvailabilityClass, MediaType } from '@/lib/types';
import { AVAIL_COLOR, C, S, T } from './theme';

export type IconName = React.ComponentProps<typeof Ionicons>['name'];

export function openTitle(mediaType: MediaType, id: number) {
  router.push({ pathname: '/title/[type]/[id]', params: { type: mediaType, id: String(id) } });
}

/**
 * Long-press on a poster: why it was suggested, plus quick "Not for me" (teaches your taste and hides
 * it) and "Add to Watchlist".
 */
export function titleMenu(t: ScoredTitle) {
  const d = t.detail;
  const why = t.explanation.slice(0, 3).map((x) => `• ${x}`).join('\n') || 'It’s well rated and on your services.';
  const upsert = (patch: Omit<Parameters<typeof upsertUserTitle>[2], 'title'>) =>
    rememberFeatures(d)
      .catch(() => {})
      .then(() => upsertUserTitle(d.mediaType, d.id, { title: d.title, posterPath: d.posterPath, year: d.year, ...patch }));
  Alert.alert(`Why ${d.title}?`, `${t.breakdown.score}% match\n\n${why}`, [
    { text: 'Not for me', style: 'destructive', onPress: () => void upsert({ notInterested: true, watchlist: false }) },
    { text: t.user?.watchlist ? 'Close' : 'Add to Watchlist', onPress: t.user?.watchlist ? undefined : () => void upsert({ watchlist: true }) },
    { text: 'Open', onPress: () => openTitle(d.mediaType, d.id) },
  ]);
}

export function Poster({ path, width, style }: { path?: string | null; width: number; style?: StyleProp<ViewStyle> }) {
  const h = width * 1.5;
  return (
    <View style={[styles.poster, { width, height: h }, style]}>
      {path ? (
        <Image source={{ uri: imageUrl(path, width > 150 ? 'w500' : 'w342') }} style={{ width, height: h }} contentFit="cover" transition={150} cachePolicy="disk" />
      ) : (
        <View style={styles.posterFallback}>
          <Ionicons name="film-outline" size={width / 3} color={C.muted} />
        </View>
      )}
    </View>
  );
}

export function AvailabilityPill({ cls, compact }: { cls: AvailabilityClass; compact?: boolean }) {
  const color = AVAIL_COLOR[cls];
  return (
    <View style={[styles.pill, { backgroundColor: `${color}1F` }]}>
      <View style={[styles.dot, { backgroundColor: color }]} />
      {!compact && <Text style={[styles.pillText, { color }]}>{CLASS_SHORT[cls]}</Text>}
    </View>
  );
}

/** Words for a match score (the exact percentage is always shown too). */
export function matchWord(score: number): string {
  if (score >= 90) return 'Excellent match';
  if (score >= 80) return 'Strong match';
  if (score >= 70) return 'Good match';
  if (score >= 55) return 'Fair match';
  return 'Weak match';
}

/** Match colors are gold (green is reserved for "on your services"). */
export function matchColor(score: number): string {
  return score >= 70 ? C.accent : score >= 55 ? '#C9A45A' : C.muted;
}

/** Personal match score: "92% · Excellent match" (compact: "92% match"). */
export function ScoreBadge({ score, compact }: { score: number; compact?: boolean }) {
  const color = matchColor(score);
  return (
    <View style={[styles.score, { backgroundColor: `${color}1F` }]} accessibilityLabel={`${score} percent, ${matchWord(score)}`}>
      <Text style={[styles.scoreText, { color }]}>
        {score}%<Text style={[styles.scoreLabel, { color }]}>{compact ? ' match' : ` · ${matchWord(score)}`}</Text>
      </Text>
    </View>
  );
}

/**
 * Where to watch, at a glance: the service's logo and name when it's yours ("HBO Max"),
 * otherwise what kind of option it is ("Free with ads · Pluto TV", "Rent").
 */
export function ProviderBadge({ t, compact }: { t: ScoredTitle; compact?: boolean }) {
  const a = t.availability;
  const top = a.offers[0];
  const color = AVAIL_COLOR[a.best];
  const name = top ? (top.displayName ?? top.providerName).replace(/\s+with\s+ads$/i, '').trim() : '';
  const label =
    a.best === 'included'
      ? name
      : a.best === 'free_ads'
        ? `Free · ${name}`
        : a.best === 'channel'
          ? `Add-on · ${name}`
          : a.best === 'not_subscribed'
            ? `Not on yours`
            : a.best === 'rent' || a.best === 'buy'
              ? CLASS_SHORT[a.best]
              : 'Not streaming';
  const logo = top?.displayLogo ?? top?.logoPath;
  return (
    <View style={styles.providerBadge}>
      {logo && (a.best === 'included' || a.best === 'free_ads' || a.best === 'channel') ? (
        <Image source={{ uri: imageUrl(logo, 'w92') }} style={styles.providerLogo} />
      ) : (
        <View style={[styles.dot, { backgroundColor: color, marginRight: 2 }]} />
      )}
      <Text style={[styles.providerText, { color: a.best === 'included' ? C.text : color }, compact && { fontSize: 12 }]} numberOfLines={1}>
        {label}
      </Text>
      {a.best === 'included' && !compact ? <Ionicons name="checkmark-circle" size={13} color={C.ok} style={{ marginLeft: 4 }} /> : null}
    </View>
  );
}

export function TitleCard({ t, width = 128 }: { t: ScoredTitle; width?: number; showScore?: boolean }) {
  const d = t.detail;
  return (
    <Pressable
      onPress={() => openTitle(d.mediaType, d.id)}
      onLongPress={() => titleMenu(t)}
      accessibilityHint="Long-press for why it was picked, Not for me, or Add to Watchlist"
      style={({ pressed }) => [{ width, opacity: pressed ? 0.75 : 1 }]}
    >
      <View>
        <Poster path={d.posterPath} width={width} />
        {isSeen(t.user) && <SeenMark />}
        <PosterRating t={t} />
      </View>
      <Text numberOfLines={2} style={styles.cardTitle}>
        {d.title}
      </Text>
      <View style={{ marginTop: 4 }}>
        <ProviderBadge t={t} compact />
      </View>
      <Text style={[styles.cardMeta, { color: matchColor(t.breakdown.score) }]}>
        {t.breakdown.score}% match
        <Text style={styles.cardMeta}>{d.year ? `  ·  ${d.year}` : ''}</Text>
      </Text>
    </Pressable>
  );
}

export function TitleRow({ title, subtitle, items, onMore }: { title: string; subtitle?: string; items: ScoredTitle[]; onMore?: () => void }) {
  return (
    <View style={{ marginBottom: 30 }}>
      <View style={styles.rowHeader}>
        <View style={{ flex: 1 }}>
          <Text style={T.h2}>{title}</Text>
          {subtitle ? <Text style={[T.small, { marginTop: 2 }]}>{subtitle}</Text> : null}
        </View>
        {onMore && (
          <Pressable onPress={onMore} hitSlop={10}>
            <Text style={{ color: C.accent, fontWeight: '600' }}>More</Text>
          </Pressable>
        )}
      </View>
      <FlatList
        horizontal
        data={items}
        keyExtractor={(t) => t.key}
        renderItem={({ item }) => <TitleCard t={item} />}
        ItemSeparatorComponent={() => <View style={{ width: 14 }} />}
        contentContainerStyle={{ paddingHorizontal: S.pad }}
        showsHorizontalScrollIndicator={false}
      />
    </View>
  );
}

/** Small "seen" eye on a poster. */
export function SeenMark() {
  return (
    <View style={styles.seenMark} accessibilityLabel="Seen">
      <Ionicons name="checkmark" size={13} color="#020A26" />
      <Text style={styles.seenMarkText}>Seen</Text>
    </View>
  );
}

/** One-tap Seen it / Not seen toggle for list rows. */
export function SeenButton({ t, iconOnly }: { t: ScoredTitle; iconOnly?: boolean }) {
  const [seen, setSeenState] = React.useState(isSeen(t.user));
  const [busy, setBusy] = React.useState(false);
  const apply = async (next: boolean) => {
    setSeenState(next);
    setBusy(true);
    try {
      await setSeen(t.detail, next);
    } catch {
      setSeenState(!next);
    } finally {
      setBusy(false);
    }
  };
  const toggle = () => {
    if (seen && t.user?.rating) {
      Alert.alert('Mark as not seen?', `This also removes your rating of ${t.user.rating}/10.`, [
        { text: 'Cancel', style: 'cancel' },
        { text: 'Mark not seen', style: 'destructive', onPress: () => apply(false) },
      ]);
    } else apply(!seen);
  };
  return (
    <Pressable onPress={toggle} disabled={busy} hitSlop={10} accessibilityRole="button" accessibilityLabel={seen ? 'Seen. Tap to mark not seen' : 'Mark as seen'} style={({ pressed }) => [styles.seenButton, iconOnly && { minWidth: 38, width: 38, height: 38, paddingHorizontal: 0 }, seen && styles.seenButtonOn, pressed && { opacity: 0.6 }]}>
      <Ionicons name={seen ? 'checkmark-circle' : 'eye-outline'} size={iconOnly ? 18 : 14} color={seen ? C.ok : C.muted} />
      {iconOnly ? null : <Text style={[styles.seenButtonText, seen && { color: C.ok }]}>{seen ? 'Seen' : 'Seen it?'}</Text>}
    </Pressable>
  );
}

/** Full-width list row for search results / watchlist. `compact` fits 5–6 on a phone screen (Search). */
export function TitleListItem({ t, right, footer, compact }: { t: ScoredTitle; right?: React.ReactNode; footer?: React.ReactNode; compact?: boolean }) {
  const d = t.detail;
  if (compact) {
    const imdb = t.ratings?.imdbRating ?? t.detail.tmdbRating;
    const rating = imdb != null ? imdb.toFixed(1) : '';
    return (
      <Pressable onPress={() => openTitle(d.mediaType, d.id)} style={({ pressed }) => [styles.listItem, { padding: 8, marginBottom: 6, alignItems: 'center' }, pressed && { backgroundColor: C.cardHi }]}>
        <Poster path={d.posterPath} width={46} />
        <View style={{ flex: 1, marginLeft: 12 }}>
          <Text style={[T.h3, { fontSize: 15.5 }]} numberOfLines={1}>
            {d.title}
          </Text>
          <Text style={[T.small, { marginTop: 1 }]} numberOfLines={1}>
            {[d.year, d.mediaType === 'tv' ? 'Series' : d.runtime ? `${d.runtime} min` : null, d.genres[0]?.name, rating ? `★ ${rating}` : null]
              .filter(Boolean)
              .join(' · ')}
          </Text>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 5, flexWrap: 'wrap' }}>
            <ScoreBadge score={t.breakdown.score} />
            <ProviderBadge t={t} />
          </View>
        </View>
        <View style={{ marginLeft: 8 }}>{right ?? <SeenButton t={t} iconOnly />}</View>
      </Pressable>
    );
  }
  return (
    <Pressable onPress={() => openTitle(d.mediaType, d.id)} style={({ pressed }) => [styles.listItem, pressed && { backgroundColor: C.cardHi }]}>
      <View style={{ alignItems: 'center' }}>
        <View>
          <Poster path={d.posterPath} width={76} />
          <PosterRating t={t} small />
        </View>
        <View style={{ marginTop: 8 }}>
          <SeenButton t={t} />
        </View>
      </View>
      <View style={{ flex: 1, marginLeft: 14 }}>
        <Text style={[T.h3, { fontSize: 16.5 }]} numberOfLines={2}>
          {d.title}
        </Text>
        <Text style={[T.small, { marginTop: 3 }]} numberOfLines={1}>
          {[d.year, d.mediaType === 'tv' ? 'Series' : d.runtime ? `${d.runtime} min` : null, d.genres.slice(0, 2).map((g) => g.name).join(', ')]
            .filter(Boolean)
            .join('  ·  ')}
        </Text>
        <View style={{ marginTop: 8 }}>
          <ProviderBadge t={t} />
        </View>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 8 }}>
          <ScoreBadge score={t.breakdown.score} />
        </View>
        {t.explanation[0] ? (
          <Text style={[T.small, { marginTop: 8, color: C.textDim, lineHeight: 18 }]} numberOfLines={2}>
            {t.explanation[0]}
          </Text>
        ) : null}
        {footer}
      </View>
      {right}
    </Pressable>
  );
}

/** Published ratings in short form: "IMDb 7.7 · RT 94%", or TMDB's when IMDb isn't known. */
export function publicRatingText(t: Pick<ScoredTitle, 'ratings' | 'detail'>, short = false): string {
  const parts: string[] = [];
  const imdb = t.ratings?.imdbRating;
  if (imdb != null) parts.push(`IMDb ${imdb.toFixed(1)}`);
  const rt = t.ratings?.rottenTomatoes;
  if (rt && !(short && parts.length)) parts.push(`RT ${rt}`);
  if (!parts.length && t.detail.tmdbRating) parts.push(`TMDB ${t.detail.tmdbRating.toFixed(1)}`);
  return parts.join(' · ');
}

/** A star and the published ratings, next to a title. */
export function PublicRatings({ t, short, style }: { t: Pick<ScoredTitle, 'ratings' | 'detail'>; short?: boolean; style?: StyleProp<ViewStyle> }) {
  const text = publicRatingText(t, short);
  if (!text) return null;
  return (
    <View style={[{ flexDirection: 'row', alignItems: 'center' }, style]} accessibilityLabel={`Published ratings: ${text}`}>
      <Ionicons name="star" size={short ? 11 : 13} color={C.accent} />
      <Text style={{ color: C.text, fontSize: short ? 12 : 13, fontWeight: '700', marginLeft: 4 }} numberOfLines={1}>
        {text}
      </Text>
    </View>
  );
}

/** The published rating on a poster's top-right corner (IMDb, or TMDB when IMDb isn't known). */
export function PosterRating({ t, small }: { t: Pick<ScoredTitle, 'ratings' | 'detail'>; small?: boolean }) {
  const imdb = t.ratings?.imdbRating;
  const text = imdb != null ? `IMDb ${imdb.toFixed(1)}` : t.detail.tmdbRating ? `TMDB ${t.detail.tmdbRating.toFixed(1)}` : '';
  if (!text) return null;
  return (
    <View style={[styles.posterRating, small && { top: 4, right: 4, paddingHorizontal: 5 }]} accessibilityLabel={`Published rating: ${text}`}>
      <Ionicons name="star" size={small ? 9 : 10} color={C.accent} />
      <Text style={[styles.posterRatingText, small && { fontSize: 10 }]} numberOfLines={1}>
        {text}
      </Text>
    </View>
  );
}

export function RatingsInline({ t }: { t: ScoredTitle }) {
  // One rating in lists (IMDb when known, otherwise TMDB); the title page shows both.
  const imdb = t.ratings?.imdbRating;
  const text = imdb != null ? `IMDb ${imdb.toFixed(1)}` : t.detail.tmdbRating ? `TMDB ${t.detail.tmdbRating.toFixed(1)}` : '';
  return (
    <Text style={T.small} numberOfLines={1}>
      {text}
    </Text>
  );
}

export function Chip({ label, selected, onPress, onLongPress, icon, color }: { label: string; selected?: boolean; onPress?: () => void; onLongPress?: () => void; icon?: IconName; color?: string }) {
  const c = color ?? C.accent;
  return (
    <Pressable
      onPress={onPress}
      onLongPress={onLongPress}
      style={({ pressed }) => [
        styles.chip,
        selected && { backgroundColor: `${c}26`, borderColor: c },
        pressed && { opacity: 0.7 },
      ]}
    >
      {icon && <Ionicons name={icon} size={14} color={selected ? c : C.textDim} style={{ marginRight: 4 }} />}
      <Text style={[styles.chipText, selected && { color: c }]}>{label}</Text>
    </Pressable>
  );
}

export function Button({
  label,
  onPress,
  icon,
  kind = 'primary',
  disabled,
  loading,
  style,
}: {
  label: string;
  onPress?: () => void;
  icon?: IconName;
  kind?: 'primary' | 'secondary' | 'ghost' | 'danger';
  disabled?: boolean;
  loading?: boolean;
  style?: StyleProp<ViewStyle>;
}) {
  const bg = kind === 'primary' ? C.accent : kind === 'danger' ? `${C.danger}22` : kind === 'secondary' ? C.card : 'transparent';
  const fg = kind === 'primary' ? '#1A1200' : kind === 'danger' ? C.danger : C.text;
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled || loading}
      style={({ pressed }) => [styles.button, { backgroundColor: bg, opacity: disabled ? 0.4 : pressed ? 0.75 : 1 }, kind === 'secondary' && { borderWidth: 1, borderColor: C.border }, style]}
    >
      {loading ? <ActivityIndicator color={fg} size="small" /> : icon ? <Ionicons name={icon} size={18} color={fg} style={{ marginRight: 6 }} /> : null}
      <Text style={{ color: fg, fontWeight: '700', fontSize: 15 }}>{label}</Text>
    </Pressable>
  );
}

export function IconButton({ icon, onPress, active, label, color }: { icon: IconName; onPress: () => void; active?: boolean; label?: string; color?: string }) {
  const c = active ? (color ?? C.accent) : C.textDim;
  return (
    <Pressable onPress={onPress} hitSlop={8} style={({ pressed }) => [styles.iconButton, active && { borderColor: c, backgroundColor: `${c}1F` }, pressed && { opacity: 0.6 }]}>
      <Ionicons name={icon} size={20} color={c} />
      {label ? <Text style={[styles.iconLabel, { color: c }]}>{label}</Text> : null}
    </Pressable>
  );
}

export function Card({ children, style }: { children: React.ReactNode; style?: StyleProp<ViewStyle> }) {
  return <View style={[styles.card, style]}>{children}</View>;
}

export function SectionTitle({ children, style }: { children: React.ReactNode; style?: StyleProp<ViewStyle> }) {
  return (
    <View style={[{ marginTop: 22, marginBottom: 10 }, style]}>
      <Text style={T.label}>{children}</Text>
    </View>
  );
}

export function ToggleRow({ label, help, value, onChange }: { label: string; help?: string; value: boolean; onChange: (v: boolean) => void }) {
  return (
    <View style={styles.toggleRow}>
      <View style={{ flex: 1, paddingRight: 12 }}>
        <Text style={{ color: C.text, fontSize: 15, fontWeight: '600' }}>{label}</Text>
        {help ? <Text style={[T.small, { marginTop: 2 }]}>{help}</Text> : null}
      </View>
      <Switch value={value} onValueChange={onChange} trackColor={{ true: C.accentDim, false: C.border }} thumbColor={value ? C.accent : '#888'} />
    </View>
  );
}

export function Input(props: TextInputProps) {
  return <TextInput placeholderTextColor={C.muted} {...props} style={[styles.input, props.style]} />;
}

/**
 * − value +. Hold − or + to keep going (faster the longer you hold). With `typeable`, tap the
 * value to type a number instead.
 */
export function Stepper({
  value,
  onChange,
  min,
  max,
  step = 1,
  format,
  typeable,
  placeholder,
}: {
  value: number | undefined;
  onChange: (v: number | undefined) => void;
  min: number;
  max: number;
  step?: number;
  format?: (v: number) => string;
  typeable?: boolean;
  placeholder?: string;
}) {
  const show = value === undefined ? 'Any' : format ? format(value) : String(value);
  // The latest value, for the repeat timer (which outlives renders).
  const cur = React.useRef(value);
  React.useEffect(() => {
    cur.current = value;
  }, [value]);
  const timer = React.useRef<ReturnType<typeof setTimeout> | null>(null);
  const [typing, setTyping] = React.useState<string | null>(null);
  const move = (dir: -1 | 1, times = 1) => {
    const v = cur.current;
    let n: number | undefined;
    if (dir < 0) {
      if (v === undefined) return;
      n = +(v - step * times).toFixed(2);
      if (n < min) n = undefined;
    } else {
      n = v === undefined ? (typeable ? max : min) : Math.min(max, +(v + step * times).toFixed(2));
    }
    cur.current = n;
    onChange(n);
  };
  const stop = () => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = null;
  };
  // Holding: after a short pause it repeats, then moves 5 steps at a time, then 10.
  const hold = (dir: -1 | 1) => {
    stop();
    let count = 0;
    const tick = () => {
      count++;
      move(dir, count > 25 ? 10 : count > 10 ? 5 : 1);
      timer.current = setTimeout(tick, 90);
    };
    timer.current = setTimeout(tick, 350);
  };
  React.useEffect(() => stop, []);
  const commit = () => {
    const n = Number((typing ?? '').trim());
    setTyping(null);
    if (!(typing ?? '').trim()) return onChange(undefined);
    if (Number.isFinite(n)) onChange(Math.max(min, Math.min(max, Math.round(n / step) * step)));
  };
  return (
    <View style={styles.stepper}>
      <Pressable onPress={() => move(-1)} onLongPress={() => hold(-1)} delayLongPress={300} onPressOut={stop} hitSlop={8} style={styles.stepBtn} accessibilityRole="button" accessibilityLabel="Less">
        <Ionicons name="remove" size={18} color={C.text} />
      </Pressable>
      {typing !== null ? (
        <TextInput
          value={typing}
          onChangeText={(t) => setTyping(t.replace(/[^0-9.]/g, ''))}
          onSubmitEditing={commit}
          onBlur={commit}
          autoFocus
          keyboardType="number-pad"
          returnKeyType="done"
          maxLength={6}
          placeholder={placeholder}
          placeholderTextColor={C.muted}
          selectTextOnFocus
          style={{ color: C.text, minWidth: 64, textAlign: 'center', fontWeight: '600', paddingVertical: 4 }}
        />
      ) : (
        <Pressable disabled={!typeable} onPress={() => setTyping(value === undefined ? '' : String(value))} accessibilityRole={typeable ? 'button' : undefined} accessibilityLabel={typeable ? `${show}. Tap to type` : undefined}>
          <Text style={{ color: C.text, minWidth: 64, textAlign: 'center', fontWeight: '600', textDecorationLine: typeable ? 'underline' : 'none' }}>{show}</Text>
        </Pressable>
      )}
      <Pressable onPress={() => move(1)} onLongPress={() => hold(1)} delayLongPress={300} onPressOut={stop} hitSlop={8} style={styles.stepBtn} accessibilityRole="button" accessibilityLabel="More">
        <Ionicons name="add" size={18} color={C.text} />
      </Pressable>
    </View>
  );
}

export function Loading({ label }: { label?: string }) {
  return (
    <View style={{ padding: 40, alignItems: 'center' }}>
      <ActivityIndicator color={C.accent} />
      {label ? <Text style={[T.small, { marginTop: 10 }]}>{label}</Text> : null}
    </View>
  );
}

export function Empty({ icon = 'film-outline', title, body, action }: { icon?: IconName; title: string; body?: string; action?: React.ReactNode }) {
  return (
    <View style={{ padding: 32, alignItems: 'center' }}>
      <Ionicons name={icon} size={42} color={C.muted} />
      <Text style={[T.h3, { marginTop: 12, textAlign: 'center' }]}>{title}</Text>
      {body ? <Text style={[T.body, { textAlign: 'center', marginTop: 6 }]}>{body}</Text> : null}
      {action ? <View style={{ marginTop: 16 }}>{action}</View> : null}
    </View>
  );
}

/** Friendly error with a shortcut to the key settings when it's an auth problem. */
export function ErrorBox({ error, onRetry }: { error: Error; onRetry?: () => void }) {
  const auth = error instanceof ApiError && error.kind === 'auth';
  const offline = error instanceof ApiError && error.kind === 'network';
  return (
    <Card style={{ margin: S.pad, borderColor: `${C.danger}66` }}>
      <View style={{ flexDirection: 'row', alignItems: 'center' }}>
        <Ionicons name={offline ? 'cloud-offline-outline' : 'alert-circle-outline'} size={22} color={C.danger} />
        <Text style={[T.h3, { marginLeft: 8, flex: 1 }]}>{auth ? 'API key needed' : offline ? 'You appear to be offline' : 'Something went wrong'}</Text>
      </View>
      <Text style={[T.body, { marginTop: 8 }]}>{error.message}</Text>
      <View style={{ flexDirection: 'row', gap: 10, marginTop: 12 }}>
        {auth && <Button label="Configure keys" icon="key-outline" onPress={() => router.push('/settings/keys')} />}
        {onRetry && <Button label="Retry" kind="secondary" icon="refresh" onPress={onRetry} />}
      </View>
    </Card>
  );
}

export function Notes({ notes }: { notes: string[] }) {
  if (!notes.length) return null;
  return (
    <View style={{ marginHorizontal: S.pad, marginBottom: 10 }}>
      {notes.map((n, i) => (
        <View key={i} style={{ flexDirection: 'row', marginTop: 4 }}>
          <Ionicons name="information-circle-outline" size={15} color={C.warn} style={{ marginTop: 2 }} />
          <Text style={[T.small, { marginLeft: 6, flex: 1, color: C.textDim }]}>{n}</Text>
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  posterFallback: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  seenMark: { position: 'absolute', top: 6, left: 6, flexDirection: 'row', alignItems: 'center', backgroundColor: C.ok, borderRadius: 999, paddingHorizontal: 7, paddingVertical: 3, gap: 2 },
  posterRating: { position: 'absolute', top: 6, right: 6, flexDirection: 'row', alignItems: 'center', gap: 3, backgroundColor: '#020A26D9', borderRadius: 999, paddingHorizontal: 7, paddingVertical: 3, borderWidth: StyleSheet.hairlineWidth, borderColor: '#FFFFFF33' },
  posterRatingText: { color: '#FFFFFF', fontSize: 11, fontWeight: '800' },
  seenMarkText: { color: '#020A26', fontSize: 11.5, fontWeight: '800' },
  seenButton: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', minHeight: 30, minWidth: 74, borderWidth: StyleSheet.hairlineWidth, borderColor: '#FFFFFF26', borderRadius: 999, paddingHorizontal: 8, backgroundColor: 'transparent' },
  seenButtonOn: { borderColor: `${C.ok}66`, backgroundColor: 'transparent' },
  seenButtonText: { color: C.muted, fontSize: 12, fontWeight: '600', marginLeft: 3 },
  poster: { borderRadius: 8, backgroundColor: C.card, overflow: 'hidden', borderWidth: StyleSheet.hairlineWidth, borderColor: '#FFFFFF1A' },
  pill: { flexDirection: 'row', alignItems: 'center', borderRadius: 999, paddingHorizontal: 8, paddingVertical: 3, alignSelf: 'flex-start' },
  providerBadge: { flexDirection: 'row', alignItems: 'center', gap: 6, alignSelf: 'flex-start', maxWidth: '100%' },
  providerLogo: { width: 18, height: 18, borderRadius: 4 },
  providerText: { fontSize: 13, fontWeight: '600', flexShrink: 1 },
  scoreLabel: { fontSize: 12, fontWeight: '600' },
  dot: { width: 7, height: 7, borderRadius: 4 },
  pillText: { fontSize: 11, fontWeight: '700', marginLeft: 5 },
  score: { borderRadius: 999, paddingHorizontal: 8, paddingVertical: 3, alignSelf: 'flex-start' },
  scoreText: { fontSize: 13, fontWeight: '800' },
  cardTitle: { color: C.text, fontSize: 13.5, fontWeight: '600', marginTop: 9, lineHeight: 18 },
  cardMeta: { color: C.muted, fontSize: 12, fontWeight: '600', marginTop: 3 },
  rowHeader: { flexDirection: 'row', alignItems: 'flex-end', paddingHorizontal: S.pad, marginBottom: 12 },
  listItem: { flexDirection: 'row', padding: 12, marginHorizontal: S.pad, marginBottom: 10, backgroundColor: C.surface, borderRadius: 16 },
  chip: { flexDirection: 'row', alignItems: 'center', minHeight: 36, paddingHorizontal: 13, paddingVertical: 7, borderRadius: 999, borderWidth: 1, borderColor: C.border, backgroundColor: C.surface },
  chipText: { color: C.textDim, fontSize: 13, fontWeight: '600' },
  button: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', paddingHorizontal: 16, paddingVertical: 12, borderRadius: 12 },
  iconButton: { alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: C.border, borderRadius: 12, paddingVertical: 8, paddingHorizontal: 10, minWidth: 56, backgroundColor: C.surface },
  iconLabel: { fontSize: 11, fontWeight: '600', marginTop: 3 },
  card: { backgroundColor: C.surface, borderRadius: 16, padding: 16, borderWidth: StyleSheet.hairlineWidth, borderColor: '#FFFFFF14' },
  toggleRow: { flexDirection: 'row', alignItems: 'center', paddingVertical: 12, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: C.border },
  input: { backgroundColor: C.card, color: C.text, borderRadius: 12, paddingHorizontal: 14, paddingVertical: 11, fontSize: 15, borderWidth: 1, borderColor: C.border },
  stepper: { flexDirection: 'row', alignItems: 'center', backgroundColor: C.card, borderRadius: 10, borderWidth: 1, borderColor: C.border },
  stepBtn: { padding: 8 },
});

/** A small two- or three-way switch of plain labels (same look as SeenSegment). */
export function Segment<T extends string>({ value, options, onChange, style }: { value: T; options: [T, string][]; onChange: (v: T) => void; style?: StyleProp<ViewStyle> }) {
  return (
    <View style={[segStyles.segment, style]} accessibilityRole="radiogroup">
      {options.map(([k, label]) => {
        const on = value === k;
        return (
          <Pressable
            key={k}
            onPress={() => onChange(k)}
            accessibilityRole="radio"
            accessibilityState={{ selected: on }}
            style={({ pressed }) => [segStyles.segmentItem, on && segStyles.segmentItemOn, pressed && { opacity: 0.7 }]}
          >
            <Text style={[segStyles.segmentText, on && { color: '#1A1200' }]}>{label}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}

export type SeenMode = 'unwatched' | 'watched' | 'any';

/** Three-way "Not seen | Seen | All" selector (one connected control, not a toggle). */
export function SeenSegment({ value, onChange, style }: { value: SeenMode; onChange: (v: SeenMode) => void; style?: StyleProp<ViewStyle> }) {
  const opts: [SeenMode, string, IconName][] = [
    ['unwatched', 'Not seen', 'eye-off-outline'],
    ['watched', 'Seen', 'eye-outline'],
    ['any', 'All', 'albums-outline'],
  ];
  return (
    <View style={[segStyles.segment, style]} accessibilityRole="radiogroup">
      {opts.map(([k, label, icon]) => {
        const on = value === k;
        return (
          <Pressable
            key={k}
            onPress={() => onChange(k)}
            accessibilityRole="radio"
            accessibilityState={{ selected: on }}
            style={({ pressed }) => [segStyles.segmentItem, on && segStyles.segmentItemOn, pressed && { opacity: 0.7 }]}
          >
            <Ionicons name={icon} size={14} color={on ? '#1A1200' : C.textDim} />
            <Text style={[segStyles.segmentText, on && { color: '#1A1200' }]}>{label}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}

const segStyles = StyleSheet.create({
  segment: { flexDirection: 'row', backgroundColor: C.card, borderRadius: 12, borderWidth: 1, borderColor: C.border, padding: 3 },
  segmentItem: { flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', paddingVertical: 8, borderRadius: 9, gap: 5 },
  segmentItemOn: { backgroundColor: C.accent },
  segmentText: { color: C.textDim, fontWeight: '700', fontSize: 13 },
});

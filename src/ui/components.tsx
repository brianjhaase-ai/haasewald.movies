import { Ionicons } from '@expo/vector-icons';
import { Image } from 'expo-image';
import { router } from 'expo-router';
import React from 'react';
import {
  ActivityIndicator,
  Alert,
  FlatList,
  Pressable,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  View,
  type StyleProp,
  type TextInputProps,
  type ViewStyle,
} from 'react-native';
import { CLASS_SHORT } from '@/lib/availability';
import { ApiError } from '@/lib/cache';
import { imageUrl } from '@/lib/api/tmdb';
import { setSeen, type ScoredTitle } from '@/lib/engine';
import { isSeen } from '@/lib/seen';
import type { AvailabilityClass, MediaType } from '@/lib/types';
import { AVAIL_COLOR, C, S, T } from './theme';

export type IconName = React.ComponentProps<typeof Ionicons>['name'];

export function openTitle(mediaType: MediaType, id: number) {
  router.push({ pathname: '/title/[type]/[id]', params: { type: mediaType, id: String(id) } });
}

export function Poster({ path, width, style }: { path?: string | null; width: number; style?: StyleProp<ViewStyle> }) {
  const h = width * 1.5;
  return (
    <View style={[{ width, height: h, borderRadius: 10, backgroundColor: C.card, overflow: 'hidden' }, style]}>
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
    <View style={[styles.pill, { borderColor: color, backgroundColor: `${color}22` }]}>
      <View style={[styles.dot, { backgroundColor: color }]} />
      {!compact && <Text style={[styles.pillText, { color }]}>{CLASS_SHORT[cls]}</Text>}
    </View>
  );
}

export function ScoreBadge({ score }: { score: number }) {
  const color = score >= 70 ? C.ok : score >= 50 ? C.accent : C.muted;
  return (
    <View style={[styles.score, { borderColor: color }]}>
      <Text style={[styles.scoreText, { color }]}>{score}</Text>
    </View>
  );
}

export function TitleCard({ t, width = 128, showScore = true }: { t: ScoredTitle; width?: number; showScore?: boolean }) {
  const d = t.detail;
  return (
    <Pressable onPress={() => openTitle(d.mediaType, d.id)} style={({ pressed }) => [{ width, opacity: pressed ? 0.7 : 1 }]}>
      <View>
        <Poster path={d.posterPath} width={width} />
        {showScore && (
          <View style={{ position: 'absolute', top: 6, right: 6 }}>
            <ScoreBadge score={t.breakdown.score} />
          </View>
        )}
        <View style={{ position: 'absolute', bottom: 6, left: 6 }}>
          <AvailabilityPill cls={t.availability.best} compact={width < 110} />
        </View>
        {isSeen(t.user) && <SeenMark />}
      </View>
      <Text numberOfLines={2} style={styles.cardTitle}>
        {d.title}
      </Text>
      <Text style={styles.cardMeta} numberOfLines={1}>
        {[d.year, d.mediaType === 'tv' ? 'TV' : d.runtime ? `${d.runtime}m` : null].filter(Boolean).join(' · ')}
        {t.availability.includedProviders[0] ? ` · ${t.availability.includedProviders[0]}` : ''}
      </Text>
    </Pressable>
  );
}

export function TitleRow({ title, subtitle, items, onMore }: { title: string; subtitle?: string; items: ScoredTitle[]; onMore?: () => void }) {
  return (
    <View style={{ marginBottom: 26 }}>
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
        ItemSeparatorComponent={() => <View style={{ width: 12 }} />}
        contentContainerStyle={{ paddingHorizontal: S.pad }}
        showsHorizontalScrollIndicator={false}
      />
    </View>
  );
}

/** Full-width list row for search results / watchlist. */
/** Small "seen" eye on a poster. */
export function SeenMark() {
  return (
    <View style={styles.seenMark}>
      <Ionicons name="eye" size={13} color="#09090D" />
    </View>
  );
}

/** One-tap Seen it / Not seen toggle for list rows. */
export function SeenButton({ t }: { t: ScoredTitle }) {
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
    <Pressable onPress={toggle} disabled={busy} hitSlop={8} style={({ pressed }) => [styles.seenButton, seen && styles.seenButtonOn, pressed && { opacity: 0.6 }]}>
      <Ionicons name={seen ? 'eye' : 'eye-outline'} size={15} color={seen ? C.ok : C.textDim} />
      <Text style={[styles.seenButtonText, seen && { color: C.ok }]}>{seen ? 'Seen' : 'Seen it?'}</Text>
    </Pressable>
  );
}

export function TitleListItem({ t, right, footer }: { t: ScoredTitle; right?: React.ReactNode; footer?: React.ReactNode }) {
  const d = t.detail;
  return (
    <Pressable onPress={() => openTitle(d.mediaType, d.id)} style={({ pressed }) => [styles.listItem, pressed && { backgroundColor: C.cardHi }]}>
      <View>
        <Poster path={d.posterPath} width={70} />
        <View style={{ marginTop: 8, alignItems: 'center' }}>
          <SeenButton t={t} />
        </View>
      </View>
      <View style={{ flex: 1, marginLeft: 12 }}>
        <View style={{ flexDirection: 'row', alignItems: 'flex-start' }}>
          <Text style={[T.h3, { flex: 1 }]} numberOfLines={2}>
            {d.title}
          </Text>
          <ScoreBadge score={t.breakdown.score} />
        </View>
        <Text style={[T.small, { marginTop: 2 }]} numberOfLines={1}>
          {[d.year, d.mediaType === 'tv' ? 'TV series' : d.runtime ? `${d.runtime} min` : null, d.genres.slice(0, 2).map((g) => g.name).join(', ')]
            .filter(Boolean)
            .join(' · ')}
        </Text>
        <View style={{ flexDirection: 'row', alignItems: 'center', marginTop: 6, flexWrap: 'wrap', gap: 6 }}>
          <AvailabilityPill cls={t.availability.best} />
          {t.availability.includedProviders.length > 0 && (
            <Text style={[T.small, { color: C.ok }]} numberOfLines={1}>
              {t.availability.includedProviders.slice(0, 2).join(', ')}
            </Text>
          )}
          <RatingsInline t={t} />
        </View>
        {t.explanation[0] ? (
          <Text style={[T.small, { marginTop: 6, color: C.textDim }]} numberOfLines={2}>
            {t.explanation[0]}
          </Text>
        ) : null}
        {footer}
      </View>
      {right}
    </Pressable>
  );
}

export function RatingsInline({ t }: { t: ScoredTitle }) {
  return (
    <Text style={T.small}>
      {t.ratings?.imdbRating != null ? `IMDb ${t.ratings.imdbRating.toFixed(1)} · ` : ''}
      {t.detail.tmdbRating ? `TMDB ${t.detail.tmdbRating.toFixed(1)}` : ''}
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
  const fg = kind === 'primary' ? '#1A1407' : kind === 'danger' ? C.danger : C.text;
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

export function Stepper({ value, onChange, min, max, step = 1, format }: { value: number | undefined; onChange: (v: number | undefined) => void; min: number; max: number; step?: number; format?: (v: number) => string }) {
  const show = value === undefined ? 'Any' : format ? format(value) : String(value);
  const dec = () => {
    if (value === undefined) return;
    const n = +(value - step).toFixed(2);
    onChange(n < min ? undefined : n);
  };
  const inc = () => {
    const n = value === undefined ? min : +(value + step).toFixed(2);
    onChange(Math.min(max, n));
  };
  return (
    <View style={styles.stepper}>
      <Pressable onPress={dec} hitSlop={8} style={styles.stepBtn}>
        <Ionicons name="remove" size={18} color={C.text} />
      </Pressable>
      <Text style={{ color: C.text, minWidth: 64, textAlign: 'center', fontWeight: '600' }}>{show}</Text>
      <Pressable onPress={inc} hitSlop={8} style={styles.stepBtn}>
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
  seenMark: { position: 'absolute', top: 6, left: 6, backgroundColor: C.ok, borderRadius: 10, paddingHorizontal: 5, paddingVertical: 3 },
  seenButton: { flexDirection: 'row', alignItems: 'center', borderWidth: 1, borderColor: C.border, borderRadius: 999, paddingHorizontal: 7, paddingVertical: 4, backgroundColor: C.card },
  seenButtonOn: { borderColor: C.ok, backgroundColor: `${C.ok}1F` },
  seenButtonText: { color: C.textDim, fontSize: 11, fontWeight: '700', marginLeft: 3 },
  pill: { flexDirection: 'row', alignItems: 'center', borderWidth: 1, borderRadius: 999, paddingHorizontal: 7, paddingVertical: 2.5, alignSelf: 'flex-start' },
  dot: { width: 7, height: 7, borderRadius: 4 },
  pillText: { fontSize: 11, fontWeight: '700', marginLeft: 5 },
  score: { minWidth: 32, height: 26, borderRadius: 8, borderWidth: 1.5, alignItems: 'center', justifyContent: 'center', backgroundColor: '#000000AA', paddingHorizontal: 4 },
  scoreText: { fontSize: 12, fontWeight: '800' },
  cardTitle: { color: C.text, fontSize: 13.5, fontWeight: '600', marginTop: 8 },
  cardMeta: { color: C.muted, fontSize: 12, marginTop: 2 },
  rowHeader: { flexDirection: 'row', alignItems: 'flex-end', paddingHorizontal: S.pad, marginBottom: 12 },
  listItem: { flexDirection: 'row', padding: 12, marginHorizontal: S.pad, marginBottom: 10, backgroundColor: C.surface, borderRadius: S.radius, borderWidth: 1, borderColor: C.border },
  chip: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 12, paddingVertical: 7, borderRadius: 999, borderWidth: 1, borderColor: C.border, backgroundColor: C.surface },
  chipText: { color: C.textDim, fontSize: 13, fontWeight: '600' },
  button: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', paddingHorizontal: 16, paddingVertical: 12, borderRadius: 12 },
  iconButton: { alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: C.border, borderRadius: 12, paddingVertical: 8, paddingHorizontal: 10, minWidth: 56, backgroundColor: C.surface },
  iconLabel: { fontSize: 11, fontWeight: '600', marginTop: 3 },
  card: { backgroundColor: C.surface, borderRadius: S.radius, padding: 14, borderWidth: 1, borderColor: C.border },
  toggleRow: { flexDirection: 'row', alignItems: 'center', paddingVertical: 12, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: C.border },
  input: { backgroundColor: C.card, color: C.text, borderRadius: 12, paddingHorizontal: 14, paddingVertical: 11, fontSize: 15, borderWidth: 1, borderColor: C.border },
  stepper: { flexDirection: 'row', alignItems: 'center', backgroundColor: C.card, borderRadius: 10, borderWidth: 1, borderColor: C.border },
  stepBtn: { padding: 8 },
});

export type SeenMode = 'unwatched' | 'watched' | 'any';

/** Three-way "Not seen | Seen | Both" selector (one connected control, not a toggle). */
export function SeenSegment({ value, onChange, style }: { value: SeenMode; onChange: (v: SeenMode) => void; style?: StyleProp<ViewStyle> }) {
  const opts: [SeenMode, string, IconName][] = [
    ['unwatched', 'Not seen', 'eye-off-outline'],
    ['watched', 'Seen', 'eye-outline'],
    ['any', 'Both', 'albums-outline'],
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
            <Ionicons name={icon} size={14} color={on ? '#1A1407' : C.textDim} />
            <Text style={[segStyles.segmentText, on && { color: '#1A1407' }]}>{label}</Text>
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

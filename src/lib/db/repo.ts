import { DEFAULT_AVAILABILITY_PREFS, withBlocked } from '../availability';
import type { FeatureVec } from '../recommend/features';
import type { FeatureOverride } from '../recommend/profile';
import { DEFAULT_WEIGHTS, type ScoreWeights } from '../recommend/score';
import type { SearchCriteria } from '../search/criteria';
import type { AvailabilityPrefs, BlockedService, MediaType, Subscription, UserTitle } from '../types';
import { emitChange } from '../events';
import { getDb } from './index';

// ---------------- Settings ----------------

export interface AppSettings {
  availability: AvailabilityPrefs;
  weights: ScoreWeights;
  aiModel: string;
  aiEnabled: boolean;
  /** Which AI answers when both are there: your Anthropic key ('claude', the default once a key is saved) or the phone's own free one. */
  aiProvider: 'claude' | 'phone';
  /** Pick for tonight: let Claude re-sort the queue by itself after every 3 skips (costs a little each time). Off: only when you tap Help me choose. */
  aiAutoSort: boolean;
  defaultMediaType: MediaType | 'both';
  hideWatched: boolean;
  /** Only suggest titles originally made in English (Home, Quick pick, Ask, Search). */
  englishOnly: boolean;
  onboarded: boolean;
  /** Household shared across phones (null when this phone isn't in one). */
  household: HouseholdSettings | null;
  /** Titles marked "Haven't seen it" in Mark What You've Seen, so they aren't shown again. */
  quickrateHidden: string[];
  /** Household this phone left while offline; its entry is removed on the next connection. */
  pendingLeave: string | null;
  /** Folder you chose for the automatic daily backup (Android content:// address), and its status. */
  autoBackup: { dir: string; dirName: string; last: string | null; error: string | null } | null;
  /** When the weekly "New on your services" notice on Home was last dismissed. */
  newNoticeDismissed: string | null;
  /** Letterboxd accounts kept in sync, keyed 'me' or 'p<personId>' for someone added on this phone. */
  letterboxd: Record<string, LetterboxdLink>;
}

export interface LetterboxdLink {
  user: string;
  last: string | null;
  error: string | null;
  /** Last result in words ("2 new ratings"). */
  summary?: string | null;
  /** Rating each title got from the last sync (key → 1–10), so a rating changed in the app is never overwritten. */
  synced: Record<string, number>;
}

export interface HouseholdSettings {
  code: string;
  myName: string;
  /** Watchlist keys that were on the shared list at the last sync (for 3-way merging). */
  knownWatchlist: string[];
  lastSync?: string | null;
  lastError?: string | null;
  /** Who put each shared watchlist item there (wlKey → name). */
  watchlistBy?: Record<string, string>;
}

export const AI_MODELS = [
  { id: 'claude-sonnet-5-5', label: 'Sonnet', note: 'Sonnet: the best picks and reasons. About 2¢ per request.' },
  { id: 'claude-haiku-5-5', label: 'Haiku', note: 'Haiku: fast and very cheap, about a tenth of a cent per request. Simpler picks.' },
];

export const DEFAULT_SETTINGS: AppSettings = {
  availability: DEFAULT_AVAILABILITY_PREFS,
  weights: DEFAULT_WEIGHTS,
  aiModel: 'claude-sonnet-5-5',
  aiEnabled: true,
  aiProvider: 'claude',
  aiAutoSort: false,
  defaultMediaType: 'movie',
  hideWatched: true,
  englishOnly: false,
  onboarded: false,
  household: null,
  quickrateHidden: [],
  pendingLeave: null,
  autoBackup: null,
  newNoticeDismissed: null,
  letterboxd: {},
};

let settingsCache: AppSettings | null = null;

export async function getSettings(): Promise<AppSettings> {
  if (settingsCache) return settingsCache;
  const db = await getDb();
  const rows = await db.getAllAsync<{ key: string; value: string }>('SELECT key, value FROM settings');
  const s: AppSettings = JSON.parse(JSON.stringify(DEFAULT_SETTINGS));
  for (const r of rows) {
    try {
      const v = JSON.parse(r.value);
      if (r.key === 'availability') s.availability = { ...DEFAULT_AVAILABILITY_PREFS, ...v };
      else if (r.key === 'weights') s.weights = { ...DEFAULT_WEIGHTS, ...v };
      else if (r.key in s) (s as unknown as Record<string, unknown>)[r.key] = v;
    } catch {
      // ignore malformed value, keep default
    }
  }
  // A model no longer offered (e.g. Opus from 2.0.x) becomes the default.
  if (!AI_MODELS.some((m) => m.id === s.aiModel)) s.aiModel = DEFAULT_SETTINGS.aiModel;
  settingsCache = s;
  return s;
}

const QUIET_KEYS = new Set(['household', 'pendingLeave', 'quickrateHidden', 'autoBackup', 'newNoticeDismissed', 'letterboxd']);

export async function updateSettings(patch: Partial<AppSettings>): Promise<AppSettings> {
  const db = await getDb();
  const cur = await getSettings();
  const next = { ...cur, ...patch };
  for (const [k, v] of Object.entries(patch)) {
    await db.runAsync('INSERT OR REPLACE INTO settings (key, value) VALUES (?, ?)', k, JSON.stringify(v));
  }
  settingsCache = next;
  // Household sync bookkeeping (last synced, etc.) changes every couple of minutes; it must not make
  // Home and other screens rebuild, so it gets its own topic.
  emitChange(Object.keys(patch).every((k) => QUIET_KEYS.has(k)) ? 'household' : 'settings');
  return next;
}

export function invalidateSettingsCache() {
  settingsCache = null;
}

// ---------------- Subscriptions ----------------

/** Say these services don't work for you: nothing on them is suggested any more. */
export async function blockServices(add: BlockedService[]): Promise<void> {
  if (!add.length) return;
  const a = (await getSettings()).availability;
  await updateSettings({ availability: { ...a, blockedServices: withBlocked(a.blockedServices, add) } });
}

/** Allow a service again. */
export async function unblockService(providerId: number): Promise<void> {
  const a = (await getSettings()).availability;
  await updateSettings({ availability: { ...a, blockedServices: (a.blockedServices ?? []).filter((b) => b.providerId !== providerId) } });
}

export async function getSubscriptions(): Promise<Subscription[]> {
  const db = await getDb();
  const rows = await db.getAllAsync<{ provider_id: number; name: string; logo_path: string | null; is_channel: number }>(
    'SELECT provider_id, name, logo_path, is_channel FROM subscriptions ORDER BY name',
  );
  return rows.map((r) => ({ providerId: r.provider_id, name: r.name, logoPath: r.logo_path, isChannel: !!r.is_channel }));
}

export async function setSubscribed(sub: Subscription, on: boolean): Promise<void> {
  const db = await getDb();
  if (on) {
    await db.runAsync(
      'INSERT OR REPLACE INTO subscriptions (provider_id, name, logo_path, is_channel, added_at) VALUES (?, ?, ?, ?, ?)',
      sub.providerId,
      sub.name,
      sub.logoPath ?? null,
      sub.isChannel ? 1 : 0,
      new Date().toISOString(),
    );
  } else {
    await db.runAsync('DELETE FROM subscriptions WHERE provider_id = ?', sub.providerId);
  }
  emitChange('subscriptions');
}

// ---------------- User titles ----------------

interface UserTitleRow {
  media_type: MediaType;
  tmdb_id: number;
  title: string;
  poster_path: string | null;
  year: number | null;
  rating: number | null;
  thumb: number;
  favorite: number;
  watched: number;
  watched_at: string | null;
  watchlist: number;
  watchlist_added_at: string | null;
  not_interested: number;
  skipped: number;
  notes: string | null;
  feedback: string | null;
  tags: string | null;
  updated_at: string;
}

function fromRow(r: UserTitleRow): UserTitle {
  let tags: string[] = [];
  try {
    tags = r.tags ? JSON.parse(r.tags) : [];
  } catch {
    tags = [];
  }
  return {
    mediaType: r.media_type,
    id: r.tmdb_id,
    title: r.title,
    posterPath: r.poster_path,
    year: r.year,
    rating: r.rating,
    thumb: (r.thumb as -1 | 0 | 1) ?? 0,
    favorite: !!r.favorite,
    watched: !!r.watched,
    watchedAt: r.watched_at,
    watchlist: !!r.watchlist,
    watchlistAddedAt: r.watchlist_added_at,
    notInterested: !!r.not_interested,
    skipped: !!r.skipped,
    notes: r.notes,
    feedback: r.feedback,
    tags,
    updatedAt: r.updated_at,
  };
}

export async function getUserTitle(mediaType: MediaType, id: number): Promise<UserTitle | null> {
  const db = await getDb();
  const r = await db.getFirstAsync<UserTitleRow>('SELECT * FROM user_titles WHERE media_type = ? AND tmdb_id = ?', mediaType, id);
  return r ? fromRow(r) : null;
}

export async function getAllUserTitles(): Promise<UserTitle[]> {
  const db = await getDb();
  const rows = await db.getAllAsync<UserTitleRow>('SELECT * FROM user_titles ORDER BY updated_at DESC');
  return rows.map(fromRow);
}

export type UserTitlePatch = Partial<Omit<UserTitle, 'mediaType' | 'id'>> & {
  title: string;
  posterPath?: string | null;
  year?: number | null;
};

const HISTORY_FIELDS: (keyof UserTitle)[] = ['rating', 'thumb', 'favorite', 'watched', 'watchlist', 'notInterested', 'skipped'];

export async function upsertUserTitle(mediaType: MediaType, id: number, patch: UserTitlePatch): Promise<UserTitle> {
  const db = await getDb();
  const cur = (await getUserTitle(mediaType, id)) ?? { mediaType, id, title: patch.title };
  const now = new Date().toISOString();
  const next: UserTitle = { ...cur, ...patch, mediaType, id, updatedAt: now };
  if (patch.watched && !cur.watched && !patch.watchedAt) next.watchedAt = now;
  if (patch.watchlist && !cur.watchlist) next.watchlistAddedAt = now;
  if (patch.watched === false) next.watchedAt = null;
  await db.runAsync(
    `INSERT OR REPLACE INTO user_titles
      (media_type, tmdb_id, title, poster_path, year, rating, thumb, favorite, watched, watched_at, watchlist,
       watchlist_added_at, not_interested, skipped, notes, feedback, tags, updated_at)
     VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
    mediaType,
    id,
    next.title,
    next.posterPath ?? null,
    next.year ?? null,
    next.rating ?? null,
    next.thumb ?? 0,
    next.favorite ? 1 : 0,
    next.watched ? 1 : 0,
    next.watchedAt ?? null,
    next.watchlist ? 1 : 0,
    next.watchlistAddedAt ?? null,
    next.notInterested ? 1 : 0,
    next.skipped ? 1 : 0,
    next.notes ?? null,
    next.feedback ?? null,
    JSON.stringify(next.tags ?? []),
    now,
  );
  for (const f of HISTORY_FIELDS) {
    if (f in patch && patch[f as keyof UserTitlePatch] !== cur[f]) {
      await db.runAsync(
        'INSERT INTO history (media_type, tmdb_id, title, event, value, at) VALUES (?,?,?,?,?,?)',
        mediaType,
        id,
        next.title,
        f,
        JSON.stringify(next[f] ?? null),
        now,
      );
    }
  }
  emitChange('user');
  return next;
}

export interface HistoryEntry {
  id: number;
  mediaType: MediaType;
  tmdbId: number;
  title: string;
  event: string;
  value: unknown;
  at: string;
}

export async function getHistory(limit = 300): Promise<HistoryEntry[]> {
  const db = await getDb();
  const rows = await db.getAllAsync<{ id: number; media_type: MediaType; tmdb_id: number; title: string; event: string; value: string | null; at: string }>(
    'SELECT * FROM history ORDER BY at DESC, id DESC LIMIT ?',
    limit,
  );
  return rows.map((r) => ({
    id: r.id,
    mediaType: r.media_type,
    tmdbId: r.tmdb_id,
    title: r.title,
    event: r.event,
    value: r.value ? JSON.parse(r.value) : null,
    at: r.at,
  }));
}

// ---------------- Title features (inputs to the profile) ----------------

export async function saveTitleFeatures(
  mediaType: MediaType,
  id: number,
  title: string,
  features: FeatureVec,
  runtime: number | null | undefined,
  year: number | null | undefined,
): Promise<void> {
  const db = await getDb();
  await db.runAsync(
    'INSERT OR REPLACE INTO title_features (media_type, tmdb_id, title, features, runtime, year, updated_at) VALUES (?,?,?,?,?,?,?)',
    mediaType,
    id,
    title,
    JSON.stringify(features),
    runtime ?? null,
    year ?? null,
    Date.now(),
  );
}

export async function getAllTitleFeatures(): Promise<Map<string, { features: FeatureVec; runtime: number | null; year: number | null }>> {
  const db = await getDb();
  const rows = await db.getAllAsync<{ media_type: string; tmdb_id: number; features: string; runtime: number | null; year: number | null }>(
    'SELECT media_type, tmdb_id, features, runtime, year FROM title_features',
  );
  const m = new Map<string, { features: FeatureVec; runtime: number | null; year: number | null }>();
  for (const r of rows) m.set(`${r.media_type}:${r.tmdb_id}`, { features: JSON.parse(r.features), runtime: r.runtime, year: r.year });
  return m;
}

// ---------------- Overrides ----------------

export async function getOverrides(): Promise<FeatureOverride[]> {
  const db = await getDb();
  const rows = await db.getAllAsync<{ feature: string; weight: number | null; muted: number; note: string | null }>(
    'SELECT * FROM feature_overrides',
  );
  return rows.map((r) => ({ feature: r.feature, weight: r.weight, muted: !!r.muted, note: r.note }));
}

export async function setOverride(o: FeatureOverride | { feature: string; remove: true }): Promise<void> {
  const db = await getDb();
  if ('remove' in o) await db.runAsync('DELETE FROM feature_overrides WHERE feature = ?', o.feature);
  else
    await db.runAsync(
      'INSERT OR REPLACE INTO feature_overrides (feature, weight, muted, note) VALUES (?,?,?,?)',
      o.feature,
      o.weight ?? null,
      o.muted ? 1 : 0,
      o.note ?? null,
    );
  emitChange('profile');
}

// ---------------- Saved searches ----------------

export interface SavedSearch {
  id: number;
  name: string;
  criteria: SearchCriteria;
  createdAt: string;
}

export async function getSavedSearches(): Promise<SavedSearch[]> {
  const db = await getDb();
  const rows = await db.getAllAsync<{ id: number; name: string; criteria: string; created_at: string }>(
    'SELECT * FROM saved_searches ORDER BY created_at DESC',
  );
  return rows.map((r) => ({ id: r.id, name: r.name, criteria: JSON.parse(r.criteria), createdAt: r.created_at }));
}

export async function saveSearch(name: string, criteria: SearchCriteria): Promise<void> {
  const db = await getDb();
  await db.runAsync('INSERT INTO saved_searches (name, criteria, created_at) VALUES (?,?,?)', name, JSON.stringify(criteria), new Date().toISOString());
  emitChange('searches');
}

export async function deleteSavedSearch(id: number): Promise<void> {
  const db = await getDb();
  await db.runAsync('DELETE FROM saved_searches WHERE id = ?', id);
  emitChange('searches');
}

// ---------------- Assistant transcript ----------------

export async function getAssistantMessages<T>(): Promise<{ id: number; role: string; content: T; at: string }[]> {
  const db = await getDb();
  const rows = await db.getAllAsync<{ id: number; role: string; content: string; at: string }>(
    'SELECT * FROM assistant_messages ORDER BY id ASC',
  );
  return rows.map((r) => ({ ...r, content: JSON.parse(r.content) as T }));
}

export async function addAssistantMessage(role: string, content: unknown): Promise<void> {
  const db = await getDb();
  await db.runAsync('INSERT INTO assistant_messages (role, content, at) VALUES (?,?,?)', role, JSON.stringify(content), new Date().toISOString());
}

export async function clearAssistantMessages(): Promise<void> {
  const db = await getDb();
  await db.runAsync('DELETE FROM assistant_messages');
}

// ---------------- Household ----------------

export interface Person {
  id: number;
  name: string;
  /** Set when this person is synced from their own phone (read-only here). */
  remoteUid?: string | null;
}

export interface PersonRating {
  personId: number;
  mediaType: MediaType;
  id: number;
  title: string;
  rating: number | null;
  thumb: -1 | 0 | 1;
  watched?: boolean;
  watchedAt?: string | null;
}

export async function getPeople(): Promise<Person[]> {
  const db = await getDb();
  const rows = await db.getAllAsync<{ id: number; name: string; remote_uid: string | null }>('SELECT id, name, remote_uid FROM people ORDER BY id');
  return rows.map((r) => ({ id: r.id, name: r.name, remoteUid: r.remote_uid }));
}

export async function addPerson(name: string): Promise<void> {
  const db = await getDb();
  await db.runAsync('INSERT INTO people (name, created_at) VALUES (?, ?)', name.trim(), new Date().toISOString());
  emitChange('profile');
}

export async function renamePerson(id: number, name: string): Promise<void> {
  const db = await getDb();
  await db.runAsync('UPDATE people SET name = ? WHERE id = ?', name.trim(), id);
  emitChange('profile');
}

export async function removePerson(id: number): Promise<void> {
  const db = await getDb();
  await db.withTransactionAsync(async () => {
    await db.runAsync('DELETE FROM person_ratings WHERE person_id = ?', id);
    await db.runAsync('DELETE FROM people WHERE id = ?', id);
  });
  emitChange('profile');
}

export async function getPersonRatings(): Promise<PersonRating[]> {
  const db = await getDb();
  const rows = await db.getAllAsync<{ person_id: number; media_type: MediaType; tmdb_id: number; title: string; rating: number | null; thumb: number; watched: number; watched_at: string | null }>(
    'SELECT person_id, media_type, tmdb_id, title, rating, thumb, watched, watched_at FROM person_ratings',
  );
  return rows.map((r) => ({ personId: r.person_id, mediaType: r.media_type, id: r.tmdb_id, title: r.title, rating: r.rating, thumb: (r.thumb as -1 | 0 | 1) ?? 0, watched: !!r.watched, watchedAt: r.watched_at }));
}

/** Save (or clear, when both are empty) another household member's opinion of a title. */
export async function setPersonRating(personId: number, mediaType: MediaType, id: number, title: string, rating: number | null, thumb: -1 | 0 | 1): Promise<void> {
  const db = await getDb();
  if (rating == null && thumb === 0) {
    await db.runAsync('DELETE FROM person_ratings WHERE person_id = ? AND media_type = ? AND tmdb_id = ?', personId, mediaType, id);
  } else {
    await db.runAsync(
      'INSERT OR REPLACE INTO person_ratings (person_id, media_type, tmdb_id, title, rating, thumb, watched, updated_at) VALUES (?,?,?,?,?,?,1,?)',
      personId,
      mediaType,
      id,
      title,
      rating,
      thumb,
      new Date().toISOString(),
    );
  }
  emitChange('user');
}

/**
 * Household sync: make the local copy of people on other phones match what was downloaded.
 * Adds or renames them, replaces their ratings and seen marks, and removes people who left.
 * People you added by hand on this phone (no remote id) are never touched.
 */
export async function applyRemoteMembers(members: { uid: string; name: string; items: Omit<PersonRating, 'personId'>[] }[]): Promise<void> {
  const db = await getDb();
  const now = new Date().toISOString();
  await db.withTransactionAsync(async () => {
    const existing = await db.getAllAsync<{ id: number; remote_uid: string }>('SELECT id, remote_uid FROM people WHERE remote_uid IS NOT NULL');
    const byUid = new Map(existing.map((r) => [r.remote_uid, r.id]));
    const keep = new Set(members.map((m) => m.uid));
    for (const r of existing) {
      if (!keep.has(r.remote_uid)) {
        await db.runAsync('DELETE FROM person_ratings WHERE person_id = ?', r.id);
        await db.runAsync('DELETE FROM people WHERE id = ?', r.id);
      }
    }
    for (const m of members) {
      let pid = byUid.get(m.uid);
      if (pid == null) {
        const res = await db.runAsync('INSERT INTO people (name, created_at, remote_uid) VALUES (?, ?, ?)', m.name, now, m.uid);
        pid = res.lastInsertRowId;
      } else {
        await db.runAsync('UPDATE people SET name = ? WHERE id = ?', m.name, pid);
      }
      await db.runAsync('DELETE FROM person_ratings WHERE person_id = ?', pid);
      for (const it of m.items) {
        await db.runAsync(
          'INSERT OR REPLACE INTO person_ratings (person_id, media_type, tmdb_id, title, rating, thumb, watched, updated_at, watched_at) VALUES (?,?,?,?,?,?,?,?,?)',
          pid,
          it.mediaType,
          it.id,
          it.title,
          it.rating,
          it.thumb,
          it.watched ? 1 : 0,
          now,
          it.watched ? (it.watchedAt ?? null) : null,
        );
      }
    }
  });
}

/** Forget everyone synced from other phones (after leaving a household). */
export async function removeRemotePeople(): Promise<void> {
  await applyRemoteMembers([]);
  emitChange('profile');
}

// ---------------- TV episodes ----------------

export const episodeKey = (season: number, episode: number) => `${season}:${episode}`;

export async function getEpisodesSeen(tvId: number): Promise<Set<string>> {
  const db = await getDb();
  const rows = await db.getAllAsync<{ season: number; episode: number }>('SELECT season, episode FROM episodes_seen WHERE tv_id = ?', tvId);
  return new Set(rows.map((r) => episodeKey(r.season, r.episode)));
}

/** Number of episodes seen per show (for "Continue Watching"). */
export async function getEpisodeCounts(): Promise<Map<number, { count: number; lastAt: string }>> {
  const db = await getDb();
  const rows = await db.getAllAsync<{ tv_id: number; n: number; last_at: string }>('SELECT tv_id, COUNT(*) AS n, MAX(seen_at) AS last_at FROM episodes_seen GROUP BY tv_id');
  return new Map(rows.map((r) => [r.tv_id, { count: r.n, lastAt: r.last_at }]));
}

export async function setEpisodesSeen(tvId: number, eps: { season: number; episode: number }[], seen: boolean): Promise<void> {
  const db = await getDb();
  const now = new Date().toISOString();
  await db.withTransactionAsync(async () => {
    for (const e of eps) {
      if (seen) await db.runAsync('INSERT OR REPLACE INTO episodes_seen (tv_id, season, episode, seen_at) VALUES (?,?,?,?)', tvId, e.season, e.episode, now);
      else await db.runAsync('DELETE FROM episodes_seen WHERE tv_id = ? AND season = ? AND episode = ?', tvId, e.season, e.episode);
    }
  });
  emitChange('user');
}

/**
 * Household sync across phones: the pure parts (codes, what gets shared, watchlist merging).
 * Network and database code lives in syncIo.ts.
 *
 * Shared, per household (a secret 20-character code):
 *  - each member's name, ratings, thumbs and seen marks (each phone writes only its own entry)
 *  - one shared watchlist that any member can add to or remove from
 * Never shared: notes, history, settings, streaming services, API keys.
 */
import type { MediaType, UserTitle } from '../types';

/** No 0/O or 1/I/L, so a code read aloud or typed from a text can't be confused. */
export const CODE_ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
export const CODE_LENGTH = 20;

export function newHouseholdCode(randomBytes: (n: number) => Uint8Array): string {
  const bytes = randomBytes(CODE_LENGTH * 2);
  let out = '';
  // Rejection sampling keeps every character equally likely.
  const limit = 256 - (256 % CODE_ALPHABET.length);
  for (let i = 0; i < bytes.length && out.length < CODE_LENGTH; i++) {
    if (bytes[i] < limit) out += CODE_ALPHABET[bytes[i] % CODE_ALPHABET.length];
  }
  if (out.length < CODE_LENGTH) return newHouseholdCode(randomBytes);
  return out;
}

/** ABCD-EFGH-JKMN-PQRS-TUVW */
export function formatCode(code: string): string {
  return code.match(/.{1,4}/g)?.join('-') ?? code;
}

/**
 * Accepts a code however it arrives: typed with or without dashes, lower case, inside a join link,
 * or pasted together with the whole invite text. Returns null when no valid code is found.
 */
export function parseCode(input: string): string | null {
  const s = input.trim();
  const fromLink = s.match(/[?&]code=([A-Za-z0-9-]+)/);
  if (fromLink) return parseCode(fromLink[1]);
  const grouped = s.match(/\b([A-Za-z0-9]{4}(?:-[A-Za-z0-9]{4}){4})\b/);
  const raw = (grouped ? grouped[1] : s).replace(/[^A-Za-z0-9]/g, '').toUpperCase();
  if (raw.length !== CODE_LENGTH) return null;
  for (const ch of raw) if (!CODE_ALPHABET.includes(ch)) return null;
  return raw;
}

/** Web page that opens the app on the join screen, or installs it and hands the code over. */
export const JOIN_PAGE = 'https://brianjhaase-ai.github.io/haasewald.movies/join/';

export function joinLink(code: string): string {
  return `${JOIN_PAGE}?code=${formatCode(code)}`;
}

/**
 * A household code in text the join page put on the clipboard (or a copied invite).
 * Only accepts text that clearly is an invite, never an arbitrary 20-character string.
 */
export function codeFromClipboard(text: string | null | undefined): string | null {
  if (!text || text.length > 2000) return null;
  if (!/code=|[A-Za-z0-9]{4}(?:-[A-Za-z0-9]{4}){4}/.test(text)) return null;
  return parseCode(text);
}

// ---------------- Ratings and seen marks ----------------

export interface SharedItem {
  mediaType: MediaType;
  id: number;
  title: string;
  rating: number | null;
  thumb: -1 | 0 | 1;
  watched: boolean;
  /** "Not for me" (only used to restore your own data after a reinstall). */
  notInterested?: boolean;
  /** Taste tags like "great-acting" (only used to restore your own data after a reinstall). */
  tags?: string[];
  /** When it was marked seen (for Family stats). */
  watchedAt?: string;
}

const DAY_MS = 86_400_000;

/**
 * Compact form: [m|t, id, title, rating, thumb, watched, notInterested?, tags?, watchedDay?]. Older apps ignore
 * fields past the 6th and rows that aren't m/t, which is how your streaming services ride along
 * (one 's' row) so a reinstall can bring them back. Private notes are never included.
 */
type Row = (string | number | null | string[] | [number, string, number][])[];

export interface SharedService {
  providerId: number;
  name: string;
  isChannel: boolean;
}

export function encodeSnapshot(users: UserTitle[], services: SharedService[] = []): string {
  const rows: Row[] = [];
  for (const u of users) {
    const watched = !!u.watched;
    const thumb = u.thumb ?? 0;
    const ni = !!u.notInterested;
    const tags = (u.tags ?? []).filter((t) => typeof t === 'string').slice(0, 20);
    if (u.rating == null && thumb === 0 && !watched && !ni) continue;
    const row: Row = [u.mediaType === 'tv' ? 't' : 'm', u.id, (u.title ?? '').slice(0, 120), u.rating ?? null, thumb, watched ? 1 : 0];
    const watchedDay = watched && u.watchedAt ? Math.floor(Date.parse(u.watchedAt) / DAY_MS) : NaN;
    const hasDay = Number.isFinite(watchedDay) && watchedDay > 0;
    if (ni || tags.length || hasDay) row.push(ni ? 1 : 0);
    if (tags.length || hasDay) row.push(tags);
    if (hasDay) row.push(watchedDay);
    rows.push(row);
  }
  if (services.length) rows.push(['s', 0, '', null, 0, 0, 0, services.slice(0, 60).map((x) => [x.providerId, x.name.slice(0, 60), x.isChannel ? 1 : 0] as [number, string, number])]);
  return JSON.stringify(rows);
}

/** The streaming services stored in a snapshot (your own, from an earlier install). */
export function decodeServices(s: unknown): SharedService[] {
  if (typeof s !== 'string') return [];
  try {
    const rows = JSON.parse(s);
    const row = Array.isArray(rows) ? rows.find((r) => Array.isArray(r) && r[0] === 's') : null;
    if (!row || !Array.isArray(row[7])) return [];
    return (row[7] as unknown[])
      .filter((x): x is [number, string, number] => Array.isArray(x) && Number.isInteger(x[0]) && typeof x[1] === 'string')
      .map((x) => ({ providerId: x[0], name: x[1], isChannel: x[2] === 1 }));
  } catch {
    return [];
  }
}

export function decodeSnapshot(s: unknown): SharedItem[] {
  if (typeof s !== 'string') return [];
  let rows: unknown;
  try {
    rows = JSON.parse(s);
  } catch {
    return [];
  }
  if (!Array.isArray(rows)) return [];
  const out: SharedItem[] = [];
  for (const r of rows) {
    if (!Array.isArray(r) || (r[0] !== 'm' && r[0] !== 't') || !Number.isInteger(r[1])) continue;
    const rating = typeof r[3] === 'number' && r[3] >= 1 && r[3] <= 10 ? Math.round(r[3]) : null;
    const thumb = r[4] === 1 || r[4] === -1 ? (r[4] as 1 | -1) : 0;
    const item: SharedItem = { mediaType: r[0] === 't' ? 'tv' : 'movie', id: r[1], title: typeof r[2] === 'string' ? r[2] : '', rating, thumb, watched: !!r[5] };
    if (r[6] === 1) item.notInterested = true;
    if (Array.isArray(r[7])) {
      const tags = (r[7] as unknown[]).filter((t): t is string => typeof t === 'string' && t.length <= 40).slice(0, 20);
      if (tags.length) item.tags = tags;
    }
    if (item.watched && Number.isInteger(r[8]) && (r[8] as number) > 0) item.watchedAt = new Date((r[8] as number) * DAY_MS).toISOString();
    out.push(item);
  }
  return out;
}

const sameName = (a?: string, b?: string) => !!a && !!b && a.trim().toLowerCase() === b.trim().toLowerCase();

export interface RemoteMemberLike {
  name?: string;
  t?: number;
  snap?: string;
}

/**
 * Which member entries to show as people on this phone. An entry with your own name is you on a
 * reinstalled phone (an old sign-in), and if one name appears twice only the newest counts.
 */
export function visibleMembers(all: Record<string, RemoteMemberLike>, myUid: string, myName: string): [string, RemoteMemberLike][] {
  const newest = new Map<string, [string, RemoteMemberLike]>();
  for (const [id, m] of Object.entries(all)) {
    if (id === myUid || !m || sameName(m.name, myName)) continue;
    const k = (m.name || 'Family member').trim().toLowerCase();
    const cur = newest.get(k);
    if (!cur || (m.t ?? 0) > (cur[1].t ?? 0)) newest.set(k, [id, m]);
  }
  return [...newest.values()];
}

const STALE_MS = 14 * 24 * 3600_000;

/** Entries under your name left by an earlier install of the app (not updated for two weeks). */
export function staleSelfEntries(all: Record<string, RemoteMemberLike>, myUid: string, myName: string, now: number): string[] {
  return Object.entries(all)
    .filter(([id, m]) => id !== myUid && !!m && sameName(m.name, myName) && now - (m.t ?? 0) > STALE_MS)
    .map(([id]) => id);
}

/** Your own data from an earlier install, found under your name in the household (newest entry). */
export function previousSelf(all: Record<string, RemoteMemberLike>, myUid: string, myName: string): { items: SharedItem[]; services: SharedService[] } {
  let best: RemoteMemberLike | null = null;
  for (const [id, m] of Object.entries(all)) {
    if (id === myUid || !m || !sameName(m.name, myName)) continue;
    if (!best || (m.t ?? 0) > (best.t ?? 0)) best = m;
  }
  return best ? { items: decodeSnapshot(best.snap), services: decodeServices(best.snap) } : { items: [], services: [] };
}

/**
 * A new member starts with the household's streaming services (they can still change them):
 * the other member with the longest list, which is the one who set the household up.
 */
export function familyServices(all: Record<string, RemoteMemberLike>, myUid: string): SharedService[] {
  let best: SharedService[] = [];
  for (const [id, m] of Object.entries(all)) {
    if (id === myUid || !m) continue;
    const s = decodeServices(m.snap).filter((x) => !x.isChannel);
    if (s.length > best.length) best = s;
  }
  return best;
}

// ---------------- Shared watchlist ----------------

export interface SharedWatchItem {
  mediaType: MediaType;
  id: number;
  title: string;
  posterPath?: string | null;
  year?: number | null;
  by?: string;
  t?: number;
}

/** Firebase keys can't contain . $ # [ ] / so use m123 / t456. */
export const wlKey = (t: { mediaType: MediaType; id: number }) => `${t.mediaType === 'tv' ? 't' : 'm'}${t.id}`;

export function parseRemoteWatchlist(v: unknown): Map<string, SharedWatchItem> {
  const out = new Map<string, SharedWatchItem>();
  if (!v || typeof v !== 'object') return out;
  for (const [k, raw] of Object.entries(v as Record<string, unknown>)) {
    const o = raw as Record<string, unknown>;
    if (!o || (o.mt !== 'movie' && o.mt !== 'tv') || !Number.isInteger(o.id)) continue;
    const item: SharedWatchItem = {
      mediaType: o.mt as MediaType,
      id: o.id as number,
      title: typeof o.title === 'string' ? o.title : '',
      posterPath: typeof o.poster === 'string' ? o.poster : null,
      year: typeof o.year === 'number' ? o.year : null,
      by: typeof o.by === 'string' ? o.by : undefined,
      t: typeof o.t === 'number' ? o.t : undefined,
    };
    if (wlKey(item) === k) out.set(k, item);
  }
  return out;
}

export function remoteWatchItem(t: SharedWatchItem, by: string): Record<string, unknown> {
  const o: Record<string, unknown> = { mt: t.mediaType, id: t.id, title: (t.title || '?').slice(0, 120), by: by.slice(0, 40), t: Date.now() };
  if (t.posterPath) o.poster = t.posterPath.slice(0, 200);
  if (t.year) o.year = t.year;
  return o;
}

export interface WatchlistPlan {
  /** On the shared list but not here, and new since last time: add here. */
  addLocal: SharedWatchItem[];
  /** Here, but someone removed it from the shared list: remove here. */
  removeLocal: string[];
  /** Added on this phone since the last sync: add to the shared list. */
  pushRemote: string[];
  /** Removed on this phone since the last sync: remove from the shared list. */
  deleteRemote: string[];
  /** What the shared list holds after this sync. */
  known: string[];
}

/**
 * Three-way merge of this phone's watchlist with the shared one, using the set of keys that were
 * on the shared list at the previous sync. Adds and removals on either side survive, offline too.
 */
export function planWatchlistMerge(local: Iterable<string>, remote: Map<string, SharedWatchItem>, known: Iterable<string>): WatchlistPlan {
  const L = new Set(local);
  const K = new Set(known);
  const plan: WatchlistPlan = { addLocal: [], removeLocal: [], pushRemote: [], deleteRemote: [], known: [] };
  const result = new Set<string>();
  for (const k of L) {
    if (remote.has(k)) result.add(k);
    else if (K.has(k)) plan.removeLocal.push(k);
    else {
      plan.pushRemote.push(k);
      result.add(k);
    }
  }
  for (const [k, item] of remote) {
    if (L.has(k)) continue;
    if (K.has(k)) plan.deleteRemote.push(k);
    else {
      plan.addLocal.push(item);
      result.add(k);
    }
  }
  plan.known = [...result].sort();
  return plan;
}

// ---------------- Family rating ----------------

/**
 * The family rating: the average of everyone's 1–10 ratings for a title (yours included).
 * Thumbs and seen marks without a number don't count. Shown once at least two people have rated.
 */
export function familyRating(ratings: (number | null | undefined)[]): { avg: number; count: number } | null {
  const nums = ratings.filter((r): r is number => typeof r === 'number' && r >= 1 && r <= 10);
  if (nums.length < 2) return null;
  const avg = Math.round((nums.reduce((a, b) => a + b, 0) / nums.length) * 10) / 10;
  return { avg, count: nums.length };
}

// ---------------- Movie night poll ----------------

export interface PollOption {
  key: string; // wlKey
  mediaType: MediaType;
  id: number;
  title: string;
  posterPath?: string | null;
  year?: number | null;
}

export interface Poll {
  t: number;
  by: string;
  options: PollOption[];
  /** member uid → option key */
  votes: Record<string, string>;
}

export const POLL_MAX = 5;

export function parsePoll(v: unknown): Poll | null {
  if (!v || typeof v !== 'object') return null;
  const o = v as Record<string, unknown>;
  const options: PollOption[] = [];
  for (const [k, raw] of Object.entries((o.items as Record<string, unknown>) ?? {})) {
    const it = raw as Record<string, unknown>;
    if (!it || (it.mt !== 'movie' && it.mt !== 'tv') || !Number.isInteger(it.id) || typeof it.title !== 'string') continue;
    options.push({
      key: k,
      mediaType: it.mt,
      id: it.id as number,
      title: it.title,
      posterPath: typeof it.poster === 'string' ? it.poster : null,
      year: typeof it.year === 'number' ? it.year : null,
    });
  }
  const votes: Record<string, string> = {};
  for (const [uid, k] of Object.entries((o.votes as Record<string, unknown>) ?? {})) if (typeof k === 'string' && options.some((x) => x.key === k)) votes[uid] = k;
  return { t: typeof o.t === 'number' ? o.t : 0, by: typeof o.by === 'string' ? o.by : '', options, votes };
}

export function pollItem(t: { mediaType: MediaType; id: number; title: string; posterPath?: string | null; year?: number | null }) {
  return {
    mt: t.mediaType,
    id: t.id,
    title: t.title.slice(0, 120),
    ...(t.posterPath ? { poster: t.posterPath.slice(0, 200) } : {}),
    ...(t.year ? { year: t.year } : {}),
  };
}

/** Votes per option, most first, and the winner once everyone has voted (a tie has no winner). */
export function tallyPoll(poll: Poll, memberCount: number): { counts: Map<string, number>; winner: string | null; allVoted: boolean } {
  const counts = new Map(poll.options.map((o) => [o.key, 0]));
  for (const k of Object.values(poll.votes)) counts.set(k, (counts.get(k) ?? 0) + 1);
  const allVoted = memberCount > 0 && Object.keys(poll.votes).length >= memberCount;
  const sorted = [...counts.entries()].sort((a, b) => b[1] - a[1]);
  const winner = allVoted && sorted.length && sorted[0][1] > 0 && (sorted.length === 1 || sorted[0][1] > sorted[1][1]) ? sorted[0][0] : null;
  return { counts, winner, allVoted };
}

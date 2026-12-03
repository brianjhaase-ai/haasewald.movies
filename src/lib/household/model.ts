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
}

/** Compact form: [m|t, id, title, rating, thumb, watched]. */
type Row = [string, number, string, number | null, number, number];

export function encodeSnapshot(users: UserTitle[]): string {
  const rows: Row[] = [];
  for (const u of users) {
    const watched = !!u.watched;
    const thumb = u.thumb ?? 0;
    if (u.rating == null && thumb === 0 && !watched) continue;
    rows.push([u.mediaType === 'tv' ? 't' : 'm', u.id, (u.title ?? '').slice(0, 120), u.rating ?? null, thumb, watched ? 1 : 0]);
  }
  return JSON.stringify(rows);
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
    out.push({ mediaType: r[0] === 't' ? 'tv' : 'movie', id: r[1], title: typeof r[2] === 'string' ? r[2] : '', rating, thumb, watched: !!r[5] });
  }
  return out;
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

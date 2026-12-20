/**
 * Keep someone's ratings in step with their Letterboxd account, using only their username.
 * Letterboxd publishes every public profile's recent diary as an RSS feed
 * (https://letterboxd.com/<username>/rss/). Each film entry carries the star rating and the TMDB id,
 * so titles match exactly. The feed holds only recent entries (about the last 50), so the full
 * history still comes from the one-time ratings.csv import; the feed keeps it up to date after that.
 * Pure code here (unit tested); fetching and saving are in letterboxdIo.ts.
 */
import type { MediaType } from './types';

export interface LetterboxdEntry {
  mediaType: MediaType;
  id: number;
  title: string;
  year?: number;
  /** 1–10 (Letterboxd stars × 2), or undefined when logged without a rating. */
  rating?: number;
  watchedDate?: string;
}

/** Turn what someone typed (a username, @name or a profile link) into a Letterboxd username, or null. */
export function normalizeUsername(input: string): string | null {
  let s = input.trim();
  const m = s.match(/letterboxd\.com\/([^/?#\s]+)/i);
  if (m) s = m[1];
  s = s.replace(/^@/, '').trim().toLowerCase();
  return /^[a-z0-9_]{1,40}$/.test(s) ? s : null;
}

export const feedUrl = (username: string) => `https://letterboxd.com/${encodeURIComponent(username)}/rss/`;

const decode = (s: string) =>
  s
    .replace(/^<!\[CDATA\[([\s\S]*)\]\]>$/, '$1')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#0?39;|&apos;/g, "'")
    .replace(/&#(\d+);/g, (_, n) => String.fromCharCode(Number(n)))
    .replace(/&amp;/g, '&')
    .trim();

function tag(block: string, name: string): string | undefined {
  const m = block.match(new RegExp(`<${name}(?:\\s[^>]*)?>([\\s\\S]*?)</${name}>`));
  return m ? decode(m[1]) : undefined;
}

/** Stars (0.5–5) to the app's 1–10 scale. */
export function starsToTen(stars: number): number | undefined {
  if (!Number.isFinite(stars) || stars <= 0) return undefined;
  return Math.max(1, Math.min(10, Math.round(stars * 2)));
}

/**
 * Read the feed. Newest entries come first; a film logged more than once keeps its newest entry.
 * Entries that aren't films with a TMDB id (lists, for example) are skipped.
 */
export function parseFeed(xml: string): LetterboxdEntry[] {
  const out: LetterboxdEntry[] = [];
  const seen = new Set<string>();
  for (const m of xml.matchAll(/<item>([\s\S]*?)<\/item>/g)) {
    const b = m[1];
    const movieId = Number(tag(b, 'tmdb:movieId'));
    const tvId = Number(tag(b, 'tmdb:tvId'));
    const mediaType: MediaType | null = movieId > 0 ? 'movie' : tvId > 0 ? 'tv' : null;
    if (!mediaType) continue;
    const id = mediaType === 'movie' ? movieId : tvId;
    const key = `${mediaType}:${id}`;
    if (seen.has(key)) continue;
    seen.add(key);
    const title = tag(b, 'letterboxd:filmTitle') ?? tag(b, 'title') ?? '';
    const year = Number(tag(b, 'letterboxd:filmYear'));
    const rating = starsToTen(Number(tag(b, 'letterboxd:memberRating')));
    const watched = tag(b, 'letterboxd:watchedDate');
    out.push({
      mediaType,
      id,
      title,
      ...(year > 0 ? { year } : {}),
      ...(rating != null ? { rating } : {}),
      ...(watched && /^\d{4}-\d{2}-\d{2}$/.test(watched) ? { watchedDate: watched } : {}),
    });
  }
  return out;
}

/**
 * Should a Letterboxd rating replace what the app has? Yes when the app has no rating, or still has
 * the value an earlier sync put there (so a changed Letterboxd rating follows). A rating changed in
 * the app itself is never overwritten.
 */
export function shouldApplyRating(current: number | null | undefined, lastSynced: number | undefined, incoming: number): boolean {
  if (current === incoming) return false;
  return current == null || (lastSynced != null && current === lastSynced);
}

/** The app checks every time it is opened or brought back, unless it already checked in the last few minutes. */
export const AUTO_SYNC_EVERY_MS = 5 * 60_000;

/**
 * "Leaving soon": titles on your watchlist that are about to leave one of your streaming services.
 * Uses the Streaming Availability service's daily report of what is leaving (one request a day);
 * without that key there is no way to know ahead of time, so the list is simply not shown.
 */
import { serviceIdsFor, type NewArrival } from './api/streamingAvailability';
import { loadCtx } from './engine';
import { isSeen } from './seen';
import { streamingAvailability } from './services';
import type { MediaType, UserTitle } from './types';

/** How far ahead to look. */
export const LEAVING_DAYS = 30;

export interface LeavingItem {
  key: string;
  mediaType: MediaType;
  id: number;
  title: string;
  posterPath?: string | null;
  service: string;
  /** The day it leaves (unix seconds). */
  leavesAt: number;
}

/** Your unseen watchlist titles that appear in the "leaving" report, soonest first. */
export function matchLeaving(leaving: NewArrival[], users: Iterable<UserTitle>, now = Date.now()): LeavingItem[] {
  const wanted = new Map<string, UserTitle>();
  for (const u of users) if (u.watchlist && !isSeen(u)) wanted.set(`${u.mediaType}:${u.id}`, u);
  const best = new Map<string, LeavingItem>();
  for (const l of leaving) {
    const key = `${l.mediaType}:${l.tmdbId}`;
    const u = wanted.get(key);
    if (!u || !l.at || l.at * 1000 < now - 86_400_000) continue;
    const prev = best.get(key);
    if (prev && prev.leavesAt <= l.at) continue;
    best.set(key, { key, mediaType: u.mediaType, id: u.id, title: u.title || l.title, posterPath: u.posterPath, service: l.service, leavesAt: l.at });
  }
  return [...best.values()].sort((a, b) => a.leavesAt - b.leavesAt);
}

/** Whole days until it leaves (0 = today). */
export function daysLeft(leavesAt: number, now = Date.now()): number {
  return Math.max(0, Math.ceil((leavesAt * 1000 - now) / 86_400_000));
}

/** "Leaves Netflix in 3 days" / "Leaves Netflix tomorrow" / "Leaves Netflix today". */
export function leavingLabel(it: Pick<LeavingItem, 'service' | 'leavesAt'>, now = Date.now()): string {
  const d = daysLeft(it.leavesAt, now);
  const when = d === 0 ? 'today' : d === 1 ? 'tomorrow' : d <= 14 ? `in ${d} days` : `on ${new Date(it.leavesAt * 1000).toLocaleDateString(undefined, { month: 'short', day: 'numeric' })}`;
  return `Leaves ${it.service || 'your service'} ${when}`;
}

/** The soonest date one of your own services drops this title, from a source that reports it. */
export function leavingFromOffers(offers: { cls: string; providerName: string; displayName?: string; expiresOn?: number | null }[], now = Date.now()): { service: string; leavesAt: number } | null {
  let best: { service: string; leavesAt: number } | null = null;
  for (const o of offers) {
    if (o.cls !== 'included' || !o.expiresOn || o.expiresOn * 1000 < now) continue;
    if (o.expiresOn * 1000 - now > 60 * 86_400_000) continue;
    if (!best || o.expiresOn < best.leavesAt) best = { service: o.displayName ?? o.providerName, leavesAt: o.expiresOn };
  }
  return best;
}

export interface LeavingSoon {
  /** False when there is no Streaming Availability key (so nothing can be known ahead). */
  available: boolean;
  items: LeavingItem[];
}

export async function leavingSoon(): Promise<LeavingSoon> {
  if (!(await streamingAvailability.hasKey())) return { available: false, items: [] };
  const ctx = await loadCtx();
  const ids = serviceIdsFor(ctx.subs.map((s) => s.name));
  if (!ids.length) return { available: true, items: [] };
  const leaving = await streamingAvailability.leaving(ids, ctx.settings.availability.region, LEAVING_DAYS);
  return { available: true, items: matchLeaving(leaving, ctx.users.values()) };
}

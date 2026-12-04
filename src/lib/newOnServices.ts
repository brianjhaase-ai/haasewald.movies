/**
 * "New on your services": titles that arrived on your streaming services in the last week, best
 * matches first. Uses the Streaming Availability service's reports when that key is set; otherwise
 * compares this week's catalog on your services with last week's (so the first week is empty).
 */
import { allowedClasses, isWatchable } from './availability';
import { serviceIdsFor } from './api/streamingAvailability';
import { sqliteCache } from './db';
import { blockedTrait, enrich, keyOf, languageOk, loadCtx, runSearch, sortResults, type ScoredTitle } from './engine';
import { isSeen } from './seen';
import { streamingAvailability } from './services';
import type { MediaType } from './types';

const WEEK = 7 * 24 * 3600_000;

export interface NewOnServices {
  items: ScoredTitle[];
  /** Where the list came from, shown as a small note. */
  source: 'reports' | 'snapshot';
  /** No list yet (first week of the snapshot method). */
  waiting: boolean;
  services: Record<string, string>; // title key → service that added it (reports only)
}

export async function newOnYourServices(): Promise<NewOnServices> {
  const ctx = await loadCtx();
  const region = ctx.settings.availability.region;
  let refs: { mediaType: MediaType; id: number }[] = [];
  const services: Record<string, string> = {};
  let source: NewOnServices['source'] = 'snapshot';
  let waiting = false;

  if (await streamingAvailability.hasKey()) {
    try {
      const arrivals = await streamingAvailability.newArrivals(serviceIdsFor(ctx.subs.map((s) => s.name)), region, 7);
      arrivals.sort((a, b) => b.at - a.at);
      for (const a of arrivals) {
        const k = `${a.mediaType}:${a.tmdbId}`;
        if (services[k]) continue;
        services[k] = a.service;
        refs.push({ mediaType: a.mediaType, id: a.tmdbId });
      }
      source = 'reports';
    } catch {
      refs = [];
    }
  }

  if (source === 'snapshot') {
    const snapKey = `new:snap:${region}:${ctx.subs.map((s) => s.providerId).sort().join(',')}`;
    const listKey = `${snapKey}:list`;
    const snap = await sqliteCache.get<string[]>(snapKey, Number.MAX_SAFE_INTEGER);
    if (!snap || Date.now() - snap.fetchedAt > WEEK - 3600_000) {
      const [m, t] = await Promise.all([
        runSearch({ mediaType: 'movie', watched: 'any', sort: 'popularity' }, { pages: 3 }),
        runSearch({ mediaType: 'tv', watched: 'any', sort: 'popularity' }, { pages: 2 }),
      ]);
      const current = [...m.results, ...t.results].map((x) => x.key);
      const before = new Set(snap?.data ?? []);
      await sqliteCache.set(listKey, snap ? current.filter((k) => !before.has(k)) : []);
      await sqliteCache.set(snapKey, current);
      if (!snap) waiting = true;
    }
    const list = await sqliteCache.get<string[]>(listKey, Number.MAX_SAFE_INTEGER);
    if (!list && !waiting) waiting = true;
    refs = (list?.data ?? []).map((k) => {
      const [mt, id] = k.split(':');
      return { mediaType: mt as MediaType, id: +id };
    });
  }

  const allowed = allowedClasses(ctx.settings.availability);
  const enriched = await enrich(
    refs.slice(0, 60).map((r) => ({ ...r, title: '', genreIds: [] })),
    ctx,
  );
  const items = sortResults(
    enriched.filter((t) => !isSeen(t.user) && !t.user?.notInterested && isWatchable(t.availability, allowed) && languageOk(ctx, t.detail) && !blockedTrait(t, ctx.profile)),
  ).filter((t, i, a) => a.findIndex((x) => keyOf(x.detail) === keyOf(t.detail)) === i);
  return { items, source, waiting: waiting && !items.length, services };
}

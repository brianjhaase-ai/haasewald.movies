import { AppState } from 'react-native';
import { getAllUserTitles, getPersonRatings, getPeople, getSettings, setPersonRating, updateSettings, upsertUserTitle, type LetterboxdLink } from './db/repo';
import { keyOf, rememberFeatures } from './engine';
import { AUTO_SYNC_EVERY_MS, feedUrl, parseFeed, shouldApplyRating, type LetterboxdEntry } from './letterboxd';
import { batchChanges } from './events';
import { IS_WEB } from './platform';
import { tmdb } from './services';

/** 'me', or 'p<id>' for someone added by hand on this phone. */
export type LetterboxdTarget = string;
export const targetFor = (personId: number | null): LetterboxdTarget => (personId == null ? 'me' : `p${personId}`);

async function fetchFeed(user: string): Promise<LetterboxdEntry[]> {
  let res: Response;
  try {
    res = await fetch(feedUrl(user), { headers: { Accept: 'application/rss+xml, application/xml, text/xml' } });
  } catch {
    throw new Error('Couldn’t reach Letterboxd. Check the connection and try again.');
  }
  if (res.status === 404) throw new Error(`No public Letterboxd profile called “${user}”. Check the spelling, and that the profile isn’t private.`);
  if (!res.ok) throw new Error(`Letterboxd didn’t answer (error ${res.status}). The app will try again later.`);
  const text = await res.text();
  if (!/<rss[\s>]/.test(text)) throw new Error('Letterboxd sent something other than the ratings feed. The app will try again later.');
  return parseFeed(text);
}

async function saveLink(target: LetterboxdTarget, patch: Partial<LetterboxdLink>): Promise<void> {
  const all = (await getSettings()).letterboxd ?? {};
  const cur = all[target];
  if (!cur) return; // unlinked meanwhile
  await updateSettings({ letterboxd: { ...all, [target]: { ...cur, ...patch } } });
}

export async function linkLetterboxd(target: LetterboxdTarget, user: string): Promise<void> {
  const all = (await getSettings()).letterboxd ?? {};
  const keep = all[target]?.user === user ? all[target].synced : {};
  await updateSettings({ letterboxd: { ...all, [target]: { user, last: null, error: null, summary: null, synced: keep } } });
}

export async function unlinkLetterboxd(target: LetterboxdTarget): Promise<void> {
  const all = { ...((await getSettings()).letterboxd ?? {}) };
  delete all[target];
  await updateSettings({ letterboxd: all });
}

const running = new Map<string, Promise<string>>();

/** Sync one linked account now. Returns the result in words; throws (and records) a problem. */
export function syncLetterboxd(target: LetterboxdTarget): Promise<string> {
  const cur = running.get(target);
  if (cur) return cur;
  const p = batchChanges(() => doSync(target)).finally(() => running.delete(target));
  running.set(target, p);
  return p;
}

async function doSync(target: LetterboxdTarget): Promise<string> {
  const settings = await getSettings();
  const link = settings.letterboxd?.[target];
  if (!link) return '';
  const personId = target === 'me' ? null : Number(target.slice(1));
  if (personId != null && !(await getPeople()).some((p) => p.id === personId)) {
    await unlinkLetterboxd(target); // that person was removed
    return '';
  }
  try {
    const entries = await fetchFeed(link.user);
    const synced = { ...link.synced };
    let rated = 0;
    let seen = 0;
    if (personId == null) {
      const have = new Map((await getAllUserTitles()).map((u) => [keyOf(u), u]));
      for (const e of entries) {
        const k = keyOf(e);
        const cur = have.get(k);
        const applyRating = e.rating != null && shouldApplyRating(cur?.rating, synced[k], e.rating);
        const markSeen = !cur?.watched;
        if (!applyRating && !markSeen) {
          if (e.rating != null && cur?.rating === e.rating) synced[k] = e.rating;
          continue;
        }
        const { detail } = await tmdb.detail(e.mediaType, e.id, settings.availability.region).catch(() => ({ detail: null }));
        if (detail) await rememberFeatures(detail).catch(() => {});
        await upsertUserTitle(e.mediaType, e.id, {
          title: detail?.title ?? e.title,
          posterPath: detail?.posterPath ?? cur?.posterPath ?? null,
          year: detail?.year ?? e.year ?? null,
          watched: true,
          watchlist: false,
          ...(applyRating ? { rating: e.rating } : {}),
          ...(markSeen && e.watchedDate ? { watchedAt: new Date(`${e.watchedDate}T20:00:00`).toISOString() } : {}),
        });
        if (applyRating) {
          synced[k] = e.rating!;
          rated++;
        } else if (markSeen) seen++;
      }
    } else {
      // Someone added on this phone keeps ratings only.
      const theirs = new Map((await getPersonRatings()).filter((r) => r.personId === personId).map((r) => [keyOf(r), r]));
      for (const e of entries) {
        if (e.rating == null) continue;
        const k = keyOf(e);
        const cur = theirs.get(k);
        if (!shouldApplyRating(cur?.rating, synced[k], e.rating)) {
          if (cur?.rating === e.rating) synced[k] = e.rating;
          continue;
        }
        const { detail } = await tmdb.detail(e.mediaType, e.id, settings.availability.region).catch(() => ({ detail: null }));
        if (detail) await rememberFeatures(detail).catch(() => {});
        await setPersonRating(personId, e.mediaType, e.id, detail?.title ?? e.title, e.rating, cur?.thumb ?? 0);
        synced[k] = e.rating;
        rated++;
      }
    }
    const parts = [rated ? `${rated} new or changed rating${rated === 1 ? '' : 's'}` : '', seen ? `${seen} more marked seen` : ''].filter(Boolean);
    const summary = parts.length ? parts.join(', ') : `Up to date (${entries.length} recent entr${entries.length === 1 ? 'y' : 'ies'} checked)`;
    await saveLink(target, { synced, last: new Date().toISOString(), error: null, summary });
    return summary;
  } catch (e) {
    await saveLink(target, { error: (e as Error).message, last: new Date().toISOString() }).catch(() => {});
    throw e;
  }
}

/** Sync every linked account that hasn't been checked for a while (quietly; problems are recorded). */
export async function syncAllLetterboxd(force = false): Promise<void> {
  if (IS_WEB) return;
  const all = (await getSettings()).letterboxd ?? {};
  for (const [target, link] of Object.entries(all)) {
    const age = link.last ? Date.now() - Date.parse(link.last) : Infinity;
    if (force || age > AUTO_SYNC_EVERY_MS) await syncLetterboxd(target).catch(() => {});
  }
}

let started = false;

/** Check linked Letterboxd accounts when the app opens and when it comes back to the front. */
export function startLetterboxdAutoSync(): void {
  if (started || IS_WEB) return;
  started = true;
  syncAllLetterboxd().catch(() => {});
  AppState.addEventListener('change', (s) => {
    if (s === 'active') syncAllLetterboxd().catch(() => {});
  });
}

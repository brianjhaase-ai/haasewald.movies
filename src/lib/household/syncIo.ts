/**
 * Household sync: the network + database side. See model.ts for what is shared.
 * Firebase layout: /df/h/<code>/m/<uid> = { name, t, snap }   (each phone writes only its own)
 *                  /df/h/<code>/wl/<m123|t456> = { mt, id, title, poster, year, by, t }
 */
import * as Crypto from 'expo-crypto';
import { AppState } from 'react-native';
import type { MediaType } from '../types';
import { applyRemoteMembers, getAllUserTitles, getSettings, getSubscriptions, removeRemotePeople, setSubscribed, updateSettings, upsertUserTitle, type HouseholdSettings } from '../db/repo';
import { emitChange, onChange } from '../events';
import { backfillFeatures } from '../engine';
import { fb, firebaseConfig, myUid, type FirebaseConfig } from './firebase';
import { decodeSnapshot, encodeSnapshot, familyServices, newHouseholdCode, parseRemoteWatchlist, planWatchlistMerge, parsePoll, POLL_MAX, pollItem, previousSelf, remoteWatchItem, staleSelfEntries, type Poll, visibleMembers, wlKey, type SharedItem, type SharedService } from './model';

interface RemoteMember {
  name?: string;
  t?: number;
  snap?: string;
}
interface RemoteHousehold {
  m?: Record<string, RemoteMember>;
  wl?: Record<string, unknown>;
  /** Changed (to the time) by any phone that changes ratings or the watchlist, so the others can check it cheaply. */
  v?: number;
}

/**
 * Cheap check before the full download: each phone stamps `v` when it changes something, so the
 * others only download everyone's lists when it moved. Needs the updated database rules; until
 * they're published `v` is never there and every sync downloads everything, as before. Phones
 * still on an older app don't stamp it, so a full download also happens at least every 10 minutes.
 */
let seen: { code: string; v: number; at: number } | null = null;
const FULL_EVERY_MS = 10 * 60_000;

async function bumpVersion(cfg: FirebaseConfig, code: string): Promise<void> {
  const v = Date.now();
  try {
    await fb.put(cfg, `${base(code)}/v`, v);
    seen = { code, v, at: Date.now() };
  } catch {
    // Rules not updated yet: the others keep doing full downloads.
  }
}


const base = (code: string) => `df/h/${code}`;

export function syncAvailable(): boolean {
  return firebaseConfig() != null;
}

function cfgOrThrow(): FirebaseConfig {
  const cfg = firebaseConfig();
  if (!cfg) throw new Error('Household sync is not set up in this build of the app.');
  return cfg;
}

// What this phone last uploaded, so an unchanged snapshot isn't sent again every couple of minutes
// (with 1,000+ titles that's ~100 KB a time). Still re-sent twice a day so others see you're active.
let lastWrite: { path: string; name: string; snap: string; at: number } | null = null;
const REWRITE_MS = 12 * 3600_000;

async function writeMe(cfg: FirebaseConfig, code: string, name: string, force = false): Promise<string> {
  return (await writeMeFull(cfg, code, name, force)).uid;
}

async function writeMeFull(cfg: FirebaseConfig, code: string, name: string, force = false): Promise<{ uid: string; wrote: boolean }> {
  const uid = await myUid(cfg);
  const snap = encodeSnapshot(await getAllUserTitles(), await getSubscriptions());
  const path = `${base(code)}/m/${uid}`;
  const n = name.slice(0, 40);
  if (!force && lastWrite && lastWrite.path === path && lastWrite.name === n && lastWrite.snap === snap && Date.now() - lastWrite.at < REWRITE_MS) return { uid, wrote: false };
  await fb.put(cfg, path, { name: n, t: Date.now(), snap });
  const changed = !lastWrite || lastWrite.path !== path || lastWrite.snap !== snap || lastWrite.name !== n;
  lastWrite = { path, name: n, snap, at: Date.now() };
  return { uid, wrote: changed };
}

/** Start a new household with this phone as its first member. */
export async function createHousehold(myName: string): Promise<string> {
  const cfg = cfgOrThrow();
  const code = newHouseholdCode((n) => Crypto.getRandomBytes(n));
  // Your current watchlist becomes the shared one.
  await updateSettings({ household: { code, myName: myName.trim(), knownWatchlist: [], lastSync: null, lastError: null } });
  await writeMe(cfg, code, myName.trim());
  await syncHousehold();
  return code;
}

async function membersOf(code: string): Promise<Record<string, unknown>> {
  const existing = await fb.get<Record<string, unknown> | null>(cfgOrThrow(), `${base(code)}/m`);
  if (!existing || !Object.keys(existing).length) throw new Error('No household uses that code. Check it and try again.');
  return existing;
}

/** Leave the current household for another one, checking the new one exists first. */
export async function switchHousehold(code: string, myName: string): Promise<void> {
  await membersOf(code);
  await leaveHousehold();
  await joinHousehold(code, myName);
}

/**
 * Bring back your own ratings, seen marks, "Not for me" picks, taste tags and streaming services from
 * an earlier install (they're in the household under your name). Only fills gaps: nothing already on
 * this phone is overwritten or removed.
 */
async function restoreMine(prev: { items: SharedItem[]; services: SharedService[] }): Promise<number> {
  let n = 0;
  if (prev.items.length) {
    const local = new Map((await getAllUserTitles()).map((u) => [`${u.mediaType}:${u.id}`, u]));
    for (const it of prev.items) {
      const u = local.get(`${it.mediaType}:${it.id}`);
      const patch: Parameters<typeof upsertUserTitle>[2] = { title: u?.title || it.title };
      if (it.rating != null && u?.rating == null) patch.rating = it.rating;
      if (it.thumb !== 0 && !u?.thumb) patch.thumb = it.thumb;
      if (it.watched && !u?.watched) patch.watched = true;
      if (it.notInterested && !u?.notInterested) patch.notInterested = true;
      if (it.tags?.length && !u?.tags?.length) patch.tags = it.tags;
      if (Object.keys(patch).length > 1) {
        await upsertUserTitle(it.mediaType, it.id, patch);
        n++;
      }
    }
  }
  if (prev.services.length) {
    const have = new Set((await getSubscriptions()).map((x) => x.providerId));
    for (const sv of prev.services) if (!have.has(sv.providerId)) await setSubscribed({ ...sv, logoPath: null }, true);
  }
  return n;
}

async function adoptFamilyServices(all: Record<string, RemoteMember>, uid: string): Promise<void> {
  if ((await getSubscriptions()).length) return;
  for (const sv of familyServices(all, uid)) await setSubscribed({ ...sv, logoPath: null }, true);
}

/** Join an existing household. Fails if nobody has used the code. Returns how many titles were restored. */
export async function joinHousehold(code: string, myName: string): Promise<{ members: number; restored: number }> {
  const existing = await membersOf(code);
  const uid = await myUid(cfgOrThrow());
  // Rejoining after a reinstall: your old entry still holds your ratings.
  const restored = await restoreMine(previousSelf(existing as Record<string, RemoteMember>, uid, myName)).catch(() => 0);
  // A phone with no services yet starts with the family's (still editable in setup or Settings).
  await adoptFamilyServices(existing as Record<string, RemoteMember>, uid).catch(() => {});
  await updateSettings({ household: { code, myName: myName.trim(), knownWatchlist: [], lastSync: null, lastError: null } });
  await syncHousehold();
  return { members: visibleMembers(existing as Record<string, RemoteMember>, uid, myName).length + 1, restored };
}

export async function leaveHousehold(): Promise<void> {
  const { household } = await getSettings();
  const cfg = firebaseConfig();
  let pendingLeave: string | null = null;
  if (household && cfg) {
    try {
      const uid = await myUid(cfg);
      await bumpVersion(cfg, household.code); // while still a member, so the others notice
      await fb.del(cfg, `${base(household.code)}/m/${uid}`);
    } catch {
      // Offline: remove the entry the next time there's a connection.
      pendingLeave = household.code;
    }
  }
  await updateSettings({ household: null, pendingLeave });
  await removeRemotePeople();
  lastApplied = '';
}

export async function renameMe(name: string): Promise<void> {
  const { household } = await getSettings();
  if (!household) return;
  await updateSettings({ household: { ...household, myName: name.trim() } });
  await syncHousehold();
}

let running: Promise<void> | null = null;
let applying = false;
let lastApplied = '';

/** Upload this phone's ratings and seen marks, download everyone else's, merge the shared watchlist. */
export function syncHousehold(): Promise<void> {
  if (running) return running;
  running = doSync().finally(() => {
    running = null;
  });
  return running;
}

async function doSync(): Promise<void> {
  const settings = await getSettings();
  const hh = settings.household;
  const cfg = firebaseConfig();
  if (!cfg) return;
  if (settings.pendingLeave && settings.pendingLeave !== hh?.code) {
    try {
      await fb.del(cfg, `${base(settings.pendingLeave)}/m/${await myUid(cfg)}`);
      await updateSettings({ pendingLeave: null });
    } catch {
      // Still offline; try again next time.
    }
  } else if (settings.pendingLeave) {
    await updateSettings({ pendingLeave: null }); // rejoined the same household: keep the entry
  }
  if (!hh) return;
  // Re-read before saving: the person may have left (or switched) household while this sync ran.
  const save = async (patch: Partial<HouseholdSettings>) => {
    const now = (await getSettings()).household;
    if (now?.code === hh.code) await updateSettings({ household: { ...now, ...patch } });
  };
  try {
    const { uid, wrote } = await writeMeFull(cfg, hh.code, hh.myName);
    if (!wrote && seen?.code === hh.code && Date.now() - seen.at < FULL_EVERY_MS) {
      // Nothing of ours to send: is there anything new from the others? (a few bytes instead of everyone's lists)
      const v = await fb.get<number | null>(cfg, `${base(hh.code)}/v`).catch(() => null);
      const users = await getAllUserTitles();
      const localWl = users.filter((u) => u.watchlist).map((u) => wlKey(u)).sort().join(',');
      const knownWl = [...(hh.knownWatchlist ?? [])].sort().join(',');
      if (typeof v === 'number' && v === seen.v && localWl === knownWl) {
        await save({ lastSync: new Date().toISOString(), lastError: null });
        return;
      }
    }
    const remote = (await fb.get<RemoteHousehold | null>(cfg, base(hh.code))) ?? {};
    const fetchedAt = Date.now();

    applying = true;
    // Other members' ratings and seen marks.
    const others = visibleMembers(remote.m ?? {}, uid, hh.myName);
    // Tidy up: your own old entries from a previous install (same name, not updated for two weeks).
    // Your data was already restored from them when you rejoined.
    for (const id of staleSelfEntries(remote.m ?? {}, uid, hh.myName, Date.now())) {
      await fb.del(cfg, `${base(hh.code)}/m/${id}`).catch(() => {}); // needs the updated database rules
    }
    // Rewriting everyone's ratings is only needed when someone's data actually changed.
    const stamp = `${hh.code}|${others.map(([id, m]) => `${id}:${m?.name}:${m?.t}`).sort().join(',')}`;
    let changed = false;
    if (stamp !== lastApplied) {
      changed = true;
      await applyRemoteMembers(others.map(([id, m]) => ({ uid: id, name: (m?.name || 'Family member').slice(0, 40), items: decodeSnapshot(m?.snap) })));
      lastApplied = stamp;
    }

    // Shared watchlist.
    const users = await getAllUserTitles();
    const localWl = new Map(users.filter((u) => u.watchlist).map((u) => [wlKey(u), u]));
    const remoteWl = parseRemoteWatchlist(remote.wl);
    const plan = planWatchlistMerge(localWl.keys(), remoteWl, hh.knownWatchlist ?? []);
    for (const it of plan.addLocal) {
      await upsertUserTitle(it.mediaType, it.id, { title: it.title, posterPath: it.posterPath ?? null, year: it.year ?? null, watchlist: true });
    }
    for (const k of plan.removeLocal) {
      const u = localWl.get(k);
      if (u) await upsertUserTitle(u.mediaType, u.id, { title: u.title, watchlist: false });
    }
    for (const k of plan.pushRemote) {
      const u = localWl.get(k);
      if (u) await fb.put(cfg, `${base(hh.code)}/wl/${k}`, remoteWatchItem(u, hh.myName));
    }
    for (const k of plan.deleteRemote) await fb.del(cfg, `${base(hh.code)}/wl/${k}`);
    // Tell the other phones something changed; otherwise just remember what was there.
    if (wrote || plan.pushRemote.length || plan.deleteRemote.length) await bumpVersion(cfg, hh.code);
    else seen = { code: hh.code, v: typeof remote.v === 'number' ? remote.v : -1, at: fetchedAt };

    const watchlistBy: Record<string, string> = {};
    for (const [k, it] of remoteWl) if (it.by) watchlistBy[k] = it.by;
    for (const k of plan.pushRemote) watchlistBy[k] = hh.myName;
    await save({ watchlistBy, knownWatchlist: plan.known, lastSync: new Date().toISOString(), lastError: null });
    // Only tell the screens to refresh when the others' data or the watchlist actually changed.
    if (changed) {
      emitChange('profile');
      // Others' titles need their details on this phone before their tastes count in group picks.
      backfillFeatures(200).catch(() => {});
    }
    if (plan.addLocal.length || plan.removeLocal.length) emitChange('user');
  } catch (e) {
    await save({ lastError: (e as Error).message }).catch(() => {});
    throw e;
  } finally {
    applying = false;
  }
}

let started = false;

/**
 * Keep the household in step without anyone pressing anything: sync when the app opens, when it
 * comes back to the front, every two minutes while it's open, and a few seconds after you rate, mark seen or change the watchlist.
 */
export function startHouseholdAutoSync(): void {
  if (started || !syncAvailable()) return;
  started = true;
  let timer: ReturnType<typeof setTimeout> | null = null;
  let lastRun = 0;
  const run = () => {
    lastRun = Date.now();
    syncHousehold().catch(() => {});
  };
  run();
  AppState.addEventListener('change', (s) => {
    if (s === 'active' && Date.now() - lastRun > 60_000) run();
  });
  // While the app stays open, pick up the others' changes (e.g. someone just joined).
  setInterval(() => {
    if (AppState.currentState === 'active' && Date.now() - lastRun > 110_000) run();
  }, 120_000);
  onChange((topic) => {
    if (topic !== 'user' || applying) return;
    if (timer) clearTimeout(timer);
    timer = setTimeout(run, 6000);
  });
}

// ---------------- Movie night poll ----------------
// /df/h/<code>/poll = { t, by, items: { m123: {mt,id,title,poster?,year?} }, votes: { <uid>: 'm123' } }

export interface PollState {
  poll: Poll | null;
  myUid: string;
  /** uid → name for everyone in the household (you included) */
  names: Record<string, string>;
  memberCount: number;
}

async function hhOrThrow() {
  const hh = (await getSettings()).household;
  if (!hh) throw new Error('Join or start a household first (Profile → Household & Invites).');
  return { hh, cfg: cfgOrThrow() };
}

export async function getPoll(): Promise<PollState> {
  const { hh, cfg } = await hhOrThrow();
  const uid = await myUid(cfg);
  const [p, m] = await Promise.all([fb.get<unknown>(cfg, `${base(hh.code)}/poll`), fb.get<Record<string, RemoteMember> | null>(cfg, `${base(hh.code)}/m`)]);
  const others = visibleMembers(m ?? {}, uid, hh.myName);
  const names: Record<string, string> = { [uid]: hh.myName };
  for (const [id, mm] of others) names[id] = mm.name || 'Family member';
  return { poll: parsePoll(p), myUid: uid, names, memberCount: others.length + 1 };
}

/** Add a title to tonight's poll (starting one if there isn't any). */
export async function addToPoll(t: { mediaType: MediaType; id: number; title: string; posterPath?: string | null; year?: number | null }): Promise<'added' | 'already' | 'full'> {
  const { hh, cfg } = await hhOrThrow();
  const p = parsePoll(await fb.get<unknown>(cfg, `${base(hh.code)}/poll`));
  const key = wlKey(t);
  if (p?.options.some((o) => o.key === key)) return 'already';
  if (p && p.options.length >= POLL_MAX) return 'full';
  if (!p || !p.options.length) {
    await fb.put(cfg, `${base(hh.code)}/poll`, { t: Date.now(), by: hh.myName, items: { [key]: pollItem(t) } });
  } else {
    await fb.put(cfg, `${base(hh.code)}/poll/items/${key}`, pollItem(t));
  }
  return 'added';
}

export async function voteInPoll(key: string): Promise<void> {
  const { hh, cfg } = await hhOrThrow();
  await fb.put(cfg, `${base(hh.code)}/poll/votes/${await myUid(cfg)}`, key);
}

export async function endPoll(): Promise<void> {
  const { hh, cfg } = await hhOrThrow();
  await fb.del(cfg, `${base(hh.code)}/poll`);
}

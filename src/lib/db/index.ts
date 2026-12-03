import * as SQLite from 'expo-sqlite';
import type { KVCache } from '../cache';
import { MIGRATIONS } from './schema';

let dbPromise: Promise<SQLite.SQLiteDatabase> | null = null;

export function getDb(): Promise<SQLite.SQLiteDatabase> {
  if (!dbPromise) {
    dbPromise = (async () => {
      const db = await SQLite.openDatabaseAsync('haasewald.db');
      await db.execAsync('PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON;');
      const row = await db.getFirstAsync<{ user_version: number }>('PRAGMA user_version');
      let version = row?.user_version ?? 0;
      while (version < MIGRATIONS.length) {
        const sql = MIGRATIONS[version];
        await db.withTransactionAsync(async () => {
          await db.execAsync(sql);
        });
        version++;
        await db.execAsync(`PRAGMA user_version = ${version}`);
      }
      return db;
    })();
  }
  return dbPromise;
}

// Cache writes are collected for a moment and saved together in one transaction: loading Home
// stores hundreds of titles, and one write each kept the phone's storage busy while scrolling.
const pending = new Map<string, { data: string; at: number }>();
let flushTimer: ReturnType<typeof setTimeout> | null = null;
let flushing: Promise<void> = Promise.resolve();

function flushSoon() {
  if (flushTimer) return;
  flushTimer = setTimeout(() => {
    flushTimer = null;
    flushing = flushing.then(flushNow, flushNow);
  }, 250);
}

async function flushNow(): Promise<void> {
  if (!pending.size) return;
  const batch = [...pending.entries()];
  pending.clear();
  try {
    const db = await getDb();
    await db.withTransactionAsync(async () => {
      for (const [key, v] of batch) {
        await db.runAsync('INSERT OR REPLACE INTO kv_cache (key, data, fetched_at) VALUES (?, ?, ?)', key, v.data, v.at);
      }
    });
  } catch {
    // A cache write failing only means it is downloaded again next time.
  }
}

/** SQLite-backed cache for API responses. */
export const sqliteCache: KVCache = {
  async get<T>(key: string, maxAgeMs: number) {
    const waiting = pending.get(key);
    if (waiting) {
      if (Date.now() - waiting.at > maxAgeMs) return null;
      return { data: JSON.parse(waiting.data) as T, fetchedAt: waiting.at };
    }
    const db = await getDb();
    const row = await db.getFirstAsync<{ data: string; fetched_at: number }>(
      'SELECT data, fetched_at FROM kv_cache WHERE key = ?',
      key,
    );
    if (!row) return null;
    if (Date.now() - row.fetched_at > maxAgeMs) return null;
    try {
      return { data: JSON.parse(row.data) as T, fetchedAt: row.fetched_at };
    } catch {
      return null;
    }
  },
  async set<T>(key: string, data: T) {
    pending.set(key, { data: JSON.stringify(data), at: Date.now() });
    flushSoon();
  },
};

export async function clearCache(): Promise<void> {
  pending.clear();
  const db = await getDb();
  await db.runAsync('DELETE FROM kv_cache');
}

export async function pruneCache(maxAgeMs = 30 * 24 * 3600_000): Promise<void> {
  const db = await getDb();
  await db.runAsync('DELETE FROM kv_cache WHERE fetched_at < ?', Date.now() - maxAgeMs);
}

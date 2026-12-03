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

/** SQLite-backed cache for API responses. */
export const sqliteCache: KVCache = {
  async get<T>(key: string, maxAgeMs: number) {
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
    const db = await getDb();
    await db.runAsync(
      'INSERT OR REPLACE INTO kv_cache (key, data, fetched_at) VALUES (?, ?, ?)',
      key,
      JSON.stringify(data),
      Date.now(),
    );
  },
};

export async function clearCache(): Promise<void> {
  const db = await getDb();
  await db.runAsync('DELETE FROM kv_cache');
}

export async function pruneCache(maxAgeMs = 30 * 24 * 3600_000): Promise<void> {
  const db = await getDb();
  await db.runAsync('DELETE FROM kv_cache WHERE fetched_at < ?', Date.now() - maxAgeMs);
}

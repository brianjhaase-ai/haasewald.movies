/* Design preview: no SQLite. */
import { MemoryCache } from '../lib/cache';
export const sqliteCache = new MemoryCache();
export async function getDb(): Promise<never> {
  return {} as never;
}
export async function clearCache() {}
export async function pruneCache() {}

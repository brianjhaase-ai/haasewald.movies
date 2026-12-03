import { USER_TABLES } from './db/schema';

/**
 * Backup format: plain JSON with every personal table (not caches, never API keys).
 * Pure functions here; file I/O lives in backupIo.ts so this can be unit tested.
 */
export interface BackupFile {
  app: 'haasewald-movies'; // internal id, unchanged so older backups keep working
  format: 1;
  exportedAt: string;
  schemaVersion: number;
  tables: Record<string, Record<string, unknown>[]>;
}

export interface SqlLike {
  getAllAsync<T>(sql: string, ...params: unknown[]): Promise<T[]>;
  runAsync(sql: string, ...params: unknown[]): Promise<unknown>;
  withTransactionAsync(fn: () => Promise<void>): Promise<void>;
}

export async function exportData(db: SqlLike, schemaVersion: number): Promise<BackupFile> {
  const tables: BackupFile['tables'] = {};
  for (const t of USER_TABLES) {
    tables[t] = await db.getAllAsync<Record<string, unknown>>(`SELECT * FROM ${t}`);
  }
  return { app: 'haasewald-movies', format: 1, exportedAt: new Date().toISOString(), schemaVersion, tables };
}

export function validateBackup(json: unknown): BackupFile {
  const b = json as BackupFile;
  if (!b || b.app !== 'haasewald-movies' || typeof b.tables !== 'object') {
    throw new Error('This file is not a Family Feature backup.');
  }
  if (b.format !== 1) throw new Error(`Unsupported backup format ${b.format}.`);
  return b;
}

/** Refuse backups made by a newer app version whose database this version doesn't know. */
export function checkBackupVersion(b: BackupFile, currentSchemaVersion: number): void {
  if (b.schemaVersion > currentSchemaVersion) {
    throw new Error('This backup was made by a newer version of the app. Update the app first, then restore.');
  }
}

const IDENT = /^[a-z_]+$/;

/**
 * Restore. mode "replace" wipes personal tables first; "merge" keeps existing rows and
 * lets the backup win on conflicts (INSERT OR REPLACE by primary key).
 */
export async function importData(db: SqlLike, backup: BackupFile, mode: 'replace' | 'merge'): Promise<Record<string, number>> {
  const counts: Record<string, number> = {};
  await db.withTransactionAsync(async () => {
    for (const t of USER_TABLES) {
      const rows = backup.tables[t] ?? [];
      if (mode === 'replace') await db.runAsync(`DELETE FROM ${t}`);
      let n = 0;
      for (const row of rows) {
        let cols = Object.keys(row).filter((c) => IDENT.test(c));
        // history ids would collide on merge; let SQLite assign new ones.
        if (mode === 'merge' && (t === 'history' || t === 'saved_searches')) cols = cols.filter((c) => c !== 'id');
        if (!cols.length) continue;
        const sql = `INSERT OR REPLACE INTO ${t} (${cols.join(',')}) VALUES (${cols.map(() => '?').join(',')})`;
        await db.runAsync(sql, ...cols.map((c) => row[c] as unknown));
        n++;
      }
      counts[t] = n;
    }
  });
  return counts;
}

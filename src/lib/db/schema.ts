/**
 * Versioned migrations. Each entry runs once, in order, tracked with PRAGMA user_version.
 * NEVER edit a shipped migration; append a new one. This is what keeps your data safe
 * across app updates.
 */
export const MIGRATIONS: string[] = [
  // v1
  `
  CREATE TABLE IF NOT EXISTS settings (key TEXT PRIMARY KEY NOT NULL, value TEXT NOT NULL);
  CREATE TABLE IF NOT EXISTS subscriptions (
    provider_id INTEGER PRIMARY KEY NOT NULL,
    name TEXT NOT NULL,
    logo_path TEXT,
    is_channel INTEGER NOT NULL DEFAULT 0,
    added_at TEXT NOT NULL
  );
  CREATE TABLE IF NOT EXISTS kv_cache (key TEXT PRIMARY KEY NOT NULL, data TEXT NOT NULL, fetched_at INTEGER NOT NULL);
  CREATE TABLE IF NOT EXISTS title_features (
    media_type TEXT NOT NULL, tmdb_id INTEGER NOT NULL,
    title TEXT NOT NULL, features TEXT NOT NULL, runtime INTEGER, year INTEGER, updated_at INTEGER NOT NULL,
    PRIMARY KEY (media_type, tmdb_id)
  );
  CREATE TABLE IF NOT EXISTS user_titles (
    media_type TEXT NOT NULL, tmdb_id INTEGER NOT NULL,
    title TEXT NOT NULL, poster_path TEXT, year INTEGER,
    rating INTEGER, thumb INTEGER NOT NULL DEFAULT 0, favorite INTEGER NOT NULL DEFAULT 0,
    watched INTEGER NOT NULL DEFAULT 0, watched_at TEXT,
    watchlist INTEGER NOT NULL DEFAULT 0, watchlist_added_at TEXT,
    not_interested INTEGER NOT NULL DEFAULT 0, skipped INTEGER NOT NULL DEFAULT 0,
    notes TEXT, feedback TEXT, tags TEXT, updated_at TEXT NOT NULL,
    PRIMARY KEY (media_type, tmdb_id)
  );
  CREATE TABLE IF NOT EXISTS history (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    media_type TEXT NOT NULL, tmdb_id INTEGER NOT NULL, title TEXT NOT NULL,
    event TEXT NOT NULL, value TEXT, at TEXT NOT NULL
  );
  CREATE INDEX IF NOT EXISTS history_at ON history(at);
  CREATE TABLE IF NOT EXISTS feature_overrides (
    feature TEXT PRIMARY KEY NOT NULL, weight REAL, muted INTEGER NOT NULL DEFAULT 0, note TEXT
  );
  CREATE TABLE IF NOT EXISTS saved_searches (
    id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT NOT NULL, criteria TEXT NOT NULL, created_at TEXT NOT NULL
  );
  CREATE TABLE IF NOT EXISTS assistant_messages (
    id INTEGER PRIMARY KEY AUTOINCREMENT, role TEXT NOT NULL, content TEXT NOT NULL, at TEXT NOT NULL
  );
  `,
  // v2: household members and their ratings (you stay in user_titles)
  `
  CREATE TABLE IF NOT EXISTS people (
    id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT NOT NULL, created_at TEXT NOT NULL
  );
  CREATE TABLE IF NOT EXISTS person_ratings (
    person_id INTEGER NOT NULL, media_type TEXT NOT NULL, tmdb_id INTEGER NOT NULL,
    title TEXT NOT NULL, rating INTEGER, thumb INTEGER NOT NULL DEFAULT 0, updated_at TEXT NOT NULL,
    PRIMARY KEY (person_id, media_type, tmdb_id)
  );
  `,
  // v3: TV episode tracking
  `
  CREATE TABLE IF NOT EXISTS episodes_seen (
    tv_id INTEGER NOT NULL, season INTEGER NOT NULL, episode INTEGER NOT NULL, seen_at TEXT NOT NULL,
    PRIMARY KEY (tv_id, season, episode)
  );
  `,
  // v4: household sync across phones (people synced from another phone, and what they've seen)
  `
  ALTER TABLE people ADD COLUMN remote_uid TEXT;
  ALTER TABLE person_ratings ADD COLUMN watched INTEGER NOT NULL DEFAULT 0;
  `,
  // v5: when another household member marked a title seen (Family stats)
  `
  ALTER TABLE person_ratings ADD COLUMN watched_at TEXT;
  `,
];

/** Tables that hold personal data (exported in backups). Caches are excluded. */
export const USER_TABLES = [
  'settings',
  'subscriptions',
  'user_titles',
  'history',
  'feature_overrides',
  'saved_searches',
  'title_features',
  'people',
  'person_ratings',
  'episodes_seen',
] as const;

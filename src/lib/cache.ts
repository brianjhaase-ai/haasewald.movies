/** Minimal key/value cache abstraction so API clients stay testable without SQLite. */
export interface KVCache {
  get<T>(key: string, maxAgeMs: number): Promise<{ data: T; fetchedAt: number } | null>;
  set<T>(key: string, data: T): Promise<void>;
}

export class MemoryCache implements KVCache {
  private m = new Map<string, { data: unknown; fetchedAt: number }>();
  async get<T>(key: string, maxAgeMs: number) {
    const v = this.m.get(key);
    if (!v || Date.now() - v.fetchedAt > maxAgeMs) return null;
    return v as { data: T; fetchedAt: number };
  }
  async set<T>(key: string, data: T) {
    this.m.set(key, { data, fetchedAt: Date.now() });
  }
}

export const HOUR = 3600_000;
export const DAY = 24 * HOUR;

export class ApiError extends Error {
  constructor(
    message: string,
    public readonly service: string,
    public readonly status?: number,
    public readonly kind: 'auth' | 'quota' | 'network' | 'notfound' | 'other' = 'other',
  ) {
    super(message);
  }
}

export async function fetchJson(
  service: string,
  url: string,
  init?: RequestInit,
  timeoutMs = 15000,
): Promise<unknown> {
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), timeoutMs);
  let res: Response;
  try {
    res = await fetch(url, { ...init, signal: ctrl.signal });
  } catch (e) {
    throw new ApiError(`${service}: network error (${(e as Error).message ?? 'offline?'})`, service, undefined, 'network');
  } finally {
    clearTimeout(t);
  }
  if (res.status === 401 || res.status === 403) {
    throw new ApiError(`${service}: the API key was rejected (HTTP ${res.status})`, service, res.status, 'auth');
  }
  if (res.status === 429) {
    throw new ApiError(`${service}: rate limit or daily quota reached`, service, 429, 'quota');
  }
  if (res.status === 404) {
    throw new ApiError(`${service}: not found`, service, 404, 'notfound');
  }
  if (!res.ok) {
    throw new ApiError(`${service}: HTTP ${res.status}`, service, res.status, 'other');
  }
  return res.json();
}

/**
 * Minimal Firebase Realtime Database client over HTTPS (same approach as the Haasewald GPS app):
 * each phone signs in anonymously (no email or password) and reads/writes only under
 * /df/h/<household code>. The database rules restrict what each phone may write.
 */
import Constants from 'expo-constants';
import * as SecureStore from 'expo-secure-store';

export interface FirebaseConfig {
  apiKey: string;
  databaseUrl: string;
}

export function firebaseConfig(): FirebaseConfig | null {
  const fb = (Constants.expoConfig?.extra as { firebase?: Partial<FirebaseConfig> } | undefined)?.firebase;
  if (!fb?.apiKey || !fb.databaseUrl) return null;
  return { apiKey: fb.apiKey, databaseUrl: fb.databaseUrl.replace(/\/+$/, '') };
}

const REFRESH_KEY = 'hh_refresh_token';
const UID_KEY = 'hh_uid';

let idToken: string | null = null;
let expiresAt = 0;
let uidMem: string | null = null;

async function post(url: string, body: string, contentType: string): Promise<Record<string, unknown>> {
  let res: Response;
  try {
    res = await fetch(url, { method: 'POST', headers: { 'Content-Type': contentType }, body });
  } catch {
    throw new Error('No internet connection. Household sync will try again later.');
  }
  const json = (await res.json().catch(() => ({}))) as Record<string, unknown>;
  if (!res.ok) {
    const msg = String((json.error as { message?: string } | undefined)?.message ?? res.status);
    if (msg.includes('ADMIN_ONLY_OPERATION') || msg.includes('OPERATION_NOT_ALLOWED')) throw new Error('Anonymous sign-in is turned off in the Firebase project.');
    throw new Error(`Sign-in failed (${msg}).`);
  }
  return json;
}

async function auth(cfg: FirebaseConfig): Promise<{ token: string; uid: string }> {
  if (idToken && uidMem && Date.now() < expiresAt - 60_000) return { token: idToken, uid: uidMem };
  const refresh = await SecureStore.getItemAsync(REFRESH_KEY);
  let o: Record<string, unknown> | null = null;
  if (refresh) {
    try {
      const r = await post(
        `https://securetoken.googleapis.com/v1/token?key=${encodeURIComponent(cfg.apiKey)}`,
        `grant_type=refresh_token&refresh_token=${encodeURIComponent(refresh)}`,
        'application/x-www-form-urlencoded',
      );
      o = { idToken: r.id_token, refreshToken: r.refresh_token, expiresIn: r.expires_in, localId: r.user_id };
    } catch (e) {
      if ((e as Error).message.startsWith('No internet')) throw e;
      o = null; // stale token: sign up again below (the household entry is re-written on the next sync)
    }
  }
  if (!o) o = await post(`https://identitytoolkit.googleapis.com/v1/accounts:signUp?key=${encodeURIComponent(cfg.apiKey)}`, JSON.stringify({ returnSecureToken: true }), 'application/json');
  idToken = String(o.idToken);
  uidMem = String(o.localId);
  expiresAt = Date.now() + Number(o.expiresIn ?? 3600) * 1000;
  await SecureStore.setItemAsync(REFRESH_KEY, String(o.refreshToken));
  await SecureStore.setItemAsync(UID_KEY, uidMem);
  return { token: idToken, uid: uidMem };
}

export async function myUid(cfg: FirebaseConfig): Promise<string> {
  return (await auth(cfg)).uid;
}

async function call<T>(cfg: FirebaseConfig, method: 'GET' | 'PUT' | 'DELETE', path: string, body?: unknown): Promise<T> {
  const { token } = await auth(cfg);
  let res: Response;
  try {
    res = await fetch(`${cfg.databaseUrl}/${path}.json?auth=${encodeURIComponent(token)}`, {
      method,
      headers: body === undefined ? undefined : { 'Content-Type': 'application/json' },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  } catch {
    throw new Error('No internet connection. Household sync will try again later.');
  }
  if (res.status === 401 || res.status === 403) {
    idToken = null;
    throw new Error('The household database refused the request. Its sharing rules may need updating (see Household & Invites help).');
  }
  if (res.status === 404) throw new Error('The household database address was not found.');
  if (!res.ok) throw new Error(`Household sync failed (HTTP ${res.status}).`);
  return (await res.json().catch(() => null)) as T;
}

export const fb = {
  get: <T>(cfg: FirebaseConfig, path: string) => call<T>(cfg, 'GET', path),
  put: (cfg: FirebaseConfig, path: string, body: unknown) => call<unknown>(cfg, 'PUT', path, body),
  del: (cfg: FirebaseConfig, path: string) => call<unknown>(cfg, 'DELETE', path),
};

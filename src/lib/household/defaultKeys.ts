/**
 * Family members never type API keys: the first phone that has the free data-source keys
 * (TMDB, OMDb, Streaming Availability) stores them in the family's Firebase database, and a new
 * install picks them up before setup. Keys already on a phone are never overwritten.
 */
import { getSecret, setSecret, type SecretName } from '../secrets';
import { fb, firebaseConfig } from './firebase';

const NAMES: SecretName[] = ['tmdb', 'omdb', 'rapidapi'];
const PATH = 'df/defaults';

/** Fill in any missing keys from the family's shared ones. Returns true if a TMDB key is now set. */
export async function adoptDefaultKeys(): Promise<boolean> {
  const cfg = firebaseConfig();
  if (cfg) {
    try {
      const remote = await fb.get<Partial<Record<SecretName, string>> | null>(cfg, PATH);
      for (const n of NAMES) {
        const v = remote?.[n];
        if (typeof v === 'string' && v.trim() && !(await getSecret(n))) await setSecret(n, v.trim());
      }
    } catch {
      // Offline or not set up: setup asks for the key as before.
    }
  }
  return !!(await getSecret('tmdb'));
}

/** Share this phone's keys for any the family doesn't have yet (first one in wins). */
export async function publishDefaultKeys(): Promise<void> {
  const cfg = firebaseConfig();
  if (!cfg) return;
  const remote = await fb.get<Partial<Record<SecretName, string>> | null>(cfg, PATH).catch(() => undefined);
  if (remote === undefined) return;
  for (const n of NAMES) {
    const mine = await getSecret(n);
    if (mine && !remote?.[n]) await fb.put(cfg, `${PATH}/${n}`, mine).catch(() => {});
  }
}

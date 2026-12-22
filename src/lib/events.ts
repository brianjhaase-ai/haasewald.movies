/** Tiny change bus so screens can refresh after data changes elsewhere. */
export type ChangeTopic = 'settings' | 'subscriptions' | 'user' | 'profile' | 'searches' | 'keys' | 'restore' | 'household';

type Listener = (topic: ChangeTopic) => void;
const listeners = new Set<Listener>();
let version = 0;

let held: Set<ChangeTopic> | null = null;

export function emitChange(topic: ChangeTopic) {
  if (held) {
    held.add(topic);
    return;
  }
  version++;
  for (const l of listeners) l(topic);
}

/**
 * Run a long job that changes many titles (an import, a Letterboxd sync) and tell the screens once
 * at the end, instead of after every title: each change makes the app rebuild everyone's taste
 * profile, which for a 1,000-title import meant hundreds of rebuilds while it ran.
 */
export async function batchChanges<T>(fn: () => Promise<T>): Promise<T> {
  if (held) return fn(); // already inside a batch
  held = new Set();
  try {
    return await fn();
  } finally {
    const topics = held;
    held = null;
    for (const t of topics) emitChange(t);
  }
}

export function onChange(l: Listener): () => void {
  listeners.add(l);
  return () => listeners.delete(l);
}

export function dataVersion() {
  return version;
}

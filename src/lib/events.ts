/** Tiny change bus so screens can refresh after data changes elsewhere. */
export type ChangeTopic = 'settings' | 'subscriptions' | 'user' | 'profile' | 'searches' | 'keys' | 'restore' | 'household';

type Listener = (topic: ChangeTopic) => void;
const listeners = new Set<Listener>();
let version = 0;

export function emitChange(topic: ChangeTopic) {
  version++;
  for (const l of listeners) l(topic);
}

export function onChange(l: Listener): () => void {
  listeners.add(l);
  return () => listeners.delete(l);
}

export function dataVersion() {
  return version;
}

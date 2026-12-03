import { useCallback, useEffect, useRef, useState } from 'react';
import { onChange, type ChangeTopic } from '@/lib/events';

export interface AsyncState<T> {
  data: T | undefined;
  error: Error | undefined;
  loading: boolean;
  reload: () => void;
}

/**
 * Run an async loader; re-run when deps change or when any of the given data topics change.
 */
export function useAsync<T>(fn: () => Promise<T>, deps: unknown[], topics: ChangeTopic[] = []): AsyncState<T> {
  const [data, setData] = useState<T>();
  const [error, setError] = useState<Error>();
  const [loading, setLoading] = useState(true);
  const [tick, setTick] = useState(0);
  const seq = useRef(0);
  const reload = useCallback(() => setTick((t) => t + 1), []);

  useEffect(() => {
    const my = ++seq.current;
    // Loading state must flip as soon as a new request starts (deliberate).
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setLoading(true);
    setError(undefined);
    fn()
      .then((d) => {
        if (my === seq.current) setData(d);
      })
      .catch((e: Error) => {
        if (my === seq.current) setError(e);
      })
      .finally(() => {
        if (my === seq.current) setLoading(false);
      });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [...deps, tick]);

  useEffect(() => {
    if (!topics.length) return;
    // A burst of changes (a restore, an import, a household sync) reloads once, not once per change.
    let timer: ReturnType<typeof setTimeout> | null = null;
    const off = onChange((t) => {
      if (!topics.includes(t) || timer) return;
      timer = setTimeout(() => {
        timer = null;
        setTick((x) => x + 1);
      }, 120);
    });
    return () => {
      off();
      if (timer) clearTimeout(timer);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [topics.join(',')]);

  return { data, error, loading, reload };
}

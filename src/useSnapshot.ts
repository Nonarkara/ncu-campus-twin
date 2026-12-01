import { useEffect, useState } from 'react';
import { fetchFeed } from './shared/fetch-feed';

export function useSnapshot<T>(url: string, valid: (data: unknown) => data is T, enabled = true) {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState(false);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    if (!enabled || data) return;
    const controller = new AbortController();
    void fetchFeed<unknown>(url, controller.signal, attempt ? 'no-cache' : undefined)
      .then(snapshot => {
        if (!valid(snapshot)) throw new Error('Invalid snapshot');
        if (!controller.signal.aborted) {
          setData(snapshot);
          setError(false);
        }
      })
      .catch(() => { if (!controller.signal.aborted) setError(true); });
    return () => controller.abort();
  }, [attempt, data, enabled, url, valid]);

  return {
    data, error,
    retry: () => { setError(false); setAttempt(n => n + 1); },
  };
}

import { useEffect, useState } from 'react';
import type { HAHistoryPoint } from '../types';
import { fetchHistory, generateDemoHistory } from './haHistoryApi';

const RETRY_MS = 3000;
/** Show the error only after this many failures in a row, so a reconnect does not flash it. */
const FAILURES_UNTIL_ERROR = 2;

interface Options {
  /** Show made-up data instead of asking Home Assistant. */
  demo: boolean;
  /** Load only while true (e.g. while a dialog is open). */
  enabled?: boolean;
  /** Load again after this many seconds. If undefined, load once. */
  refreshSeconds?: number;
}

/**
 * History of one entity. Failed requests are repeated after a few seconds, and data that is
 * already there stays visible meanwhile.
 */
export function useHistory(entityId: string, period: string, { demo, enabled = true, refreshSeconds }: Options) {
  const [points, setPoints] = useState<HAHistoryPoint[]>([]);
  const [error, setError] = useState(false);

  useEffect(() => {
    if (!enabled) return;
    setError(false);
    if (demo) {
      setPoints(generateDemoHistory(period));
      return;
    }
    setPoints([]);

    let cancelled = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let failures = 0;
    let loaded = false;

    const load = async () => {
      let next = refreshSeconds !== undefined ? refreshSeconds * 1000 : undefined;
      try {
        const data = await fetchHistory(entityId, period);
        if (cancelled) return;
        failures = 0;
        loaded = true;
        setPoints(data);
        setError(false);
      } catch {
        if (cancelled) return;
        failures++;
        if (!loaded && failures >= FAILURES_UNTIL_ERROR) setError(true);
        next = RETRY_MS;
      }
      if (next !== undefined) timer = setTimeout(load, next);
    };

    load();
    return () => { cancelled = true; clearTimeout(timer); };
  }, [entityId, period, demo, enabled, refreshSeconds]);

  return { points, error };
}

import { useEffect, useState } from 'react';

const MAX_TIMEOUT = 2_147_483_647;

/**
 * Returns the current time and re-renders exactly when `deadline` passes, plus every
 * `intervalMs` as a safety net (e.g. after the device sleeps).
 */
export function useNow(deadline: number | null, intervalMs = 30_000): number {
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    const tick = () => setNow(Date.now());
    const interval = setInterval(tick, intervalMs);
    let timeout: ReturnType<typeof setTimeout> | undefined;
    if (deadline !== null) {
      const delay = deadline - Date.now();
      if (delay > 0) timeout = setTimeout(tick, Math.min(delay + 50, MAX_TIMEOUT));
    }
    document.addEventListener('visibilitychange', tick);
    return () => {
      clearInterval(interval);
      clearTimeout(timeout);
      document.removeEventListener('visibilitychange', tick);
    };
  }, [deadline, intervalMs]);

  return now;
}

import { useEffect, useState } from 'react';

/** Shows the screen again each time a new period of this length starts, and returns the time it did. */
export function useRefresh(everyMs: number): number {
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    const timer = setTimeout(() => setNow(Date.now()), everyMs - (now % everyMs) + 50);
    return () => clearTimeout(timer);
  }, [now, everyMs]);
  return now;
}

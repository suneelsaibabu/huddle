// How Huddle's server is doing, for the owner's stats page: AI requests, errors and slow answers each day (kept 14 days
// in memory, so a restart starts them again), and the server's memory and time up. No names, numbers or messages.
import { freemem, totalmem, loadavg } from 'node:os';

export function makeHealth({ now = Date.now, slowMs = 10_000 } = {}) {
  const days = new Map();
  const dayOf = (at) => new Date(at).toISOString().slice(0, 10);
  const startedAt = now();
  return {
    /** One answer from the AI routes: how long it took and its status. */
    seen(ms, status) {
      const day = dayOf(now());
      const one = days.get(day) ?? { requests: 0, errors: 0, slow: 0, slowest: 0 };
      one.requests += 1;
      if (status >= 500) one.errors += 1;
      if (ms > slowMs) one.slow += 1;
      one.slowest = Math.max(one.slowest, ms);
      days.set(day, one);
      if (days.size > 14) days.delete([...days.keys()].sort()[0]);
    },
    report() {
      const memory = process.memoryUsage();
      return {
        days: [...days].sort(([a], [b]) => a.localeCompare(b)).map(([date, one]) => ({ date, ...one })),
        upHours: (now() - startedAt) / 3_600_000,
        serverMB: Math.round(memory.rss / 1_048_576),
        freeMB: Math.round(freemem() / 1_048_576), totalMB: Math.round(totalmem() / 1_048_576),
        load: Math.round(loadavg()[0] * 100) / 100,
      };
    },
  };
}

import type { Envelope } from './room.ts';

export type TransportUpdate =
  | { type: 'connected' }
  | { type: 'disconnected'; reason: string }
  /** The server restarted and lost its history; start the room again. */
  | { type: 'reset' }
  | { type: 'events'; events: Envelope[] };

export interface Transport {
  /** Starts delivering updates and returns a function that stops them. */
  start(listener: (update: TransportUpdate) => void): () => void;
  send(envelope: Envelope): Promise<void>;
}

/** Keeps everything on this phone. Used for the demo chat with Alex. */
export function localTransport(history: Envelope[]): Transport {
  let listener: ((update: TransportUpdate) => void) | undefined;
  return {
    start(next) {
      listener = next;
      next({ type: 'events', events: history });
      next({ type: 'connected' });
      return () => { listener = undefined; };
    },
    async send(envelope) { listener?.({ type: 'events', events: [envelope] }); },
  };
}

/** Talks to `server/server.mjs`, which stores the events in order for both phones. */
export function liveTransport(server: string, room: string, user: string): Transport {
  const url = `${server.replace(/\/+$/, '')}/rooms/${room}/events`;

  async function request(target: string, options: RequestInit, timeoutMs: number, stop?: AbortSignal) {
    const controller = new AbortController();
    const abort = () => controller.abort();
    const timer = setTimeout(abort, timeoutMs);
    stop?.addEventListener('abort', abort);
    try {
      const response = await fetch(target, { ...options, signal: controller.signal });
      const body = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(body.error ?? "The chat server didn't answer properly.");
      return body;
    } finally {
      clearTimeout(timer);
      stop?.removeEventListener('abort', abort);
    }
  }

  return {
    start(listener) {
      const stop = new AbortController();
      void (async () => {
        let epoch: string | undefined;
        let next = 0;
        let connected = false;
        while (!stop.signal.aborted) {
          try {
            // Once connected, the server holds the request open until something happens.
            const query = `after=${next}&user=${encodeURIComponent(user)}&wait=${connected ? 1 : 0}`;
            const batch = await request(`${url}?${query}`, {}, 40_000, stop.signal);
            if (stop.signal.aborted) return;
            if (epoch && epoch !== batch.epoch) {
              epoch = undefined;
              next = 0;
              connected = false;
              listener({ type: 'reset' });
              continue;
            }
            if (batch.events.length) listener({ type: 'events', events: batch.events });
            if (!connected) listener({ type: 'connected' });
            connected = true;
            epoch = batch.epoch;
            next = batch.next;
          } catch (error) {
            if (stop.signal.aborted) return;
            connected = false;
            listener({ type: 'disconnected', reason: error instanceof Error ? error.message : 'No connection' });
            await new Promise((resolve) => setTimeout(resolve, 2000));
          }
        }
      })();
      return () => stop.abort();
    },
    async send(envelope) {
      await request(url, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(envelope) }, 10_000);
    },
  };
}

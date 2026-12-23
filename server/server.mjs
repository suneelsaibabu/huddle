// Test chat server: keeps each room's events in order, in memory. No accounts, no storage.
// Start with: node server.mjs
import { createServer } from 'node:http';
import { randomUUID } from 'node:crypto';
import { pathToFileURL } from 'node:url';

const MAX_BODY = 64 * 1024;
const MAX_EVENTS = 10_000;
const MAX_ROOMS = 200;

export function makeServer({ waitMs = 25_000 } = {}) {
  const epoch = randomUUID(); // tells phones when a restart has wiped the rooms
  const rooms = new Map();

  const reply = (res, status, body) => {
    res.writeHead(status, { 'content-type': 'application/json' });
    res.end(JSON.stringify(body));
  };

  // The first two people in a room keep it; anyone else is turned away.
  const enter = (code, user) => {
    let room = rooms.get(code);
    if (!room) {
      if (rooms.size >= MAX_ROOMS) return null;
      room = { users: new Set(), events: [], ids: new Set(), waiting: new Set() };
      rooms.set(code, room);
    }
    if (!room.users.has(user) && room.users.size >= 2) return null;
    room.users.add(user);
    return room;
  };

  return createServer(async (req, res) => {
    try {
      const url = new URL(req.url, 'http://localhost');
      const code = url.pathname.match(/^\/rooms\/([a-z0-9-]{4,40})\/events$/)?.[1];
      if (!code) return reply(res, 404, { error: 'Not found' });

      if (req.method === 'GET') {
        const user = url.searchParams.get('user');
        const after = Number(url.searchParams.get('after') ?? 0);
        if (!user || !Number.isInteger(after) || after < 0) return reply(res, 400, { error: 'Bad request' });
        const room = enter(code, user);
        if (!room) return reply(res, 403, { error: 'This room is full.' });
        const answer = () => reply(res, 200, { epoch, next: room.events.length, events: room.events.slice(after) });
        if (url.searchParams.get('wait') !== '1' || after !== room.events.length) return answer();
        const finish = () => {
          clearTimeout(timer);
          room.waiting.delete(finish);
          if (!res.destroyed) answer();
        };
        const timer = setTimeout(finish, waitMs);
        room.waiting.add(finish);
        res.on('close', () => { clearTimeout(timer); room.waiting.delete(finish); });
        return;
      }

      if (req.method === 'POST') {
        const chunks = [];
        let size = 0;
        for await (const chunk of req) {
          size += chunk.length;
          if (size > MAX_BODY) return reply(res, 413, { error: 'That message is too long.' });
          chunks.push(chunk);
        }
        let event;
        try { event = JSON.parse(Buffer.concat(chunks)); } catch { /* handled below */ }
        if (typeof event?.id !== 'string' || typeof event.sender !== 'string' || !event.event) {
          return reply(res, 400, { error: 'Bad request' });
        }
        const room = enter(code, event.sender);
        if (!room) return reply(res, 403, { error: 'This room is full.' });
        if (!room.ids.has(event.id)) {
          if (room.events.length >= MAX_EVENTS) return reply(res, 507, { error: 'This room has reached its limit.' });
          room.ids.add(event.id);
          room.events.push(event);
          for (const finish of [...room.waiting]) finish();
        }
        return reply(res, 200, {});
      }
      reply(res, 405, { error: 'Not allowed' });
    } catch {
      if (!res.headersSent) reply(res, 500, { error: 'Server error' });
    }
  });
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const port = Number(process.env.PORT ?? 8787);
  const host = process.env.HOST ?? '127.0.0.1'; // HOST=0.0.0.0 lets phones on your Wi-Fi connect
  makeServer().listen(port, host, () => console.log(`Huddle test server on http://${host}:${port}`));
}

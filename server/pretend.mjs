// What the pretend businesses' systems share. Each runs as its own web service with its own key, as a real one would.
import { createHash, randomBytes } from 'node:crypto';
import { createServer } from 'node:http';

export const luckOf = (text) => createHash('md5').update(text).digest().readUInt32BE(0);
export const digits = (phone) => String(phone ?? '').replace(/\D/g, '');
export const addDays = (day, days) => new Date(Date.parse(`${day}T00:00:00Z`) + days * 86_400_000).toISOString().slice(0, 10);
export const isDay = (day) => /^\d{4}-\d\d-\d\d$/.test(day ?? '') && Number.isFinite(Date.parse(`${day}T00:00:00Z`)) && addDays(day, 0) === day;
const austin = new Intl.DateTimeFormat('sv-SE', { timeZone: 'America/Chicago', dateStyle: 'short', timeStyle: 'short' });
/** The time in Austin, where they all are, such as 2026-12-23T18:15. */
export const clockIn = (now) => austin.format(now).replace(' ', 'T');
export const newCode = (start, taken) => { for (;;) { const code = start + randomBytes(2).toString('hex').toUpperCase(); if (!taken.has(code)) return code; } };

/** The entries that share the most words with a search, best first. `parts` gives an entry's main text and its other text. */
export function searchIn(entries, search, parts, most) {
  const wanted = (String(search ?? '').toLowerCase().match(/[a-z]{3,}/g) ?? []).map((word) => word.replace(/s$/, ''));
  const score = (entry) => { const [main, other] = parts(entry).map((text) => text.toLowerCase()); return wanted.reduce((sum, word) => sum + (main.includes(word) ? 3 : 0) + (other.includes(word) ? 1 : 0), 0); };
  return entries.map((entry) => ({ entry, score: score(entry) })).filter((item) => item.score).sort((a, b) => b.score - a.score).slice(0, most).map((item) => item.entry);
}
export const rulesAbout = (rules, about) => searchIn(rules, about, (rule) => rule, 3).map(([title, text]) => ({ title, text }));

/** A web service that does `work`: "GET /path" to a function of the query or the body. Nothing means a bad request, and `{ status }` a refusal. */
export function serve(key, work) {
  const done = new Map();
  return createServer(async (req, res) => {
    const reply = (status, value) => { res.writeHead(status, { 'content-type': 'application/json' }); res.end(JSON.stringify(value)); };
    try {
      if (req.headers['x-api-key'] !== key) return reply(401, { error: 'key' });
      const url = new URL(req.url, 'http://localhost');
      const chunks = [];
      for await (const chunk of req) chunks.push(chunk);
      const name = `${req.method} ${url.pathname}`;
      if (!Object.hasOwn(work, name)) return reply(404, { error: 'path' });
      // A request sent twice after a lost connection books only once.
      const once = req.headers['idempotency-key'];
      if (once && done.has(once)) return reply(200, done.get(once));
      const result = work[name](req.method === 'GET' ? Object.fromEntries(url.searchParams) : JSON.parse(Buffer.concat(chunks)));
      if (!result) return reply(400, { error: 'request' });
      if (result.status) return reply(result.status, { error: 'changed' });
      if (once) done.set(once, result);
      return reply(200, result);
    } catch {
      return reply(400, { error: 'request' });
    }
  });
}

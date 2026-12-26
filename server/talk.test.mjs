import test from 'node:test';
import assert from 'node:assert/strict';
import { makeServer } from './server.mjs';

async function withTalk(run) {
  let clock = 1_000_000;
  const server = makeServer({ waitMs: 300, now: () => clock });
  await new Promise((done) => server.listen(0, '127.0.0.1', done));
  const base = `http://127.0.0.1:${server.address().port}/talk`;
  const read = (room, user, after = 0, wait = 0) => fetch(`${base}/${room}?user=${user}&after=${after}&wait=${wait}`).then(async (r) => ({ status: r.status, ...(await r.json()) }));
  const say = (room, userId, id, text, name = userId) => fetch(`${base}/${room}`, { method: 'POST', body: JSON.stringify({ id, userId, name, text }) });
  const report = (room, by, messageId) => fetch(`${base}/${room}/report`, { method: 'POST', body: JSON.stringify({ by, messageId }) });
  try { await run({ read, say, report, tick: (ms) => { clock += ms; } }); } finally { server.closeAllConnections(); server.close(); }
}

test('a movie talk room has no member limit, and everyone sees the same messages', () => withTalk(async ({ read, say, tick }) => {
  for (const [i, user] of ['ana', 'ben', 'cat', 'dev'].entries()) { assert.equal((await say('movies-telugu', user, `m${i}`, `hi from ${user}`)).status, 200); tick(2000); }
  const [a, d] = await Promise.all([read('movies-telugu', 'ana'), read('movies-telugu', 'dev')]);
  assert.deepEqual(a.messages.map((m) => m.text), ['hi from ana', 'hi from ben', 'hi from cat', 'hi from dev']);
  assert.deepEqual(a.messages, d.messages);
  assert.equal(a.online, 4);
}));

test('a waiting phone hears a new message at once, and only newer ones', () => withTalk(async ({ read, say }) => {
  const first = await read('movies-hindi', 'ana');
  const waiting = read('movies-hindi', 'ana', first.next, 1);
  await new Promise((r) => setTimeout(r, 50));
  await say('movies-hindi', 'ben', 'x1', 'Interval twist was crazy');
  assert.deepEqual((await waiting).messages.map((m) => m.text), ['Interval twist was crazy']);
}));

test('too many messages too fast are refused', () => withTalk(async ({ say, tick }) => {
  assert.equal((await say('movies-tamil', 'ana', 'a1', 'one')).status, 200);
  assert.equal((await say('movies-tamil', 'ana', 'a2', 'two')).status, 429);
  tick(1600);
  assert.equal((await say('movies-tamil', 'ana', 'a3', 'three')).status, 200);
}));

test('a message reported by three people is hidden; the writer cannot count', () => withTalk(async ({ read, say, report }) => {
  await say('movies-english', 'spam', 's1', 'buy followers');
  for (const by of ['spam', 'ana', 'ben']) await report('movies-english', by, 's1');
  assert.equal((await read('movies-english', 'ana')).messages[0].text, 'buy followers');
  await report('movies-english', 'cat', 's1');
  const [message] = (await read('movies-english', 'ana')).messages;
  assert.equal(message.text, '');
  assert.equal(message.isHidden, true);
}));

test('empty, too long or unnamed messages and other rooms are turned away', () => withTalk(async ({ read, say }) => {
  assert.equal((await say('movies-telugu', 'ana', 'e1', '   ')).status, 400);
  assert.equal((await say('movies-telugu', 'ana', 'e2', 'x'.repeat(501))).status, 400);
  assert.equal((await say('movies-telugu', 'ana', 'e3', 'hi', '')).status, 400);
  assert.equal((await read('private-room', 'ana')).status, 404);
}));

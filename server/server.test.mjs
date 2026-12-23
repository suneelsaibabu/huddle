import test from 'node:test';
import assert from 'node:assert/strict';
import { makeServer } from './server.mjs';

async function withServer(run) {
  const server = makeServer({ waitMs: 300 });
  await new Promise((done) => server.listen(0, '127.0.0.1', done));
  const base = `http://127.0.0.1:${server.address().port}/rooms/test-room/events`;
  const get = (user, after = 0, wait = 0) => fetch(`${base}?user=${user}&after=${after}&wait=${wait}`);
  const post = (sender, id, text) => fetch(base, { method: 'POST', body: JSON.stringify({ id, sender, sentAt: 0, event: { message: { text } } }) });
  try { await run({ base, get, post }); } finally { server.closeAllConnections(); server.close(); }
}

test('both people get the same events in the same order', () => withServer(async ({ get, post }) => {
  await post('ana', '1', 'hi'); await post('ben', '2', 'hello');
  const [a, b] = await Promise.all([get('ana'), get('ben')].map(async (r) => (await r).json()));
  assert.deepEqual(a, b);
  assert.deepEqual(a.events.map((e) => e.id), ['1', '2']);
}));

test('a waiting phone hears about a new event at once', () => withServer(async ({ get, post }) => {
  const waiting = get('ana', 0, 1).then((r) => r.json());
  await new Promise((r) => setTimeout(r, 50));
  await post('ben', '1', 'hi');
  assert.equal((await waiting).events.length, 1);
}));

test('waiting ends quietly when nothing happens', () => withServer(async ({ get }) => {
  assert.deepEqual((await (await get('ana', 0, 1)).json()).events, []);
}));

test('a resent event is stored once', () => withServer(async ({ get, post }) => {
  await post('ana', '1', 'hi'); await post('ana', '1', 'hi');
  assert.equal((await (await get('ana')).json()).events.length, 1);
}));

test('a third person is turned away', () => withServer(async ({ get, post }) => {
  await get('ana'); await get('ben');
  assert.equal((await get('cat')).status, 403);
  assert.equal((await post('cat', '9', 'hi')).status, 403);
}));

test('bad requests are refused', () => withServer(async ({ base, get }) => {
  assert.equal((await fetch(base, { method: 'POST', body: '{' })).status, 400);
  assert.equal((await fetch(base, { method: 'POST', body: 'null' })).status, 400);
  assert.equal((await get('ana', -1)).status, 400);
  assert.equal((await fetch(base, { method: 'POST', body: 'x'.repeat(600_000) })).status, 413);
}));

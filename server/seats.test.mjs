import test from 'node:test';
import assert from 'node:assert/strict';
import { makeServer } from './server.mjs';

const withServer = async (run) => {
  const clock = { now: 0 };
  const server = makeServer({ now: () => clock.now });
  await new Promise((done) => server.listen(0, '127.0.0.1', done));
  const url = `http://127.0.0.1:${server.address().port}`;
  const post = (path, body) => fetch(`${url}${path}`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }).then(async (r) => ({ status: r.status, ...(await r.json()) }));
  const get = (path) => fetch(`${url}${path}`).then(async (r) => ({ status: r.status, ...(await r.json()) }));
  try { await run({ post, get, clock }); } finally { server.close(); }
};

test('two phones see the same seats: one holds, the other sees them taken, and only the holder can book', () => withServer(async ({ post, get, clock }) => {
  const key = '/seats/grand/screen-1/2026-12-24T19:00';
  const held = await post(`${key}/hold`, { by: 'phone-ana', seats: ['G7', 'G8'] });
  assert.equal(held.status, 200);
  assert.deepEqual(held.mine, ['G7', 'G8']);
  assert.equal(held.until, 8 * 60_000);
  assert.deepEqual((await get(`${key}?by=phone-ben`)).taken, ['G7', 'G8']);
  const clash = await post(`${key}/hold`, { by: 'phone-ben', seats: ['G8', 'G9'] });
  assert.equal(clash.status, 409);
  assert.deepEqual(clash.gone, ['G8']);
  assert.equal((await post(`${key}/book`, { by: 'phone-ben' })).status, 409);
  clock.now = 60_000;
  const booked = await post(`${key}/book`, { by: 'phone-ana' });
  assert.deepEqual(booked.booked, ['G7', 'G8']);
  clock.now = 10 * 60 * 60_000;
  assert.deepEqual((await get(`${key}?by=phone-ben`)).taken, ['G7', 'G8'], 'booked seats never come back');
}));

test('a hold runs out after 8 minutes, and releasing lets the seats go at once', () => withServer(async ({ post, get, clock }) => {
  const key = '/seats/bus-12/2026-12-25T08:00';
  await post(`${key}/hold`, { by: 'phone-ana', seats: ['L11'] });
  clock.now = 8 * 60_000;
  assert.deepEqual((await get(`${key}?by=phone-ben`)).taken, []);
  await post(`${key}/hold`, { by: 'phone-ben', seats: ['L11'] });
  await post(`${key}/release`, { by: 'phone-ben' });
  assert.deepEqual((await get(`${key}?by=phone-ana`)).taken, []);
}));

test('bad seat requests are refused', () => withServer(async ({ post, get }) => {
  assert.equal((await post('/seats/x/hold', { by: 'phone-ana', seats: ['A1'] })).status, 400, 'key too short');
  assert.equal((await post('/seats/show-1/hold', { by: 'phone-ana', seats: ['a1<script>'] })).status, 400);
  assert.equal((await post('/seats/show-1/hold', { by: 'phone-ana', seats: Array.from({ length: 11 }, (_, i) => `A${i + 1}`) })).status, 400);
  assert.equal((await post('/seats/show-1/hold', { by: 'no', seats: ['A1'] })).status, 400);
  assert.equal((await get('/seats/show-1')).status, 400);
}));

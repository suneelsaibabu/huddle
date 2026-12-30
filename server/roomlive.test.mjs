import test from 'node:test';
import assert from 'node:assert/strict';
import { makeServer } from './server.mjs';

const passOf = (user) => `pass-${user}-0123456789abcdefghij`;
async function withRooms(run, { isNew = () => false, planOf = () => 'plus' } = {}) {
  let clock = 1_000_000;
  const ai = Object.assign(async () => ({ status: 404, body: {} }), {
    knowsPhone: (pass) => pass.startsWith('pass-'), judgeTalk: async (words) => (/scam/i.test(words) ? 'breaks' : 'fine'),
    isNewPhone: (pass) => isNew(pass), isOwnerPass: () => false, planOfPhone: (pass) => planOf(pass),
  });
  const server = makeServer({ waitMs: 300, ai, now: () => clock });
  await new Promise((done) => server.listen(0, '127.0.0.1', done));
  const base = `http://127.0.0.1:${server.address().port}/talk`;
  const post = (path, user, body = {}) => fetch(`${base}/${path}`, { method: 'POST', headers: { authorization: `Bearer ${passOf(user)}`, 'x-talk-name': user }, body: JSON.stringify(body) })
    .then(async (r) => ({ status: r.status, ...(await r.json()) }));
  const room = (user) => fetch(`${base}/movies-telugu?after=0`, { headers: { authorization: `Bearer ${passOf(user)}`, 'x-talk-name': user } }).then((r) => r.json());
  try { await run({ post, room, tick: (ms) => { clock += ms; } }); } finally { server.closeAllConnections(); server.close(); }
}
const L = 'roomlive/movies-telugu';

test('a host starts one live in a room; the room shows it; fans watch and comment', () => withRooms(async ({ post, room }) => {
  const started = await post(`${L}/start`, 'ana', { topic: 'Nani movie discussion' });
  assert.equal(started.live.isHost, true);
  assert.equal((await post(`${L}/start`, 'ben', { topic: 'Another one' })).error, 'live-already');
  assert.deepEqual((await room('cat')).live.topic, 'Nani movie discussion');
  await post(`${L}/watch`, 'ben');
  assert.equal((await post(`${L}/comment`, 'ben', { text: 'Hi everyone' })).status, 200);
  const seen = (await post(`${L}/watch`, 'ana')).live;
  assert.equal(seen.watching, 2);
  assert.deepEqual(seen.comments.map((one) => one.text), ['Hi everyone']);
}));

test('the host brings up to 3 raised hands on stage, takes them down, removes people, and ends it', () => withRooms(async ({ post }) => {
  await post(`${L}/start`, 'ana', { topic: 'Pushpa review' });
  for (const fan of ['ben', 'cat', 'dev', 'eve']) { await post(`${L}/watch`, fan); await post(`${L}/hand`, fan, { up: true }); }
  assert.equal((await post(`${L}/stage`, 'ben', { userId: 'x', on: true })).status, 403, 'only the host');
  const you = async (fan) => (await post(`${L}/watch`, fan)).live.people.find((one) => one.name === fan).userId;
  const ids = { ben: await you('ben'), cat: await you('cat'), dev: await you('dev'), eve: await you('eve') };
  for (const fan of ['ben', 'cat', 'dev']) assert.equal((await post(`${L}/stage`, 'ana', { userId: ids[fan], on: true })).status, 200);
  assert.equal((await post(`${L}/stage`, 'ana', { userId: ids.eve, on: true })).error, 'stage-full');
  assert.equal((await post(`${L}/watch`, 'ben')).live.isOnStage, true);
  await post(`${L}/stage`, 'ana', { userId: ids.ben, on: false });
  assert.equal((await post(`${L}/watch`, 'ben')).live.isOnStage, false);
  await post(`${L}/remove`, 'ana', { userId: ids.eve });
  assert.equal((await post(`${L}/watch`, 'eve')).error, 'removed');
  await post(`${L}/end`, 'ana');
  assert.equal((await post(`${L}/watch`, 'ben')).error, 'ended');
}));

test('cheap by design: 2 hours at most, ends when the host leaves, one a day, rules on the topic', () => withRooms(async ({ post, tick }) => {
  assert.equal((await post(`${L}/start`, 'ana', { topic: 'scam money' })).error, 'topic-rules');
  await post(`${L}/start`, 'ana', { topic: 'Movie talk' });
  await post(`${L}/watch`, 'ben');
  tick(50_000);
  assert.equal((await post(`${L}/watch`, 'ben')).live.isHostAway, true, 'the host’s phone dropped: the live waits');
  assert.equal((await post(`${L}/watch`, 'ana')).live.isHost, true, 'the host comes back to the same live');
  tick(190_000); await post(`${L}/watch`, 'ben');
  assert.equal((await post(`${L}/watch`, 'ben')).error, 'ended', 'the host didn’t come back within 3 minutes');
  assert.ok((await post(`${L}/start`, 'ana', { topic: 'Back again' })).live, 'within its 2 hours the host can start the same live again');
  await post(`${L}/end`, 'ana');
  assert.ok((await post(`${L}/start`, 'ana', { topic: 'Ended by mistake' })).live, 'ended by mistake: start again');
  await post(`${L}/end`, 'ana');
  tick(2 * 3_600_000);
  assert.equal((await post(`${L}/start`, 'ana', { topic: 'Again' })).error, 'host-limit', 'after the 2 hours, one live a day');
  await post(`${L}/start`, 'ben', { topic: 'Long one' });
  for (let i = 0; i < 250; i += 1) { tick(30_000); await post(`${L}/watch`, 'ben'); await post(`${L}/watch`, 'cat'); }
  assert.equal((await post(`${L}/watch`, 'cat')).error, 'ended', '2 hours at most');
}));

test('new phones can’t host a live, and starting one needs Plus; watching is free', async () => {
  await withRooms(async ({ post }) => { assert.equal((await post(`${L}/start`, 'ana', { topic: 'Hello' })).error, 'too-new'); }, { isNew: () => true });
  await withRooms(async ({ post }) => {
    assert.equal((await post(`${L}/start`, 'ana', { topic: 'Hello' })).error, 'plus-only');
    await post(`${L}/start`, 'pro', { topic: 'Big live' });
    assert.equal((await post(`${L}/watch`, 'ana')).live.mostWatching, 500);
  }, { planOf: (pass) => (pass.includes('pro') ? 'pro' : 'free') });
});

test('a speaker who drops out frees their place, so the host can approve someone else', () => withRooms(async ({ post, tick }) => {
  await post(`${L}/start`, 'ana', { topic: 'Movie night' });
  for (const fan of ['ben', 'cat', 'dev', 'eve']) await post(`${L}/watch`, fan);
  const idOf = async (fan) => (await post(`${L}/watch`, 'ana')).live.people.find((one) => one.name === fan).userId;
  for (const fan of ['ben', 'cat', 'dev']) await post(`${L}/stage`, 'ana', { userId: await idOf(fan), on: true });
  const eve = await idOf('eve');
  assert.equal((await post(`${L}/stage`, 'ana', { userId: eve, on: true })).error, 'stage-full');
  tick(30_000); for (const fan of ['ana', 'cat', 'dev', 'eve']) await post(`${L}/watch`, fan);
  tick(30_000); for (const fan of ['ana', 'cat', 'dev', 'eve']) await post(`${L}/watch`, fan);
  // Ben closed the app a minute ago.
  assert.equal((await post(`${L}/stage`, 'ana', { userId: eve, on: true })).status, 200);
}));

import test from 'node:test';
import assert from 'node:assert/strict';
import { makeServer } from './server.mjs';
import { cleanName, cleanText, makeTalk } from './talk.mjs';

// A stand-in for Huddle's AI server: it knows passes that start with "pass-".
const ai = Object.assign(async () => ({ status: 404, body: {} }), { knowsPhone: (pass) => pass.startsWith('pass-') });
const passOf = (user) => `pass-${user}-0123456789abcdefghij`;

async function withTalk(run, options = {}) {
  let clock = 1_000_000;
  const server = makeServer({ waitMs: 300, now: () => clock, ai, ...options });
  await new Promise((done) => server.listen(0, '127.0.0.1', done));
  const base = `http://127.0.0.1:${server.address().port}/talk`;
  const auth = (user) => (user ? { authorization: `Bearer ${user.startsWith('raw:') ? user.slice(4) : passOf(user)}` } : {});
  const read = (room, user, after = 0, wait = 0) => fetch(`${base}/${room}?after=${after}&wait=${wait}`, { headers: auth(user) }).then(async (r) => ({ status: r.status, ...(await r.json()) }));
  const say = (room, user, id, text, name = user) => fetch(`${base}/${room}`, { method: 'POST', headers: auth(user), body: JSON.stringify({ id, name, text }) });
  const report = (room, user, messageId) => fetch(`${base}/${room}/report`, { method: 'POST', headers: auth(user), body: JSON.stringify({ messageId }) });
  try { await run({ read, say, report, tick: (ms) => { clock += ms; } }); } finally { server.closeAllConnections(); server.close(); }
}

test('a movie talk room has no member limit, and everyone sees the same messages', () => withTalk(async ({ read, say, tick }) => {
  for (const [i, user] of ['ana', 'ben', 'cat', 'dev'].entries()) { assert.equal((await say('movies-telugu', user, `m${i}`, `hi from ${user}`)).status, 200); tick(2000); }
  const [a, d] = await Promise.all([read('movies-telugu', 'ana'), read('movies-telugu', 'dev')]);
  assert.deepEqual(a.messages.map((m) => m.text), ['hi from ana', 'hi from ben', 'hi from cat', 'hi from dev']);
  assert.deepEqual(a.messages, d.messages);
  assert.equal(a.online, 4);
}));

test('only signed-in phones can read or write', () => withTalk(async ({ read, say }) => {
  assert.equal((await read('movies-telugu')).status, 401);
  assert.equal((await say('movies-telugu', undefined, 'x', 'hi')).status, 401);
  assert.equal((await say('movies-telugu', 'raw:fake-pass-0123456789abcdefghij', 'y', 'hi')).status, 401);
}));

test('the server says who wrote it: a phone cannot write as someone else, and nothing personal is shown', () => withTalk(async ({ read, say }) => {
  await say('movies-hindi', 'ana', 'a1', 'hello', 'Ana');
  const ben = await read('movies-hindi', 'ben');
  const ana = await read('movies-hindi', 'ana');
  const [message] = ben.messages;
  assert.equal(message.userId, ana.you);
  assert.notEqual(message.userId, ben.you);
  assert.deepEqual(Object.keys(message).sort(), ['id', 'n', 'name', 'sentAt', 'text', 'userId']);
  assert.ok(!JSON.stringify(ben).includes('pass-'));
}));

test('a waiting phone hears a new message at once, and only newer ones', () => withTalk(async ({ read, say }) => {
  const first = await read('movies-hindi', 'ana');
  const waiting = read('movies-hindi', 'ana', first.next, 1);
  await new Promise((r) => setTimeout(r, 50));
  await say('movies-hindi', 'ben', 'x1', 'Interval twist was crazy');
  assert.deepEqual((await waiting).messages.map((m) => m.text), ['Interval twist was crazy']);
}));

test('messages are deleted after 3 hours', () => withTalk(async ({ read, say, tick }) => {
  await say('movies-tamil', 'ana', 'old', 'seen it yesterday');
  tick(2 * 3_600_000);
  await say('movies-tamil', 'ben', 'new', 'how is it?');
  assert.deepEqual((await read('movies-tamil', 'cat')).messages.map((m) => m.id), ['old', 'new']);
  tick(1.5 * 3_600_000);
  const now = await read('movies-tamil', 'cat');
  assert.deepEqual(now.messages.map((m) => m.id), ['new']);
  assert.equal(now.keepHours, 3);
}));

test('how long messages last can be changed', () => withTalk(async ({ read, say, tick }) => {
  await say('movies-tamil', 'ana', 'm', 'hi');
  tick(1.1 * 3_600_000);
  assert.deepEqual((await read('movies-tamil', 'ana')).messages, []);
}, { talkHours: '1' }));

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

test('a reported message is held out of sight for a week after it leaves the room, then deleted', async () => {
  let clock = 0;
  const talk = makeTalk({ now: () => clock, knows: () => true });
  const calls = [];
  const fake = (method, path, json, pass) => {
    const res = { destroyed: false, on() {}, writeHead() {}, end(text) { calls.push(JSON.parse(text)); } };
    return talk({ method, headers: { authorization: `Bearer ${pass}` } }, res, new URL(`http://x${path}`), { bodyOf: async () => ({ json }), reply: (_, status, body) => calls.push({ status, ...body }) });
  };
  await fake('POST', '/talk/movies-telugu', { id: 'bad', name: 'X', text: 'rude words' }, 'pass-writer-0123456789abcdefghij');
  await fake('POST', '/talk/movies-telugu/report', { messageId: 'bad' }, 'pass-reader-0123456789abcdefghij');
  clock += 4 * 3_600_000;
  await fake('GET', '/talk/movies-telugu?after=0', {}, 'pass-reader-0123456789abcdefghij');
  assert.deepEqual(calls.at(-1).messages, []);
  assert.deepEqual(talk.heldReports().map((message) => message.text), ['rude words']);
  clock += 8 * 24 * 3_600_000;
  await fake('GET', '/talk/movies-telugu?after=0', {}, 'pass-reader-0123456789abcdefghij');
  assert.deepEqual(talk.heldReports(), []);
});

test('names and words are cleaned; empty, too long or other rooms are turned away', () => withTalk(async ({ read, say }) => {
  assert.equal(cleanName('  Ana​\n Rao  '), 'Ana Rao');
  assert.equal(cleanText('hi‮ there\r\n\n\n\n\nbye'), 'hi there\n\n\nbye');
  assert.equal((await say('movies-telugu', 'ana', 'e1', '   ')).status, 400);
  assert.equal((await say('movies-telugu', 'ana', 'e2', 'x'.repeat(501))).status, 400);
  assert.equal((await say('movies-telugu', 'ana', 'e3', 'hi', '​')).status, 400);
  assert.equal((await read('private-room', 'ana')).status, 404);
}));

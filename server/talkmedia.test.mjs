import test from 'node:test';
import assert from 'node:assert/strict';
import { makeServer } from './server.mjs';

// A stand-in AI: a picture whose bytes spell "bad" breaks the rules, "maybe" can't be checked, anything else is fine.
const verdictOf = (data) => { const text = Buffer.from(data, 'base64').toString(); return text.includes('bad') ? 'breaks' : text.includes('maybe') ? undefined : 'fine'; };
const passOf = (user) => `pass-${user}-0123456789abcdefghij`;
const b64 = (text) => Buffer.from(text).toString('base64');

async function withChat(run, { isNew = () => false } = {}) {
  const ai = Object.assign(async () => ({ status: 404, body: {} }), {
    knowsPhone: (pass) => pass.startsWith('pass-'), judgeTalk: async () => 'fine',
    checkTalkMedia: async ({ data }) => verdictOf(data), isNewPhone: (pass) => isNew(pass), isOwnerPass: () => false,
  });
  const server = makeServer({ waitMs: 300, ai });
  await new Promise((done) => server.listen(0, '127.0.0.1', done));
  const base = `http://127.0.0.1:${server.address().port}/talk`;
  const send = (path, user, body, method = 'POST') => fetch(`${base}/${path}`, { method, headers: { authorization: `Bearer ${passOf(user)}`, 'x-talk-name': user },
    ...(method === 'POST' && { body: JSON.stringify(body) }) }).then(async (r) => ({ status: r.status, ...(await r.json()) }));
  try {
    const ben = (await send('movies-telugu?after=0', 'ben', undefined, 'GET')).you;
    const { request } = await send('requests', 'ana', { to: ben, toName: 'ben', room: 'movies-telugu' });
    const { chat } = await send(`requests/${request}`, 'ben', { answer: 'accept' });
    await run({ send, chat });
  } finally { server.closeAllConnections(); server.close(); }
}

test('a checked photo goes into a private chat, and only the two people can open it', () => withChat(async ({ send, chat }) => {
  const { mediaID } = await send(`chats/${chat}/media`, 'ana', { kind: 'photo', format: 'jpg', data: b64('a nice photo') });
  assert.match(mediaID, /^[a-f0-9]{24}$/);
  assert.equal((await send(`chats/${chat}`, 'ana', { id: 'm1', name: 'ana', text: '', media: { id: mediaID, width: 300, height: 200 } })).status, 200);
  const seen = await send(`chats/${chat}?after=0`, 'ben', undefined, 'GET');
  assert.deepEqual(seen.messages[0].media, { id: mediaID, kind: 'photo', width: 300, height: 200 });
  assert.equal((await send(`chats/${chat}/media/${mediaID}`, 'ben', undefined, 'GET')).data, b64('a nice photo'));
  assert.equal((await send(`chats/${chat}/media/${mediaID}`, 'cat', undefined, 'GET')).status, 404);
  // Someone else's upload can't be attached.
  assert.equal((await send(`chats/${chat}`, 'ben', { id: 'm2', name: 'ben', text: '', media: { id: mediaID } })).status, 400);
}));

test('what AI turns down is never shown and blocks the sender; what it can’t check isn’t sent', () => withChat(async ({ send, chat }) => {
  const turnedDown = await send(`chats/${chat}/media`, 'ana', { kind: 'photo', format: 'jpg', data: b64('bad picture') });
  assert.equal(turnedDown.status, 422);
  assert.ok(turnedDown.until > Date.now());
  assert.equal((await send(`chats/${chat}`, 'ana', { id: 'm3', name: 'ana', text: 'hi' })).status, 403);
  assert.equal((await send(`chats/${chat}/media`, 'ben', { kind: 'voice', format: 'm4a', seconds: 5, data: b64('maybe') })).status, 503);
}));

test('limits: rooms get no media, clips need a length of 30 seconds or less, and new phones wait a day', async () => {
  await withChat(async ({ send, chat }) => {
    assert.equal((await send('movies-telugu/media', 'ana', { kind: 'photo', format: 'jpg', data: b64('x') })).status, 404);
    assert.equal((await send(`chats/${chat}/media`, 'ana', { kind: 'video', format: 'mp4', seconds: 45, data: b64('clip') })).status, 400);
    assert.equal((await send(`chats/${chat}/media`, 'ana', { kind: 'video', format: 'mp4', seconds: 20, data: b64('clip') })).status, 200);
    assert.equal((await send(`chats/${chat}/media`, 'ana', { kind: 'photo', format: 'png', data: b64('x') })).status, 400);
  });
  await withChat(async ({ send, chat }) => {
    assert.equal((await send(`chats/${chat}/media`, 'ana', { kind: 'photo', format: 'jpg', data: b64('x') })).error, 'too-new');
  }, { isNew: () => true });
});

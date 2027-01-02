import test from 'node:test';
import assert from 'node:assert/strict';
import { makeServer } from './server.mjs';
import { cleanName, cleanText, makeTalk } from './talk.mjs';
import { makeCharities } from './charities.mjs';

// A stand-in for Huddle's AI server: it knows passes that start with "pass-".
// Its AI calls a message with "scam" in it against the rules, and isn't sure about one with "hmm".
const ai = Object.assign(async () => ({ status: 404, body: {} }), {
  knowsPhone: (pass) => pass.startsWith('pass-'),
  judgeTalk: async (words) => (/scam/i.test(words) ? 'breaks' : /hmm/i.test(words) ? undefined : 'fine'),
});
const passOf = (user) => `pass-${user}-0123456789abcdefghij`;

async function withTalk(run, options = {}) {
  let clock = 1_000_000;
  const server = makeServer({ waitMs: 300, now: () => clock, ai, ...options });
  await new Promise((done) => server.listen(0, '127.0.0.1', done));
  const base = `http://127.0.0.1:${server.address().port}/talk`;
  const auth = (user) => (user ? { authorization: `Bearer ${user.startsWith('raw:') ? user.slice(4) : passOf(user)}` } : {});
  const json = async (r) => ({ status: r.status, ...(await r.json()) });
  const read = (room, user, after = 0, wait = 0, name) => fetch(`${base}/${room}?after=${after}&wait=${wait}`, { headers: { ...auth(user), ...(name && { 'x-talk-name': encodeURIComponent(name) }) } }).then(json);
  const post = (path, user, body, name = user) => fetch(`${base}/${path}`, { method: 'POST', headers: { ...auth(user), 'x-talk-name': encodeURIComponent(name ?? '') }, body: JSON.stringify(body) }).then(json);
  const get = (path, user) => fetch(`${base}/${path}`, { headers: auth(user) }).then(json);
  const say = (room, user, id, text, name = user) => fetch(`${base}/${room}`, { method: 'POST', headers: auth(user), body: JSON.stringify({ id, name, text }) });
  const report = (room, user, messageId) => fetch(`${base}/${room}/report`, { method: 'POST', headers: auth(user), body: JSON.stringify({ messageId }) });
  try { await run({ read, say, report, post, get, server, base, tick: (ms) => { clock += ms; } }); } finally { server.closeAllConnections(); server.close(); }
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
  assert.deepEqual(Object.keys(message).sort(), ['id', 'n', 'name', 'rev', 'sentAt', 'text', 'userId']);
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

test('a room lists who is in it now, by profile name, and who is typing', () => withTalk(async ({ read, post, tick }) => {
  await read('movies-telugu', 'ana', 0, 0, 'Ana');
  await read('movies-telugu', 'ben', 0, 0, 'Ben');
  await post('movies-telugu/typing', 'ben', {}, 'Ben');
  const seen = await read('movies-telugu', 'ana', 0, 0, 'Ana');
  assert.deepEqual(seen.people.map((p) => p.name).sort(), ['Ana', 'Ben']);
  assert.deepEqual(seen.typing.map((p) => p.name), ['Ben']);
  assert.ok(seen.people.every((p) => Object.keys(p).sort().join() === 'name,userId'));
  tick(61_000);
  assert.equal((await read('movies-telugu', 'ana', 0, 0, 'Ana')).people.length, 1);
}));

test('replies quote the message they answer, and reactions toggle and count', () => withTalk(async ({ read, say, post }) => {
  await say('movies-tamil', 'ana', 'a1', 'Anyone seen it?', 'Ana');
  await post('movies-tamil', 'ben', { id: 'b1', name: 'Ben', text: '@Ana yes, loved it', replyTo: 'a1' });
  await post('movies-tamil/react', 'ben', { messageId: 'a1', emoji: '🔥' });
  await post('movies-tamil/react', 'cat', { messageId: 'a1', emoji: '🔥' });
  await post('movies-tamil/react', 'cat', { messageId: 'a1', emoji: '🔥' });
  assert.equal((await post('movies-tamil/react', 'cat', { messageId: 'a1', emoji: 'nope' })).status, 400);
  const { messages } = await read('movies-tamil', 'ben');
  assert.deepEqual(messages.find((m) => m.id === 'b1').replyTo, { id: 'a1', name: 'Ana', text: 'Anyone seen it?' });
  const first = messages.find((m) => m.id === 'a1');
  assert.deepEqual(first.reactions, { '🔥': 1 });
  assert.deepEqual(first.mine, ['🔥']);
}));

test('a private chat opens only when the other person accepts, and only the two can read it', () => withTalk(async ({ read, post, get }) => {
  const ben = (await read('movies-telugu', 'ben', 0, 0, 'Ben')).you;
  const { request } = await post('requests', 'ana', { to: ben, toName: 'Ben', room: 'movies-telugu' }, 'Ana');
  assert.ok(request);
  assert.equal((await get('inbox', 'ana')).chats.length, 0);
  const inbox = await get('inbox', 'ben');
  assert.deepEqual(inbox.incoming.map((r) => r.name), ['Ana']);
  const { chat } = await post(`requests/${request}`, 'ben', { answer: 'accept' }, 'Ben');
  assert.equal((await post(`chats/${chat}`, 'ana', { id: 'p1', name: 'Ana', text: 'hi Ben' })).status, 200);
  assert.deepEqual((await read(`chats/${chat}`, 'ben')).messages.map((m) => m.text), ['hi Ben']);
  assert.equal((await read(`chats/${chat}`, 'cat')).status, 404);
  const list = await get('inbox', 'ben');
  assert.deepEqual(list.chats.map((c) => [c.name, c.last.text]), [['Ana', 'hi Ben']]);
}));

test('declining or blocking: the sender only sees not accepted, and a blocked person cannot ask again', () => withTalk(async ({ read, post, get }) => {
  const ben = (await read('movies-hindi', 'ben', 0, 0, 'Ben')).you;
  const first = await post('requests', 'ana', { to: ben, toName: 'Ben', room: 'movies-hindi' }, 'Ana');
  await post(`requests/${first.request}`, 'ben', { answer: 'block' }, 'Ben');
  assert.deepEqual((await get('inbox', 'ana')).outgoing.map((r) => r.status), ['declined']);
  await post('requests', 'ana', { to: ben, toName: 'Ben', room: 'movies-hindi' }, 'Ana');
  assert.equal((await get('inbox', 'ben')).incoming.length, 0);
  // Ana's messages no longer show for Ben in rooms either.
  await post('movies-hindi', 'ana', { id: 'x1', name: 'Ana', text: 'hello?' });
  assert.equal((await read('movies-hindi', 'ben')).messages.length, 0);
}));

test('chat requests are limited to 5 an hour', () => withTalk(async ({ post, tick }) => {
  for (let i = 0; i < 5; i++) assert.equal((await post('requests', 'ana', { to: `someone${i}`, toName: 'X', room: 'movies-telugu' }, 'Ana')).status, 200);
  assert.equal((await post('requests', 'ana', { to: 'someone9', toName: 'X', room: 'movies-telugu' }, 'Ana')).status, 429);
  tick(3_600_001);
  assert.equal((await post('requests', 'ana', { to: 'someone9', toName: 'X', room: 'movies-telugu' }, 'Ana')).status, 200);
}));

const settle = () => new Promise((done) => setTimeout(done, 20));

test('a reported message AI finds against the rules is hidden, and its writer is blocked 24 hours, then a week', () => withTalk(async ({ read, post, report, tick }) => {
  await post('movies-telugu', 'ana', { id: 's1', name: 'Ana', text: 'cheap tickets scam link' });
  await report('movies-telugu', 'ben', 's1');
  await settle();
  const seen = await read('movies-telugu', 'cat');
  assert.equal(seen.messages[0].isHidden, true);
  assert.equal(seen.messages[0].text, '');
  // Blocked everywhere: rooms and chat requests, for 24 hours.
  assert.equal((await post('movies-hindi', 'ana', { id: 's2', name: 'Ana', text: 'hello' })).status, 403);
  assert.equal((await post('requests', 'ana', { to: 'someone', toName: 'X', room: 'movies-telugu' }, 'Ana')).status, 403);
  tick(24 * 3_600_000 + 1000);
  assert.equal((await post('movies-hindi', 'ana', { id: 's3', name: 'Ana', text: 'scam again' })).status, 200);
  await report('movies-hindi', 'ben', 's3');
  await settle();
  tick(3 * 24 * 3_600_000);
  assert.equal((await post('movies-hindi', 'ana', { id: 's4', name: 'Ana', text: 'still blocked?' })).status, 403);
  tick(4 * 24 * 3_600_000 + 1000);
  assert.equal((await post('movies-hindi', 'ana', { id: 's5', name: 'Ana', text: 'back' })).status, 200);
}));

test('a report AI finds fine keeps the message; one AI isn’t sure about waits for the owner', () => withTalk(async ({ read, post, report, tick }) => {
  await post('movies-tamil', 'ana', { id: 'f1', name: 'Ana', text: 'this film was awful lol' });
  await post('movies-tamil', 'dev', { id: 'f2', name: 'Dev', text: 'hmm you know what' });
  await report('movies-tamil', 'ben', 'f1');
  await report('movies-tamil', 'ben', 'f2');
  await settle();
  assert.ok((await read('movies-tamil', 'cat')).messages.every((m) => !m.isHidden));
  tick(2000);
  assert.equal((await post('movies-tamil', 'ana', { id: 'f3', name: 'Ana', text: 'still here' })).status, 200);
}));

test('the review page opens only on this computer, by the name localhost, and the owner can block or keep', async () => {
  const { makeTalk } = await import('./talk.mjs');
  const { makeReview } = await import('./review.mjs');
  const talk = makeTalk({ knows: () => true, judge: async () => undefined });
  const review = makeReview({ talk, isBehindProxy: false });
  const replies = [];
  const fake = (address, host, headers = {}) => ({ socket: { remoteAddress: address }, headers: { host, ...headers }, method: 'GET' });
  const res = () => ({ writeHead: (status) => replies.push(status), end: () => {} });
  const reply = (_res, status) => replies.push(status);
  await review(fake('192.168.1.5', '192.168.1.2:8787'), res(), new URL('http://x/review'), { reply });
  await review(fake('127.0.0.1', 'evil.example:8787'), res(), new URL('http://x/review'), { reply });
  await review(fake('127.0.0.1', 'localhost:8787', { 'x-forwarded-for': '1.2.3.4' }), res(), new URL('http://x/review'), { reply });
  await review(fake('127.0.0.1', 'localhost:8787'), res(), new URL('http://x/review'), { reply });
  assert.deepEqual(replies, [404, 404, 404, 200]);
  // Pressing a button needs the page's own secret.
  const post = { ...fake('127.0.0.1', 'localhost:8787'), method: 'POST' };
  await review(post, res(), new URL('http://x/review/decide'), { reply, bodyOf: async () => ({ json: {} }) });
  assert.equal(replies.at(-1), 403);
});

test('GIF search: signed-in only, off without a GIPHY key, and only GIPHY’s own picture links come back', async () => {
  const answer = { data: [
    { id: 'a', title: 'Clap', images: { fixed_width: { url: 'https://media1.giphy.com/media/a/200w.gif', width: '200', height: '150' }, fixed_width_small: { url: 'https://media1.giphy.com/media/a/100w.gif' } } },
    { id: 'b', title: 'Bad', images: { fixed_width: { url: 'https://evil.example/b.gif', width: '200', height: '150' } } },
  ] };
  const asked = [];
  const fetcher = async (address) => { asked.push(String(address)); return { ok: true, json: async () => answer }; };
  for (const [key, expect] of [[undefined, 503], ['test-giphy-key', 200]]) {
    const server = makeServer({ ai, giphyKey: key, gifFetcher: fetcher });
    await new Promise((done) => server.listen(0, '127.0.0.1', done));
    const base = `http://127.0.0.1:${server.address().port}`;
    try {
      assert.equal((await fetch(`${base}/gifs?q=clap`)).status, 401);
      const found = await fetch(`${base}/gifs?q=clap`, { headers: { authorization: `Bearer ${passOf('ana')}` } });
      assert.equal(found.status, expect);
      if (expect === 200) {
        const { gifs } = await found.json();
        assert.deepEqual(gifs.map((gif) => gif.id), ['a']);
        assert.match(asked[0], /rating=pg/);
      }
    } finally { server.closeAllConnections(); server.close(); }
  }
});

test('stickers and GIFs can be sent in a room; GIFs only from GIPHY', () => withTalk(async ({ read, post, tick }) => {
  assert.equal((await post('movies-telugu', 'ana', { id: 'k1', name: 'Ana', text: '', sticker: 'popcorn' })).status, 200);
  tick(2000);
  assert.equal((await post('movies-telugu', 'ana', { id: 'k2', name: 'Ana', text: '', gif: { url: 'https://media2.giphy.com/media/x/200w.gif', width: 200, height: 120, title: 'Wow' } })).status, 200);
  tick(2000);
  assert.equal((await post('movies-telugu', 'ana', { id: 'k3', name: 'Ana', text: '', gif: { url: 'https://evil.example/x.gif', width: 200, height: 120 } })).status, 400);
  const { messages } = await read('movies-telugu', 'ben');
  assert.equal(messages[0].sticker, 'popcorn');
  assert.equal(messages[1].gif.url, 'https://media2.giphy.com/media/x/200w.gif');
}));

test('a private chat no one writes in for 30 days is deleted, and says so in its last 2 days', () => withTalk(async ({ read, post, get, tick }) => {
  const ben = (await read('movies-telugu', 'ben', 0, 0, 'Ben')).you;
  const { request } = await post('requests', 'ana', { to: ben, toName: 'Ben', room: 'movies-telugu' }, 'Ana');
  const { chat } = await post(`requests/${request}`, 'ben', { answer: 'accept' }, 'Ben');
  await post(`chats/${chat}`, 'ana', { id: 'q1', name: 'Ana', text: 'hi' });
  tick(20 * 24 * 3_600_000);
  await post(`chats/${chat}`, 'ben', { id: 'q2', name: 'Ben', text: 'hey' });
  tick(29 * 24 * 3_600_000);
  const near = await read(`chats/${chat}`, 'ana');
  assert.equal(near.status, 200);
  assert.ok(near.endsAt - (1_000_000 + 49 * 24 * 3_600_000) <= 2 * 24 * 3_600_000);
  tick(2 * 24 * 3_600_000);
  assert.equal((await read(`chats/${chat}`, 'ana')).status, 404);
  assert.equal((await get('inbox', 'ben')).chats.length, 0);
}));

test('delete my data: the person’s room messages, private chats and requests are gone', () => withTalk(async ({ read, post, get, tick }) => {
  const ben = (await read('movies-telugu', 'ben', 0, 0, 'Ben')).you;
  await post('movies-telugu', 'ana', { id: 'd1', name: 'Ana', text: 'my words' });
  const { request } = await post('requests', 'ana', { to: ben, toName: 'Ben', room: 'movies-telugu' }, 'Ana');
  await post(`requests/${request}`, 'ben', { answer: 'accept' }, 'Ben');
  tick(2000);
  assert.equal((await post('forget', 'ana', {})).status, 200);
  assert.equal((await read('movies-telugu', 'ben')).messages.length, 0);
  assert.equal((await get('inbox', 'ben')).chats.length, 0);
}));

test('signing up to go live: checked, 18+ only, no contact details, then the owner approves or declines on the review page', () => withTalk(async ({ post, get, base }) => {
  // The test clock is in 1970, so a birth date in 1940 makes someone 30.
  const form = { kind: 'connect', name: 'Asha', bio: 'I help people set goals and keep them, one week at a time.', topics: ['motivation', 'general'], languages: ['English', 'Hindi'],
    gender: 'f', country: 'IN', birth: '1940-05-02', agreed: true };
  assert.equal((await get('live/me', 'ana')).application, null);
  assert.equal((await post('live/apply', 'ana', { ...form, birth: '1960-01-01' })).status, 400, 'under 18');
  assert.equal((await post('live/apply', 'ana', { ...form, bio: 'Call me on WhatsApp for more, I reply fast!' })).status, 400, 'off-app contact');
  assert.equal((await post('live/apply', 'ana', { ...form, topics: [] })).status, 400, 'no topic');
  assert.equal((await post('live/apply', 'ana', { ...form, agreed: false })).status, 400, 'rules not agreed');
  // One-to-one calls start at once, like Go live: the ID check waits for the first withdrawal.
  const calls = await post('live/apply', 'cal', form);
  assert.equal(calls.application.status, 'approved');
  assert.equal(calls.application.idCheck, 'at-withdraw');
  // The blue tick still waits for the owner's review.
  const sent = await post('live/apply', 'ana', { ...form, kind: 'star', knownFor: 'Goal coaching' });
  assert.equal(sent.status, 200);
  assert.equal(sent.application.status, 'waiting');
  assert.equal(sent.application.idCheck, 'not-connected');
  assert.equal((await get('live/me', 'ben')).application, null, 'each person sees only their own');

  // The review page, on this computer, shows the sign-up and its buttons carry the page's secret.
  const root = base.replace(/\/talk$/, '');
  const page = await (await fetch(`${root}/review`)).text();
  assert.match(page, /Live sign-ups/);
  assert.match(page, /Asha/);
  const secret = /'x-review-secret': "([^"]+)"/.exec(page)[1];
  const decide = (decision, note) => fetch(`${root}/review/decide`, { method: 'POST', headers: { 'content-type': 'application/json', 'x-review-secret': secret },
    body: JSON.stringify({ id: sent.application.id, decision, note }) });
  assert.equal((await decide('decline', 'Add a little more about your experience.')).status, 200);
  const declined = (await get('live/me', 'ana')).application;
  assert.equal(declined.status, 'declined');
  assert.equal(declined.note, 'Add a little more about your experience.');
  // Sending it again puts it back in review; approving gives the badge.
  assert.equal((await post('live/apply', 'ana', { ...form, kind: 'star', knownFor: 'Goal coaching' })).application.status, 'waiting');
  assert.equal((await decide('approve')).status, 200);
  assert.equal((await get('live/me', 'ana')).application.status, 'approved');
  // Taking it back removes it.
  assert.equal((await fetch(`${base}/live/me`, { method: 'DELETE', headers: { authorization: `Bearer ${passOf('ana')}` } })).status, 200);
  assert.equal((await get('live/me', 'ana')).application, null);
}));

/** Signs someone up to go live and approves them on the review page, as the owner would. */
async function approve({ post, base }, user, form) {
  const sent = await post('live/apply', user, { kind: 'connect', name: user, bio: 'Happy to talk about goals, travel and life in general.', topics: ['motivation'],
    languages: ['English'], gender: 'f', country: 'IN', birth: '1940-05-02', agreed: true, ...form });
  const root = base.replace(/\/talk$/, '');
  const page = await (await fetch(`${root}/review`)).text();
  const secret = /'x-review-secret': "([^"]+)"/.exec(page)[1];
  await fetch(`${root}/review/decide`, { method: 'POST', headers: { 'content-type': 'application/json', 'x-review-secret': secret }, body: JSON.stringify({ id: sent.application.id, decision: 'approve' }) });
  return { root, secret };
}

test('going live: only approved providers go online; people connect, skip to the next, end, and report', () => withTalk(async (helpers) => {
  const { post, get, tick } = helpers;
  assert.equal((await post('live/online', 'asha', { mode: 'call' })).status, 403, 'not approved yet');
  await approve(helpers, 'asha', {});
  await approve(helpers, 'bela', {});
  assert.equal((await post('live/online', 'asha', { mode: 'call', topic: 'motivation' })).status, 200);
  assert.equal((await post('live/online', 'bela', { mode: 'call', topic: 'motivation' })).status, 200);
  assert.equal((await get('connect/online', 'zed')).online['motivation|f|IN|call'], 2);

  // Connecting finds the provider waiting longest; the provider sees the call.
  const first = await post('connect/find', 'zed', { topic: 'motivation', gender: 'f', scope: 'my', country: 'IN' });
  assert.equal(first.call.other.name, 'asha');
  assert.equal(first.call.other.isOfficial, true);
  assert.equal(first.call.video, undefined, 'no video pass without LiveKit');
  assert.equal((await get('connect/call', 'asha')).call.other.name, 'zed');
  // Someone else connecting now gets the free one; a filter for men finds no one.
  assert.equal((await post('connect/find', 'yan', { topic: 'motivation', country: 'IN' })).call.other.name, 'bela');
  assert.equal((await post('connect/find', 'xia', { topic: 'motivation', gender: 'm', country: 'IN' })).call, null);
  // Skipping ends the call and goes on; one just skipped isn't found again.
  await post('connect/leave', 'yan', { call: (await get('connect/call', 'yan')).call.id, how: 'skip' });
  tick(1000);
  const next = await post('connect/find', 'zed', { topic: 'motivation', country: 'IN', skipped: [first.call.other.id] });
  assert.equal(next.call.other.name, 'bela');
  assert.equal((await get('connect/call', 'asha')).ended.how, 'skip', 'the provider learns the call ended');
  // Reporting ends the call, blocks them for each other, and goes to the review page.
  await post('connect/leave', 'bela', { call: next.call.id, how: 'report', why: 'Asked for my phone number' });
  assert.equal((await post('connect/find', 'zed', { topic: 'motivation', country: 'IN', skipped: [first.call.other.id] })).call, null);
  const page = await (await fetch(`${helpers.base.replace(/\/talk$/, '')}/review`)).text();
  assert.match(page, /Asked for my phone number/);
  // Going offline takes them out of the counts.
  await post('live/offline', 'asha', {});
  await post('live/offline', 'bela', {});
  assert.deepEqual((await get('connect/online', 'zed')).online, {});
}));

test('group lives and Star Live: an approved star goes live, viewers watch without a camera, and LiveKit passes are signed', () => withTalk(async (helpers) => {
  const { post, get } = helpers;
  await approve(helpers, 'ravi', { kind: 'star', knownFor: 'Film actor', topics: [], gender: undefined });
  const online = await post('live/online', 'ravi', { title: 'Talking about my new film' });
  assert.equal(online.online.mode, 'group');
  assert.equal(typeof online.video.token, 'string');
  const stars = await get('stars/live', 'fan');
  assert.equal(stars.live[0].name, 'ravi');
  assert.equal(stars.live[0].title, 'Talking about my new film');
  const watch = await post(`live/watch/${stars.live[0].id}`, 'fan', {});
  assert.equal(watch.live.viewers, 1);
  // A viewer's pass may watch but not send video.
  const claims = JSON.parse(Buffer.from(watch.video.token.split('.')[1], 'base64url').toString());
  assert.equal(claims.video.canPublish, false);
  assert.equal(claims.video.room, `group-${stars.live[0].id}`);
  assert.equal(claims.iss, 'test-key');
  assert.equal(watch.video.url, 'wss://test.livekit.cloud');
}, { livekit: { url: 'wss://test.livekit.cloud', key: 'test-key', secret: 'test-secret-0123456789' } }));

test('Live Connect trial: 10 skips a day, 5-minute calls, 7 days; then the plan, coins and a spending limit', () => withTalk(async (helpers) => {
  const { post, get, tick } = helpers;
  await approve(helpers, 'asha', {});
  const online = () => post('live/online', 'asha', { mode: 'call', topic: 'motivation' });
  await online();
  const find = async () => { await online(); return post('connect/find', 'zed', { topic: 'motivation', country: 'IN' }); };
  // The trial starts with the first call; a trial call ends after 5 minutes.
  const first = await find();
  assert.equal(first.call.endsAt - first.call.startedAt, 5 * 60_000);
  // More time costs 30 coins for 10 minutes; with no coins it's refused.
  assert.equal((await post('connect/extend', 'zed', { call: first.call.id })).error, 'no-coins');
  assert.equal((await post('connect/extend', 'asha', { call: first.call.id })).status, 404, 'only the person who connected pays');
  tick(5 * 60_000);
  assert.equal((await get('connect/call', 'zed')).ended.how, 'time');
  // Ten skips a day, then no more until tomorrow.
  for (let i = 0; i < 10; i++) {
    const call = await find();
    assert.equal((await post('connect/leave', 'zed', { call: call.call.id, how: 'skip' })).status, 200);
  }
  const eleventh = await find();
  const noSkip = await post('connect/leave', 'zed', { call: eleventh.call.id, how: 'skip' });
  assert.equal(noSkip.status, 402);
  assert.equal(noSkip.error, 'no-skips');
  await post('connect/leave', 'zed', { call: eleventh.call.id, how: 'end' });
  // After 7 days, calls need the plan.
  tick(7 * 86_400_000);
  await online();
  assert.equal((await find()).error, 'needs-plan');
  // Buying is off unless test purchases are on.
  assert.equal((await post('live/buy', 'zed', { item: 'plan', country: 'IN' })).status, 501);
}, { callsFree: false }));

test('Live Connect test purchases: the plan at the country’s price, coin packs with bonus coins, history, and the limit', () => withTalk(async (helpers) => {
  const { post, get } = helpers;
  await post('live/limit', 'zed', { limit: 150, country: 'IN' });
  const plan = await post('live/buy', 'zed', { item: 'plan', country: 'IN' });
  assert.equal(plan.wallet.history[0].amount, 99);
  assert.equal(plan.wallet.history[0].currency, 'INR');
  assert.equal(plan.wallet.callMinutes, undefined);
  assert.equal((await post('live/buy', 'zed', { item: 'plan', country: 'IN' })).status, 409, 'already has the plan');
  assert.equal((await post('live/buy', 'zed', { item: 'plan-year', country: 'IN' })).status, 409, 'already has a plan, so no yearly one too');
  const coins = await post('live/buy', 'zed', { item: 'coins-100', country: 'IN' });
  assert.equal(coins.wallet.coins, 100);
  assert.equal(coins.wallet.spentThisMonth, 148);
  // ₹99 + ₹49 spent; another ₹49 would pass the ₹150 limit.
  const over = await post('live/buy', 'zed', { item: 'coins-100', country: 'IN' });
  assert.equal(over.status, 409);
  assert.match(over.error, /spending limit/);
  await post('live/limit', 'zed', { limit: null, country: 'IN' });
  const big = await post('live/buy', 'zed', { item: 'coins-500', country: 'IN' });
  assert.equal(big.wallet.coins, 100 + 550);
  // Plus calls have no time limit.
  await approve(helpers, 'asha', {});
  await post('live/online', 'asha', { mode: 'call', topic: 'motivation' });
  const long = await post('connect/find', 'zed', { topic: 'motivation', country: 'IN' });
  assert.equal(long.call.endsAt, undefined);
  await post('connect/leave', 'zed', { call: long.call.id, how: 'end' });
  // On the trial, coins buy 10 more minutes on a call.
  await post('live/buy', 'kim', { item: 'coins-100', country: 'IN' });
  await post('live/online', 'asha', { mode: 'call', topic: 'motivation' });
  const short = await post('connect/find', 'kim', { topic: 'motivation', country: 'IN' });
  const more = await post('connect/extend', 'kim', { call: short.call.id, country: 'IN' });
  assert.equal(more.call.endsAt - short.call.endsAt, 10 * 60_000);
  assert.equal(more.wallet.coins, 70);
  // Bought skips: 10 for 20 coins, used after the day's free ones.
  const skips = await post('live/skips', 'kim', { country: 'IN' });
  assert.equal(skips.wallet.coins, 50);
  assert.equal(skips.wallet.trial.skipsLeft, 20);
  assert.equal(skips.wallet.trial.boughtSkips, 10);
  assert.equal((await get('live/wallet?country=IN', 'zed')).wallet.history.length, 3);
  // The yearly plan: ₹999, and it lasts a year.
  const year = await post('live/buy', 'amy', { item: 'plan-year', country: 'IN' });
  assert.equal(year.wallet.history[0].amount, 999);
  assert.equal(year.wallet.plan.item, 'plan-year');
  assert.equal(year.wallet.plan.until, 1_000_000 + 365 * 86_400_000);
}, { liveTestPurchases: true, callsFree: false }));

test('going live is open to anyone signed in, like Instagram Live; one-to-one calls still need the ID check', () => withTalk(async ({ post, get }) => {
  assert.equal((await post('live/online', 'mia', { mode: 'group', title: 'Morning walk in Hyderabad' })).status, 200);
  assert.equal((await post('live/online', 'mia', { mode: 'call' })).status, 403);
  const live = (await get('stars/live', 'fan')).live;
  assert.equal(live[0].name, 'mia');
  assert.equal(live[0].isStar, false, 'no blue tick without approval');
  assert.equal((await post(`live/watch/${live[0].id}`, 'fan', {})).live.viewers, 1);
}));

test('a live carries its language and country for Reels, and the host can change the language mid-live', () => withTalk(async ({ post, get }) => {
  await post('live/online', 'ravi', { mode: 'group', title: 'Telugu songs', language: 'te', country: 'IN' });
  let live = (await get('stars/live', 'fan')).live.find((one) => one.name === 'ravi');
  assert.equal(live.language, 'te');
  assert.equal(live.country, 'IN');
  await post('live/online', 'ravi', { mode: 'group', language: 'hi', country: 'IN' });
  live = (await get('stars/live', 'fan')).live.find((one) => one.name === 'ravi');
  assert.equal(live.language, 'hi');
  await post('live/online', 'ravi', { mode: 'group', language: 'Not a language!' });
  assert.equal((await get('stars/live', 'fan')).live.find((one) => one.name === 'ravi').language, 'hi', 'a bad value keeps the last one');
}));

test('Dating: 18+, both must want each other, hearts make a match and a private chat, and a report blocks', () => withTalk(async ({ post, get, base }) => {
  const jpeg = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(800, 7)]).toString('base64');
  const photo = async (user) => (await post('dating/photo', user, { image: jpeg })).id;
  const profile = async (user, name, gender, want, age = 25) => post('dating/profile', user, { profile: { name, age, gender, want, ageMin: 18, ageMax: 40, scope: 'world', bio: 'Hi', photos: [await photo(user)] } });
  assert.match((await post('dating/profile', 'ana', { profile: { name: 'Ana', age: 17, gender: 'f', want: 'm', ageMin: 18, ageMax: 40, scope: 'world', bio: '', photos: [await photo('ana')] } })).error, /18/);
  assert.equal((await post('dating/profile', 'ana', { profile: { name: 'Ana', age: 25, gender: 'f', want: 'm', ageMin: 18, ageMax: 40, scope: 'world', bio: '', photos: [] } })).error, 'Add at least one photo.');
  assert.equal((await profile('ana', 'Ana', 'f', 'm')).status, 200);
  assert.equal((await profile('ben', 'Ben', 'm', 'f')).status, 200);
  assert.equal((await profile('cat', 'Cat', 'f', 'f')).status, 200);
  // Someone else's photo can't go on a profile.
  const anas = (await get('dating/profile', 'ana')).profile.photos;
  assert.equal((await post('dating/profile', 'ben', { profile: { name: 'Ben', age: 25, gender: 'm', want: 'f', ageMin: 18, ageMax: 40, scope: 'world', bio: '', photos: anas } })).status, 400);
  // Cat wants women, and Ben is a man: they never meet.
  assert.equal((await post('dating/find', 'cat', {})).date, null);
  assert.equal((await post('dating/find', 'ben', {})).date, null, 'Cat is looking, but they don’t fit');
  const date = (await post('dating/find', 'ana', {})).date;
  assert.equal(date.other.name, 'Ben');
  assert.equal(date.other.photos.length, 1);
  assert.equal((await post('dating/find', 'ben', {})).date.id, date.id, 'Ben finds the same date');
  // Photos only for signed-in phones.
  const photoURL = `${base}/dating/photo/${date.other.photos[0]}`;
  assert.equal((await fetch(photoURL)).status, 401);
  const seen = await fetch(photoURL, { headers: { authorization: `Bearer ${passOf('ana')}` } });
  assert.equal(seen.headers.get('content-type'), 'image/jpeg');
  assert.equal((await seen.arrayBuffer()).byteLength, 804);
  // One heart isn't shown to the other; two make a match and a chat.
  await post('dating/like', 'ana', { date: date.id });
  assert.equal((await get('dating/date', 'ben')).date.matched, false);
  const both = await post('dating/like', 'ben', { date: date.id });
  assert.equal(both.date.matched, true);
  const chats = (await get('inbox', 'ana')).chats;
  assert.equal(chats.length, 1);
  assert.equal(chats[0].room, 'dating');
  assert.equal(chats[0].id, both.date.chat);
  assert.equal(chats[0].photo, date.other.photos[0], 'the match shows with their main photo');
  // Reporting a photo hides it at once; the report ends the date and blocks.
  await post('dating/leave', 'ana', { date: date.id, how: 'report', why: 'Inappropriate photo' });
  assert.equal((await get(`dating/photo/${date.other.photos[0]}`, 'ana')).status, 404);
  assert.equal((await get('dating/date', 'ben')).date, null);
  assert.equal((await post('dating/find', 'ana', {})).date, null);
  assert.equal((await post('dating/find', 'ben', {})).date, null);
  // Deleting the profile deletes its photos.
  const cats = (await get('dating/profile', 'cat')).profile.photos;
  await fetch(`${base}/dating/profile`, { method: 'DELETE', headers: { authorization: `Bearer ${passOf('cat')}` } });
  assert.equal((await get('dating/profile', 'cat')).profile, null);
  assert.equal((await get(`dating/photo/${cats[0]}`, 'cat')).status, 404);
}));

test('Cinema spotlight: directors and heroes from TMDB, fetched once a day and shared; empty with no key', async () => {
  let asks = 0;
  const reply = (body) => ({ ok: true, json: async () => body });
  const fetcher = async (address) => {
    asks += 1;
    const url = String(address);
    if (url.includes('discover/movie')) {
      const code = /with_original_language=(\w+)/.exec(url)[1];
      return reply({ results: code === 'te' ? [{ id: 1, title: 'A Telugu Film', backdrop_path: '/back.jpg' }] : [] });
    }
    if (url.includes('movie/1/credits')) {
      return reply({ crew: [{ id: 10, job: 'Director', name: 'A Director', profile_path: '/dir.jpg' }, { id: 11, job: 'Writer', name: 'A Writer', profile_path: '/w.jpg' }],
        cast: [{ id: 12, gender: 1, name: 'A Heroine', profile_path: '/her.jpg' }, { id: 13, gender: 2, name: 'A Hero', profile_path: '/hero.jpg' }] });
    }
    return { ok: false, status: 404 };
  };
  await withTalk(async ({ get, tick }) => {
    assert.equal((await get('spotlight')).status, 401);
    const first = await get('spotlight', 'ana');
    assert.deepEqual(first.people.map((one) => `${one.role}:${one.name}`), ['Director:A Director', 'Hero:A Hero']);
    assert.equal(first.people[0].photo, 'https://image.tmdb.org/t/p/w185/dir.jpg');
    assert.equal(first.people[0].backdrop, 'https://image.tmdb.org/t/p/w780/back.jpg');
    assert.equal(first.people[1].cinema, 'Telugu cinema');
    assert.equal(first.people[1].known, 'A Telugu Film');
    assert.match(first.credit, /not endorsed or certified by TMDB/);
    const made = asks;
    await get('spotlight', 'ben');
    assert.equal(asks, made, 'shared, not fetched again');
    tick(25 * 60 * 60_000);
    await get('spotlight', 'ana');
    assert.ok(asks > made, 'fetched again after a day');
  }, { moviesKey: 'test-key', spotlightFetcher: fetcher });
  await withTalk(async ({ get }) => {
    const none = await get('spotlight', 'ana');
    assert.deepEqual(none.people, []);
    assert.equal(none.credit, '');
  });
});

test('a viewer can report or block a live host from their profile: the live is hidden, and a report goes for review', () => withTalk(async ({ post, get }) => {
  assert.equal((await post('live/online', 'host1', { mode: 'group', title: 'Evening chat' })).status, 200);
  const id = (await get('stars/live', 'fan')).live[0].id;
  assert.equal((await post(`live/report/${id}`, 'fan', { why: 'Nudity' })).status, 200);
  assert.equal((await post(`live/watch/${id}`, 'fan', {})).status, 403, 'blocked after a report');
  assert.equal((await post(`live/watch/${id}`, 'other', {})).status, 200, 'others still watch');
  assert.equal((await post(`live/block/${id}`, 'other', {})).status, 200);
  assert.equal((await post(`live/watch/${id}`, 'other', {})).status, 403);
  assert.equal((await post('live/report/nobody-here', 'fan', {})).status, 404);
}));

test('a live host someone blocked is gone from their Live now list', () => withTalk(async ({ post, get }) => {
  await post('live/online', 'host2', { mode: 'group' });
  const id = (await get('stars/live', 'fan')).live[0].id;
  await post(`live/block/${id}`, 'fan', {});
  assert.equal((await get('stars/live', 'fan')).live.length, 0);
  assert.equal((await get('stars/live', 'other')).live.length, 1);
}));

test('followers are counted from what phones follow, and only the count is shown', () => withTalk(async ({ post, get }) => {
  assert.equal((await get('live/followers/star1', 'ana')).followers, 0);
  await post('live/followed', 'ana', { ids: ['star1', 'star2'] });
  await post('live/followed', 'ben', { ids: ['star1'] });
  assert.equal((await get('live/followers/star1', 'cam')).followers, 2);
  await post('live/followed', 'ana', { ids: ['star2'] });
  const count = await get('live/followers/star1', 'cam');
  assert.equal(count.followers, 1, 'unfollowing counts down');
  assert.deepEqual(Object.keys(count).sort(), ['followers', 'status']);
}));

test('comments on a live: short and clean, a join note, the host pins and hides, and a report hides it for the reporter', () => withTalk(async ({ post, get, tick }) => {
  await post('live/online', 'host3', { mode: 'group', title: 'Chat' }, 'Host Three');
  const id = (await get('stars/live', 'fan')).live[0].id;
  await post(`live/watch/${id}`, 'fan', {}, 'Fan');
  const said = await post(`live/chat/${id}`, 'fan', { text: 'Hello  from Hyderabad 👋' }, 'Fan');
  assert.equal(said.status, 200);
  assert.equal(said.line.text, 'Hello from Hyderabad 👋');
  assert.equal((await post(`live/chat/${id}`, 'fan', { text: 'again' }, 'Fan')).status, 429, 'one every 2 seconds');
  tick(2500);
  assert.equal((await post(`live/chat/${id}`, 'fan', { text: 'call me 555 123 4567' }, 'Fan')).status, 400);
  assert.equal((await post(`live/chat/${id}`, 'fan', { text: 'x'.repeat(151) }, 'Fan')).status, 400);
  assert.equal((await post(`live/chat/${id}`, 'fan', { text: '' }, 'Fan')).status, 400);
  const host = await post(`live/chat/${id}`, 'host3', { text: 'Welcome!' }, 'Host Three');
  assert.equal(host.line.isHost, true);
  let seen = await get(`live/chat/${id}?after=0`, 'other');
  assert.deepEqual(seen.lines.map((line) => line.kind), ['join', 'comment', 'comment']);
  assert.equal(seen.lines[0].name, 'Fan');
  assert.equal((await get(`live/chat/${id}?after=${seen.seq}`, 'other')).lines.length, 0, 'only new lines');
  assert.equal((await post(`live/chat/${id}/${said.line.id}/pin`, 'fan', {})).status, 403, 'only the host pins');
  assert.equal((await post(`live/chat/${id}/${said.line.id}/pin`, 'host3', {})).status, 200);
  assert.equal((await get(`live/chat/${id}`, 'other')).pinned.id, said.line.id);
  await post(`live/chat/${id}/${host.line.id}/report`, 'other', { why: 'Spam' });
  seen = await get(`live/chat/${id}`, 'other');
  assert.ok(seen.hidden.includes(host.line.id), 'hidden for the one who reported it');
  assert.ok((await get(`live/chat/${id}`, 'fan')).lines.some((line) => line.id === host.line.id), 'others still see it');
  await post(`live/chat/${id}/${said.line.id}/hide`, 'host3', {});
  seen = await get(`live/chat/${id}`, 'fan');
  assert.equal(seen.pinned, null);
  assert.ok(seen.hidden.includes(said.line.id));
  assert.ok(!seen.lines.some((line) => line.id === said.line.id));
}));

test('gifts on a live: coins move, the host earns their share, everyone sees it, top givers show', () => withTalk(async ({ post, get }) => {
  await post('live/online', 'host4', { mode: 'group' }, 'Host Four');
  const id = (await get('stars/live', 'fan')).live[0].id;
  assert.equal((await post(`live/gift/${id}`, 'fan', { gift: 'rose' }, 'Fan')).status, 404, 'only while watching');
  await post(`live/watch/${id}`, 'fan', {}, 'Fan');
  const broke = await post(`live/gift/${id}`, 'fan', { gift: 'rose' }, 'Fan');
  assert.equal(broke.status, 402);
  assert.equal(broke.error, 'no-coins');
  await post('live/buy', 'fan', { item: 'coins-100', country: 'IN' });
  assert.equal((await post(`live/gift/${id}`, 'fan', { gift: 'nope' }, 'Fan')).status, 400);
  const sent = await post(`live/gift/${id}`, 'fan', { gift: 'popcorn' }, 'Fan');
  assert.equal(sent.status, 200);
  assert.equal(sent.wallet.coins, 50);
  assert.equal((await post(`live/gift/${id}`, 'fan', { gift: 'star' }, 'Fan')).status, 402, '100 coins, only 50 left');
  assert.equal((await post(`live/gift/${id}`, 'host4', { gift: 'rose' }, 'Host Four')).status, 400, 'not to yourself');
  const chat = await get(`live/chat/${id}`, 'host4');
  const line = chat.lines.find((one) => one.kind === 'gift');
  assert.equal(line.gift, 'popcorn');
  assert.equal(line.name, 'Fan');
  assert.deepEqual(chat.topGifters, [{ name: 'Fan', coins: 50 }]);
  assert.equal(chat.earned, 25, 'the host earns 51% (60% of what’s left after the store’s 15%), rounded down');
  assert.equal((await get(`live/chat/${id}`, 'fan')).earned, undefined, 'only the host sees earnings');
  assert.equal((await get('live/wallet', 'host4')).wallet.earned, 25);
}, { liveTestPurchases: true }));

test('Dating nearby: the closest fit is matched first, and only city, state and a rounded distance are shown', () => withTalk(async ({ post, get }) => {
  const jpeg = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(800, 7)]).toString('base64');
  const place = (city, state, zip, lat, lng, showsCity = true) => ({ city, state, zip, country: 'US', lat, lng, showsCity });
  const profile = async (user, name, gender, want, where, extra = {}) => post('dating/profile', user, { profile: {
    name, age: 28, gender, want, ageMin: 18, ageMax: 40, scope: 'near', distance: 50, place: where, bio: '', photos: [(await post('dating/photo', user, { image: jpeg })).id], ...extra } });
  assert.equal((await profile('ann', 'Ann', 'f', 'm', place('Fort Worth', 'Texas', '76102', 32.7555, -97.3308))).status, 200);
  assert.equal((await profile('bea', 'Bea', 'f', 'm', place('Plano', 'Texas', '75074', 33.0198, -96.6989, false))).status, 200);
  assert.equal((await profile('nyc', 'Nia', 'f', 'm', place('New York', 'New York', '10001', 40.7506, -73.9972), { scope: 'world' })).status, 200);
  assert.equal((await profile('dan', 'Dan', 'm', 'f', place('Dallas', 'Texas', '75201', 32.7876, -96.7994))).status, 200);
  await post('dating/find', 'ann', {});
  await post('dating/find', 'bea', {});
  await post('dating/find', 'nyc', {});
  const date = (await post('dating/find', 'dan', {})).date;
  assert.equal(date.other.name, 'Bea', 'Plano (17 mi) before Fort Worth (30 mi); New York is too far');
  assert.equal(date.other.place.city, undefined, 'Bea hides her city');
  assert.equal(date.other.place.state, 'Texas');
  assert.deepEqual(date.other.place.distance, { kind: 'about', amount: 17, unit: 'mi' });
  assert.equal(JSON.stringify(date).includes('75074'), false, 'no ZIP');
  assert.equal(JSON.stringify(date).includes('33.02'), false, 'no point');
  assert.equal((await get('dating/profile', 'bea')).profile.place.zip, '75074', 'her own ZIP, for her own form');
}));

test('charity lives (test mode): only listed charities, the goal is fixed, totals add up, anonymous shows no name, a report pauses', () => withTalk(async ({ post, get }) => {
  assert.equal((await post('live/online', 'giver', { mode: 'group', charity: { charity: 'made-up' } }, 'Giver')).status, 400, 'only charities from the list');
  const started = await post('live/online', 'giver', { mode: 'group', charity: { charity: 'test-a', goal: 500, why: 'For the kids' } }, 'Giver');
  assert.equal(started.online.charity.name, 'Test Charity A (not real)');
  assert.equal(started.online.charity.isTest, true);
  const moved = await post('live/online', 'giver', { mode: 'group', charity: { charity: 'test-b', goal: 10 } }, 'Giver');
  assert.equal(moved.online.charity.goal, 500, 'the goal can’t be changed after starting');
  const id = (await get('stars/live', 'fan')).live[0].id;
  assert.equal((await post(`live/donate/${id}`, 'fan', { amount: 10 })).status, 404, 'only while watching');
  await post(`live/watch/${id}`, 'fan', {}, 'Fan');
  await post(`live/watch/${id}`, 'shy', {}, 'Shy');
  assert.equal((await post(`live/donate/${id}`, 'fan', { amount: 0 })).status, 400);
  assert.equal((await post(`live/donate/${id}`, 'fan', { amount: 10.5 })).status, 400);
  assert.equal((await post(`live/donate/${id}`, 'fan', { amount: 25 }, 'Fan')).charity.raised, 25);
  const anon = await post(`live/donate/${id}`, 'shy', { amount: 50, anonymous: true }, 'Shy');
  assert.equal(anon.charity.raised, 75);
  assert.deepEqual(anon.charity.topDonors, [{ name: 'Fan', amount: 25 }], 'anonymous donors aren’t listed');
  const lines = (await get(`live/chat/${id}`, 'fan')).lines.filter((line) => line.kind === 'donation');
  assert.deepEqual(lines.map((line) => `${line.name}:${line.amount}`), ['Fan:25', 'Someone:50']);
  assert.equal(JSON.stringify(lines).includes('shy'), false, 'no trace of who gave anonymously');
  assert.deepEqual((await post(`live/watch/${id}`, 'fan', {}, 'Fan')).live.charityTotals, { raised: 75, lives: 1 });
  assert.equal((await post(`live/donate/${id}`, 'giver', { amount: 5 })).status, 404, 'the host isn’t watching their own live');
  await post(`live/report/${id}`, 'shy', { why: 'Misleading fundraiser' });
  assert.equal((await post(`live/donate/${id}`, 'fan', { amount: 5 })).status, 423, 'paused for everyone after that report');
}));

test('charity lives with Every.org: real charities for US hosts, coming soon elsewhere, and only gifts Every.org confirms count, once', async () => {
  // A stand-in for Every.org's charity list; nothing goes to the real one.
  const asked = [];
  const nonprofit = { name: 'Neighborhood Food Bank', profileUrl: 'https://www.every.org/neighborhood-food-bank', description: 'Meals for families.', ein: '12-3456789', logoUrl: 'https://res.cloudinary.com/logo.png' };
  const fetcher = async (url) => {
    asked.push(String(url));
    if (String(url).includes('/search/')) return new Response(JSON.stringify({ nonprofits: [nonprofit, { name: 'No EIN', profileUrl: 'https://www.every.org/no-ein' }] }));
    if (String(url).includes('/nonprofit/neighborhood-food-bank')) return new Response(JSON.stringify({ data: { nonprofit: { ...nonprofit, primarySlug: 'neighborhood-food-bank' } } }));
    return new Response('{}', { status: 404 });
  };
  const secret = 'a'.repeat(48);
  const charities = makeCharities({ key: 'public-key', webhookToken: 'hook-token', isStaging: true, secret, fetcher });
  await withTalk(async ({ post, get, base }) => {
    const found = await get('live/charities?q=food%20bank&country=US', 'giver');
    assert.equal(found.isTest, false);
    assert.deepEqual(found.charities.map((one) => one.id), ['eo-neighborhood-food-bank'], 'only charities with an EIN');
    await get('live/charities?q=food%20bank&country=US', 'giver');
    assert.equal(asked.filter((url) => url.includes('/search/')).length, 1, 'the same search is kept for a while');
    assert.equal((await get('live/charities?q=food&country=IN', 'giver')).isOpen, false, 'coming soon outside the US');
    assert.equal((await post('live/online', 'giver', { mode: 'group', country: 'IN', charity: { charity: 'eo-neighborhood-food-bank' } }, 'Giver')).status, 400);
    assert.equal((await post('live/online', 'giver', { mode: 'group', country: 'US', charity: { charity: 'test-a' } }, 'Giver')).status, 400, 'no made-up charities on real lives');
    const started = await post('live/online', 'giver', { mode: 'group', country: 'US', charity: { charity: 'eo-neighborhood-food-bank', goal: 100 } }, 'Giver');
    assert.equal(started.online.charity.name, 'Neighborhood Food Bank');
    assert.equal(started.online.charity.isStaging, true);
    const id = started.online.id;
    await post(`live/watch/${id}`, 'fan', {}, 'Fan');
    const giving = await post(`live/donate/${id}`, 'fan', { amount: 25 }, 'Fan');
    const link = new URL(giving.url);
    assert.equal(link.origin, 'https://staging.every.org');
    assert.equal(link.pathname, '/neighborhood-food-bank');
    assert.equal(link.hash, '#donate');
    assert.equal(link.searchParams.get('amount'), '25');
    assert.equal(link.searchParams.get('webhook_token'), 'hook-token');
    const donationId = link.searchParams.get('partner_donation_id');
    assert.equal((await post(`live/watch/${id}`, 'fan', {}, 'Fan')).live.charity.raised, 0, 'nothing counts until Every.org confirms');
    const hook = (path, body) => fetch(base.replace('/talk', path), { method: 'POST', body: JSON.stringify(body) }).then(async (r) => ({ status: r.status, ...(await r.json()) }));
    const gift = { chargeId: 'ch_1', partnerDonationId: donationId, amount: '30.00', netAmount: '29.00', currency: 'USD', toNonprofit: { slug: 'neighborhood-food-bank', name: 'Neighborhood Food Bank' } };
    assert.equal((await hook(`/charity/every-org/${'b'.repeat(48)}`, gift)).status, 404, 'a wrong secret address is turned away');
    assert.equal((await hook(`/charity/every-org/${secret}`, { ...gift, partnerDonationId: 'made-up' })).result, 'ignored', 'a gift Huddle didn’t start');
    assert.equal((await hook(`/charity/every-org/${secret}`, gift)).result, 'counted');
    assert.equal((await hook(`/charity/every-org/${secret}`, gift)).result, 'ignored', 'the same gift counts once');
    const after = (await post(`live/watch/${id}`, 'fan', {}, 'Fan')).live;
    assert.equal(after.charity.raised, 30, 'what Every.org says was given');
    assert.deepEqual(after.charityTotals, { raised: 30, lives: 1 });
    const lines = (await get(`live/chat/${id}`, 'fan')).lines.filter((line) => line.kind === 'donation');
    assert.deepEqual(lines.map((line) => `${line.name}:${line.amount}`), ['Fan:30']);
  }, { charities });
});

test('stars: search approved stars by name or field, their page, and the Following list with live ones and blocks hidden', () => withTalk(async (helpers) => {
  const { post, get } = helpers;
  await approve(helpers, 'nova', { kind: 'star', name: 'Nova Kiran', knownFor: 'Playback singer', topics: [], gender: undefined });
  await approve(helpers, 'arjun', { kind: 'star', name: 'Arjun Dev', knownFor: 'Cricket player', field: 'player', topics: [], gender: undefined });
  await post('live/apply', 'waiting', { kind: 'star', name: 'Not Yet', bio: 'Still waiting for the review page to approve me.', knownFor: 'Film actor', languages: ['English'], country: 'IN', birth: '1990-01-01', agreed: true });
  const all = (await get('stars', 'fan')).stars;
  assert.deepEqual(all.map((one) => one.name).sort(), ['Arjun Dev', 'Nova Kiran'], 'only approved stars');
  assert.equal(all.find((one) => one.name === 'Nova Kiran').field, 'singer', 'guessed from what they’re known for');
  assert.deepEqual((await get('stars?q=nov', 'fan')).stars.map((one) => one.name), ['Nova Kiran']);
  assert.deepEqual((await get('stars?field=player', 'fan')).stars.map((one) => one.name), ['Arjun Dev']);
  const nova = all.find((one) => one.name === 'Nova Kiran').id;
  const arjun = all.find((one) => one.name === 'Arjun Dev').id;
  await post('live/online', 'host', { mode: 'group', title: 'Cooking' }, 'Home Cook');
  const host = (await get('stars/live', 'fan')).live[0].id;
  await post('live/followed', 'fan', { ids: [nova, arjun, host] });
  await post('live/online', 'nova', { mode: 'group', title: 'Singing tonight' }, 'Nova');
  const page = await get(`stars/${nova}`, 'fan');
  assert.equal(page.star.followers, 1);
  assert.equal(page.star.isFollowed, true);
  assert.equal(page.live.title, 'Singing tonight');
  const followed = await post('live/followed', 'fan', { ids: [nova, arjun, host, 'nobody'] });
  assert.deepEqual(followed.people.map((one) => `${one.name}:${one.isLive}`).sort(), ['Arjun Dev:false', 'Home Cook:true', 'Nova Kiran:true'], 'someone never seen is left out');
  await post(`live/block/${nova}`, 'fan', {});
  assert.equal((await get(`stars/${nova}`, 'fan')).status, 404);
  assert.deepEqual((await get('stars', 'fan')).stars.map((one) => one.name), ['Arjun Dev']);
}));

test('profiles: everyone has one; follow, Friends can message, remove a follower, Only me, a report hides the photo; dating matches see the dating profile', () => withTalk(async ({ post, get, base }) => {
  const jpeg = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(800, 7)]).toString('base64');
  assert.equal((await post('people/me', 'ana', { name: 'A', bio: '' })).error, 'Add your name.');
  assert.match((await post('people/me', 'ana', { name: 'Ana', bio: 'Call me 555 123 4567' })).error, /phone numbers/);
  const photo = (await post('people/photo', 'ana', { image: jpeg })).photo;
  assert.equal((await post('people/me', 'ana', { name: 'Ana', bio: 'Loves travel', interests: ['travel', 'made-up'], languages: ['English'], country: 'US', city: 'Dallas', photo })).profile.interests.length, 1);
  await post('people/me', 'ben', { name: 'Ben', bio: 'Hi' });
  const ana = (await get('people/me', 'ana')).view.id;
  const ben = (await get('people/me', 'ben')).view.id;
  const seen = (await get(`people/${ana}`, 'ben')).person;
  assert.equal(seen.city, 'Dallas');
  assert.equal(seen.photo, photo);
  assert.equal(JSON.stringify(seen).includes('phone'), false, 'no phone number anywhere');
  // Following one way isn't enough to message; both ways makes Friends.
  await post('live/followed', 'ben', { ids: [ana] });
  assert.equal((await get('people/me', 'ana')).newFollowers[0].name, 'Ben', 'Ana hears Ben followed her');
  assert.equal((await post(`people/${ana}/chat`, 'ben', {})).status, 403);
  await post('live/followed', 'ana', { ids: [ben] });
  assert.equal((await get(`people/${ana}`, 'ben')).person.isFriend, true);
  const chat = (await post(`people/${ana}/chat`, 'ben', {})).chat;
  assert.ok(chat);
  assert.equal((await get('inbox', 'ana')).chats.find((one) => one.id === chat).room, 'friends');
  assert.deepEqual((await get(`people/${ana}/followers`, 'ben')).people.map((one) => one.name), ['Ben']);
  // Removing a follower keeps them out, even when their phone sends its list again.
  await post(`people/followers/${ben}/remove`, 'ana', {});
  await post('live/followed', 'ben', { ids: [ana] });
  assert.equal((await get(`people/${ana}`, 'ben')).person.followers, 0);
  // Only me: nobody can follow, and the rest of the profile is hidden.
  await post('people/me', 'cat', { name: 'Cat', bio: 'Quiet', visibility: 'me' });
  const cat = (await get('people/me', 'cat')).view.id;
  await post('live/followed', 'ben', { ids: [cat] });
  const catSeen = (await get(`people/${cat}`, 'ben')).person;
  assert.equal(catSeen.followers, 0);
  assert.equal(catSeen.bio, undefined);
  assert.equal(catSeen.canFollow, false);
  // A report hides the photo at once and blocks.
  await post(`people/${ana}/report`, 'ben', { why: 'Inappropriate photo' });
  assert.equal((await get(`people/${ana}`, 'ben')).status, 404);
  assert.equal((await fetch(`${base}/people/photo/${photo}`, { headers: { authorization: `Bearer ${passOf('cat')}` } })).status, 404);
  // Dating: a match sees the other's full dating profile; someone else doesn't.
  const datingPhoto = async (user) => (await post('dating/photo', user, { image: jpeg })).id;
  for (const [user, name, gender, want] of [['dee', 'Dee', 'f', 'm'], ['eli', 'Eli', 'm', 'f']]) {
    await post('dating/profile', user, { profile: { name, age: 27, gender, want, ageMin: 18, ageMax: 40, scope: 'world', bio: 'Hello there', photos: [await datingPhoto(user)] } });
  }
  await post('dating/find', 'dee', {});
  const date = (await post('dating/find', 'eli', {})).date;
  assert.equal((await get(`dating/match/${date.other.id}`, 'eli')).status, 404, 'not before both tap the heart');
  await post('dating/like', 'dee', { date: date.id });
  await post('dating/like', 'eli', { date: date.id });
  const match = (await get(`dating/match/${date.other.id}`, 'eli')).profile;
  assert.equal(match.name, 'Dee');
  assert.equal(match.photos.length, 1);
  assert.equal((await get(`dating/match/${date.other.id}`, 'ben')).status, 404);
  assert.equal((await get('inbox', 'eli')).chats.filter((one) => one.room === 'dating').length, 1);
  await post(`dating/unmatch/${date.other.id}`, 'eli', {});
  assert.equal((await get('inbox', 'eli')).chats.filter((one) => one.room === 'dating').length, 0, 'unmatching closes the chat');
  assert.equal((await get(`dating/match/${date.other.id}`, 'eli')).status, 404);
}));

test('profiles stay through a server restart: the secret behind each person’s id is kept on disk', async () => {
  const { mkdtempSync, readFileSync } = await import('node:fs');
  const { tmpdir } = await import('node:os');
  const { join } = await import('node:path');
  const folder = mkdtempSync(join(tmpdir(), 'talk-'));
  makeTalk({ folder });
  const salt = readFileSync(join(folder, 'talk-salt'), 'utf8');
  makeTalk({ folder });
  assert.equal(readFileSync(join(folder, 'talk-salt'), 'utf8'), salt, 'the same after a restart');
});

test('blocking a host hides their lives; the Blocked list shows them and unblock brings them back', () => withTalk(async ({ post, get }) => {
  await post('live/online', 'host9', { mode: 'group', title: 'Evening songs' });
  const id = (await get('stars/live', 'viewer')).live[0].id;
  await post('block', 'viewer', { who: id, name: 'host9' });
  assert.equal((await get('stars/live', 'viewer')).live.length, 0, 'gone from the feed');
  assert.deepEqual((await get('blocks', 'viewer')).blocked, [{ id, name: 'host9' }]);
  await post('unblock', 'viewer', { who: id });
  assert.equal((await get('blocks', 'viewer')).blocked.length, 0);
  assert.equal((await get('stars/live', 'viewer')).live.length, 1, 'back after unblocking');
}));

test('a host picks a song and filter; viewers get them with the server time, to play in step', () => withTalk(async ({ post, get }) => {
  const { songs, filters } = await get('live/music', 'dj');
  assert.ok(songs.length >= 4 && songs[0].url.startsWith('/live-music/'));
  assert.ok(filters.includes('mono') && filters.includes('golden'), 'the same looks as Status');
  assert.equal((await post('live/stage', 'dj', { song: songs[0].id, isOn: true })).error, 'You’re not live.');
  await post('live/online', 'dj', { mode: 'group', title: 'Songs' });
  const stage = (await post('live/stage', 'dj', { song: songs[0].id, isOn: true, volume: 0.4, filter: 'warm' })).stage;
  assert.equal(stage.song.id, songs[0].id);
  assert.equal(stage.isOn, true);
  assert.equal(stage.volume, 0.4);
  const id = (await get('stars/live', 'fan')).live[0].id;
  const seen = (await post(`live/watch/${id}`, 'fan', {})).stage;
  assert.equal(seen.filter, 'warm');
  assert.equal(seen.songAt, stage.songAt);
  await post('live/online', 'dj', { mode: 'group', title: 'Songs' });
  assert.equal((await get(`live/chat/${id}`, 'fan')).stage.isOn, true, 'kept when the host checks in again');
  assert.equal((await post('live/stage', 'dj', { isOn: false, filter: 'not-a-filter' })).stage.filter, 'warm');
  assert.equal((await get(`live/stage/${id}`, 'fan')).stage.isOn, false);
  // Up to 4 songs, in order, played one after another and round again; unknown songs and repeats are dropped.
  const list = (await post('live/stage', 'dj', { songs: [songs[2].id, songs[0].id, 'made-up', songs[2].id, songs[1].id, songs[3].id, songs[4]?.id ?? songs[3].id], isOn: true })).stage;
  assert.deepEqual(list.playlist.map((one) => one.id), [songs[2].id, songs[0].id, songs[1].id, songs[3].id].slice(0, 4));
  assert.equal(list.song.id, songs[2].id, 'the first song plays first');
  // Off pauses for everyone; on again goes on from the same place, not from the start.
  const playingAt = (await post('live/stage', 'dj', { isOn: false })).stage;
  await new Promise((done) => setTimeout(done, 60));
  const again = (await post('live/stage', 'dj', { isOn: true })).stage;
  assert.ok(again.playlistAt <= again.now && again.now - again.playlistAt >= playingAt.now - playingAt.playlistAt - 5, 'goes on from where it stopped');
  assert.ok(again.now - again.playlistAt < playingAt.now - playingAt.playlistAt + 40, 'the pause isn’t counted as playing');
  assert.equal((await post('live/stage', 'dj', { songs: [], isOn: true })).stage.isOn, false, 'no songs, no music');
}));

test('a host can keep out of the Women / Men filter and still be found under Anyone', () => withTalk(async (helpers) => {
  const { post, get } = helpers;
  await approve(helpers, 'cara', { hidesGender: true });
  assert.equal((await get('live/me', 'cara')).application.hidesGender, true);
  await post('live/online', 'cara', { mode: 'call', topic: 'motivation' });
  assert.equal((await post('connect/find', 'zed', { topic: 'motivation', gender: 'f', country: 'IN' })).call, null, 'not under Women');
  assert.equal((await post('connect/find', 'yan', { topic: 'motivation', country: 'IN' })).call.other.name, 'cara', 'found under Anyone');
  assert.equal((await post('live/gender-filter', 'dino', { hides: true })).error, 'Sign up first.');
  assert.equal((await post('live/gender-filter', 'cara', { hides: false })).application.hidesGender, false, 'changed with no new review');
  assert.equal((await get('live/me', 'cara')).application.status, 'approved');
}));

test('calls are free for callers; a host’s 15 free days start at their first live and are kept', () => withTalk(async (helpers) => {
  const { post, get, tick } = helpers;
  assert.equal((await get('live/host', 'hana')).host.isStarted, false);
  await approve(helpers, 'asha', {});
  await post('live/online', 'asha', { mode: 'call', topic: 'motivation' });
  const call = (await post('connect/find', 'zed', { topic: 'motivation', country: 'IN' })).call;
  assert.equal(call.endsAt, undefined, 'no 5-minute limit');
  await post('live/online', 'hana', { mode: 'group', title: 'Hi' });
  assert.equal((await get('live/host', 'hana')).host.daysLeft, 15);
  tick(3 * 86_400_000);
  await post('live/online', 'hana', { mode: 'group', title: 'Hi' });
  assert.equal((await get('live/host', 'hana')).host.daysLeft, 12, 'counted from the first live, not the latest');
}));

test('coins and earnings are kept on disk, so a restart doesn’t lose them', async () => {
  const { mkdtempSync, readFileSync } = await import('node:fs');
  const { tmpdir } = await import('node:os');
  const dataDir = mkdtempSync(`${tmpdir()}/huddle-wallets-`);
  await withTalk(async ({ post }) => {
    assert.equal((await post('live/buy', 'zed', { item: 'coins-100', country: 'US' })).wallet.coins, 100);
  }, { dataDir, liveTestPurchases: true });
  // The server saves every 20 seconds and when it stops; the next one loads what was saved.
  await new Promise((done) => setTimeout(done, 50));
  await withTalk(async ({ get }) => {
    const saved = JSON.parse(readFileSync(`${dataDir}/wallets.json`, 'utf8'));
    assert.ok(saved, 'written');
    assert.equal((await get('live/wallet?country=US', 'zed')).wallet.coins, 100);
  }, { dataDir, liveTestPurchases: true });
});

test('a private live: free until the countdown ends, then paid people, top fans and newcomers on a 30-second preview watch; public again for all', () => withTalk(async ({ post, get, tick, base }) => {
  await post('live/online', 'host5', { mode: 'group' }, 'Host Five');
  const id = (await get('stars/live', 'early')).live[0].id;
  await post(`live/watch/${id}`, 'early', {}, 'Early');
  await post(`live/watch/${id}`, 'fan', {}, 'Fan');
  assert.equal((await post('live/private', 'early', { price: 50, minutes: 1 })).status, 404, 'only the host');
  assert.equal((await post('live/private', 'host5', { price: 33, minutes: 1 })).status, 400, 'a price from the list');
  assert.equal((await post('live/private', 'host5', { price: 50, minutes: 90 })).status, 400, 'at most an hour away');
  // A top fan: 100 coins of gifts during this live.
  const bought = await post('live/buy', 'fan', { item: 'coins-100', country: 'IN' });
  assert.equal(bought.status, 200, JSON.stringify(bought));
  assert.equal((await post(`live/gift/${id}`, 'fan', { gift: 'star' }, 'Fan')).status, 200);
  const set = await post('live/private', 'host5', { price: 50, minutes: 0.5 });
  assert.equal(set.private.price, 50);
  assert.equal(set.private.isOn, false);
  let early = (await post(`live/watch/${id}`, 'early', {}, 'Early')).private;
  assert.ok(early.startsIn > 0 && !early.isOn, 'a countdown first');
  tick(31_000);
  await post('live/online', 'host5', { mode: 'group' }, 'Host Five');
  early = (await post(`live/watch/${id}`, 'early', {}, 'Early')).private;
  assert.equal(early.isOn, true);
  assert.equal(early.isPaid || early.isFree || early.previewLeft > 0, false, 'was there before: no preview, blurred');
  assert.equal((await post(`live/watch/${id}`, 'fan', {}, 'Fan')).private.isFree, true, 'top fans watch free');
  const late = (await post(`live/watch/${id}`, 'late', {}, 'Late')).private;
  assert.equal(late.previewLeft, 30_000, 'a newcomer gets 30 seconds');
  tick(31_000);
  await post('live/online', 'host5', { mode: 'group' }, 'Host Five');
  assert.equal((await post(`live/watch/${id}`, 'late', {}, 'Late')).private.previewLeft, 0, 'once');
  assert.equal((await post(`live/pay/${id}`, 'early', {}, 'Early')).status, 402, 'no coins yet');
  await post('live/buy', 'early', { item: 'coins-100', country: 'IN' });
  const paid = await post(`live/pay/${id}`, 'early', {}, 'Early');
  assert.equal(paid.private.isPaid, true);
  assert.equal(paid.wallet.coins, 50);
  assert.equal((await post(`live/pay/${id}`, 'early', {}, 'Early')).wallet.coins, 50, 'paid once');
  const host = (await post('live/online', 'host5', { mode: 'group' }, 'Host Five')).online.private;
  assert.equal(host.paidCount, 1);
  assert.ok(host.earned > 0);
  assert.equal((await post('live/followed', 'early', { ids: [id] })).live[0].private.isPaid, true, 'the Following list knows');
  // Public again: free for everyone; private again later keeps who paid.
  assert.equal((await fetch(`${base}/live/private`, { method: 'DELETE', headers: { authorization: `Bearer ${passOf('host5')}` } })).status, 200);
  assert.equal((await post(`live/watch/${id}`, 'late', {}, 'Late')).private, null, 'public: no blur, no preview');
  assert.equal((await post('live/private', 'host5', { price: 50, minutes: 0 })).private.isOn, true, 'or private now');
  assert.equal((await post(`live/watch/${id}`, 'early', {}, 'Early')).private.isPaid, true, 'still paid for this live');
}, { liveTestPurchases: true }));

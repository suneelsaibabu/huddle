import test from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import Anthropic from '@anthropic-ai/sdk';
import { plans } from '../src/core/aiLimit.ts';
import { AIServer } from '../src/core/aiServer.ts';
import { makeAI } from './ai.mjs';
import { makeServer } from './server.mjs';

const listen = async (server) => { await new Promise((done) => server.listen(0, '127.0.0.1', done)); return `http://127.0.0.1:${server.address().port}`; };
const output = { kind: 'answer', movie: 'any', what: '', near: '', pickup: '', dropoff: '', rider: '', country: '', action: 'find', name: '', length: '8 hours', answer: 'Paris.' };

/** Huddle's server with the real Claude client, which talks to a stand-in for Claude. Nothing leaves this computer. */
async function withAI(options, run) {
  const asked = [];
  let next = {};
  const claude = createServer(async (req, res) => {
    const chunks = []; for await (const chunk of req) chunks.push(chunk);
    asked.push({ headers: req.headers, body: JSON.parse(Buffer.concat(chunks)) });
    const { status = 200, ...message } = next;
    res.writeHead(status, { 'content-type': 'application/json' });
    res.end(JSON.stringify(status !== 200 ? { type: 'error', error: { type: 'invalid_request_error', message: 'no' } } : {
      id: 'msg', type: 'message', role: 'assistant', model: asked[asked.length - 1].body.model, stop_reason: 'end_turn', stop_sequence: null,
      content: [{ type: 'thinking', thinking: '', signature: 's' }, { type: 'text', text: JSON.stringify(output) }], usage: { input_tokens: 1000, output_tokens: 100 }, ...message,
    }));
  });
  const baseURL = await listen(claude);
  const folder = mkdtempSync(join(tmpdir(), 'huddle-ai-'));
  const file = join(folder, 'ai.json');
  const time = { now: Date.UTC(2026, 11, 23, 12) };
  const make = () => makeServer({ ai: makeAI({ claude: new Anthropic({ apiKey: 'huddle-secret', baseURL, maxRetries: 0 }), file, now: () => time.now, log: () => {}, ...options }) });
  const servers = [];
  const start = async () => { servers.push(make()); return listen(servers[servers.length - 1]); };
  let url = await start();
  const phone = () => {
    const mine = { pass: null, use: undefined, ranOut: 0 };
    mine.server = new AIServer({ get url() { return url; }, token: { read: async () => mine.pass, save: async (pass) => { mine.pass = pass; } }, counted: (use) => { mine.use = use; }, ranOut: () => { mine.ranOut++; } });
    mine.ask = (question = 'capital of France?', history = []) => mine.server.assistant.ask(question, history, 'en');
    return mine;
  };
  try { await run({ asked, file, time, phone, reply: (value) => { next = value; }, restart: async () => { url = await start(); }, url: () => url }); } finally {
    for (const server of [claude, ...servers]) { server.closeAllConnections(); server.close(); }
    rmSync(folder, { recursive: true });
  }
}

test('a question gets Claude\'s answer, and the key and the question stay where they belong', () => withAI({}, async ({ asked, file, phone }) => {
  const ana = phone();
  assert.deepEqual(await ana.ask('capital of France?', [{ isMe: true, text: 'hi' }]), { kind: 'text', text: 'Paris.' });
  const [{ headers, body }] = asked;
  assert.equal(headers.authorization, 'Bearer huddle-secret');
  assert.deepEqual([body.model, body.fallbacks, body.output_config.effort], ['claude-haiku-5-5', undefined, 'low']);
  assert.match(body.messages[0].content, /User: hi[\s\S]*capital of France/);
  assert.equal(ana.use.used, 1);
  const kept = readFileSync(file, 'utf8');
  for (const secret of ['France', 'huddle-secret', ana.pass]) assert.ok(!kept.includes(secret));
}));

test('simple requests never leave the phone or count', () => withAI({}, async ({ asked, phone }) => {
  const ana = phone();
  for (const [question, kind] of [['order pizza', 'food'], ['get an Uber to the airport', 'ride'], ['find a dentist near me', 'places']]) assert.equal((await ana.ask(question)).kind, kind);
  assert.deepEqual([asked.length, ana.pass], [0, null]);
}));

test('the server keeps the daily limit, also when asked many at once or restarted', () => withAI({}, async ({ asked, phone, restart, time }) => {
  const ana = phone();
  const results = await Promise.allSettled(Array.from({ length: plans.free + 5 }, () => ana.ask()));
  assert.equal(results.filter((result) => result.status === 'fulfilled').length, plans.free);
  assert.deepEqual([asked.length, ana.ranOut], [plans.free, 5]);
  await restart();
  await assert.rejects(ana.ask(), /used today/);
  await phone().ask();
  time.now += 86_400_000;
  await ana.ask();
  assert.equal(ana.use.used, 1);
}));

test('Plus starts with the stronger model, and only a test server gives it away', async () => {
  await withAI({}, async ({ phone }) => { await assert.rejects(phone().server.buy('month'), /on sale/); });
  await withAI({ allowsTestPurchases: true }, async ({ asked, phone }) => {
    const ana = phone();
    await ana.server.buy('month');
    for (let i = 0; i <= plans.strong; i++) await ana.ask();
    const models = asked.map(({ body }) => body.model);
    assert.deepEqual([models[0], models[plans.strong - 1], models[plans.strong]], ['claude-opus-5-6', 'claude-opus-5-6', 'claude-haiku-5-5']);
    assert.equal(asked[0].body.fallbacks, 'default');
    assert.match(asked[0].headers['anthropic-beta'], /server-side-fallback-2026-07-01/);
  });
});

test('nobody can spend more than the day\'s dollars', () => withAI({ dailyDollars: 0.0045 }, async ({ asked, phone, time }) => {
  const [ana, ben] = [phone(), phone()];
  // Each answer costs $0.00015, and one must fit at its highest price, $0.0035.
  let given = 0;
  for (const person of [ana, ben]) for (let i = 0; i < plans.free; i++) await person.ask().then(() => given++, (error) => assert.match(error.message, /reached today’s limit/));
  assert.deepEqual([given, asked.length], [7, 7]);
  time.now += 86_400_000;
  await ben.ask();
}));
test('a spending limit that isn\'t a number is refused, not ignored', () => assert.throws(() => makeAI({ dailyDollars: NaN })));

test('an answer that failed isn\'t counted', () => withAI({}, async ({ phone, reply }) => {
  const ana = phone();
  for (const problem of [{ status: 400 }, { stop_reason: 'refusal', content: [] }, { stop_reason: 'max_tokens' }]) {
    reply(problem);
    await assert.rejects(ana.ask(), /couldn't answer/);
    assert.equal(ana.use.used, 0);
  }
}));

test('places come from Google with the server\'s key', () => {
  const searches = [];
  const photos = [];
  const fetch = async (url, request) => {
    if (url.includes('/media?')) { photos.push({ url, key: request.headers['x-goog-api-key'] }); return Response.json({ photoUri: 'https://lh3.googleusercontent.com/p/bright' }); }
    searches.push({ url, headers: request.headers, body: JSON.parse(request.body) });
    return Response.json({ places: [{
      id: 'g1', displayName: { text: 'Bright Dental' }, formattedAddress: '1 Main St', internationalPhoneNumber: '+1 512-555-0142', rating: 4.7, userRatingCount: 80, currentOpeningHours: { openNow: true },
      primaryTypeDisplayName: { text: 'Dentist' }, websiteUri: 'https://brightdental.example', regularOpeningHours: { weekdayDescriptions: ['Monday: 9 AM – 5 PM'] },
      photos: [{ name: 'places/g1/photos/p1' }], reviews: [{ authorAttribution: { displayName: 'Sam' }, rating: 5, relativePublishTimeDescription: 'a week ago', text: { text: 'Gentle and quick.' } }],
    }] });
  };
  return withAI({ placesKey: 'google-secret', fetch }, async ({ phone }) => {
    const ana = phone();
    assert.deepEqual(await ana.server.places({ what: 'dentist', near: '' }, { latitude: 32.81, longitude: -96.95 }, 'en'), [
      { id: 'g1', name: 'Bright Dental', address: '1 Main St', phone: '+1 512-555-0142', rating: 4.7, ratings: 80, isOpen: true, kind: 'Dentist', website: 'https://brightdental.example',
        hours: ['Monday: 9 AM – 5 PM'], reviews: [{ author: 'Sam', rating: 5, when: 'a week ago', text: 'Gentle and quick.' }], photo: 'https://lh3.googleusercontent.com/p/bright' }]);
    // The photo's address works without the key, so the key stays on the server.
    assert.deepEqual([photos[0].key, photos[0].url.includes('places/g1/photos/p1')], ['google-secret', true]);
    assert.equal(searches[0].headers['x-goog-api-key'], 'google-secret');
    assert.equal(searches[0].body.locationBias.circle.center.latitude, 32.81);
    await ana.server.places({ what: 'dentist', near: 'Irving' }, undefined, 'en');
    assert.deepEqual([searches[1].body.textQuery, searches[1].body.locationBias, ana.use.used], ['dentist near Irving', undefined, 2]);
    await assert.rejects(ana.server.places({ what: 'dentist', near: '' }, undefined, 'en'));
  });
});

const article = (site, story) => ({ type: 'web_search_result', url: `https://${site}/${story}`, title: 't', encrypted_content: 'e', page_age: 'December 23, 2026' });
const newsReply = (stories, results) => ({
  stop_reason: 'tool_use', usage: { input_tokens: 20_000, output_tokens: 500, server_tool_use: { web_search_requests: 2 } },
  content: [{ type: 'server_tool_use', id: 's', name: 'web_search', input: {} }, { type: 'web_search_tool_result', tool_use_id: 's', content: results }, { type: 'tool_use', id: 't', name: 'show_news', input: { stories } }],
});
const story = (url, headline = 'Clinics open on Sundays') => ({ headline, summary: 'More clinics will open on <b>Sundays</b>.', url });

test('news is written once for everyone, and again after six hours', () => withAI({}, async ({ asked, phone, reply, time, restart }) => {
  reply(newsReply([story('https://www.a.example/1')], [article('www.a.example', 1)]));
  const [ana, ben] = [phone(), phone()];
  const [first] = await Promise.all([ana.server.news('Health', 'te', 'IN'), ben.server.news(' health ', 'te', 'IN')]);
  assert.deepEqual(first.stories, [{ headline: 'Clinics open on Sundays', summary: 'More clinics will open on Sundays.', source: 'a.example', url: 'https://www.a.example/1', date: 'December 23, 2026' }]);
  assert.deepEqual([asked.length, ana.use.used], [1, 0], 'it is not one of the person\'s answers');
  const { body } = asked[0];
  assert.match(body.messages[0].content, /2026-12-23[\s\S]*<topic>Health<\/topic>[\s\S]*India[\s\S]*తెలుగు/i);
  assert.deepEqual([body.metadata, body.tools[0].user_location.country], [undefined, 'IN']);
  await restart();
  await ben.server.news('Health', 'te', 'IN');
  assert.equal(asked.length, 1);
  await ben.server.news('Health', 'en', 'US');
  time.now += 6 * 3_600_000;
  await ana.server.news('Health', 'te', 'IN');
  assert.equal(asked.length, 3);
}));

test('only stories with a link from the search are shown', () => withAI({}, async ({ phone, reply }) => {
  reply(newsReply([story('https://made-up.example/1'), story('http://plain.example/1'), story('https://a.example/1'), story('https://a.example/2'), story('https://b.example/1')],
    [article('a.example', 1), article('a.example', 2), article('b.example', 1), { ...article('x', 1), url: 'http://plain.example/1' }]));
  assert.deepEqual((await phone().server.news('Politics', 'en')).stories.map(({ url }) => url), ['https://a.example/1', 'https://b.example/1']);
}));

test('news that fails waits before trying again, and older news stays', () => withAI({}, async ({ asked, phone, reply, time }) => {
  const ana = phone();
  reply({ stop_reason: 'end_turn' });
  for (let i = 0; i < 3; i++) await assert.rejects(ana.server.news('Health', 'en'), /Couldn't get the news/);
  assert.equal(asked.length, 1);
  time.now += 11 * 60_000;
  reply(newsReply([story('https://a.example/1')], [article('a.example', 1)]));
  const good = await ana.server.news('Health', 'en');
  time.now += 7 * 3_600_000;
  reply({ status: 400 });
  assert.deepEqual(await ana.server.news('Health', 'en'), good);
}));

test('news leaves half of the day\'s dollars for answers', () => withAI({ dailyDollars: 0.1 }, async ({ asked, phone, reply }) => {
  const ana = phone();
  reply(newsReply([], []));
  // Each costs about $0.022, and one must fit at its highest price, $0.032, in $0.05.
  for (const topic of ['a', 'b', 'c', 'd']) await ana.server.news(topic, 'en').catch((error) => assert.match(error.message, /reached today’s limit/));
  assert.equal(asked.length, 1);
  reply({});
  await ana.ask();
}));

test('strangers and nonsense are turned away', () => withAI({}, async ({ url, phone }) => {
  const post = (path, body, pass) => fetch(`${url()}/ai/${path}`, { method: 'POST', body, headers: pass ? { authorization: `Bearer ${pass}` } : {} }).then((response) => response.status);
  assert.equal(await post('ask', '{"question":"hi"}'), 401);
  assert.equal(await post('ask', '{"question":"hi"}', 'made-up'), 401);
  const ana = phone();
  await ana.server.refresh();
  assert.equal(await post('ask', '{', ana.pass), 400);
  assert.equal(await post('ask', '{"question":"hi","history":5}', ana.pass), 400);
  assert.equal(await post('ask', 'x'.repeat(70_000), ana.pass), 413);
  const joined = [];
  for (let i = 0; i < 21; i++) joined.push(await post('accounts', '{}'));
  assert.equal(joined[20], 429, 'one address can only add so many phones a day');
}));

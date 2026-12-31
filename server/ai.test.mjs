import test from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import Anthropic from '@anthropic-ai/sdk';
import { freePlan, plusPlans } from '../src/core/aiLimit.ts';
import { AIServer } from '../src/core/aiServer.ts';
import { makeAI } from './ai.mjs';
import { cityIn, geohash, searchFor } from './events.mjs';
import { words } from '../src/core/language.ts';
import { makeServer } from './server.mjs';

const listen = async (server) => { await new Promise((done) => server.listen(0, '127.0.0.1', done)); return `http://127.0.0.1:${server.address().port}`; };
const output = { kind: 'answer', movie: 'any', what: '', near: '', from: '', to: '', pickup: '', dropoff: '', rider: '', country: '', action: 'find', name: '', length: '8 hours', answer: 'Paris.' };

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

test('a question about past chats is answered from only the messages found, and counts once', () => withAI({}, async ({ asked, phone, reply }) => {
  const ana = phone();
  reply({ content: [{ type: 'text', text: 'Alex asked for dessert.' }] });
  assert.equal(await ana.server.recall('what did Alex say?', [{ chat: 'Alex', isMe: false, day: 'Tue Dec 22 2026', text: 'Bring dessert' }], 'en'), 'Alex asked for dessert.');
  assert.match(asked[0].body.messages[0].content, /Bring dessert/);
  assert.equal(ana.use.used, 1);
  await assert.rejects(ana.server.recall('what did Alex say?', [], 'en'), { code: 'request' });
}));

test('AI says what each request wants, and the app gives it its shape', () => withAI({}, async ({ asked, phone, reply }) => {
  const ana = phone();
  const said = (values) => reply({ content: [{ type: 'text', text: JSON.stringify({ ...output, ...values }) }] });
  said({ kind: 'movie_search', movie: 'King', answer: '' });
  assert.equal((await ana.ask('king movie near me')).kind, 'movies');
  said({ kind: 'ride', dropoff: 'the airport', answer: '' });
  assert.deepEqual((await ana.ask('get an Uber to the airport')), { kind: 'ride', trip: { pickup: '', dropoff: 'the airport' } });
  said({ kind: 'place', what: 'dentist', near: '', answer: '' });
  assert.deepEqual((await ana.ask('find a dentist near me')), { kind: 'places', ask: { what: 'dentist', near: '' } });
  assert.equal(asked.length, 3);
}));

test('a question about a movie, food or a ride goes to AI, so a review is never answered with showtimes', () => withAI({}, async ({ asked, phone }) => {
  const ana = phone();
  for (const question of ['review of Kalki movie', 'how is the movie Dhurandhar', 'best pizza recipe', 'uber stock price today']) assert.deepEqual(await ana.ask(question), { kind: 'text', text: 'Paris.' });
  assert.equal(asked.length, 4);
  assert.match(asked[0].body.messages[0].content, /reviews, rating, story/);
}));

test('the server keeps the daily limit, also when asked many at once or restarted', () => withAI({}, async ({ asked, phone, restart, time }) => {
  const ana = phone();
  const results = await Promise.allSettled(Array.from({ length: freePlan.firstWeek + 5 }, () => ana.ask()));
  assert.equal(results.filter((result) => result.status === 'fulfilled').length, freePlan.firstWeek);
  assert.deepEqual([asked.length, ana.ranOut], [freePlan.firstWeek, 5]);
  await restart();
  await assert.rejects(ana.ask(), /used your AI answers/);
  await phone().ask();
  time.now += 86_400_000;
  await ana.ask();
  assert.equal(ana.use.used, 1);
}));

test('Plus starts with the stronger model, and only a test server gives it away', async () => {
  await withAI({}, async ({ phone }) => { await assert.rejects(phone().server.buy('month'), /on sale/); });
  await withAI({ allowsTestPurchases: true }, async ({ asked, phone }) => {
    const ana = phone();
    await ana.server.buy('month', 'US');
    for (let i = 0; i <= plusPlans.full.strong; i++) await ana.ask();
    const models = asked.map(({ body }) => body.model);
    assert.deepEqual([models[0], models[plusPlans.full.strong - 1], models[plusPlans.full.strong]], ['claude-opus-5-6', 'claude-opus-5-6', 'claude-haiku-5-5']);
    assert.equal(asked[0].body.fallbacks, 'default');
    assert.match(asked[0].headers['anthropic-beta'], /server-side-fallback-2026-07-01/);
    assert.deepEqual([ana.use.answers, ana.use.strong, ana.use.used], [plusPlans.full.strong + 1, plusPlans.full.strong, 0]);
    const ben = phone();
    await ben.server.buy('month', 'IN');
    await ben.ask();
    assert.equal(asked.at(-1).body.model, 'claude-haiku-5-5', 'where Plus is cheaper, the stronger model is left out');
  });
});

test('nobody can spend more than the day\'s dollars', () => withAI({ dailyDollars: 0.0045 }, async ({ asked, phone, time }) => {
  const [ana, ben] = [phone(), phone()];
  // Each answer costs $0.00015, and one must fit at its highest price, $0.0035.
  let given = 0;
  // Writing needs no web search, so each answer's highest price stays small.
  for (const person of [ana, ben]) for (let i = 0; i < freePlan.firstWeek; i++) await person.ask('write a thank-you note').then(() => given++, (error) => assert.match(error.message, /reached today’s limit/));
  assert.deepEqual([given, asked.length], [7, 7]);
  time.now += 86_400_000;
  await ben.ask('write a thank-you note');
}));
test('a tester has no answer limits and their own day\'s dollars, so testing never stops AI for everyone', () => withAI({ dailyDollars: 0.0045, testerPhones: ['+15550002222'], teamDollars: 10, testData: true }, async ({ phone }) => {
  const [sam, ana] = [phone(), phone()];
  const { testCode } = await sam.server.sendPhoneCode('+15550002222');
  await sam.server.checkPhoneCode('+15550002222', testCode);
  for (let i = 0; i < freePlan.firstWeek + 5; i++) await sam.ask('write a thank-you note');
  assert.equal(sam.ranOut, 0);
  assert.equal(sam.use.isUnlimited, true);
  // The tester's answers came from their own dollars: everyone else still has the whole day's.
  for (let i = 0; i < 3; i++) await ana.ask('write a thank-you note');
}));

test('testing with no limits keeps answering past the free answers, within the day\'s dollars', () => withAI({ noLimits: true, dailyDollars: 10 }, async ({ asked, phone }) => {
  const ana = phone();
  for (let i = 0; i < freePlan.firstWeek + 5; i++) await ana.ask();
  assert.equal(asked.length, freePlan.firstWeek + 5);
}));
test('each phone keeps its own booking records on the server, without pictures', () => withAI({}, async ({ phone }) => {
  const [ana, ben] = [phone(), phone()];
  await ana.server.keepBookings([{ code: 'HB4K7P', title: 'Dinner', picture: { uri: 'x' } }, { code: 'bad code!' }, 'nope']);
  assert.deepEqual(await ana.server.loadBookings(), [{ code: 'HB4K7P', title: 'Dinner' }]);
  assert.deepEqual(await ben.server.loadBookings(), []);
}));
test('questions may search the web, twice at most; writing and code may not', () => withAI({}, async ({ asked, phone }) => {
  const ana = phone();
  await ana.ask('weather in Plano today?');
  await ana.ask('chcikfille memu list');
  await ana.ask('write a python function to sort a list');
  assert.deepEqual(asked[0].body.tools?.map((tool) => [tool.name, tool.max_uses]), [['web_search', 2]]);
  assert.deepEqual(asked[1].body.tools?.map((tool) => tool.name), ['web_search'], 'a menu, even misspelled, is looked up');
  assert.equal(asked[2].body.tools, undefined);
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
    assert.deepEqual([searches[1].body.textQuery, searches[1].body.locationBias, ana.use.used], ['dentist near Irving', undefined, 0], 'it uses place searches, not answers');
    for (let i = 2; i < freePlan.places; i++) await ana.server.places({ what: 'dentist', near: 'Irving' }, undefined, 'en');
    await assert.rejects(ana.server.places({ what: 'dentist', near: 'Irving' }, undefined, 'en'), { code: 'places-limit' });
    assert.deepEqual([searches.length, ana.ranOut], [freePlan.places, 0]);
    await ana.ask();
    const ben = phone();
    await assert.rejects(ben.server.places({ what: 'dentist', near: '' }, undefined, 'en'), { code: 'request' });
  });
});

test('events come from Ticketmaster, for free, with a link to buy', () => {
  const searches = [];
  const show = (more = {}) => ({
    id: 'e1', name: 'Big Show', url: 'https://www.ticketmaster.com/event/e1', dates: { start: { localDate: '2026-12-25', localTime: '19:30:00' }, status: { code: 'onsale' } },
    priceRanges: [{ min: 45, max: 90, currency: 'USD' }], _embedded: { venues: [{ name: 'Hall', city: { name: 'Dallas' }, state: { stateCode: 'TX' }, country: { name: 'United States Of America' } }] }, ...more,
  });
  let found = [show(), show({ id: 'e2', dates: { start: { localDate: '2026-12-25' }, status: { code: 'cancelled' } } }), show({ id: 'e3', dates: { start: { dateTBD: true } } })];
  let status = 200;
  const logged = [];
  const fetch = async (url) => { searches.push(Object.fromEntries(new URL(url).searchParams)); return Response.json(found ? { _embedded: { events: found } } : { page: { totalElements: 0 } }, { status }); };
  return withAI({ eventsKey: 'ticket-secret', fetch, log: (line) => logged.push(line) }, async ({ phone, time }) => {
    const ana = phone();
    const here = { latitude: 32.81, longitude: -96.95 };
    assert.deepEqual(await ana.server.events({ what: 'jazz concerts', near: 'Dallas, Texas' }), [
      { id: 'e1', name: 'Big Show', day: '2026-12-25', time: '19:30', venue: 'Hall', city: 'Dallas, TX', price: '45 USD', url: 'https://www.ticketmaster.com/event/e1' }]);
    const { startDateTime, ...sent } = searches[0];
    assert.match(startDateTime, /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\dZ$/);
    assert.deepEqual(sent, { apikey: 'ticket-secret', size: '20', sort: 'date,asc', classificationName: 'jazz', city: 'Dallas', stateCode: 'TX' });
    assert.equal(ana.use.used, 0, 'it is not one of the person\'s answers');
    found = undefined;
    assert.deepEqual(await ana.server.events({ what: 'concerts', near: '' }, here), []);
    assert.deepEqual([searches[1].geoPoint, searches[1].classificationName, searches.length], ['9vg49', 'music', 2]);
    await ana.server.events({ what: 'Coldplay concert', near: '' }, here);
    assert.deepEqual([searches[2].keyword, searches[2].geoPoint, searches[3].keyword, searches[3].geoPoint], ['Coldplay', '9vg49', 'Coldplay', undefined], 'an artist who isn\'t nearby is looked for everywhere');
    status = 401;
    await assert.rejects(ana.server.events({ what: 'concerts', near: 'Dallas' }), /Couldn't search for events/);
    assert.deepEqual(logged, ['Events: 401']);
    status = 200;
    for (let i = 4; i < 40; i++) await ana.server.events({ what: 'concerts', near: 'Dallas' });
    await assert.rejects(ana.server.events({ what: 'concerts', near: 'Dallas' }), /enough event searches/);
    time.now += 86_400_000;
    await ana.server.events({ what: 'concerts', near: 'Dallas' });
  });
});

test('cities and kinds of event are read the way Ticketmaster needs', () => {
  assert.deepEqual(['Austin TX', 'Irving Texas', 'New York', 'Paris', 'Texas', 'Charleston West Virginia'].map(cityIn), [{ city: 'Austin', stateCode: 'TX' }, { city: 'Irving', stateCode: 'TX' }, { city: 'New York' }, { city: 'Paris' }, { stateCode: 'TX' }, { city: 'Charleston', stateCode: 'WV' }]);
  assert.deepEqual(['events', 'basketball games', 'comedy shows', 'Dallas Mavericks', 'food festival', 'sports events'].map(searchFor), [{}, { classificationName: 'basketball' }, { classificationName: 'comedy' }, { keyword: 'Dallas Mavericks' }, { keyword: 'food festival' }, { classificationName: 'sports' }]);
  assert.equal(geohash(57.64911, 10.40744, 9), 'u4pruydqq');
});

test('an event in another language is read by Claude, with its city and dates', () => withAI({}, async ({ asked, phone, reply }) => {
  reply({ content: [{ type: 'text', text: JSON.stringify({ ...output, kind: 'event', what: 'concerts', near: 'Madrid', from: '2026-12-26' }) }] });
  assert.deepEqual(await phone().server.assistant.ask('busca conciertos en Madrid el sábado', [], 'es'), { kind: 'events', ask: { what: 'concerts', near: 'Madrid', from: '2026-12-26', to: '2026-12-26' } });
  assert.match(asked[0].body.messages[0].content, /Today is \d{4}-\d\d-\d\d/);
}));

test('another language is translated once for everyone, and a broken part is tried again', async () => {
  let isBroken = true;
  const [prompts, logged] = [[], []];
  // A stand-in for the Claude client itself, because each part needs its own reply.
  const claude = { beta: { messages: { create: async ({ model, messages: [{ content }] }) => {
    prompts.push({ model, content });
    const texts = JSON.parse(content.slice(content.lastIndexOf('\n') + 1));
    const translations = texts.map((text) => (text === 'You asked: {text}' ? 'sans blanc' : `fr ${text}`)).slice(isBroken && prompts.length === 2 ? 1 : 0);
    return { stop_reason: 'end_turn', usage: { input_tokens: 1000, output_tokens: 1000 }, content: [{ type: 'text', text: JSON.stringify({ translations }) }] };
  } } } };
  await withAI({ claude, log: (line) => logged.push(line) }, async ({ phone, restart }) => {
    const [ana, ben] = [phone(), phone()];
    await assert.rejects(ana.server.words('fr-FR'), /finish the translation/);
    assert.equal(logged.length, 1);
    const before = prompts.length;
    isBroken = false;
    const [french] = await Promise.all([ana.server.words('fr-FR'), ben.server.words('fr-FR')]);
    assert.equal(Object.keys(french).length, Object.keys(words).length - 1);
    assert.deepEqual([french['Total {total}'], french['You asked: {text}']], ['fr Total {total}', undefined]);
    assert.ok(prompts.every(({ model, content }) => model === 'claude-haiku-5-5' && content.includes('into French')));
    const total = prompts.length;
    assert.ok(total <= Math.ceil(Object.keys(words).length / 40) + 2, 'finished parts were kept');
    await restart();
    await ben.server.words('fr-FR');
    assert.equal(prompts.length, total);
    assert.equal(ana.use.used, 0);
    await assert.rejects(ana.server.words('../../etc'), { code: 'request' });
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

test('when new news can\'t be written, news from days ago stays on the card', () => withAI({}, async ({ phone, reply, time }) => {
  const ana = phone();
  reply(newsReply([story('https://a.example/1')], [article('a.example', 1)]));
  const good = await ana.server.news('Health', 'en');
  time.now += 3 * 86_400_000;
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

test('news filters, a story summed up from its own page, a blocked page, and a card summed up, in the reader\'s language', async () => {
  const pages = { 'https://a.example/1': `<html><nav>Menu</nav><article><h1>Clinics</h1>${'<p>Clinics in the city will open on Sundays from next month, the health office said. </p>'.repeat(12)}</article></html>` };
  const opened = [];
  const fetcher = async (url) => { opened.push(String(url)); return pages[url] ? new Response(pages[url]) : new Response('no', { status: 403 }); };
  await withAI({ fetch: fetcher }, async ({ asked, phone, reply }) => {
    const ana = phone();
    reply({ ...newsReply([story('https://a.example/1'), story('https://b.example/1', 'Paywalled story')], [article('a.example', 1), article('b.example', 1)]),
      content: [...newsReply([], []).content.slice(0, 2), { type: 'web_search_tool_result', tool_use_id: 's', content: [article('a.example', 1), article('b.example', 1)] },
        { type: 'tool_use', id: 't', name: 'show_news', input: { stories: [story('https://a.example/1'), story('https://b.example/1', 'Paywalled story')], related: ['Fitness', 'fitness', 'Nutrition'] } }] });
    const card = await ana.server.news('Health', 'hi', 'IN', 'Fitness');
    assert.deepEqual(card.related, ['Fitness', 'Nutrition'], 'repeats dropped');
    assert.match(asked[0].body.messages[0].content, /<focus>Fitness<\/focus>/);
    await ana.server.news('Health', 'hi', 'IN', 'Fitness');
    assert.equal(asked.length, 1, 'a filter is kept like a card');

    reply({ stop_reason: 'tool_use', content: [{ type: 'tool_use', id: 'u', name: 'show_summary', input: { points: ['क्लिनिक रविवार को खुलेंगे।', 'अगले महीने से।'] } }] });
    const summed = await ana.server.newsSummary('https://a.example/1', 'hi', 'Health');
    assert.deepEqual(summed.points, ['क्लिनिक रविवार को खुलेंगे।', 'अगले महीने से।']);
    const prompt = asked[1].body.messages[0].content;
    assert.match(prompt, /Hindi|हिन्दी|हिंदी/);
    assert.match(prompt, /open on Sundays/);
    assert.doesNotMatch(prompt, /Menu/, 'only the article, not the page around it');
    await ana.server.newsSummary('https://a.example/1', 'hi', 'Health');
    assert.equal(asked.length, 2, 'the same summary is kept');
    const blocked = await ana.server.newsSummary('https://b.example/1', 'hi', 'Health');
    assert.deepEqual([blocked.points, blocked.isUnreadable], [[], true], 'a page apps can’t read says so');
    assert.equal(asked.length, 2, 'and costs nothing');
    await assert.rejects(ana.server.newsSummary('https://not-shown.example/x', 'hi', 'Health'), { code: 'summary' });
    assert.equal(opened.includes('https://not-shown.example/x'), false, 'only articles Huddle showed are opened');

    reply({ stop_reason: 'tool_use', content: [{ type: 'tool_use', id: 'd', name: 'show_digest', input: { lines: [{ text: 'क्लिनिक खुलेंगे।', story: 1 }, { text: 'Made up', story: 9 }] } }] });
    const digest = await ana.server.newsDigest('Health', 'hi', 'IN', 'Fitness');
    assert.deepEqual(digest.lines, [{ text: 'क्लिनिक खुलेंगे।', source: 'a.example', url: 'https://a.example/1' }], 'each line links to a story on the card');
    assert.equal(ana.use.used, 0, 'not one of the person’s answers');
  });
});

test('strangers and nonsense are turned away', () => withAI({}, async ({ url, phone }) => {
  const post = (path, body, pass) => fetch(`${url()}/ai/${path}`, { method: 'POST', body, headers: pass ? { authorization: `Bearer ${pass}` } : {} }).then((response) => response.status);
  assert.equal(await post('ask', '{"question":"hi"}'), 401);
  assert.equal(await post('ask', '{"question":"hi"}', 'made-up'), 401);
  const ana = phone();
  await ana.server.refresh();
  assert.equal(await post('ask', '{', ana.pass), 400);
  assert.equal(await post('ask', '{"question":"hi","history":5}', ana.pass), 400);
  assert.equal(await post('ask', 'x'.repeat(600_000), ana.pass), 413);
  const joined = [];
  for (let i = 0; i < 21; i++) joined.push(await post('accounts', '{}'));
  assert.equal(joined[20], 429, 'one address can only add so many phones a day');
}));

test('Claude suggests changes to a shared doc, which count as one answer and are checked on the phone', () => withAI({}, async ({ asked, phone, reply }) => {
  const ana = phone();
  const doc = { kind: 'sheet', title: 'Budget', rows: [['Item', 'Amount'], ['Rent', '1200']] };
  reply({ content: [{ type: 'text', text: JSON.stringify({ summary: 'Adds a row for snacks', changes: [
    { op: 'insert', row: 2, col: 0, text: '', cells: ['Snacks', '25'] },
    { op: 'delete', row: 9, col: 0, text: '', cells: [] },
  ] }) }] });
  const edit = await ana.server.editDoc(doc, 'add snacks for 25', 'en');
  assert.equal(edit.summary, 'Adds a row for snacks');
  assert.deepEqual(edit.changes, [{ op: 'insert', row: 2, cells: ['Snacks', '25'] }], 'a row that isn’t there is dropped');
  const [{ body }] = asked;
  assert.equal(body.output_config.format.type, 'json_schema');
  assert.match(body.messages[0].content, /A2=Rent \| B2=1200[\s\S]*add snacks for 25/);
  assert.equal(ana.use.used, 1);

  const huge = { kind: 'doc', title: 'Long', rows: Array.from({ length: 300 }, () => ['x'.repeat(200)]) };
  await assert.rejects(ana.server.editDoc(huge, 'shorten it', 'en'), /too long for AI/);
  await assert.rejects(ana.server.editDoc({ kind: 'slides', rows: [] }, 'hi', 'en'));
  assert.equal(asked.length, 1);
}));

test('a typed product is spelled right, its stores come cheapest first, and only real links stay', () => withAI({}, async ({ asked, phone, reply }) => {
  const ana = phone();
  const found = { kind: 'product', title: 'Kylie Cosmetics Matte Liquid Foundation', brand: 'Kylie Cosmetics', category: 'Beauty', about: 'A matte foundation.',
    offers: [
      { store: 'Sephora', price: '$32.00', wasPrice: '', link: 'https://www.sephora.com/product/kylie-matte' },
      { store: 'Ulta', price: '$24.00', wasPrice: '$32.00', link: 'https://www.ulta.com/p/kylie-matte' },
      { store: 'Fake', price: '$1.00', wasPrice: '', link: 'javascript:alert(1)' },
      { store: 'Ulta', price: '$25.00', wasPrice: '', link: 'https://www.ulta.com/p/again' },
    ],
    similar: [{ title: 'Fenty Pro Filt’r Foundation', brand: 'Fenty Beauty', store: 'Sephora', price: '$40.00', link: 'https://www.sephora.com/fenty' }], choices: [] };
  reply({ content: [{ type: 'text', text: JSON.stringify(found) }] });
  const result = await ana.server.productSearch('kily matt foundation', { city: 'Frisco', region: 'Texas', country: 'US' });
  assert.equal(result.title, 'Kylie Cosmetics Matte Liquid Foundation');
  assert.deepEqual(result.offers.map(({ store, price }) => `${store} ${price}`), ['Ulta $24.00', 'Sephora $32.00'], 'cheapest first, one per store, no bad links');
  assert.equal(result.offers[0].wasPrice, '$32.00');
  assert.match(asked.at(-1).body.messages[0].content, /<search>kily matt foundation<\/search>[\s\S]*country US, such as Sephora, Ulta/);
  // The same search again is shared, with no second AI call.
  await ana.server.productSearch('Kily Matt Foundation', { city: 'Frisco', country: 'US' });
  assert.equal(asked.length, 1);
  reply({ content: [{ type: 'text', text: JSON.stringify({ ...found, kind: 'none' }) }] });
  const movie = await ana.server.productSearch('pushpa 2', { city: 'Frisco', country: 'US' });
  assert.equal(movie.isProduct, false, 'a movie is not a product');
  assert.equal(movie.choices, undefined);
}));

test('a brand or a kind of thing lists real products, and opening one compares its prices without using a search', () => withAI({}, async ({ asked, phone, reply }) => {
  const ana = phone();
  const choice = (title, price, link) => ({ title, brand: 'Dior', category: 'Beauty', about: 'A cologne.', store: 'Sephora', price, wasPrice: '', link });
  reply({ content: [{ type: 'text', text: JSON.stringify({ kind: 'list', title: '', brand: '', category: 'Beauty', about: '', offers: [], similar: [], choices: [
    choice('Dior Sauvage Eau de Toilette', '$114.00', 'https://www.sephora.com/sauvage'),
    choice('Dior Homme Intense', '$150.00', 'https://www.sephora.com/homme'),
    choice('Dior Sauvage Eau de Toilette', '$110.00', 'https://www.sephora.com/again'),
    choice('Fake', '$1.00', 'javascript:alert(1)'),
  ] }) }] });
  const list = await ana.server.productSearch('dior', { city: 'Frisco', country: 'US' });
  assert.equal(list.isProduct, false);
  assert.deepEqual(list.choices.map((one) => `${one.title} ${one.price}`), ['Dior Sauvage Eau de Toilette $114.00', 'Dior Homme Intense $150.00'], 'one of each, real links only');
  assert.match(asked.at(-1).body.messages[0].content, /kind "list"/);
  const before = (await ana.server.refresh()).searches ?? 0;
  reply({ content: [{ type: 'text', text: JSON.stringify({ kind: 'product', title: 'Dior Homme Intense', brand: 'Dior', category: 'Beauty', about: '', offers: [{ store: 'Ulta', price: '$140.00', wasPrice: '', link: 'https://www.ulta.com/homme' }], similar: [], choices: [] }) }] });
  const opened = await ana.server.productSearch('Dior Homme Intense', { city: 'Frisco', country: 'US' }, true);
  assert.equal(opened.offers[0].store, 'Ulta');
  assert.equal((await ana.server.refresh()).searches ?? 0, before, 'opening a listed product uses no web search');
}));

test('Footwear lists shoes and flip-flops from the person\'s own country\'s stores, with a kind picked', () => withAI({}, async ({ asked, phone, reply }) => {
  const ana = phone();
  reply({ content: [{ type: 'text', text: JSON.stringify({ items: [] }) }] });
  await ana.server.reviewItems('Footwear', { city: 'Hyderabad', country: 'IN' }, 'Flip-flops & slides').catch(() => {});
  const ask = asked.find((one) => /flip-flops/i.test(one.body.messages[0].content))?.body.messages[0].content ?? '';
  assert.match(ask, /only flip-flops & slides/);
  assert.match(ask, /Myntra, Ajio, Bata/);
  assert.match(ask, /up to 16/);
}));

test('a Reviews list is shared by everyone in the country, kept across restarts, and shown at once while it refreshes', () => withAI({}, async ({ asked, phone, reply, restart, time }) => {
  const [ana, ben] = [phone(), phone()];
  const item = { title: 'Pixel 12', brand: 'Google', releaseDate: '2026-12-01', about: 'A phone.', update: '', price: '', wasPrice: '', store: '', video: '', link: '', wikipediaTitle: '', page: 'https://store.google.com/pixel' };
  reply({ content: [{ type: 'text', text: JSON.stringify({ items: [item] }) }] });
  const [first, second] = await Promise.all([ana.server.reviewItems('Phones', { city: 'Frisco', country: 'US' }), ben.server.reviewItems('Phones', { city: 'Austin', country: 'US' })]);
  const searches = asked.length;
  assert.equal(first[0]?.title, 'Pixel 12');
  assert.deepEqual(second.map((one) => one.title), ['Pixel 12'], 'two people at once share one search');
  await restart();
  assert.equal((await phone().server.reviewItems('Phones', { country: 'US' }))[0]?.title, 'Pixel 12');
  assert.equal(asked.length, searches, 'after a restart the kept list is used, no new search');
  time.now += 25 * 3_600_000;
  assert.equal((await ana.server.reviewItems('Phones', { country: 'US' }))[0]?.title, 'Pixel 12', 'an old list shows at once while a new one is looked up');
}));

test('Footwear can be only men\'s or only women\'s', () => withAI({}, async ({ asked, phone, reply }) => {
  const ana = phone();
  reply({ content: [{ type: 'text', text: JSON.stringify({ items: [] }) }] });
  await ana.server.reviewItems('Footwear', { city: 'Frisco', country: 'US' }, 'Women').catch(() => {});
  assert.ok(asked.some((one) => /only women's shoes, sneakers, sandals and flip-flops/.test(one.body.messages[0].content)));
}));

test('a business places an ad through Huddle\'s server: AI checks it, another phone gets it, and the business sees only totals', () => withAI({ allowsTestPurchases: true }, async ({ asked, phone, reply }) => {
  const [shop, ana] = [phone(), phone()];
  reply({ content: [{ type: 'text', text: JSON.stringify({ ok: true, reason: '' }) }] });
  const area = { kind: 'cities', country: 'US', km: 10, places: [{ name: 'Frisco', lat: 33.15, lon: -96.82 }] };
  const ad = await shop.server.createAd({ name: 'Thistle Kitchen', title: 'Dinner with friends', text: '', interest: 'Food', area, views: 1000, days: 14, testPurchase: true,
    action: { kind: 'call', label: 'Call to book', value: '+1 214 555 0100' } });
  assert.equal(ad.status, 'live');
  assert.match(asked.at(-1).body.system, /You check ads/);
  const [seen] = await ana.server.adsNear({ country: 'US', likes: ['Food'], language: 'en' });
  assert.equal(seen.title, 'Dinner with friends');
  assert.equal(seen.isMine, undefined);
  await ana.server.adEvents([{ ad: seen.id, kind: 'view', city: 'Frisco' }, { ad: seen.id, kind: 'tap', city: 'Frisco' }]);
  const [mine] = await shop.server.myServerAds();
  assert.deepEqual([mine.stats.views, mine.stats.taps], ['under 10', 'under 10']);
  await assert.rejects(shop.server.createAd({ name: 'X', title: 'Y', interest: 'Food', area, views: 1000, action: { kind: 'call', label: 'Call', value: '12345678' } }), /Paying for ads/);
}));

test('a question about a business is answered only from its own page, read once and kept for 6 hours', async () => {
  const menu = `<html><body><h1>Menu</h1>${'<p>Margherita pizza $12. Vegan pizza with cashew cheese $14. Garlic bread $5.</p>'.repeat(4)}</body></html>`;
  const opened = [];
  const fetcher = async (url) => { opened.push(String(url)); return String(url).includes('menu') ? new Response(menu) : new Response('no', { status: 404 }); };
  await withAI({ fetch: fetcher }, async ({ asked, phone, reply }) => {
    const ana = phone();
    reply({ content: [{ type: 'text', text: 'Yes, a vegan pizza with cashew cheese for $14.' }] });
    assert.match(await ana.server.askPage('https://thistle.example/menu', 'Thistle', 'Any vegan pizza?', 'en'), /vegan pizza/);
    assert.match(asked[0].body.messages[0].content, /<page>.*Vegan pizza with cashew cheese \$14/);
    assert.match(asked[0].body.system, /only from this business's own page/);
    await ana.server.askPage('https://thistle.example/menu', 'Thistle', 'Garlic bread?', 'en');
    assert.equal(opened.length, 1, 'the page is kept');
    assert.equal(await ana.server.askPage('https://thistle.example/gone', 'Thistle', 'Open?', 'en'), '', 'an unreadable page asks nothing of Claude');
    assert.equal(asked.length, 2);
  });
});

test('a business publishes its page, a customer finds it, follows and writes, and the business replies', () => withAI({}, async ({ phone, reply }) => {
  const owner = phone();
  const ana = phone();
  reply({ content: [{ type: 'text', text: JSON.stringify({ ok: false, forbidden: false, reason: 'The page says salon but talks about pizza.' }) }] });
  const page = { key: 'bussy', name: 'Bussy Salon', kind: 'Salon', about: 'Pizza and haircuts', links: {}, locations: [], isCorrect: true };
  assert.equal((await owner.server.publishPage(page)).ask, 'The page says salon but talks about pizza.', 'asked first');
  const { page: live } = await owner.server.publishPage({ ...page, confirmed: true });
  assert.equal(live.status, 'live');
  const [found] = await ana.server.searchPages({ query: 'salon' });
  assert.equal(found.name, 'Bussy Salon');
  assert.equal((await ana.server.followPage(found.id, true)).isFollowing, true);
  await ana.server.writeTo(found.id, 'Ana', 'Booking request\nFri\nPeople: 1', 'booking');
  const { chats: [chat] } = await owner.server.inbox({ key: 'bussy' });
  assert.equal(chat.name, 'Ana');
  await owner.server.reply({ key: 'bussy' }, chat.id, 'Your booking is confirmed.', 'confirmed');
  assert.deepEqual((await ana.server.chatWith(found.id)).messages.map((message) => message.kind), ['booking', 'confirmed']);
}));

test('a floor plan picture is read into rows of seats by the strongest model, and nothing else is accepted', () => withAI({}, async ({ phone, reply, asked }) => {
  const owner = phone();
  reply({ content: [{ type: 'text', text: JSON.stringify({ rows: [{ label: 'A', cells: 'ss.ss' }], printedSeats: 4, unsure: [] }) }] });
  const reading = await owner.server.readSeatPlan('/9j/AAAA', 'cinema');
  assert.deepEqual([reading.rows, reading.printedSeats, reading.unsure], [[{ label: 'A', cells: 'ss.ss' }], 4, []]);
  const sent = asked.at(-1).body;
  assert.equal(sent.model, 'claude-opus-5-6');
  assert.equal(sent.messages[0].content[0].type, 'image');
  await assert.rejects(owner.server.readSeatPlan('not a picture', 'cinema'));
}));

test('a schedule is read into shows on the business’s own screens', () => withAI({}, async ({ phone, reply, asked }) => {
  const owner = phone();
  reply({ content: [{ type: 'text', text: JSON.stringify({ shows: [{ title: 'Dune 3', plan: 'Screen 2', from: '', to: '', times: ['2026-12-29T19:30', 'Fri 7pm'] }, { title: 'X', plan: 'Screen 9', from: '', to: '', times: ['2026-12-29T18:00'] }], unsure: [] }) }] });
  const reading = await owner.server.readSchedule('/9j/AAAA', 'cinema', ['Screen 1', 'Screen 2'], '2026-12-28');
  assert.deepEqual(reading.shows.map((show) => [show.title, show.plan, show.times]), [['Dune 3', 'Screen 2', ['2026-12-29T19:30']], ['X', '', ['2026-12-29T18:00']]]);
  assert.match(asked.at(-1).body.system, /Today is 2026-12-28[\s\S]*"Screen 1","Screen 2"/);
}));

test('Splits AI: names said become people in the chat or new people not on Huddle, and the math stays Huddle’s', () => withAI({}, async ({ asked, phone, reply }) => {
  const ana = phone();
  const group = await ana.server.createGroup({ name: 'Dinner club', kind: 'Other', about: '', isPublic: false, myName: 'Ana' });
  const none = { kind: 'expense', title: 'Dinner', category: 'Food', amount: 60, day: '', payers: [], people: ['me', 'Ravi', 'Asha'], everyone: false, method: 'equal', values: [], from: '', to: '', how: 'cash' };
  reply({ content: [{ type: 'text', text: JSON.stringify(none) }] });
  const found = await ana.server.askSplits({ id: group.id, text: 'today’s restaurant bill, Ravi and Asha came, divide by all', offset: 0, language: 'en' });
  assert.equal(found.kind, 'expense');
  assert.ok(found.kind === 'expense');
  assert.deepEqual(found.guests, ['Ravi', 'Asha']);
  assert.equal(found.expense.amount, 6000);
  assert.equal(Object.values(found.expense.paid)[0], 6000, 'the user paid by default');
  assert.match(asked.at(-1).body.messages[0].content, /divide by all/);
  const view = await ana.server.addSplit(group.id, found.expense);
  assert.equal(view.balance, 4000);
  assert.deepEqual(view.people.filter((one) => one.isGuest).map((one) => one.name).sort(), ['Asha', 'Ravi']);
  // Names with no way to split yet: the card asks for amounts by hand or by voice.
  reply({ content: [{ type: 'text', text: JSON.stringify({ ...none, amount: 0, method: 'unknown' }) }] });
  const names = await ana.server.askSplits({ id: group.id, text: 'restaurant bill, Ravi and Asha came', offset: 0, language: 'en' });
  assert.ok(names.kind === 'expense' && names.expense.needsAmounts && names.expense.method === 'exact');
  reply({ content: [{ type: 'text', text: JSON.stringify({ ...none, amount: 0, method: 'exact', values: [{ name: 'Ravi', value: 20 }, { name: 'Asha', value: 15 }, { name: 'me', value: 10 }] }) }] });
  const amounts = await ana.server.askSplits({ id: group.id, text: 'Ravi 20, Asha 15, me 10', draft: names.kind === 'expense' ? names.expense : undefined, offset: 0, language: 'en' });
  assert.ok(amounts.kind === 'expense' && amounts.expense.amount === 4500, 'the total is the amounts added up');
  assert.match(asked.at(-1).body.messages[0].content, /<draft>/);
  // A payment said aloud.
  reply({ content: [{ type: 'text', text: JSON.stringify({ ...none, kind: 'payment', from: 'Ravi', to: 'me', amount: 10, how: 'online' }) }] });
  const paid = await ana.server.askSplits({ id: group.id, text: 'Ravi paid me 10 today', offset: 0, language: 'en' });
  assert.ok(paid.kind === 'payment' && paid.payment.amount === 1000 && paid.payment.to === view.me);
  // A photo of a bill becomes items in cents.
  reply({ content: [{ type: 'text', text: JSON.stringify({ title: 'Cafe', items: [{ name: 'Lassi', price: 5 }, { name: 'Thali', price: 40 }], tax: 3, tip: 2, total: 50 }) }] });
  const { use: _use, ...read } = await ana.server.readReceipt('/9j/AAAA');
  assert.deepEqual(read, { title: 'Cafe', items: [{ name: 'Lassi', price: 500 }, { name: 'Thali', price: 4000 }], tax: 300, tip: 200, total: 5000 });
}));

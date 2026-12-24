import test from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import Anthropic from '@anthropic-ai/sdk';
import { AIServer } from '../src/core/aiServer.ts';
import { freePlan } from '../src/core/aiLimit.ts';
import { businessChats } from '../src/core/directory.ts';
import { makeAI } from './ai.mjs';
import { isBacked } from './desk.mjs';
import { startPretendBusinesses } from './pretend-businesses.mjs';
import { makeServer } from './server.mjs';

const listen = async (server) => { await new Promise((done) => server.listen(0, '127.0.0.1', done)); return `http://127.0.0.1:${server.address().port}`; };
const use = (name, input = {}) => ({ type: 'tool_use', id: `call-${name}`, name, input });

/** The whole path: the phone's chats, Huddle's server, the pretend businesses, and a stand-in for Claude that plays `steps`. */
async function withDesk(run, options = {}) {
  const [asked, steps, time] = [[], [], { now: Date.UTC(2026, 11, 23, 18) }]; // Wednesday noon in Austin
  const claude = createServer(async (req, res) => {
    const chunks = []; for await (const chunk of req) chunks.push(chunk);
    const body = JSON.parse(Buffer.concat(chunks));
    asked.push(body);
    let step = steps.shift() ?? 'Done.';
    if (typeof step === 'function') step = step(body.messages.at(-1).content.map?.((block) => JSON.parse(block.content))[0]);
    const content = typeof step === 'string' ? [{ type: 'text', text: step }] : [step].flat();
    res.writeHead(200, { 'content-type': 'application/json' });
    res.end(JSON.stringify({ id: 'msg', type: 'message', role: 'assistant', model: body.model, stop_reason: typeof step === 'string' ? 'end_turn' : 'tool_use', stop_sequence: null, content, usage: { input_tokens: 1000, output_tokens: 100 } }));
  });
  const now = () => time.now;
  const pretend = await startPretendBusinesses({ now, ...options });
  const folder = mkdtempSync(join(tmpdir(), 'huddle-desk-'));
  const server = makeServer({ ai: makeAI({ claude: new Anthropic({ apiKey: 'k', baseURL: await listen(claude), maxRetries: 0 }), businesses: pretend.businesses, file: join(folder, 'ai.json'), now, log: () => {} }) });
  const url = await listen(server);
  const customer = (phone) => {
    let pass = null;
    let counted;
    const api = new AIServer({ url, token: { read: async () => pass, save: async (value) => { pass = value; } }, counted: (value) => { counted = value; }, ranOut: () => {} });
    const chats = businessChats({ language: 'en', changed: () => {}, now: () => new Date(2026, 11, 23, 12), phone }, api.deskFor);
    const settled = async (chat) => { do await new Promise((done) => setTimeout(done, 5)); while (chat.isLooking); await new Promise((done) => setTimeout(done, 20)); };
    return {
      api, counted: () => counted,
      open(id) {
        const chat = chats.find((item) => item.info.id === id);
        const start = chat.messages.length;
        return {
          chat, settled: () => settled(chat),
          bodies: () => chat.messages.slice(start).filter((message) => message.from !== 'me').map((message) => message.body),
          last: () => chat.messages.at(-1).body,
          ask: async (text, ...plan) => { steps.push(...plan); chat.ask(text, 'en'); await settled(chat); },
          confirm: async (...plan) => { steps.push(...plan); const problem = await chat.confirm(chat.check.code, 'en'); await settled(chat); return problem; },
          approve: async () => { chat.approve(chat.quotes.at(-1).id, 'en'); await settled(chat); },
        };
      },
    };
  };
  try { await run({ asked, steps, time, customer }); } finally {
    pretend.stop(); rmSync(folder, { recursive: true });
    for (const item of [claude, server]) { item.closeAllConnections(); item.close(); }
  }
}

const sent = (asked) => JSON.stringify(asked);

test('the airline answers from its own system, privately, and changes only what the customer approves', () => withDesk(async ({ asked, customer }) => {
  const ana = customer('+1 5125550147');
  const { chat, ask, confirm, approve, bodies, last } = ana.open('airline');
  await ask('is my flight on time?', use('my_bookings'));
  assert.deepEqual([last().kind, asked.length], ['check', 1], 'nothing private before the check');
  assert.equal(await chat.confirm('000000', 'en'), 'That didn’t match. Try again.');
  await confirm(use('my_bookings'), ([soon]) => `Your ${soon.departs} flight is 25 minutes late. The gate is ${soon.gate}.`);
  assert.match(bodies().find((body) => body.text?.includes('25 minutes')).text, /^Your 6:15 PM flight is 25 minutes late\. The gate is B\d+\.$/);
  assert.equal(bodies().filter((body) => body.kind === 'booking').length, 2);
  assert.ok(!/5550147|Customer \d/.test(sent(asked)), 'Claude gets neither the phone number nor anyone else’s records');
  assert.ok(asked.at(-1).messages.at(-1).content[0].content.length < 1500, 'and only the few records it needs');
  assert.equal(asked[0].model, 'claude-haiku-5-5');
  assert.equal(ana.counted().used, 1, 'the customer’s own Huddle AI asked, so it counts once for them, and never for the business');

  const booking = chat.bookings.find((item) => item.flight.to === 'Denver');
  await ask('change my Denver flight', use('find_flights', { to: 'Dallas', date: '2026-12-29', booking: booking.code }), 'Pick a new one.');
  const { flights, changing } = last();
  assert.ok(changing.code === booking.code && flights.every((flight) => flight.to === 'Denver'));
  chat.pick(flights[0], changing);
  assert.equal(chat.bookings.find((item) => item.code === booking.code).flight.id, booking.flight.id, 'picking changes nothing');
  await approve();
  assert.equal(last().booking.flight.id, flights[0].id);

  await ask('how often are Dallas flights late?', use('route_record', { to: 'Dallas' }), ([first]) => `The ${first.departs} flight left on time ${first.percentOnTime} of the time.`);
  assert.match(last().text, /7:05 AM flight left on time \d+%/);
  await ask('can my cat come?', use('airline_rules', { about: 'pets cat' }), 'Yes, small cats fly in the cabin for $95 each way.');
  assert.match(last().text, /\$95/);
}));

test('nobody reaches another customer’s records, whatever they or AI ask for', () => withDesk(async ({ customer }) => {
  const ana = customer('+1 5125550147').open('airline');
  await ana.ask('my bookings', use('my_bookings'));
  await ana.confirm(use('my_bookings'), 'Here they are.');
  const code = ana.chat.bookings[0].code;
  const [bobPhone, bob] = [customer('+1 5125550199'), customer('+1 5125550199').open('airline')];
  await bob.ask('my bookings', use('my_bookings'));
  assert.equal(await bob.chat.confirm(code, 'en'), 'That didn’t match. Try again.', 'someone else’s booking number');
  await bob.confirm(use('find_flights', { to: 'Dallas', date: '', booking: code }), 'I couldn’t find that booking.');
  assert.ok(!bob.bodies().some((body) => body.kind === 'flights'));
  const desk = bobPhone.api.deskFor('airline');
  assert.equal((await desk('more', { phone: '+1 5125550147', code })).needsCheck, true, 'a phone number alone opens nothing');
  assert.equal((await desk('book', { phone: '+1 5125550147', flight: 'BF100-2026-12-25', amount: 1, quote: 'q' })).needsCheck, true);
  for (let i = 0; i < 4; i++) await assert.rejects(desk('confirm', { phone: '+1 5125550147', answer: `BF000${i}` }), { code: 'mismatch' });
  await assert.rejects(desk('confirm', { phone: '+1 5125550147', answer: 'BF0009' }), { code: 'locked' });
  await assert.rejects(desk('code', { phone: '+1 5125550147' }), { code: 'locked' });
}));

test('a store finds live products and sells one at the price shown, once', () => withDesk(async ({ asked, customer }) => {
  const ana = customer('+1 5125550147');
  const { chat, ask, confirm, approve, bodies, last } = ana.open('store');
  await ask('a blue water bottle under 30?', use('find_products', { search: 'blue water bottle', most: 30 }), ([first]) => `Yes, one is ${first.price}.`);
  const { items } = last();
  assert.deepEqual([items[0].name, items[0].price], ['Water bottle, blue', 22]);
  assert.ok(items.length <= 5);
  chat.pick(items[0]);
  await approve();
  assert.equal(last().kind, 'check', 'buying needs the check too');
  await confirm();
  assert.deepEqual([last().kind, last().order.item.name], ['order', 'Water bottle, blue']);
  await ask('where is my order?', use('my_orders'), 'One arrives by Friday.');
  assert.deepEqual(bodies().slice(-2).map((body) => body.kind), ['delivery', 'order']);
  assert.ok(!/5550147/.test(sent(asked)));
  const desk = ana.api.deskFor('store');
  const buy = (amount, quote) => desk('book', { phone: '+1 5125550147', item: items[0].id, amount, quote });
  await assert.rejects(buy(1, 'cheap'), { code: 'changed' }, 'only at the real price');
  const [first, second] = [await buy(22, 'same'), await buy(22, 'same')];
  assert.equal(first.booking.code, second.booking.code, 'a request sent twice buys once');
}));

test('a hotel and a restaurant show what is free, and allergies go to a person', () => withDesk(async ({ customer }) => {
  const ana = customer('+1 5125550147');
  const hotel = ana.open('hotel');
  await hotel.ask('rooms Friday for 4', use('find_rooms', { date: '2026-12-25', people: 4 }), 'Pick a room.');
  assert.ok(!hotel.bodies().some((body) => body.items?.some((item) => item.detail !== 'Sleeps 4')));
  const restaurant = ana.open('restaurant');
  await restaurant.ask('table for 2 on Monday', use('find_tables', { date: '2026-12-28', people: 2 }), 'Pick a time.');
  assert.ok(restaurant.last().items.every((item) => new Date(item.at).getDate() === 28 && item.price === 0));
  await restaurant.ask('nut allergy', use('offer_person'), 'A person can answer that.');
  assert.equal(restaurant.last().kind, 'contact');
}));

test('a business never pays for answers: each question counts as one of the customer’s own Huddle AI answers', () => withDesk(async ({ customer }) => {
  const ana = customer('+1 5125550147');
  const hotel = ana.open('hotel');
  await hotel.ask('rooms Friday for 2', use('find_rooms', { date: '2026-12-25', people: 2 }), 'Pick a room.');
  assert.equal(ana.counted().used, 1);
  // Asking for private records first needs the customer to confirm who they are. Nothing was answered yet, so nothing is counted.
  await hotel.ask('my bookings', use('my_orders'));
  assert.equal(ana.counted().used, 1);
  // Once their answers run out, the chat offers a person instead, and nothing reaches Claude.
  for (let i = 1; i < freePlan.firstWeek; i++) await hotel.ask('is breakfast included?', 'Yes.');
  assert.equal(ana.counted().used, freePlan.firstWeek);
  await hotel.ask('is parking free?');
  assert.equal(hotel.last().kind, 'contact');
}));

test('a drive-through order is built in the chat, approved, and picked up by number', () => withDesk(async ({ asked, time, customer }) => {
  const { chat, ask, confirm, approve, last } = customer('+1 5125550147').open('drive');
  const set = (...lines) => use('set_order', { lines: lines.map(([id, count]) => ({ id, count })) });
  await ask('two cheeseburgers and fries');
  assert.deepEqual([last().kind, asked.length], ['places', 0], 'the location comes first');
  chat.choosePlace('riverside', 'en');
  await ask('two cheeseburgers and fries', use('see_menu', { search: '' }), set(['i0', 2], ['i2', 1]), ({ total }) => `That’s ${total}. Ready about 12 minutes after you say yes.`);
  assert.deepEqual([last().kind, chat.quotes.at(-1).item.price], ['quote', 15]);
  await ask('add a coffee', set(['i0', 2], ['i2', 1], ['i5', 1]), 'Added.');
  assert.match(asked.at(-2).messages[0].content, /<order_so_far>.*Cheeseburger.*"count":2/, 'Claude knows the order so far');
  chat.changeLine(chat.quotes.at(-1).id, 'i0', -1);
  await approve();
  await confirm();
  const { order } = last();
  assert.deepEqual([order.item.price, order.item.lines.length, order.pickup.readyAt], [11, 3, time.now + 12 * 60_000]);
  assert.deepEqual([order.pickup.placeID, order.pickup.pay], ['riverside', 'card']);
  time.now += 31 * 60_000;
  chat.arrive(order.code, 'en');
  await new Promise((done) => setTimeout(done, 60));
  assert.ok(chat.orders[0].pickup.hereAt, 'no second check at the lane');
}));

test('each location has its own menu and prices, and moving keeps what the next one sells', () => withDesk(async ({ asked, steps, customer }) => {
  const ana = customer('+1 5125550147');
  const { chat, ask, bodies, last, settled } = ana.open('drive');
  await ask('something to drink?', use('see_menu', { search: 'drink' }), 'Pick a location first.');
  assert.equal(last().kind, 'places', 'also when only AI understands it');
  chat.changePlace('en');
  await ask('a burger and a shake');
  steps.push(use('set_order', { lines: [{ id: 'i0', count: 1 }, { id: 'i3', count: 1 }] }), 'Here it is.');
  chat.choosePlace('riverside', 'en');
  await settled(); await settled();
  assert.equal(chat.quotes.at(-1).item.price, 11, 'the first message is answered once they pick');
  assert.match(asked.at(-1).messages[0].content, /<location>Riverside/);
  const count = asked.length;
  chat.choosePlace('airport', 'en');
  await settled();
  assert.equal(asked.length, count, 'a menu needs no AI');
  assert.deepEqual(chat.basket.map(({ name, price }) => [name, price]), [['Cheeseburger', 7]]);
  assert.equal(bodies().filter((body) => body.kind === 'items').at(-1).items.length, 5);
  assert.deepEqual((await ana.api.deskFor('drive')('look', { place: 'nowhere' })).cards, []);
}));

test('made-up numbers are never shown, and a system that is down leads to a person', async () => {
  await withDesk(async ({ customer }) => {
    const { ask, last, bodies } = customer('+1 5125550147').open('airline');
    await ask('flights to Dallas', use('find_flights', { to: 'Dallas', date: '2026-12-25', booking: '' }), 'It costs $12.');
    assert.ok(last().kind === 'flights' && !bodies().some((body) => body.text?.includes('$12')));
    await ask('is it raining?', 'It is 71 degrees.');
    assert.deepEqual(last().kind, 'contact');
  });
  await withDesk(async ({ asked, customer }) => {
    const { ask, last, bodies } = customer('+1 5125550147').open('airline');
    await ask('flights to Dallas');
    assert.ok(last().kind === 'contact' && /can’t reach Bluefern Air/.test(bodies().at(-2).text));
    assert.equal(asked.length, 0);
  }, { fetch: async () => { throw new Error('down'); } });
});

test('an answer is backed only by what was looked up', () => {
  const sources = JSON.stringify([{ departs: '6:15 PM', price: '$1200', gate: 'B12', code: 'BF7Q2K', number: 'BF 104', status: '25 minutes late', rate: '80%' }]);
  for (const good of ['At 6:15, gate B12, for $1,200.', 'BF 104 is 25 minutes late.', 'BF7Q2K has 2 bags.', '80% on time']) assert.ok(isBacked(good, sources), good);
  for (const bad of ['At 6:45 PM.', 'Gate B1.', '$120', 'BF 106', 'BF7Q2X', '35 minutes', '81%', '$6']) assert.ok(!isBacked(bad, sources), bad);
});

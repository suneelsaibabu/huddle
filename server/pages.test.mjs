import { test } from 'node:test';
import assert from 'node:assert/strict';
import { makePages, pageOf } from './pages.mjs';

const salon = (over = {}) => ({
  isCorrect: true, name: 'Bussy Salon', kind: 'Salon', about: 'Haircuts and color in Frisco.', links: { booking: 'https://bussy.example/book', website: 'https://bussy.example', bad: 'x' },
  locations: [{ id: 'a', name: 'Main Street', address: '1 Main St, Frisco', hours: '9am-7pm', at: { lat: 33.15, lon: -96.82 } }], plan: 'brand', ...over,
});
const made = (over = {}) => makePages({ check: async () => ({ ok: true }), fetchPage: async () => '<h1>Bussy Salon</h1>', ...over });

test('only what a business shows is kept: no plan, and only https links of known kinds', () => {
  const page = pageOf(salon());
  assert.equal(page.plan, undefined);
  assert.deepEqual(Object.keys(page.links), ['booking', 'website']);
  assert.equal(pageOf({ name: '', kind: 'Salon' }), undefined);
  assert.equal(pageOf({ name: 'A', kind: 'Spaceship' }), undefined);
  assert.equal(pageOf(salon({ links: { menu: 'javascript:alert(1)' } })).links.menu, undefined);
});

test('a page shows in search once AI finds nothing wrong, checked by its website, nearest first', async () => {
  const pages = made();
  const { page } = await pages.publish('owner', salon());
  assert.equal(page.status, 'live');
  assert.equal(page.checked, 'website', 'its website names it');
  assert.equal(pages.search('ana', { query: 'salon' }).pages[0].name, 'Bussy Salon');
  assert.equal(pages.search('ana', { query: 'bussy' }).pages.length, 1);
  assert.equal(pages.search('ana', { query: 'pizza' }).pages.length, 0);
  const near = pages.search('ana', { lat: 33.1, lon: -96.8 }).pages;
  assert.equal(near.length, 1, 'near you with no words');
  assert.ok(near[0].km < 10);
  assert.equal(pages.search('ana', { lat: 40.7, lon: -74 }).pages.length, 0, 'far away, nothing near');
  assert.equal(near[0].owner, undefined, 'never who owns it');
});

test('what looks odd is asked about first; what isn’t allowed never shows; no website is fine', async () => {
  const odd = made({ check: async () => ({ ok: false, forbidden: false, reason: 'The name says salon but the page is about pizza.' }) });
  assert.deepEqual(await odd.publish('owner', salon({ about: 'Pizza' })), { ask: 'The name says salon but the page is about pizza.' });
  assert.equal(odd.search('ana', { query: 'salon' }).pages.length, 0, 'not published until the business says it’s right');
  const { page: kept } = await odd.publish('owner', salon({ about: 'Pizza', confirmed: true }));
  assert.equal(kept.status, 'live');
  assert.equal(odd.search('ana', { query: 'salon' }).pages.length, 1);
  const pages = made({ check: async () => ({ ok: false, forbidden: true, reason: 'Health claims aren’t allowed.' }) });
  const { page } = await pages.publish('owner', salon({ about: 'Cures hair loss, guaranteed', confirmed: true }));
  assert.equal(page.status, 'rejected');
  assert.equal(page.reason, 'Health claims aren’t allowed.');
  assert.equal(pages.search('ana', { query: 'salon' }).pages.length, 0);
  assert.deepEqual(await made().publish('owner', salon({ isCorrect: false })), { problem: 'request' }, 'the business confirms its details');
  assert.deepEqual(await made({ check: async () => ({ ok: false, unavailable: true }) }).publish('owner', salon()), { problem: 'checking' });
  const small = made({ fetchPage: async () => '' });
  const { page: noSite } = await small.publish('owner', salon({ links: {} }));
  assert.equal(noSite.status, 'live');
  assert.equal(noSite.checked, undefined, 'shows as new on Huddle');
  const ok = made();
  await ok.publish('owner', salon());
  ok.setClosed('owner', { isClosed: true });
  assert.equal(ok.search('ana', { query: 'salon' }).pages.length, 0);
  ok.setClosed('owner', { isClosed: false });
  assert.equal(ok.search('ana', { query: 'salon' }).pages.length, 1);
  ok.remove('owner');
  assert.equal(ok.search('ana', { query: 'salon' }).pages.length, 0, 'ending the plan takes it down');
});

test('following counts each person once; the business sees only how many', async () => {
  const pages = made();
  const { page } = await pages.publish('owner', salon());
  pages.follow('ana', { id: page.id });
  pages.follow('ana', { id: page.id });
  pages.follow('ben', { id: page.id });
  assert.equal(pages.get('ana', { id: page.id }).page.isFollowing, true);
  assert.equal(pages.mine('owner').page.followers, 'under 10');
  pages.follow('ben', { id: page.id, on: false });
  assert.equal(pages.get('ben', { id: page.id }).page.isFollowing, false);
});

test('a customer’s message reaches the business, and its reply reaches only that customer', async () => {
  const pages = made();
  const { page } = await pages.publish('owner', salon());
  pages.send('ana', { id: page.id, name: 'Ana', text: 'Booking request: haircut Friday 5 pm', kind: 'booking' });
  pages.send('ben', { id: page.id, name: 'Ben', text: 'Are you open Sunday?' });
  const { chats } = pages.inbox('owner');
  assert.equal(chats.length, 2);
  const anas = chats.find((chat) => chat.name === 'Ana');
  assert.equal(anas.unread, 1);
  pages.reply('owner', { chat: anas.id, text: 'Confirmed for Friday at 5.' });
  assert.deepEqual(pages.chat('ana', { id: page.id }).messages.map((one) => one.from), ['customer', 'business']);
  assert.deepEqual(pages.chat('ben', { id: page.id }).messages.map((one) => one.text), ['Are you open Sunday?'], 'Ben never sees Ana’s chat');
  assert.deepEqual(pages.reply('ben', { chat: anas.id, text: 'hi' }), { problem: 'request' }, 'only the business replies');
  assert.equal(pages.inbox('owner').chats.find((chat) => chat.name === 'Ana').unread, 0);
});

test('a customer’s chats with businesses list for them alone, with what the business wrote since they looked', async () => {
  let time = 1_000;
  const pages = makePages({ file: undefined, now: () => time, check: async () => ({ ok: true }), fetchPage: async () => '' });
  const { page } = await pages.publish('owner', { isCorrect: true, key: 'bussy', name: 'Bussy Salon', kind: 'Salon', about: 'Haircuts', links: {}, locations: [] });
  pages.send('ana', { id: page.id, name: 'Ana', text: 'Open Sunday?' });
  assert.deepEqual(pages.myChats('bo').chats, [], 'only Ana sees her chat');
  const [chat] = pages.inbox('owner', { key: 'bussy' }).chats;
  time += 1000;
  pages.reply('owner', { key: 'bussy', chat: chat.id, text: 'Yes, 10 to 4.' });
  const [mine] = pages.myChats('ana').chats;
  assert.deepEqual([mine.name, mine.last, mine.lastFrom, mine.unread], ['Bussy Salon', 'Yes, 10 to 4.', 'business', 1]);
  time += 1000;
  pages.chat('ana', { id: page.id });
  assert.equal(pages.myChats('ana').chats[0].unread, 0, 'read once opened');
});

test('a team: staff join with a code the owner allows, chats go to whoever is free, wait in line, and move on', async () => {
  let time = 1_000_000;
  const pages = makePages({ now: () => time, check: async () => ({ ok: true }), fetchPage: async () => '' });
  const { page } = await pages.publish('owner', { isCorrect: true, key: 'bussy', name: 'Bussy Salon', kind: 'Salon', about: 'Haircuts', links: {}, locations: [] });
  const owner = { key: 'bussy' };
  // Wrong codes run out; a right one waits for the owner.
  assert.deepEqual(pages.join('priya', { code: '000000', name: 'Priya' }), { problem: 'code' });
  const { code, days } = pages.invite('owner', { ...owner, days: 180 });
  assert.equal(days, 180);
  assert.equal(pages.join('priya', { code, name: 'Priya' }).isWaiting, true);
  assert.equal(pages.join('sam', { code, name: 'Sam' }).isWaiting, true, 'many can use one code; each waits for the owner');
  assert.equal(pages.join('owner', { code, name: 'Me' }).isOwner, true, 'the owner’s own code opens their chats');
  pages.invite('owner', { ...owner, stop: code });
  assert.deepEqual(pages.join('lee', { code, name: 'Lee' }), { problem: 'code' }, 'a stopped code no longer works');
  assert.deepEqual(pages.inbox('priya', { page: page.id }).chats, [], 'no chats before the owner allows');
  const priya = pages.inbox('owner', owner).team.find((one) => one.name === 'Priya');
  pages.member('owner', { ...owner, code: pages.inbox('owner', owner).team.find((one) => one.name === 'Sam').code, remove: true });
  pages.member('owner', { ...owner, code: priya.code, allow: true });
  assert.equal(pages.work('priya').places[0].business, 'Bussy Salon');
  // The owner is busy: customers go to Priya, up to her limit, then wait in line.
  pages.status('owner', { ...owner, status: 'busy' });
  pages.status('priya', { page: page.id, most: 1 });
  pages.send('ana', { id: page.id, name: 'Ana', text: 'Hi' });
  assert.equal(pages.chat('ana', { id: page.id }).agent, 'Priya');
  pages.send('bo', { id: page.id, name: 'Bo', text: 'Hello' });
  assert.equal(pages.chat('bo', { id: page.id }).line, 1, 'everyone full: first in line');
  assert.equal(pages.inbox('priya', { page: page.id }).chats.length, 1, 'an agent sees only their chats');
  assert.equal(pages.inbox('owner', owner).chats.length, 2, 'the owner sees every chat');
  // Priya answers; her name shows to the customer. Closing her chat frees her for Bo.
  const [anaChat] = pages.inbox('priya', { page: page.id }).chats;
  pages.reply('priya', { page: page.id, chat: anaChat.id, text: 'Hi Ana!' });
  assert.equal(pages.chat('ana', { id: page.id }).messages.at(-1).by, 'Priya');
  assert.deepEqual(pages.inbox('owner', owner).team.find((one) => one.name === 'Priya').today, { chats: 1, replies: 1, waitMs: 0 }, 'the owner sees who answered how many');
  pages.close('priya', { page: page.id, chat: anaChat.id });
  assert.equal(pages.chat('bo', { id: page.id }).agent, 'Priya');
  // Going away hands her chats to someone free.
  pages.status('owner', { ...owner, status: 'available' });
  pages.status('priya', { page: page.id, status: 'away' });
  assert.equal(pages.chat('bo', { id: page.id }).agent, 'Owner');
  // Removed staff lose access at once.
  pages.member('owner', { ...owner, code: priya.code, remove: true });
  assert.deepEqual(pages.inbox('priya', { page: page.id }).chats, []);
  assert.deepEqual(pages.reply('priya', { page: page.id, chat: anaChat.id, text: 'still here?' }), { problem: 'request' });
});

test('a chat left unanswered for 10 minutes moves to someone else who is free', async () => {
  let time = 1_000_000;
  const pages = makePages({ now: () => time, check: async () => ({ ok: true }), fetchPage: async () => '' });
  const { page } = await pages.publish('owner', { isCorrect: true, key: 'k', name: 'Bussy Salon', kind: 'Salon', about: 'Haircuts', links: {}, locations: [] });
  const { code } = pages.invite('owner', { key: 'k' });
  pages.join('priya', { code, name: 'Priya' });
  const priya = pages.inbox('owner', { key: 'k' }).team.find((one) => one.name === 'Priya');
  pages.member('owner', { key: 'k', code: priya.code, allow: true });
  pages.send('ana', { id: page.id, name: 'Ana', text: 'Hi' });
  const first = pages.chat('ana', { id: page.id }).agent;
  time += 11 * 60_000;
  assert.notEqual(pages.chat('ana', { id: page.id }).agent, first);
});

test('a cinema publishes movies on its screens; customers ask for seats, which are held, then booked when confirmed', async () => {
  let time = 1_000_000;
  const pages = makePages({ now: () => time, check: async () => ({ ok: true }), fetchPage: async () => '' });
  const screen = { id: 's4', name: 'Screen 4', kind: 'cinema', prices: { regular: 1200 }, decks: [{ name: 'Seats', prefix: '', rows: [{ label: 'A', cells: 'ss.ss' }] }] };
  const bus = { ...screen, id: 'b1', kind: 'bus' };
  const later = time + 86_400_000;
  const { page } = await pages.publish('owner', {
    isCorrect: true, key: 'k', name: 'Bussy Cinema', kind: 'Cinema', about: 'Movies', links: {}, locations: [],
    seatPlans: [screen, bus], showings: [{ id: 'm1', title: 'Dune 3', plan: 's4', times: [{ id: 't1', at: later }] }, { id: 'm2', title: 'Nowhere', plan: 'nope', times: [{ id: 't2', at: later }] }],
  });
  const found = pages.get('ana', { id: page.id }).page;
  assert.deepEqual(found.seatPlans.map((plan) => plan.id), ['s4'], 'only seat maps of its own kind');
  assert.deepEqual(found.showings.map((show) => [show.title, show.plan]), [['Dune 3', 's4'], ['Nowhere', '']], 'a show on a map that isn’t there has no seats to pick');
  // Ana asks for two seats: they're held and the request reaches the business's chat.
  const asked = pages.bookSeats('ana', { id: page.id, time: 't1', seats: ['A1', 'A2'], name: 'Ana', when: 'Fri 7:30 pm' });
  assert.deepEqual(asked.held, ['A1', 'A2']);
  assert.match(asked.messages.at(-1).text, /Dune 3[\s\S]*Seats: A1, A2[\s\S]*Total: \$24\.00/);
  assert.deepEqual(pages.seats('bo', { id: page.id, time: 't1' }).taken, ['A1', 'A2'], 'others see them taken');
  assert.deepEqual(pages.bookSeats('bo', { id: page.id, time: 't1', seats: ['A2', 'A3'], name: 'Bo' }), { problem: 'seats-gone', gone: ['A2'] });
  assert.deepEqual(pages.bookSeats('bo', { id: page.id, time: 't1', seats: ['Z9'], name: 'Bo' }), { problem: 'request' }, 'only real seats');
  // The business sees who holds what, confirms, and the seats are booked for good.
  const [show] = pages.seatBookings('owner', { key: 'k' }).times;
  assert.deepEqual(show.seats.map((one) => [one.seat, one.status, one.name]), [['A1', 'held', 'Ana'], ['A2', 'held', 'Ana']]);
  pages.reply('owner', { key: 'k', chat: show.seats[0].chat, text: 'Confirmed!', kind: 'confirmed' });
  time += 60 * 60_000;
  assert.deepEqual(pages.seatBookings('owner', { key: 'k' }).times[0].seats.map((one) => one.status), ['booked', 'booked']);
  // Held seats no one confirms go back on sale after 30 minutes.
  pages.bookSeats('bo', { id: page.id, time: 't1', seats: ['A3'], name: 'Bo' });
  time += 31 * 60_000;
  assert.deepEqual(pages.seats('cy', { id: page.id, time: 't1' }).taken, ['A1', 'A2']);
});

test('a salon has no seat maps, and the business can let held seats go', async () => {
  const pages = makePages({ check: async () => ({ ok: true }), fetchPage: async () => '' });
  const screen = { id: 's4', name: 'Screen 4', kind: 'cinema', prices: { regular: 1200 }, decks: [{ name: 'Seats', prefix: '', rows: [{ label: 'A', cells: 'ss' }] }] };
  const { page: salon } = await pages.publish('owner', { isCorrect: true, key: 'k', name: 'Bussy Salon', kind: 'Salon', about: 'Hair', links: {}, locations: [], seatPlans: [screen] });
  assert.equal(salon.seatPlans, undefined);
  const { page } = await pages.publish('o2', { isCorrect: true, key: 'c', name: 'Bus Co', kind: 'Cinema', about: 'Movies', links: {}, locations: [], seatPlans: [screen], showings: [{ id: 'm', title: 'Dune', plan: 's4', times: [{ id: 't', at: Date.now() + 9e7 }] }] });
  pages.bookSeats('ana', { id: page.id, time: 't', seats: ['A1'], name: 'Ana' });
  const [chat] = pages.inbox('o2', { key: 'c' }).chats;
  assert.deepEqual(pages.thread('o2', { key: 'c', chat: chat.id }).seats, [{ time: 't', seat: 'A1', status: 'held' }]);
  pages.releaseSeats('o2', { key: 'c', chat: chat.id });
  assert.deepEqual(pages.seats('bo', { id: page.id, time: 't' }).taken, []);
});

test('a cinema with no seat map publishes its shows, and customers ask for a number of tickets', async () => {
  let time = 1_000_000;
  const pages = makePages({ now: () => time, check: async () => ({ ok: true }), fetchPage: async () => '' });
  const { page } = await pages.publish('owner', {
    isCorrect: true, key: 'k', name: 'Little Cinema', kind: 'Cinema', about: 'Movies', links: {}, locations: [],
    showings: [{ id: 'm1', title: 'Moonlight Harbor', plan: '', times: [{ id: 't1', at: time + 86_400_000 }] }, { id: 'm2', title: 'Ghost', plan: 'gone', times: [{ id: 't2', at: time + 86_400_000 }] }],
  });
  assert.deepEqual(pages.get('ana', { id: page.id }).page.showings.map((show) => [show.title, show.plan]), [['Moonlight Harbor', ''], ['Ghost', '']], 'a missing map just means no seats to pick');
  assert.deepEqual(pages.bookSeats('ana', { id: page.id, time: 't1', seats: ['A1'], name: 'Ana' }), { problem: 'request' }, 'no seats without a map');
  const asked = pages.bookSeats('ana', { id: page.id, time: 't1', tickets: 3, name: 'Ana', when: 'Tue 7:00 pm' });
  assert.equal(asked.tickets, 3);
  assert.match(asked.messages.at(-1).text, /Moonlight Harbor\nTue 7:00 pm\n3 tickets/);
  const [chat] = pages.inbox('owner', { key: 'k' }).chats;
  assert.deepEqual(pages.thread('owner', { key: 'k', chat: chat.id }).seats, [{ time: 't1', tickets: 3, status: 'held' }]);
  pages.reply('owner', { key: 'k', chat: chat.id, text: 'See you there', kind: 'confirmed' });
  assert.deepEqual(pages.seatBookings('owner', { key: 'k' }).times[0].seats.map((one) => [one.tickets, one.status, one.name]), [[3, 'booked', 'Ana']]);
  // A salon still can't add shows.
  const { page: salon } = await pages.publish('o2', { isCorrect: true, key: 's', name: 'Hair Co', kind: 'Salon', about: 'Hair', links: {}, locations: [], showings: [{ id: 'x', title: 'Cut', plan: '', times: [{ id: 'y', at: time + 9e7 }] }] });
  assert.equal(salon.showings, undefined);
});

test('a business posts to its followers: checked, at most one a day and three a week, in their Updates and chat', async () => {
  let time = Date.UTC(2026, 11, 28, 12);
  let answer = { ok: true };
  const pages = makePages({ now: () => time, check: async () => ({ ok: true }), fetchPage: async () => '', checkPost: async () => answer });
  const { page } = await pages.publish('owner', { isCorrect: true, key: 'k', name: 'Little Cinema', kind: 'Cinema', about: 'Movies', links: {}, locations: [] });
  pages.follow('ana', { id: page.id });
  answer = { ok: false, unavailable: true };
  assert.deepEqual(await pages.post('owner', { key: 'k', text: 'Free popcorn tonight' }), { problem: 'post-checking' }, 'not sent if AI couldn’t check');
  answer = { ok: true };
  await pages.post('owner', { key: 'k', text: 'Free popcorn tonight' });
  assert.deepEqual(await pages.post('owner', { key: 'k', text: 'Another' }), { problem: 'post-day' });
  await pages.post('owner', { key: 'k', text: 'Friday: new movie', at: time + 2 * 86_400_000 });
  assert.deepEqual(pages.updates('ana').updates.map((one) => one.text), ['Free popcorn tonight'], 'a scheduled post waits');
  assert.deepEqual(pages.updates('bo').updates, [], 'only followers get posts');
  await pages.post('owner', { key: 'k', text: 'Sunday matinee', at: time + 4 * 86_400_000 });
  assert.deepEqual(await pages.post('owner', { key: 'k', text: 'One more', at: time + 5 * 86_400_000 }), { problem: 'post-week' });
  time += 2 * 86_400_000 + 1;
  assert.deepEqual(pages.updates('ana').updates.map((one) => one.text), ['Friday: new movie', 'Free popcorn tonight']);
  pages.send('ana', { id: page.id, name: 'Ana', text: 'Hi' });
  assert.deepEqual(pages.chat('ana', { id: page.id }).messages.map((one) => one.kind ?? one.from), ['post', 'post', 'customer'], 'posts show in the chat too');
  const sent = pages.posts('owner', { key: 'k' }).posts;
  assert.equal(sent.find((one) => one.text === 'Sunday matinee').isScheduled, true);
  assert.equal(sent.find((one) => one.text === 'Free popcorn tonight').seen, 'under 20');
});

test('how the business is doing: views once a day each, chats, bookings and replies, for the owner only', async () => {
  let time = Date.UTC(2026, 11, 20, 15);
  const pages = made({ now: () => time });
  const { page } = await pages.publish('owner', salon());
  for (let i = 0; i < 12; i += 1) pages.get(`viewer-${i}`, { id: page.id });
  pages.get('viewer-0', { id: page.id });
  pages.get('owner', { id: page.id });
  pages.follow('ana', { id: page.id });
  pages.send('ana', { id: page.id, name: 'Ana', text: 'Haircut Friday?', kind: 'booking' });
  pages.send('ana', { id: page.id, name: 'Ana', text: 'At 5?' });
  pages.send('owner', { id: page.id, text: 'test from me' });
  time += 120_000;
  const anas = pages.inbox('owner').chats.find((chat) => chat.name === 'Ana');
  pages.reply('owner', { chat: anas.id, text: 'Confirmed.', kind: 'confirmed' });
  const stats = pages.stats('owner', { days: 7 });
  assert.equal(stats.total.views, 12, 'each person once a day, not the owner');
  assert.equal(stats.total.follows, 'under 10');
  assert.equal(stats.total.chats, 1, 'the owner’s own test chat isn’t counted');
  assert.equal(stats.total.bookings, 1);
  assert.equal(stats.total.confirmed, 1);
  assert.equal(stats.team[0].replies, 1);
  assert.equal(stats.team[0].waitMs, 120_000);
  assert.equal(JSON.stringify(stats).includes('Ana'), false, 'no customer names');
  time += 86_400_000;
  pages.get('viewer-0', { id: page.id });
  const later = pages.stats('owner', { days: 7 });
  assert.equal(later.total.views, 13, 'yesterday kept as a count');
  assert.equal(later.team[0].replies, 1, 'yesterday’s replies kept');
  assert.deepEqual(pages.stats('ana', { days: 7 }), { problem: 'request' }, 'customers can’t see it');
});

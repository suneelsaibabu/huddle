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

import assert from 'node:assert/strict';
import test from 'node:test';
import { applyEvent, emptyRoom, envelope, linksIn, searchMessages } from '../src/core/room.ts';

const at = 1_800_000_000_000;
const joined = () => applyEvent(applyEvent(emptyRoom, envelope('ana', { type: 'joined', name: 'Ana' }, at)), envelope('ben', { type: 'joined', name: 'Ben' }, at));

test('a reply keeps which message it answers, only one in this chat, and a forward is marked', () => {
  let room = applyEvent(joined(), envelope('ana', { type: 'message', text: 'Movie at 7?' }, at + 1));
  const asked = room.messages.at(-1)!.id;
  room = applyEvent(room, envelope('ben', { type: 'message', text: 'Yes!', replyTo: asked }, at + 2));
  assert.equal(room.messages.at(-1)!.replyTo, asked);
  room = applyEvent(room, envelope('ben', { type: 'message', text: 'Hm', replyTo: 'not-here' }, at + 3));
  assert.equal(room.messages.at(-1)!.replyTo, undefined);
  room = applyEvent(room, envelope('ana', { type: 'message', text: 'From the other chat', forwarded: true }, at + 4));
  assert.equal(room.messages.at(-1)!.forwarded, true);
  assert.equal(room.messages[0]!.forwarded, undefined);
});

test('chat search needs every word, newest first, and links are listed once each', () => {
  let room = joined();
  for (const [i, text] of ['Dinner at Paradise?', 'paradise biryani was great https://example.com/menu.', 'See https://example.com/menu again', 'ok'].entries())
    room = applyEvent(room, envelope(i % 2 ? 'ben' : 'ana', { type: 'message', text }, at + i + 1));
  assert.deepEqual(searchMessages(room, 'paradise').map((message) => message.sentAt), [at + 2, at + 1]);
  assert.deepEqual(searchMessages(room, 'paradise great').length, 1);
  assert.deepEqual(searchMessages(room, '  '), []);
  assert.deepEqual(linksIn(room).map((link) => link.url), ['https://example.com/menu']);
});

test('a location is sent once or live; only its sender moves or stops a live one, and only while it lasts', async () => {
  const { isLiveNow } = await import('../src/core/room.ts');
  let room = applyEvent(joined(), envelope('ana', { type: 'location', latitude: 33.15071234, longitude: -96.8236, label: 'Main St, Frisco' }, at + 1));
  assert.deepEqual(room.messages.at(-1)!.body, { kind: 'location', latitude: 33.15071, longitude: -96.8236, label: 'Main St, Frisco' });
  room = applyEvent(room, envelope('ana', { type: 'location', latitude: 33.15, longitude: -96.82, liveMinutes: 15 }, at + 2));
  const live = room.messages.at(-1)!;
  assert.equal(live.body.kind === 'location' && live.body.liveUntil, at + 2 + 15 * 60_000);
  assert.ok(isLiveNow(live.body, at + 3));
  // Ben can't move Ana's location; Ana can.
  room = applyEvent(room, envelope('ben', { type: 'locationUpdate', id: live.id, latitude: 1, longitude: 1 }, at + 3));
  room = applyEvent(room, envelope('ana', { type: 'locationUpdate', id: live.id, latitude: 33.16, longitude: -96.83 }, at + 4));
  const moved = room.messages.find((message) => message.id === live.id)!.body;
  assert.deepEqual(moved.kind === 'location' && [moved.latitude, moved.longitude, moved.updatedAt], [33.16, -96.83, at + 4]);
  room = applyEvent(room, envelope('ana', { type: 'stopLocation', id: live.id }, at + 5));
  const stopped = room.messages.find((message) => message.id === live.id)!.body;
  assert.ok(!isLiveNow(stopped, at + 6));
  // Once stopped, it doesn't move again; a made-up length or a spot off the Earth isn't taken.
  room = applyEvent(room, envelope('ana', { type: 'locationUpdate', id: live.id, latitude: 40, longitude: -70 }, at + 6));
  assert.equal(room.messages.find((message) => message.id === live.id)!.body.kind === 'location' && (room.messages.find((message) => message.id === live.id)!.body as { latitude: number }).latitude, 33.16);
  const before = room.messages.length;
  room = applyEvent(room, envelope('ana', { type: 'location', latitude: 200, longitude: 0 }, at + 7));
  assert.equal(room.messages.length, before);
  room = applyEvent(room, envelope('ana', { type: 'location', latitude: 1, longitude: 2, liveMinutes: 99999 }, at + 8));
  assert.equal((room.messages.at(-1)!.body as { liveUntil?: number }).liveUntil, undefined);
});

test('asking to send a location opens the choice for that chat', async () => {
  const { chatCommandIn } = await import('../src/core/chatCommands.ts');
  assert.deepEqual(chatCommandIn('send my live location to Alex'), { action: 'share_location', name: 'alex' });
  assert.deepEqual(chatCommandIn('share location'), { action: 'share_location', name: '' });
});

test('old Together cards saved on a phone are skipped, and the chat around them still loads', () => {
  const old = [
    { type: 'openCard', cardID: 'c1', movieID: 'midnight-harbor', day: '2026-12-26' },
    { type: 'openRide', cardID: 'c2', pickup: '', dropoff: 'Airport' },
    { type: 'openFood', cardID: 'c3', restaurantID: 'corner' },
    { type: 'openPlan', plan: { id: 'p1', title: 'Kalki', day: '2026-12-26', theaters: [] } },
  ];
  let room = joined();
  for (const [i, event] of old.entries()) room = applyEvent(room, envelope('ana', event as never, at + 1 + i));
  room = applyEvent(room, envelope('ben', { type: 'message', text: 'Still here' }, at + 10));
  assert.deepEqual(room.messages.map((message) => message.body.kind), ['text']);
  assert.ok(!('cards' in room) && !('plans' in room));
});

test('a ride request gives Uber’s own link to where they’re going, with no made-up price', async () => {
  const { huddleAssistant } = await import('../src/core/assistant.ts');
  const { uberLink } = await import('../src/core/rides.ts');
  const answer = await huddleAssistant.ask('get an uber to the airport', [], 'en');
  assert.ok(answer.kind === 'ride');
  assert.deepEqual(Object.keys(answer.trip).sort(), ['dropoff', 'pickup']);
  assert.match(uberLink(answer.trip), /^https:\/\/m\.uber\.com\/ul\/\?.*dropoff%5Bnickname%5D=the%20airport/);
});

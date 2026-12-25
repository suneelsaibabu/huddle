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

import test from 'node:test';
import assert from 'node:assert/strict';
import { applyEvent, emptyRoom } from '../src/core/room.ts';
import { isGifURL, stickers } from '../src/core/stickers.ts';

const send = (event: Parameters<typeof applyEvent>[1]['event'], id: string) => ({ id, sender: 'a', sentAt: 1, event });

test('chats take Huddle’s own stickers and GIFs from GIPHY only', () => {
  let room = applyEvent(emptyRoom, send({ type: 'joined', name: 'A' }, '0'));
  room = applyEvent(room, send({ type: 'sticker', sticker: 'popcorn' }, '1'));
  room = applyEvent(room, send({ type: 'sticker', sticker: 'made-up' }, '2'));
  room = applyEvent(room, send({ type: 'gif', url: 'https://media3.giphy.com/media/x/200w.gif', width: 200, height: 112, title: 'Clap' }, '3'));
  room = applyEvent(room, send({ type: 'gif', url: 'http://media3.giphy.com/media/x/200w.gif', width: 200, height: 112 }, '4'));
  room = applyEvent(room, send({ type: 'gif', url: 'https://evil.example/x.gif', width: 200, height: 112 }, '5'));
  assert.deepEqual(room.messages.map((message) => message.body.kind), ['sticker', 'gif']);
  assert.ok(!isGifURL('https://media.giphy.com.evil.example/x.gif'));
  assert.equal(new Set(stickers.map((sticker) => sticker.id)).size, stickers.length);
});

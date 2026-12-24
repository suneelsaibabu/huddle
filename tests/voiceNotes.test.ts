import assert from 'node:assert/strict';
import test from 'node:test';
import { applyEvent, clockOf, emptyRoom, envelope, tidyPhoto, tidyVoiceNote, voiceNoteLimits, type Room, type RoomEvent } from '../src/core/room.ts';

const joined = (): Room => [envelope('ana', { type: 'joined', name: 'Ana' }), envelope('ben', { type: 'joined', name: 'Ben' })].reduce(applyEvent, emptyRoom);
const send = (room: Room, event: RoomEvent) => applyEvent(room, envelope('ana', event));
const audio = 'AAAAGGZ0eXBNNEEg'.repeat(20);

test('a voice note reaches the chat with its length and waveform', () => {
  const room = send(joined(), { type: 'voiceNote', audio, seconds: 18.4, bars: [0.2, 1.4, -1, 0.5] });
  const body = room.messages.at(-1)!.body;
  assert.equal(body.kind, 'voice');
  assert.deepEqual(body.kind === 'voice' && [body.seconds, body.bars], [18, [0.2, 1, 0, 0.5]]);
  assert.equal(clockOf(18), '0:18');
  assert.equal(clockOf(65), '1:05');
});

test('a voice note that is too long, too big or not audio is dropped', () => {
  assert.equal(tidyVoiceNote({ audio, seconds: voiceNoteLimits.seconds + 5, bars: [] }), undefined);
  assert.equal(tidyVoiceNote({ audio: 'A'.repeat(voiceNoteLimits.base64 + 4), seconds: 5, bars: [] }), undefined);
  assert.equal(tidyVoiceNote({ audio: '<script>', seconds: 5, bars: [] }), undefined);
  assert.equal(tidyVoiceNote({ audio, seconds: 0, bars: [] }), undefined);
  const room = send(joined(), { type: 'voiceNote', audio: '', seconds: 3, bars: [] });
  assert.equal(room.messages.length, 0);
});

test('a photo reaches the chat, and one too big is dropped', () => {
  const room = send(joined(), { type: 'photo', image: audio, width: 1080, height: 720 });
  assert.equal(room.messages.at(-1)!.body.kind, 'photo');
  assert.equal(tidyPhoto({ image: 'A'.repeat(400_000), width: 10, height: 10 }), undefined);
  assert.equal(tidyPhoto({ image: audio, width: 0, height: 10 }), undefined);
});

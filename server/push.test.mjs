import test from 'node:test';
import assert from 'node:assert/strict';
import { makePush, said } from './push.mjs';

const token = 'ExponentPushToken[abcdefghijklmnop]';
const fakeExpo = () => {
  const sent = [];
  const fetcher = async (_url, request) => {
    const batch = JSON.parse(request.body);
    sent.push(...batch);
    return { ok: true, json: async () => ({ data: batch.map((one) => (one.to.includes('gone') ? { status: 'error', details: { error: 'DeviceNotRegistered' } } : { status: 'ok' })) }) };
  };
  return { sent, fetcher };
};

test('a message goes to the phones of the people it is for, in their language, and calls ring', async () => {
  const expo = fakeExpo();
  const push = makePush({ fetcher: expo.fetcher });
  assert.equal(push.register('ana', { token: 'not a token' }).problem, 'request');
  push.register('ana', { token, language: 'te' });
  await push.send(['ana', 'nobody'], { title: 'Ravi', body: 'Coming tonight?', data: { kind: 'chat', group: 'g1' }, badgeOf: () => 3 });
  assert.equal(expo.sent.length, 1);
  assert.deepEqual([expo.sent[0].to, expo.sent[0].title, expo.sent[0].body, expo.sent[0].badge, expo.sent[0].sound], [token, 'Ravi', 'Coming tonight?', 3, 'ting.wav']);
  await push.send(['ana'], { kind: 'call', title: 'Ravi', body: (language) => said('Incoming voice call', language), data: { kind: 'call' } });
  assert.equal(expo.sent[1].sound, 'ring.wav');
  assert.equal(expo.sent[1].body, 'వాయిస్ కాల్ వస్తోంది');
  assert.equal(expo.sent[1].ttl, 45);
});

test('Hide previews sends only who it is from; a gone phone is forgotten; one phone belongs to one person', async () => {
  const expo = fakeExpo();
  const push = makePush({ fetcher: expo.fetcher });
  push.register('ana', { token, hidesPreviews: true });
  await push.send(['ana'], { title: 'Ravi', body: 'A secret' });
  assert.equal(expo.sent[0].body, 'New message');
  push.register('sam', { token });
  assert.equal(push.hasPhones('ana'), false);
  const gone = 'ExponentPushToken[gonegonegonegone]';
  push.register('sam', { token: gone });
  await push.send(['sam'], { title: 'Ravi', body: 'Hi' });
  assert.equal(push.hasPhones('sam'), true);
  await push.send(['sam'], { title: 'Ravi', body: 'Hi again' });
  assert.equal(expo.sent.filter((one) => one.to === gone).length, 1);
  push.forget('sam');
  assert.equal(push.hasPhones('sam'), false);
});

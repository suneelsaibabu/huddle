import test from 'node:test';
import assert from 'node:assert/strict';
import { makeVideoUse } from './videouse.mjs';

test('video minutes: people in rooms each minute, texts at 70% and 90%, paused when used up, new count each month', async () => {
  let clock = Date.parse('2027-01-10T00:00:00Z');
  const texts = [];
  const livekit = { url: 'wss://example.livekit.cloud', key: 'APIexample', secret: 'secret' };
  const fake = async () => ({ ok: true, json: async () => ({ rooms: [{ num_participants: 30 }, { num_participants: 10 }] }) });
  const use = makeVideoUse({ livekit, freeMinutes: 100, now: () => clock, fetch: fake, alert: async (text) => { texts.push(text); }, everyMs: 0 });
  await use.count();
  assert.equal(use.report().minutes, 40);
  await use.count();
  assert.equal(texts.length, 1, '80 of 100: the 70% text');
  assert.equal(use.isPaused(), false);
  await use.count();
  assert.equal(texts.length, 3, '120: the 90% and used-up texts');
  assert.equal(use.isPaused(), true);
  clock = Date.parse('2027-02-01T00:00:00Z');
  assert.equal(use.isPaused(), false);
  assert.equal(use.report().minutes, 0);
});

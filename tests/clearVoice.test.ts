import test from 'node:test';
import assert from 'node:assert/strict';
import { clearVoice, clearVoiceSecondsADay } from '../src/core/aiLimit.ts';

const day = 86_400_000;
const start = Date.UTC(2027, 0, 1);

test('new people get clear voice fully for 15 days, then a small daily taste', () => {
  assert.equal(clearVoiceSecondsADay({ since: start }, start + 3 * day), clearVoice.trialSeconds);
  assert.equal(clearVoiceSecondsADay({ since: start }, start + 14.9 * day), clearVoice.trialSeconds);
  assert.equal(clearVoiceSecondsADay({ since: start }, start + 15 * day), clearVoice.free);
});

test('Plus keeps clear voice after the 15 days', () => {
  assert.equal(clearVoiceSecondsADay({ since: start, plus: 'month' }, start + 40 * day), clearVoice.plus);
});

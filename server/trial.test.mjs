import test from 'node:test';
import assert from 'node:assert/strict';
import { makeAI } from './ai.mjs';

test('new people get Plus free for 15 days, then go back to Free; the trial is not counted as paying', async () => {
  let clock = Date.parse('2027-01-01T12:00:00Z');
  const ai = makeAI({ claude: {}, dailyDollars: 1, trialDays: 15, log: () => {}, now: () => clock });
  const { body: { token, use } } = await ai({ method: 'POST', path: 'accounts', address: '10.0.0.9' });
  assert.equal(use.plus, 'trial');
  assert.equal(use.trialEnds, clock + 15 * 86_400_000);
  assert.equal(ai.plusReport().payingNow, 0);
  assert.equal(ai.plusReport().onTrial, 1);
  clock += 15 * 86_400_000 + 1000;
  const later = await ai({ method: 'GET', path: 'use', token });
  assert.equal(later.body.use.plus, undefined);
  assert.equal(ai.plusReport().onTrial, 0);
});

import test from 'node:test';
import assert from 'node:assert/strict';
import { makeCalls } from './calls.mjs';

const nameOf = (id) => ({ username: id, name: id.toUpperCase() });

test('calls: ring, answer, hang up, and how long it lasted', () => {
  let at = 1_000_000;
  const calls = makeCalls({ now: () => at });
  const { call } = calls.start('ana', 'ben', true);
  assert.equal(calls.ringing('ben', nameOf).calls[0].with.name, 'ANA');
  at += 5000;
  calls.answer('ben', { call: call.id }, nameOf);
  at += 65_000;
  calls.end('ana', { call: call.id }, nameOf);
  const [shown] = calls.history('ana', nameOf).calls;
  assert.deepEqual({ state: shown.state, seconds: shown.seconds, isOutgoing: shown.isOutgoing, isVideo: shown.isVideo }, { state: 'answered', seconds: 65, isOutgoing: true, isVideo: true });
  assert.equal(calls.history('ben', nameOf).calls[0].isOutgoing, false);
});

test('calls: unanswered after 45 seconds is missed; hanging up early is missed too; declining shows declined', () => {
  let at = 1_000_000;
  const calls = makeCalls({ now: () => at });
  const first = calls.start('ana', 'ben', false).call;
  at += 46_000;
  assert.equal(calls.ringing('ben', nameOf).calls.length, 0);
  assert.equal(calls.state('ben', { call: first.id }, nameOf).call.state, 'missed');
  const second = calls.start('ana', 'ben', false).call;
  calls.end('ana', { call: second.id }, nameOf);
  assert.equal(calls.history('ben', nameOf).calls[0].state, 'missed');
  const third = calls.start('ana', 'ben', false).call;
  calls.decline('ben', { call: third.id }, nameOf);
  assert.equal(calls.state('ana', { call: third.id }, nameOf).call.state, 'declined');
  assert.deepEqual(calls.state('cal', { call: third.id }, nameOf), { problem: 'gone' }, 'only the two people see a call');
});

test('calls: calling someone already on a call is busy', () => {
  const calls = makeCalls();
  const live = calls.start('ana', 'ben', false).call;
  calls.answer('ben', { call: live.id }, nameOf);
  assert.equal(calls.start('cal', 'ben', false).call.isBusy, true);
});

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

test('group calls: everyone rings, people join and leave, it ends when the last one leaves', () => {
  let at = 1_000_000;
  const calls = makeCalls({ now: () => at });
  const started = calls.startGroup('ana', 'g1', 'Family', ['ben', 'cal', 'dee'], true);
  assert.deepEqual(started.ring, ['ben', 'cal', 'dee']);
  const id = started.call.id;
  const ringing = calls.ringing('ben', nameOf).calls[0];
  assert.deepEqual({ id: ringing.id, isGroup: ringing.isGroup, name: ringing.with.name, from: ringing.from.name }, { id, isGroup: true, name: 'Family', from: 'ANA' });
  calls.answer('ben', { call: id }, nameOf);
  assert.deepEqual(calls.state('ana', { call: id }, nameOf).call.people.map((one) => one.name), ['BEN']);
  calls.decline('cal', { call: id }, nameOf);
  // Starting again from the same group joins the call that is on, and rings no one.
  at += 10_000;
  assert.deepEqual(calls.startGroup('dee', 'g1', 'Family', ['ana', 'ben', 'cal'], true), { call: { id, state: 'live', isGroup: true }, ring: [] });
  calls.end('ana', { call: id }, nameOf);
  assert.equal(calls.state('ben', { call: id }, nameOf).call.state, 'live');
  calls.end('ben', { call: id }, nameOf);
  at += 20_000;
  const last = calls.end('dee', { call: id }, nameOf);
  assert.equal(last.isOver, true);
  assert.equal(calls.history('ana', nameOf).calls[0].state, 'answered');
  assert.equal(calls.history('cal', nameOf).calls[0].state, 'declined');
  assert.equal(calls.history('dee', nameOf).calls[0].seconds, 20);
});

test('group calls: hold 8 people; someone who never answers has missed it', () => {
  let at = 1_000_000;
  const calls = makeCalls({ now: () => at });
  const people = ['b', 'c', 'd', 'e', 'f', 'g', 'h', 'i'];
  const { call } = calls.startGroup('a', 'g2', 'Team', people, false);
  for (const who of people.slice(0, 7)) calls.answer(who, { call: call.id }, nameOf);
  assert.deepEqual(calls.answer('i', { call: call.id }, nameOf), { problem: 'full' });
  at += 46_000;
  calls.end('b', { call: call.id }, nameOf);
  assert.equal(calls.ringing('i', nameOf).calls.length, 0);
  assert.equal(calls.state('i', { call: call.id }, nameOf).call.state, 'missed');
});

test('calls: a notification can decline only its own call, with its one-time key', () => {
  const calls = makeCalls({ now: () => 1_000_000 });
  const { call } = calls.start('ana', 'ben', false);
  assert.equal(calls.declineByKey({ call: call.id, key: 'x'.repeat(24) }, nameOf).problem, 'gone');
  assert.equal(calls.declineKeyOf(call.id, 'ana'), undefined);
  assert.equal(calls.declineByKey({ call: call.id, key: calls.declineKeyOf(call.id, 'ben') }, nameOf).call.state, 'declined');
  const group = calls.startGroup('ana', 'g', 'G', ['ben', 'cal'], false).call;
  calls.declineByKey({ call: group.id, key: calls.declineKeyOf(group.id, 'cal') }, nameOf);
  assert.equal(calls.state('cal', { call: group.id }, nameOf).call.state, 'declined');
  assert.equal(calls.state('ben', { call: group.id }, nameOf).call.state, 'ringing');
});

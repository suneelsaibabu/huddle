import assert from 'node:assert/strict';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { test } from 'node:test';
import { makeScheduled } from './scheduled.mjs';

const minute = 60_000;
const chats = () => {
  const sent = [];
  return { sent, get: (from, body) => (from === 'out' || body?.id !== 'c1' ? { problem: 'gone' } : { group: {} }), send: (from, body) => { sent.push({ from, ...body }); return {}; } };
};

test('a scheduled message waits, only its writer sees it, then it sends itself at its time', () => {
  let time = 1_000_000;
  const groups = chats();
  const alerts = [];
  const scheduled = makeScheduled({ now: () => time, groups, sent: (from, body) => alerts.push(from), every: 0 });
  assert.equal(scheduled.add('ann', { id: 'c1', text: 'Happy birthday!', at: time + 10 * minute }).scheduled.length, 1);
  assert.equal(scheduled.list('ann', { id: 'c1' }).scheduled[0].text, 'Happy birthday!');
  assert.equal(scheduled.list('bob', { id: 'c1' }).scheduled.length, 0, 'only the writer sees it');
  scheduled.sendDue();
  assert.equal(groups.sent.length, 0, 'not yet');
  time += 11 * minute;
  scheduled.sendDue();
  assert.deepEqual(groups.sent, [{ from: 'ann', id: 'c1', text: 'Happy birthday!' }]);
  assert.deepEqual(alerts, ['ann']);
  assert.equal(scheduled.list('ann', { id: 'c1' }).scheduled.length, 0, 'gone once sent');
});

test('times must be ahead and within a year; strangers and empty words are turned down; change and cancel work', () => {
  const time = 5_000_000;
  const scheduled = makeScheduled({ now: () => time, groups: chats(), every: 0 });
  assert.equal(scheduled.add('ann', { id: 'c1', text: 'Hi', at: time + 10_000 }).problem, 'too-soon');
  assert.equal(scheduled.add('ann', { id: 'c1', text: 'Hi', at: time + 400 * 24 * 60 * minute }).problem, 'too-far');
  assert.equal(scheduled.add('ann', { id: 'c1', text: '  ', at: time + 5 * minute }).problem, 'request');
  assert.equal(scheduled.add('out', { id: 'c1', text: 'Hi', at: time + 5 * minute }).problem, 'request', 'not in the chat');
  const [one] = scheduled.add('ann', { id: 'c1', text: 'Hi', at: time + 5 * minute }).scheduled;
  assert.equal(scheduled.change('ann', { id: 'c1', scheduled: one.id, text: 'Hello' }).scheduled[0].text, 'Hello');
  assert.equal(scheduled.change('bob', { id: 'c1', scheduled: one.id, text: 'No' }).problem, 'gone', 'only the writer can change it');
  assert.equal(scheduled.remove('ann', { id: 'c1', scheduled: one.id }).scheduled.length, 0);
});

test('waiting messages are kept on disk, and go when the account is deleted', () => {
  const file = `${mkdtempSync(`${tmpdir()}/huddle-sched-`)}/scheduled.json`;
  const time = 9_000_000;
  makeScheduled({ file, now: () => time, groups: chats(), every: 0 }).add('ann', { id: 'c1', text: 'Later', at: time + 60 * minute });
  const again = makeScheduled({ file, now: () => time, groups: chats(), every: 0 });
  assert.equal(again.list('ann', { id: 'c1' }).scheduled.length, 1, 'still there after a restart');
  again.forget('ann');
  assert.equal(makeScheduled({ file, now: () => time, groups: chats(), every: 0 }).list('ann', { id: 'c1' }).scheduled.length, 0);
});

test('a reminder alerts only its writer and sends nothing; a message can tell its writer when it has gone', () => {
  let time = 2_000_000;
  const groups = chats();
  const mine = [];
  const scheduled = makeScheduled({ now: () => time, groups, alert: (from, about) => mine.push({ from, ...about }), every: 0 });
  scheduled.add('ann', { id: 'c1', kind: 'reminder', text: 'Call Sundar', at: time + 5 * minute });
  scheduled.add('ann', { id: 'c1', text: 'Happy birthday!', at: time + 5 * minute });
  scheduled.add('ann', { id: 'c1', text: 'Quiet one', at: time + 5 * minute, tellMe: false });
  assert.equal(scheduled.list('ann', { id: 'c1' }).scheduled.find((one) => one.kind === 'reminder').tellMe, false);
  time += 6 * minute;
  scheduled.sendDue();
  assert.deepEqual(groups.sent.map((one) => one.text).sort(), ['Happy birthday!', 'Quiet one'], 'the reminder is never sent to the chat');
  assert.deepEqual(mine.map((one) => `${one.kind}:${one.text}`).sort(), ['reminder:Call Sundar', 'sent:Happy birthday!']);
});

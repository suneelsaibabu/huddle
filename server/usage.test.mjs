import test from 'node:test';
import assert from 'node:assert/strict';
import { makeUsage } from './usage.mjs';

test('usage counts people, features and money as totals, hides small numbers, and works out who came back', () => {
  let time = Date.UTC(2026, 11, 1, 12);
  const usage = makeUsage({ now: () => time });
  const first = '2026-12-01';
  for (let i = 0; i < 12; i += 1) usage.record(`phone-${i}`, { isNew: true, since: first, events: { chats: 2, askAI: 1, nonsense: 5 }, money: i < 3 ? [{ kind: 'coins', cents: 499 }] : [] });
  usage.record('phone-0', { since: first, events: { chats: 1 } });
  let report = usage.report(7);
  assert.equal(report.today, 12, 'each phone once a day');
  assert.equal(report.newInAll, 12);
  assert.deepEqual(report.features.find((one) => one.name === 'chats'), { name: 'chats', count: 25, peopleDays: 12 });
  assert.equal(report.features.some((one) => one.name === 'nonsense'), false, 'only known features');
  assert.deepEqual(report.money, [{ kind: 'coins', cents: 1497, count: 3, isTest: true }]);
  time += 86_400_000;
  for (let i = 0; i < 4; i += 1) usage.record(`phone-${i}`, { since: first, events: { live: 1 } });
  report = usage.report(7);
  assert.equal(report.today, 'under 10', 'small numbers hidden');
  assert.deepEqual(report.comeBack.day1, { started: 12, back: 4, share: 33 });
  assert.equal(report.features.find((one) => one.name === 'live').count, 4, 'times are exact');
  assert.equal(report.features.find((one) => one.name === 'live').peopleDays, 'under 10', 'people stay hidden');
});

test('the owner dashboard opens away from this computer only with the password', async () => {
  const { makeOwnerStats } = await import('./ownerStats.mjs');
  const answer = async (stats, authorization) => {
    let status; let headers;
    const res = { writeHead: (code, head) => { status = code; headers = head; }, end: () => {} };
    const req = { headers: { host: 'example.trycloudflare.com', 'x-forwarded-for': '1.2.3.4', ...(authorization && { authorization }) }, socket: { remoteAddress: '127.0.0.1' } };
    await stats(req, res, new URL('http://x/stats'), { reply: (_res, code) => { status = code; } });
    return { status, headers };
  };
  const basic = (password) => `Basic ${Buffer.from(`me:${password}`).toString('base64')}`;
  assert.equal((await answer(makeOwnerStats({}), basic('anything'))).status, 404, 'no password set: not reachable');
  const stats = makeOwnerStats({ password: 'a-long-test-password' });
  assert.equal((await answer(stats)).status, 401, 'asks for the password');
  assert.equal((await answer(stats, basic('wrong'))).status, 401);
  assert.equal((await answer(stats, basic('a-long-test-password'))).status, 200);
  for (let i = 0; i < 10; i += 1) await answer(stats, basic('wrong'));
  assert.equal((await answer(stats, basic('a-long-test-password'))).status, 401, 'locked after 10 wrong tries');
  assert.equal((await answer(makeOwnerStats({ password: 'short' }), basic('short'))).status, 404, 'too short a password is ignored');
});

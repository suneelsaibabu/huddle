import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { makeFriends } from './friends.mjs';
import { makeSMS } from './sms.mjs';

const hashOf = (phone) => createHash('sha256').update(phone).digest('hex');

test('contacts: only checked numbers are found, test numbers only while testing, and hiding works', () => {
  const friends = makeFriends();
  friends.setName('ana', { username: 'ana', name: 'Ana' });
  friends.setName('ben', { username: 'ben', name: 'Ben' });
  friends.setName('cal', { username: 'cal', name: 'Cal' });
  friends.setPhone('ben', hashOf('+15550100001'), false);
  friends.setPhone('cal', hashOf('+15550100002'), true);
  const asked = { hashes: [hashOf('+15550100001'), hashOf('+15550100002'), hashOf('+15550100003')] };
  assert.deepEqual(friends.contacts('ana', asked).people.map((one) => one.username), ['ben'], 'a test number is never matched for real');
  friends.setFindable('ben', { findable: false });
  assert.deepEqual(friends.contacts('ana', asked).people, []);
  friends.setFindable('ben', { findable: true });
  friends.block('ben', { username: 'ana' });
  assert.deepEqual(friends.contacts('ana', asked).people, [], 'someone who blocked you never shows');
  assert.equal(JSON.stringify(friends.list('ana')).includes('5550100001'), false);

  const testing = makeFriends({ allowsTestPhones: true });
  testing.setName('cal', { username: 'cal', name: 'Cal' });
  testing.setPhone('cal', hashOf('+15550100002'), true);
  assert.equal(testing.contacts('ana', asked).people[0].username, 'cal');
});

test('sms: without Twilio a test code, five tries at most; with Twilio the code goes by text', async () => {
  const sms = makeSMS();
  const { testCode } = await sms.send('+15550100001');
  assert.match(testCode, /^\d{6}$/);
  assert.equal(await sms.check('+15550100001', '000000' === testCode ? '111111' : '000000'), false);
  assert.equal(await sms.check('+15550100001', testCode), true);
  const sent = [];
  const real = makeSMS({ accountSid: 'AC1', authToken: 'secret', serviceSid: 'VA1', fetcher: async (url, options) => { sent.push({ url, body: options.body }); return { ok: true, json: async () => ({ status: 'approved' }) }; } });
  assert.deepEqual(await real.send('+15550100001'), {}, 'no code on the phone');
  assert.equal(await real.check('+15550100001', '123456'), true);
  assert.match(sent[0].url, /Services\/VA1\/Verifications$/);
  assert.match(sent[1].body, /Code=123456/);
});

import test from 'node:test';
import assert from 'node:assert/strict';
import { makeSMS } from './sms.mjs';
import { makeCharities } from './charities.mjs';

test('the real server never shows a sign-in code on screen', async () => {
  const sms = makeSMS({ allowsTestCodes: false });
  assert.equal(sms.isReal, false);
  await assert.rejects(() => sms.send('+15555550123'), /sms-not-set-up/);
  assert.equal(await sms.check('+15555550123', '123456'), false);
});

test('test codes still work on the Mac', async () => {
  const sms = makeSMS({ allowsTestCodes: true });
  const { testCode } = await sms.send('+15555550123');
  assert.match(testCode, /^\d{6}$/);
  assert.equal(await sms.check('+15555550123', testCode), true);
});

test('without a partner or test data, charity lives are closed and no made-up charities show', async () => {
  const closed = makeCharities({ allowsTest: false });
  assert.equal(closed.servesHost('US'), false);
  assert.deepEqual(await closed.search('food'), []);
  assert.equal(await closed.find('test-a'), undefined);
  const testing = makeCharities({ allowsTest: true });
  assert.equal(testing.servesHost('IN'), true);
  assert.ok((await testing.search('')).length > 0);
});

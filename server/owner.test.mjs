import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { makeFriends } from './friends.mjs';

const hash = (phone) => createHash('sha256').update(phone).digest('hex');

test('only a number checked with a code counts as the owner', () => {
  const friends = makeFriends();
  friends.list('owner'); friends.list('other');
  friends.setPhone('owner', hash('+15550001111'));
  assert.equal(friends.hasPhone('owner', hash('+15550001111')), true);
  assert.equal(friends.hasPhone('other', hash('+15550001111')), false);
  assert.equal(friends.hasPhone('owner', hash('+15550002222')), false);
});

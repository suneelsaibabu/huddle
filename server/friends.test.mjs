import test from 'node:test';
import assert from 'node:assert/strict';
import { makeFriends } from './friends.mjs';
import { makeGroups } from './groups.mjs';

test('friends: usernames, requests, accept, decline and block', () => {
  const friends = makeFriends();
  assert.match(friends.list('dan').username, /^u[a-f0-9]{12}$/, 'a hidden handle at once: nobody has to pick one');
  assert.deepEqual(friends.find('ana', { query: friends.list('dan').username.slice(0, 4) }).people, [], 'hidden handles are never searchable');
  friends.setName('ana', { username: '@Ana.R', name: 'Ana' });
  friends.setName('ben', { username: 'ben_k', name: 'Ben' });
  friends.setName('cal', { username: 'cal', name: 'Cal' });
  assert.deepEqual(friends.setName('cal', { username: 'ana.r' }), { problem: 'name-taken' });
  assert.deepEqual(friends.setName('cal', { username: 'huddle_help' }), { problem: 'request' }, 'nobody passes as Huddle');
  assert.deepEqual(friends.find('ana', { query: 'be' }).people, [{ username: 'ben_k', name: 'Ben' }]);

  friends.add('ana', { username: 'ben_k' });
  assert.deepEqual(friends.list('ben').incoming, [{ username: 'ana.r', name: 'Ana' }]);
  assert.equal(friends.areFriends('ana', 'ben'), false, 'not until Ben accepts');
  friends.answer('ben', { username: 'ana.r', accept: true });
  assert.equal(friends.areFriends('ana', 'ben'), true);
  assert.deepEqual(friends.list('ana').friends, [{ username: 'ben_k', name: 'Ben' }]);

  friends.add('cal', { username: 'ana.r' });
  friends.answer('ana', { username: 'cal', accept: false });
  assert.equal(friends.areFriends('ana', 'cal'), false);
  assert.deepEqual(friends.list('cal').outgoing, [], 'declined quietly');

  friends.add('ana', { link: friends.list('cal').link });
  friends.block('cal', { username: 'ana.r' });
  assert.deepEqual(friends.list('cal').incoming, []);
  assert.deepEqual(friends.find('ana', { query: 'cal' }).people, [], 'a blocker can’t be found');
  assert.deepEqual(friends.add('ana', { username: 'cal' }), { problem: 'gone' });
});

test('friends: a chat between two friends, and a private group of friends', () => {
  const groups = makeGroups();
  const one = groups.friendChat('ana', 'ben', { mine: 'Ana', theirs: 'Ben' });
  const again = groups.friendChat('ben', 'ana', { mine: 'Ben', theirs: 'Ana' });
  assert.equal(one.group.id, again.group.id, 'the same two get the same chat');
  assert.equal(one.group.name, 'Ben');
  assert.equal(again.group.name, 'Ana');
  const made = groups.withFriends('ana', { name: 'Beach trip' }, 'Ana', [{ id: 'ben', name: 'Ben' }, { id: 'cal', name: 'Cal' }]);
  assert.equal(made.group.isPublic, false);
  assert.equal(groups.mine('cal').groups.some((group) => group.id === made.group.id), true, 'friends are in it at once');
  assert.equal(groups.find('dan', { query: 'beach' }).groups.length, 0, 'never in search');
});

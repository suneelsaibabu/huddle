import test from 'node:test';
import assert from 'node:assert/strict';
import { makeFriends } from './friends.mjs';
import { makeGroups } from './groups.mjs';
import { makeCalls } from './calls.mjs';
import { makeFiles } from './files.mjs';
import { makeAds } from './ads.mjs';

test('deleting an account removes the person from friends, everyone else stays', () => {
  const friends = makeFriends();
  const sam = friends.list('sam').username; const ana = friends.list('ana').username;
  friends.list('lee');
  friends.add('sam', { username: ana }); friends.answer('ana', { username: sam, accept: true });
  friends.add('lee', { username: sam });
  friends.setPhone('sam', 'a'.repeat(64));
  friends.forget('sam');
  assert.equal(friends.idOf(sam), undefined);
  assert.deepEqual(friends.list('ana').friends, []);
  assert.deepEqual(friends.list('lee').outgoing, []);
  assert.deepEqual(friends.contacts('ana', { hashes: ['a'.repeat(64)] }).people, []);
  // The same phone can start again, as a new account with no friends.
  assert.deepEqual(friends.list('sam').friends, []);
});

test('deleting an account removes their group messages, direct chats, and passes on the group', () => {
  const groups = makeGroups();
  const { group } = groups.create('sam', { name: 'Hikers', kind: 'Hobbies', myName: 'Sam' });
  groups.join('ana', { id: group.id, myName: 'Ana' });
  groups.send('sam', { id: group.id, text: 'hi from sam' });
  groups.send('ana', { id: group.id, text: 'hi from ana' });
  const direct = groups.friendChat('sam', 'ana', { mine: 'Sam', theirs: 'Ana' }).group;
  groups.forget('sam');
  const left = groups.messages('ana', { id: group.id });
  assert.deepEqual(left.messages.map((one) => one.text), ['hi from ana']);
  assert.equal(left.group.role, 'admin');
  assert.equal(groups.get('ana', { id: direct.id }).problem, 'gone');
  assert.deepEqual(groups.mine('sam').groups, []);
  assert.equal(groups.ownerReport().deletedAccounts, 1);
});

test('a group with nobody left goes', () => {
  const groups = makeGroups();
  const { group } = groups.create('sam', { name: 'Solo', kind: 'Other', myName: 'Sam' });
  groups.forget('sam');
  assert.equal(groups.get('ana', { id: group.id }).problem, 'gone');
});

test('deleting an account removes their calls and files, not other people\'s', () => {
  const calls = makeCalls();
  calls.start('sam', 'ana', false); calls.start('ana', 'lee', true);
  calls.forget('sam');
  assert.deepEqual(calls.history('ana', () => 'X').calls.length, 1);
  assert.deepEqual(calls.history('sam', () => 'X').calls, []);
  const files = makeFiles();
  const mine = files.put('sam', { name: 'trip.pdf', data: 'aGVsbG8=' }).file;
  const theirs = files.put('ana', { name: 'menu.pdf', data: 'aGVsbG8=' }).file;
  files.forget('sam');
  assert.equal(files.get('ana', { fileID: mine.fileID }).problem, 'gone');
  assert.equal(files.get('sam', { fileID: theirs.fileID }).name, 'menu.pdf');
  assert.equal(files.get('sam', { fileID: theirs.fileID }).by, undefined);
});

test('deleting an account removes their ads', () => {
  const ads = makeAds();
  ads.forget('nobody');
  assert.deepEqual(ads.mine('sam').ads, []);
});

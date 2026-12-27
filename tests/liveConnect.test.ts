import assert from 'node:assert/strict';
import { test } from 'node:test';
import { connectTopics, countOnline, countriesOnline, onlineKey } from '../src/core/liveConnect.ts';

const online = {
  [onlineKey('travel', 'f', 'IN', 'group')]: 2,
  [onlineKey('travel', 'm', 'IN', 'call')]: 3,
  [onlineKey('travel', 'f', 'US', 'call')]: 4,
  [onlineKey('fitness', 'm', 'IN', 'call')]: 1,
};

test('Live Connect counts who is online by topic, gender and country', () => {
  assert.deepEqual(countOnline(online, { topic: 'travel', country: 'IN' }), { people: 3, groups: 2 });
  assert.deepEqual(countOnline(online, { topic: 'travel', gender: 'f', country: 'IN' }), { people: 0, groups: 2 });
  assert.deepEqual(countOnline(online, { topic: 'travel', scope: 'world' }), { people: 7, groups: 2 });
  assert.deepEqual(countOnline(online, { country: 'IN' }), { people: 4, groups: 2 });
  assert.deepEqual(countOnline({}, { country: 'IN' }), { people: 0, groups: 0 });
  assert.equal(countriesOnline(online), 2);
});

test('Live Connect topics are about purpose, six to start', () => {
  assert.deepEqual(connectTopics.map((one) => one.id), ['motivation', 'friendship', 'travel', 'general', 'love', 'fitness']);
});

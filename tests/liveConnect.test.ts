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

test('people who go live are followed in the same list as businesses, apart from them', async () => {
  const { followedLiveIDs, liveFollowID } = await import('../src/core/liveConnect.ts');
  assert.deepEqual(followedLiveIDs(['bluefern', liveFollowID('coach-1'), liveFollowID('star-9')]), ['coach-1', 'star-9']);
  assert.deepEqual(followedLiveIDs([]), []);
});

test('signing up to go live: 18 or older, a real date, and no ways to reach someone off Huddle', async () => {
  const { ageOn, formProblem, hasOffAppContact, idTypesFor } = await import('../src/core/liveConnect.ts');
  const today = new Date(Date.UTC(2026, 11, 27));
  assert.equal(ageOn('2008-12-27', today), 18);
  assert.equal(ageOn('2008-12-28', today), 17);
  assert.equal(ageOn('2001-02-30', today), undefined);
  assert.equal(ageOn('', today), undefined);
  for (const words of ['call 98480 22338', 'mail me at a@b.co', 'see www.site.com', 'my insta is @asha_fit', 'ping me on WhatsApp', 'pay by UPI']) assert.ok(hasOffAppContact(words), words);
  for (const words of ['I coach runners for 10 years', 'Ask me about Telugu films and travel in 2026']) assert.ok(!hasOffAppContact(words), words);
  const form = { kind: 'connect' as const, name: 'Asha', bio: 'I help people set goals and keep them, every week.', topics: ['motivation' as const], languages: ['English'], gender: 'f' as const, country: 'IN', birth: '1995-04-02', agreed: true };
  assert.equal(formProblem(form, today), undefined);
  assert.equal(formProblem({ ...form, birth: '2010-01-01' }, today), 'You need to be 18 or older to go live on Huddle.');
  assert.equal(formProblem({ ...form, topics: [] }, today), 'Pick at least one topic.');
  assert.equal(formProblem({ ...form, gender: undefined }, today), 'Say whether people should find you under Women or Men.');
  assert.equal(formProblem({ ...form, bio: 'Text me on telegram, I reply quickly to everyone' }, today), 'Leave out phone numbers, emails, links and other apps. People reach you on Huddle.');
  assert.equal(formProblem({ ...form, agreed: false }, today), 'Agree to the rules to send it.');
  assert.equal(formProblem({ ...form, kind: 'star', topics: [], gender: undefined }, today), 'Say what you’re known for.');
  assert.equal(formProblem({ ...form, kind: 'star', topics: [], gender: undefined, knownFor: 'Telugu film actor' }, today), undefined);
  assert.deepEqual(idTypesFor('IN'), ['Aadhaar', 'PAN card', 'Passport', 'Driving licence']);
  assert.ok(!idTypesFor('US').includes('Aadhaar'));
});

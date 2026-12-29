import { test } from 'node:test';
import assert from 'node:assert/strict';
import { areaOf, kmBetween, makeAds } from './ads.mjs';

const day = 86_400_000;
const start = Date.UTC(2026, 11, 28, 15);
const ask = (over = {}) => ({
  name: 'Thistle Kitchen', title: 'Dinner with friends', text: 'Tables for up to 8.', interest: 'Food', views: 1000, days: 14, testPurchase: true,
  action: { kind: 'website', label: 'Book a table', value: 'https://thistle.example/book' }, area: { kind: 'cities', country: 'US', km: 10, places: [{ name: 'Frisco', lat: 33.15, lon: -96.82 }] },
  ...over,
});
const made = (over = {}) => {
  let at = start;
  const ads = makeAds({ now: () => at, allowsTestPurchases: true, check: async () => ({ ok: true }), fetchPage: async () => '<title>Thistle Kitchen</title>', ...over });
  return { ads, later: (ms) => { at += ms; } };
};

test('an area is the whole country, a region, or cities with a distance, and anything else is turned away', () => {
  assert.deepEqual(areaOf({ kind: 'country', country: 'IN' }), { kind: 'country', country: 'IN' });
  assert.deepEqual(areaOf({ kind: 'region', country: 'US', region: 'Texas' }), { kind: 'region', country: 'US', region: 'Texas' });
  assert.equal(areaOf({ kind: 'cities', country: 'US', places: [] }), undefined, 'cities need at least one place');
  assert.equal(areaOf({ kind: 'country', country: 'usa' }), undefined);
  assert.equal(areaOf({ kind: 'cities', country: 'US', km: 999, places: [{ name: 'A', lat: 1, lon: 2 }] }).km, 10, 'only the offered distances');
  assert.ok(Math.abs(kmBetween({ lat: 33.15, lon: -96.82 }, { lat: 32.78, lon: -96.8 }) - 41) < 2, 'Frisco to Dallas is about 41 km');
});

test('a paid ad goes live after its check, shows to phones in its country, and never says who owns it', async () => {
  const { ads } = made();
  const { ad } = await ads.create('owner', ask());
  assert.equal(ad.status, 'live');
  assert.equal(ad.verified, 'website', 'its website names the business');
  const seen = ads.near('someone', { country: 'US' }).ads;
  assert.equal(seen.length, 1);
  assert.equal(seen[0].owner, undefined);
  assert.equal(seen[0].stats, undefined, 'phones never get the counts');
  assert.deepEqual(ads.near('someone', { country: 'IN' }).ads, [], 'another country sees none');
  assert.equal(ads.near('owner', { country: 'US' }).ads[0].isMine, true);
});

test('ads need a payment, a real action, and pass the honesty check', async () => {
  const { ads } = made({ check: async ({ title }) => (/cure/i.test(title) ? { ok: false, reason: 'Health claims aren’t allowed.' } : { ok: true }) });
  assert.equal((await ads.create('owner', ask({ testPurchase: false }))).problem, 'payment');
  assert.equal((await ads.create('owner', ask({ action: { kind: 'website', label: 'Go', value: 'javascript:alert(1)' } }))).problem, 'request');
  const { ad } = await ads.create('owner', ask({ title: 'Cures back pain' }));
  assert.equal(ad.status, 'rejected');
  assert.equal(ad.reason, 'Health claims aren’t allowed.');
  assert.deepEqual(ads.near('someone', { country: 'US' }).ads, [], 'a turned-down ad never shows');
  const { ads: off } = made({ allowsTestPurchases: false });
  assert.equal((await off.create('owner', ask())).problem, 'payment', 'no test purchases on a real server');
});

test('a business sees only totals: views once per person, taps, follows and hides, and small numbers as "under 10"', async () => {
  const { ads, later } = made();
  const { ad } = await ads.create('owner', ask());
  for (let i = 0; i < 12; i++) ads.record(`phone${i}`, [{ ad: ad.id, kind: 'view', city: 'Frisco' }, { ad: ad.id, kind: 'view', city: 'Frisco' }]);
  ads.record('phone1', [{ ad: ad.id, kind: 'tap', city: 'Frisco' }, { ad: ad.id, kind: 'follow' }]);
  ads.record('owner', [{ ad: ad.id, kind: 'view' }]);
  let [mine] = ads.mine('owner').ads;
  assert.equal(mine.stats.views, 12, 'each phone counts once, and the owner not at all');
  assert.equal(mine.stats.reached, 12);
  assert.equal(mine.stats.taps, 'under 10');
  assert.deepEqual(mine.stats.places, [{ name: 'Frisco', views: 12, taps: 1 }]);
  later(day);
  ads.record('phone1', [{ ad: ad.id, kind: 'view' }]);
  [mine] = ads.mine('owner').ads;
  assert.equal(mine.stats.views, 12, 'a new day doesn’t count again');
  assert.equal(ads.mine('someone else').ads.length, 0);
});

test('an ad stops once its views are used, or when its owner stops it', async () => {
  const { ads } = made();
  const { ad } = await ads.create('owner', ask());
  for (let i = 0; i < 1000; i++) ads.record(`p${i}`, [{ ad: ad.id, kind: 'view' }]);
  assert.deepEqual(ads.near('x', { country: 'US' }).ads, []);
  const second = (await ads.create('owner', ask())).ad;
  assert.equal(ads.remove('someone', second.id).problem, 'request', 'only its owner can stop it');
  ads.remove('owner', second.id);
  assert.deepEqual(ads.near('x', { country: 'US' }).ads, []);
});

test('reach is shown only from 100 people, rounded, and follows the area, interest and language', async () => {
  const { ads, later } = made();
  const near = (i, at, likes = ['Food'], language = 'en') => ads.near(`p${i}`, { country: 'US', region: 'Texas', ...at, likes, language });
  for (let i = 0; i < 260; i++) near(i, { lat: 33.15, lon: -96.82 }, i % 2 ? ['Food'] : ['Sports'], i < 200 ? 'en' : 'te');
  for (let i = 0; i < 80; i++) near(1000 + i, { lat: 40.71, lon: -74.0 });
  later(day);
  const area = { kind: 'cities', country: 'US', km: 10, places: [{ name: 'Frisco', lat: 33.15, lon: -96.82 }] };
  assert.deepEqual(ads.reach({ area }), { people: 300 }, '260 people round to 300');
  assert.deepEqual(ads.reach({ area, interest: 'Food' }), { people: 100 }, 'half like Food');
  assert.deepEqual(ads.reach({ area, interest: 'Food', language: 'te' }), { few: true }, 'too few to show');
  assert.deepEqual(ads.reach({ area: { kind: 'region', country: 'US', region: 'texas' } }), { people: 300 });
  assert.deepEqual(ads.reach({ area: { kind: 'country', country: 'IN' } }), { few: true });
});

test('an ad’s photo is checked with its words, shown to phones, and only a small JPEG is taken', async () => {
  const photo = `/9j/${'A'.repeat(400)}`;
  const checked = [];
  const { ads } = made({ check: async (ad, picture) => { checked.push(picture); return { ok: true }; } });
  const { ad } = await ads.create('owner', ask({ picture: photo }));
  assert.equal(ad.status, 'live');
  assert.equal(checked[0], photo, 'AI looks at the photo too');
  assert.equal(ads.near('someone', { country: 'US' }).ads[0].picture, photo);
  assert.deepEqual(await ads.create('owner', ask({ picture: 'not a photo' })), { problem: 'request' });
  assert.deepEqual(await ads.create('owner', ask({ picture: `/9j/${'A'.repeat(200_000)}` })), { problem: 'request' }, 'too large');
});

test('one person is one view for good; seeing it again is only Huddle’s own count, and everyone sees views from 20', async () => {
  const { ads, later } = made();
  const { ad } = await ads.create('owner', ask());
  for (let day = 0; day < 3; day++) { ads.record('ana', [{ ad: ad.id, kind: 'view' }]); later(86_400_000); }
  assert.equal(ads.mine('owner').ads[0].stats.views, 'under 10');
  assert.equal(ads.near('ana', { country: 'US' }).ads[0].seenBy, undefined, 'too few to show');
  for (let i = 0; i < 24; i++) ads.record(`phone-${i}`, [{ ad: ad.id, kind: 'view' }, { ad: ad.id, kind: 'view' }]);
  const report = ads.mine('owner').ads[0];
  assert.equal(report.stats.views, 25, 'each phone once');
  assert.equal(report.stats.repeats, undefined, 'repeats never go to the business');
  assert.equal(ads.near('ana', { country: 'US' }).ads[0].seenBy, 20, 'rounded down to tens');
});

test('a card AI couldn’t check is not kept, and only the latest turned-down card stays', async () => {
  let answer = { ok: false, unavailable: true };
  const ads = makeAds({ check: async () => answer, verify: async () => false, allowsTestPurchases: true });
  const card = { title: 'New', name: 'Shop', interest: 'Food', area: { country: 'US' }, views: 1000, action: { kind: 'call', value: '5551234', label: 'Call' }, testPurchase: true };
  assert.deepEqual(await ads.create('o', card), { problem: 'ad-checking' });
  assert.equal(ads.mine('o').ads.length, 0);
  answer = { ok: false, reason: 'Photo doesn’t match.' };
  await ads.create('o', card);
  const { ad } = await ads.create('o', card);
  assert.deepEqual(ads.mine('o').ads.map((one) => one.id), [ad.id]);
  ads.remove('o', ad.id);
  assert.equal(ads.mine('o').ads.length, 0, 'removing a turned-down card deletes it');
});

test('a promotion runs for the time bought, from now or a scheduled start, and a scheduled one can be cancelled for a refund', async () => {
  let time = 1_000_000_000;
  const ads = makeAds({ now: () => time, check: async () => ({ ok: true }), verify: async () => false, allowsTestPurchases: true });
  const card = { title: 'Movie night', name: 'Cinema', interest: 'Movies', area: { country: 'US' }, action: { kind: 'call', value: '5551234', label: 'Call' }, testPurchase: true };
  const { ad: now5h } = await ads.create('o', { ...card, run: '5h' });
  assert.equal(now5h.endsAt, time + 5 * 3_600_000);
  const { ad: later } = await ads.create('o', { ...card, run: '1d', startsAt: time + 86_400_000 });
  assert.equal(later.startsAt, time + 86_400_000);
  const ids = () => ads.near('viewer', { country: 'US' }).ads.map((one) => one.id);
  assert.deepEqual(ids(), [now5h.id], 'a scheduled one waits for its start');
  time += 86_400_000 + 1;
  assert.deepEqual(ids(), [later.id], 'the 5-hour one has ended, and the scheduled one is on');
  const { ad: future } = await ads.create('o', { ...card, run: '7d', startsAt: time + 3_600_000 });
  assert.deepEqual(ads.remove('o', future.id), { ok: true, refunded: true });
  assert.equal(ads.mine('o').ads.some((one) => one.id === future.id), false);
});

test('a promotion can be just a photo: no title or button needed', async () => {
  const ads = makeAds({ check: async () => ({ ok: true }), verify: async () => false, allowsTestPurchases: true });
  const { ad } = await ads.create('o', { name: 'Cinema', interest: 'Movies', area: { country: 'US' }, run: '1d', picture: '/9j/AAAA', testPurchase: true });
  assert.equal(ad.action, undefined);
  assert.deepEqual(await ads.create('o', { name: 'Cinema', interest: 'Movies', area: { country: 'US' }, run: '1d', testPurchase: true }), { problem: 'request' }, 'needs a photo or a title');
});

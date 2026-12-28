import { test } from 'node:test';
import assert from 'node:assert/strict';
import { adsFor, isInArea, isOnNow, usualAdChoices, type Ad } from '../src/core/ads.ts';

const frisco = { country: 'US', region: 'Texas', city: 'Frisco', lat: 33.15, lon: -96.82 };

test('an ad shows only in its area, worked out on the phone', () => {
  assert.equal(isInArea({ kind: 'country', country: 'US' }, frisco), true);
  assert.equal(isInArea({ kind: 'country', country: 'IN' }, frisco), false);
  assert.equal(isInArea({ kind: 'region', country: 'US', region: 'texas' }, frisco), true);
  assert.equal(isInArea({ kind: 'region', country: 'US', region: 'Ohio' }, frisco), false);
  const plano = { kind: 'cities' as const, country: 'US', km: 25, places: [{ name: 'Plano', lat: 33.02, lon: -96.7 }] };
  assert.equal(isInArea(plano, frisco), true, 'Frisco is about 18 km from Plano');
  assert.equal(isInArea({ ...plano, km: 10 }, frisco), false);
  assert.equal(isInArea(plano, { country: 'US', region: 'Texas' }), false, 'without a rough location, a city ad doesn’t show');
});

test('an ad shows only on its hours and days, in the person’s own time', () => {
  const friday7pm = new Date(2027, 0, 1, 19);
  assert.equal(isOnNow(undefined, friday7pm), true);
  assert.equal(isOnNow({ from: 17, to: 22 }, friday7pm), true);
  assert.equal(isOnNow({ from: 11, to: 15 }, friday7pm), false);
  assert.equal(isOnNow({ days: [0, 6] }, friday7pm), false, 'weekends only');
});

test('real ads follow their area and hours, and show at most twice a day', () => {
  const ad = (id: string, over: Partial<Ad> = {}): Ad => ({ id, businessID: `b-${id}`, name: id, title: id, text: '', interest: 'Food', isPaid: true, endsAt: Infinity, isReal: true, ...over });
  const ads = [ad('near', { area: { kind: 'cities', country: 'US', km: 10, places: [{ name: 'Frisco', lat: 33.15, lon: -96.82 }] } }),
    ad('far', { area: { kind: 'cities', country: 'US', km: 10, places: [{ name: 'Austin', lat: 30.27, lon: -97.74 }] } }),
    ad('lunch', { area: { kind: 'country', country: 'US' }, hours: { from: 11, to: 15 } }), ad('seen', { area: { kind: 'country', country: 'US' } })];
  const shown = adsFor(ads, { likes: [], country: 'US', language: 'en', choices: usualAdChoices, now: new Date(2027, 0, 1, 19).getTime(), here: frisco, shows: { seen: 2 }, follows: [] });
  assert.deepEqual(shown.map((one) => one.ad.id), ['near']);
});

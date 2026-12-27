import assert from 'node:assert/strict';
import test from 'node:test';
import { cleanDatingProfile, datingFits, datingProblem, milesBetween, placeSeenBy, roughDistance, type DatingPlace, type DatingProfile } from '../src/core/dating.ts';

const dallas: DatingPlace = { city: 'Dallas', state: 'Texas', zip: '75201', country: 'US', lat: 32.7876, lng: -96.7994, showsCity: true };
const plano: DatingPlace = { city: 'Plano', state: 'Texas', zip: '75074', country: 'US', lat: 33.0198, lng: -96.6989, showsCity: true };
const newYork: DatingPlace = { city: 'New York', state: 'New York', zip: '10001', country: 'US', lat: 40.7506, lng: -73.9972, showsCity: true };
const person = (place: DatingPlace | undefined, extra: Partial<DatingProfile> = {}): DatingProfile => ({
  name: 'A', age: 28, gender: 'f', want: 'all', ageMin: 18, ageMax: 40, scope: 'near', distance: 25, place, bio: '', photos: ['photo-0001'], ...extra,
});

test('dating location: distances are rounded, the ZIP and point never reach the other person', () => {
  assert.ok(Math.abs(milesBetween(dallas, plano) - 17) < 1.5);
  assert.deepEqual(roughDistance(2, 'US'), { kind: 'under', amount: 5, unit: 'mi' });
  assert.deepEqual(roughDistance(17.3, 'US'), { kind: 'about', amount: 17, unit: 'mi' });
  assert.deepEqual(roughDistance(43, 'US'), { kind: 'about', amount: 45, unit: 'mi' });
  assert.equal(roughDistance(17, 'IN').unit, 'km');
  const seen = placeSeenBy(plano, dallas, 'US');
  assert.deepEqual(Object.keys(seen!).sort(), ['city', 'country', 'distance', 'state']);
  assert.equal(seen!.city, 'Plano');
  assert.equal(placeSeenBy({ ...plano, showsCity: false }, dallas)!.city, undefined, 'city hidden, state still shown');
  assert.equal(placeSeenBy({ ...plano, showsCity: false }, dallas)!.state, 'Texas');
});

test('dating location: saved rounded to about a mile, and nearby needs a place and a distance', () => {
  const saved = cleanDatingProfile(person({ ...dallas, lat: 32.787654, lng: -96.799412 }));
  assert.equal(saved.place!.lat, 32.79);
  assert.equal(saved.place!.lng, -96.8);
  assert.equal(saved.country, 'US');
  assert.equal(datingProblem(person(undefined)), 'Add where you live to meet people nearby.');
  assert.equal(datingProblem(person(dallas, { distance: 7 })), 'Pick how far to look.');
  assert.equal(datingProblem(person(dallas)), undefined);
  assert.equal(datingProblem(person(undefined, { scope: 'world' })), undefined, 'location is optional');
});

test('dating location: nearby must fit both people’s distance', () => {
  assert.ok(datingFits(person(dallas), person(plano)), '17 miles, both within 25');
  assert.ok(!datingFits(person(dallas), person(plano, { distance: 10 })), 'she looks only 10 miles out');
  assert.ok(!datingFits(person(dallas), person(newYork, { scope: 'world' })), 'New York is too far for him');
  assert.ok(datingFits(person(dallas, { scope: 'world' }), person(newYork, { scope: 'world' })));
  assert.ok(!datingFits(person(dallas), person(undefined, { scope: 'world' })), 'nearby needs both places');
});

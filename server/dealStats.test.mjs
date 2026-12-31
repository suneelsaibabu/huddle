import assert from 'node:assert/strict';
import test from 'node:test';
import { makeDealStats, shown } from './dealStats.mjs';

const gloss = { category: 'Deals', title: 'Gloss Bomb', brand: 'Fenty Beauty', store: 'Sephora' };

test('counts each kind, and different people by a code that changes every day', () => {
  let at = Date.parse('2026-12-28T10:00:00Z');
  const stats = makeDealStats({ now: () => at });
  stats.record('phone-a', [{ kind: 'seen', id: '1', item: gloss }, { kind: 'buy', id: '1', item: gloss }], 'US');
  stats.record('phone-a', [{ kind: 'seen', id: '1', item: gloss }], 'US');
  stats.record('phone-b', [{ kind: 'seen', id: 'x', item: { ...gloss, title: ' gloss  bomb ' } }, { kind: 'hack', item: gloss }], 'US');
  const week = stats.report(7);
  assert.deepEqual([week.all.seen, week.all.buy, week.all.people], [3, 1, 2], 'the same item whatever its id; unknown kinds ignored');
  assert.equal(week.store[0].name, 'Sephora');
  at += 86_400_000;
  stats.record('phone-a', [{ kind: 'seen', id: '1', item: gloss }], 'US');
  assert.equal(stats.report(7).all.people, 3, 'the next day the same phone is a new code, so no one is followed');
});

test('phones only hear a count of 20 or more, and the page shows small counts as under 10', () => {
  const stats = makeDealStats({ now: () => Date.parse('2026-12-28T10:00:00Z') });
  for (let i = 0; i < 19; i += 1) stats.record(`p${i}`, [{ kind: 'seen', id: 'g', item: gloss }], 'US');
  assert.deepEqual(stats.lookingAt([{ id: 'g', item: gloss }], 'US').looking, {});
  assert.deepEqual(stats.record('p19', [{ kind: 'opened', id: 'g', item: gloss }], 'US').looking, { g: 20 });
  assert.deepEqual(stats.lookingAt([{ id: 'g', item: gloss }], 'IN').looking, {}, 'counted by country');
  assert.equal(shown(4), 'under 10');
  assert.equal(shown(1200), '1,200');
});

test('interest is kept by state and city, with small places folded in', () => {
  const at = Date.parse('2026-12-28T10:00:00Z');
  const stats = makeDealStats({ now: () => at });
  for (let i = 0; i < 50; i++) stats.record(`a${i}`, [{ kind: 'opened', id: '1', item: gloss }], 'US', { region: 'Texas', city: 'Dallas' });
  for (let i = 0; i < 3; i++) stats.record(`b${i}`, [{ kind: 'buy', id: '1', item: gloss }], 'US', { region: 'Ohio', city: 'Columbus' });
  const [item] = stats.byPlace(30);
  assert.deepEqual(item.places.map(({ state, city, opened, buy }) => [state, city, opened, buy]), [['Other states', '', 0, 3], ['Texas', 'Dallas', 50, 0]]);
});

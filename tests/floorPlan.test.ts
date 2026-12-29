import test from 'node:test';
import assert from 'node:assert/strict';
import { planFromReading, seatsOf } from '../src/core/seatPlans.ts';

test('a floor plan AI read becomes a seat map with straight aisles, wheelchair spaces and row letters', () => {
  const plan = planFromReading({ rows: [{ label: '', cells: 'ss.ssss.ss' }, { label: '', cells: 'ww.ss' }, { label: '', cells: '....' }], printedSeats: 12, unsure: [] }, 'Screen 4', 'cinema', 'p1');
  const [deck] = plan.decks;
  assert.deepEqual(deck!.rows.map((row) => row.label), ['A', 'B'], 'empty rows are dropped; rows lettered from the front');
  assert.deepEqual(deck!.rows.map((row) => row.cells), ['ss.ssss.ss', 'ww.ss.....'], 'shorter rows are padded so aisles line up');
  assert.equal(seatsOf(plan).filter((seat) => seat.kind === 'wheelchair').length, 2);
  assert.equal(seatsOf(plan).length, 12);
});

test('the plan’s own row letters are kept, and anything unknown becomes a gap', () => {
  const plan = planFromReading({ rows: [{ label: 'k', cells: 'sxs' }, { label: 'L', cells: 'sss' }], printedSeats: 0, unsure: [] }, 'Screen 1', 'cinema', 'p2');
  assert.deepEqual(plan.decks[0]!.rows, [{ label: 'K', cells: 's.s' }, { label: 'L', cells: 'sss' }]);
});

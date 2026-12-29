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

test('a schedule read by AI is added to the movies: same movie gets new times, past times are left out, and a show with no screen still comes in', async () => {
  const { localTime, mergeSchedule } = await import('../src/core/showings.ts');
  const now = localTime('2026-12-28T12:00');
  const showings = [{ id: 'a', title: 'Dune 3', plan: 's1', times: [{ id: 'x', at: localTime('2026-12-29T19:30') }] }];
  const { showings: next, added } = mergeSchedule(showings, [
    { title: 'dune 3', plan: 's1', times: ['2026-12-29T19:30', '2026-12-29T22:00', '2026-12-28T10:00'] },
    { title: 'Wicked', plan: 's2', times: ['2026-12-30T18:00'] },
    { title: 'Nowhere', plan: '', times: ['2026-12-30T18:00'] },
  ], now, (i) => `new-${i}`);
  assert.equal(added, 3);
  assert.deepEqual(next.map((show) => [show.title, show.plan, show.times.length]), [['Dune 3', 's1', 2], ['Wicked', 's2', 1], ['Nowhere', '', 1]], 'a show with no screen is kept, for tickets');
});

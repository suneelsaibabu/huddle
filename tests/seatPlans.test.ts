import assert from 'node:assert/strict';
import test from 'node:test';
import {
  addColumn, addRow, planFrom, planProblem, removeColumn, removeRow, seatsOf, setCell, templates, tidyPlan, toggleUpperDeck, totalOf, type SeatPlan,
} from '../src/core/seatPlans.ts';
import { confirm, hold, holdMs, newBook, release, viewFor } from '../src/core/seatHolds.ts';

const template = (id: string) => planFrom(templates.find((item) => item.id === id)!, 'plan-1');

test('seats are numbered by row, counting only seats, so gaps and aisles are skipped', () => {
  const plan: SeatPlan = { id: 'p', name: 'Screen 1', kind: 'cinema', prices: { regular: 1000, wheelchair: 1000 }, decks: [{ name: 'Seats', prefix: '', rows: [{ label: 'A', cells: 'ss.ss' }, { label: 'B', cells: 'w..s' }] }] };
  assert.deepEqual(seatsOf(plan).map((seat) => seat.id), ['A1', 'A2', 'A3', 'A4', 'B1', 'B2']);
  assert.deepEqual(seatsOf(plan).map((seat) => seat.column), [0, 1, 3, 4, 0, 3]);
  assert.equal(seatsOf(plan)[4].kind, 'wheelchair');
});

test('a sleeper bus has two decks, and each seat says which deck it is on', () => {
  const plan = template('bus-sleeper');
  const ids = seatsOf(plan).map((seat) => seat.id);
  assert.ok(ids.includes('L11') && ids.includes('U11'));
  assert.equal(new Set(ids).size, ids.length);
  assert.equal(plan.decks.length, 2);
});

test('every starting shape is ready to save, and priced', () => {
  for (const item of templates) assert.equal(planProblem(planFrom(item, item.id)), undefined, item.id);
});

test('a map isn’t saved without a name, a seat, unique rows or a price for each kind of seat', () => {
  const plan = template('cinema-small');
  assert.match(planProblem({ ...plan, name: ' ' })!, /name/);
  assert.match(planProblem({ ...plan, prices: { ...plan.prices, couple: undefined } })!, /Couple seat/);
  assert.match(planProblem({ ...plan, decks: [{ ...plan.decks[0], rows: plan.decks[0].rows.map((row) => ({ ...row, cells: '....' })) }] })!, /at least one seat/);
  assert.match(planProblem({ ...plan, decks: [{ ...plan.decks[0], rows: plan.decks[0].rows.map((row) => ({ ...row, label: 'A' })) }] })!, /same name/);
});

test('the business edits the grid by tapping, adding and removing rows and columns', () => {
  let plan = template('bus-seater');
  const before = seatsOf(plan).length;
  plan = setCell(plan, 0, 0, 0, 'gap');
  assert.equal(seatsOf(plan).length, before - 1);
  plan = addRow(plan, 0);
  assert.equal(plan.decks[0].rows.at(-1)!.label, String(plan.decks[0].rows.length));
  plan = removeRow(removeRow(plan, 0), 0);
  plan = addColumn(plan, 0);
  assert.ok(plan.decks[0].rows.every((row) => row.cells.length === 6));
  plan = removeColumn(plan, 0);
  assert.ok(plan.decks[0].rows.every((row) => row.cells.length === 5));
  const twoDecks = toggleUpperDeck(plan);
  assert.equal(twoDecks.decks.length, 2);
  assert.equal(toggleUpperDeck(twoDecks).decks.length, 1);
});

test('the price of seats follows their kind', () => {
  const plan = template('cinema-small');
  const back = plan.decks[0].rows.at(-1)!.label;
  assert.equal(totalOf(plan, ['B1', `${back}1`]), 1200 + 2600);
});

test('a map sent from a phone is cleaned before it is kept', () => {
  const plan = tidyPlan({ id: 'x', name: '  Bus 7 ', kind: 'rocket', prices: { regular: -5, premium: 1500 }, decks: [{ name: 'Seats', prefix: 'u!', rows: [{ label: 'a<', cells: 'ssXp' }] }] });
  assert.ok(plan);
  assert.equal(plan.name, 'Bus 7');
  assert.equal(plan.kind, 'cinema');
  assert.deepEqual(plan.prices, { premium: 1500 });
  assert.deepEqual(plan.decks[0].rows[0], { label: 'A', cells: 'ss.p' });
  assert.equal(tidyPlan({ id: 'y', name: 'Empty', decks: [{ rows: [{ label: 'A', cells: '...' }] }] }), undefined);
});

test('a held seat can’t be taken by anyone else until the hold runs out or is let go', () => {
  const book = newBook();
  assert.ok(hold(book, ['A1', 'A2'], 'ana', 0).ok);
  const ben = hold(book, ['A2', 'A3'], 'ben', 1000);
  assert.equal(ben.ok, false);
  assert.deepEqual(!ben.ok && ben.gone, ['A2']);
  assert.deepEqual(viewFor(book, 'ben', 1000).taken, ['A1', 'A2']);
  assert.deepEqual(viewFor(book, 'ana', 1000).mine, ['A1', 'A2']);
  // Ana's hold runs out, so Ben gets the seat.
  assert.ok(hold(book, ['A2'], 'ben', holdMs + 1).ok);
  release(book, 'ben');
  assert.deepEqual(viewFor(book, 'ana', holdMs + 2).taken, []);
});

test('only held seats can be booked, and booked seats stay taken for everyone else', () => {
  const book = newBook();
  assert.equal(confirm(book, 'ana', 0).ok, false);
  hold(book, ['B4'], 'ana', 0);
  hold(book, ['B5'], 'ana', 10);
  assert.deepEqual(viewFor(book, 'ana', 20).mine, ['B5'], 'a new hold replaces the last one');
  assert.equal(confirm(book, 'ana', holdMs + 100).ok, false, 'a hold that ran out can’t be booked');
  hold(book, ['B5'], 'ana', holdMs + 200);
  assert.deepEqual(confirm(book, 'ana', holdMs + 300), { ok: true, seats: ['B5'] });
  assert.deepEqual(viewFor(book, 'ben', holdMs * 10).taken, ['B5']);
  assert.deepEqual(viewFor(book, 'ana', holdMs * 10).booked, ['B5']);
  assert.equal(hold(book, ['B5'], 'ben', holdMs * 10).ok, false);
});

test('any row or column can be removed with its ✕, and rows named in order close the gap', async () => {
  const { removeRowAt, removeColumnAt } = await import('../src/core/seatPlans.ts');
  const plan: SeatPlan = { id: 'p', name: 'Screen 1', kind: 'cinema', prices: { regular: 1000 }, decks: [{ name: 'Seats', prefix: '', rows: [{ label: 'A', cells: 'sss' }, { label: 'B', cells: 's.s' }, { label: 'C', cells: 'sss' }] }] };
  const noB = removeRowAt(plan, 0, 1);
  assert.deepEqual(noB.decks[0]!.rows.map((row) => row.label), ['A', 'B']);
  assert.equal(noB.decks[0]!.rows[1]!.cells, 'sss');
  const custom = { ...plan, decks: [{ ...plan.decks[0]!, rows: plan.decks[0]!.rows.map((row, i) => ({ ...row, label: ['VIP', 'A', 'B'][i]! })) }] };
  assert.deepEqual(removeRowAt(custom, 0, 0).decks[0]!.rows.map((row) => row.label), ['A', 'B']);
  assert.deepEqual(removeColumnAt(plan, 0, 1).decks[0]!.rows.map((row) => row.cells), ['ss', 'ss', 'ss']);
  const one: SeatPlan = { ...plan, decks: [{ ...plan.decks[0]!, rows: [{ label: 'A', cells: 's' }] }] };
  assert.equal(removeRowAt(one, 0, 0).decks[0]!.rows.length, 1);
  assert.equal(removeColumnAt(one, 0, 0).decks[0]!.rows[0]!.cells, 's');
});

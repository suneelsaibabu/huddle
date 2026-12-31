import test from 'node:test';
import assert from 'node:assert/strict';
import { makeGroups } from './groups.mjs';
import { makeSplits } from './splits.mjs';

const setup = () => {
  let at = Date.parse('2026-12-31T12:00:00Z');
  const sent = [];
  const groups = makeGroups({ now: () => at, judge: async () => 'fine' });
  const splits = makeSplits({ groups, now: () => at, notify: (ids, alert) => sent.push({ ids, body: alert.body }) });
  const { group } = groups.create('me', { name: 'Goa trip', kind: 'Travel companions', about: 'x', myName: 'Suneel' });
  for (const [who, name] of [['ravi', 'Ravi'], ['asha', 'Asha'], ['sam', 'Sam']]) groups.join(who, { id: group.id, myName: name });
  return { groups, splits, id: group.id, sent, later: (ms) => { at += ms; } };
};
const keyOf = (view, name) => view.people.find((one) => one.name === name).key;

test('a bill with two payers, a guest, a line in the chat, and balances', () => {
  const { groups, splits, id } = setup();
  let view = splits.view('me', { id, currency: 'USD' });
  const [me, ravi, asha, sam] = ['Suneel', 'Ravi', 'Asha', 'Sam'].map((name) => keyOf(view, name));
  view = splits.add('me', { id, expense: { title: 'Dinner', amount: 10000, paid: { [me]: 6000, [ravi]: 4000 }, people: [me, ravi, asha, sam, 'new:Priya'], method: 'equal' } });
  assert.equal(view.balance, 4000);
  assert.ok(view.people.some((one) => one.name === 'Priya' && one.isGuest));
  assert.match(groups.messages('ravi', { id }).messages.at(-1).text, /Dinner · \$100\.00 · split 5 ways/);
  assert.equal(splits.add('me', { id, expense: { title: 'x', amount: 100, paid: { [me]: 50 }, people: [me], method: 'equal' } }).problem, 'What each person paid needs to add up to the total.');
  assert.ok(!JSON.stringify(view).includes('"ravi"'), 'no account ids');
});

test('a payment: the other person is told, can remove it, and Not paid makes it owed again quietly', () => {
  const { splits, id, sent } = setup();
  let view = splits.view('me', { id });
  const [me, ravi] = ['Suneel', 'Ravi'].map((name) => keyOf(view, name));
  splits.add('me', { id, expense: { title: 'Cab', amount: 2000, paid: { [me]: 2000 }, people: [me, ravi], method: 'equal' } });
  view = splits.settle('me', { id, from: ravi, to: me, amount: 1000, how: 'cash' });
  assert.equal(view.balance, 0);
  assert.ok(view.expenses[0].isSettled);
  assert.deepEqual(sent.at(-1).ids, ['ravi']);
  const ravisView = splits.view('ravi', { id });
  assert.ok(ravisView.payments[0].canReject);
  assert.equal(splits.reject('ravi', { id, payment: ravisView.payments[0].id }).balance, -1000, 'Ravi owes again');
  assert.deepEqual(sent.at(-1).ids, ['me'], 'the one who noted it is told');
  const again = splits.settle('me', { id, from: ravi, to: me, amount: 1000, how: 'online' });
  const count = sent.length;
  assert.equal(splits.unpay('me', { id, payment: again.payments[0].id }).balance, 1000);
  assert.equal(sent.length, count, 'no notification for Not paid');
});

test('edit history, delete and restore, repeating bills, reminders, and balances after leaving', () => {
  const { groups, splits, id, later } = setup();
  let view = splits.view('me', { id });
  const [me, ravi] = ['Suneel', 'Ravi'].map((name) => keyOf(view, name));
  view = splits.add('me', { id, expense: { title: 'Rent', amount: 100000, paid: { [me]: 100000 }, people: [me, ravi], method: 'equal', repeat: 'monthly', day: '2026-12-01' } });
  const rent = view.expenses.find((one) => one.title === 'Rent' && one.repeat);
  view = splits.edit('me', { id, expense: rent.id, changes: { title: 'Rent', amount: 120000, paid: { [me]: 120000 }, people: [me, ravi], method: 'equal', repeat: 'monthly', day: '2026-12-01' } });
  assert.match(view.expenses.find((one) => one.id === rent.id).history.at(-1).what, /\$1,000\.00 to \$1,200\.00/);
  assert.equal(splits.remove('me', { id, expense: rent.id }).balance, 0);
  assert.equal(splits.restore('me', { id, expense: rent.id }).balance, 60000);
  later(35 * 86_400_000);
  view = splits.view('me', { id });
  assert.equal(view.expenses.filter((one) => one.title === 'Rent').length, 3, 'January’s and February’s rent were added');
  assert.ok(splits.remind('me', { id, person: ravi }).reminded);
  assert.equal(splits.remind('me', { id, person: ravi }).problem, 'too-many', 'once a day');
  groups.leave('ravi', { id });
  const stays = splits.view('ravi', { id });
  assert.equal(stays.balance, -180000, 'the balance stays after leaving');
  assert.equal(stays.canChange, false);
  assert.equal(splits.mine('me').people[0].name, 'Ravi');
  assert.equal(splits.mine('me').total, 180000);
});

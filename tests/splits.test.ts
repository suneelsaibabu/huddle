import test from 'node:test';
import assert from 'node:assert/strict';
import { byWeights, netOf, nextRepeat, owedBy, pairwise, settledIDs, simplify, spotExpense, type Expense, type Payment } from '../src/core/splits.ts';

const sum = (values: Record<string, number>) => Object.values(values).reduce((a, b) => a + b, 0);

test('splits add up to the cent', () => {
  const equal = owedBy({ amount: 1000, people: ['a', 'b', 'c'], method: 'equal' });
  assert.ok('owe' in equal); assert.equal(sum(equal.owe), 1000); assert.deepEqual(Object.values(equal.owe).sort(), [333, 333, 334]);
  const percent = owedBy({ amount: 999, people: ['a', 'b'], method: 'percent', values: { a: 60, b: 40 } });
  assert.ok('owe' in percent); assert.equal(sum(percent.owe), 999);
  assert.ok('problem' in owedBy({ amount: 1000, people: ['a', 'b'], method: 'percent', values: { a: 60, b: 30 } }));
  const shares = owedBy({ amount: 3000, people: ['a', 'b'], method: 'shares', values: { a: 2, b: 1 } });
  assert.deepEqual('owe' in shares && shares.owe, { a: 2000, b: 1000 });
  assert.ok('problem' in owedBy({ amount: 3000, people: ['a', 'b'], method: 'exact', values: { a: 1000, b: 1000 } }));
  assert.equal(sum(byWeights(100, [['a', 1], ['b', 1], ['c', 1]])), 100);
});

test('the bill photo example: Ravi’s $5 item, then $45 four ways; tax and tip equally or by share', () => {
  const people = ['me', 'ravi', 'asha', 'sam'];
  const split = owedBy({ amount: 5000, people, method: 'items', items: [{ name: 'Mango lassi', price: 500, people: ['ravi'] }] });
  assert.deepEqual('owe' in split && split.owe, { me: 1125, ravi: 1625, asha: 1125, sam: 1125 });
  const withTip = owedBy({ amount: 6000, people: ['me', 'ravi'], method: 'items', items: [{ name: 'Steak', price: 4000, people: ['me'] }, { name: 'Salad', price: 1000, people: ['ravi'] }], tip: 1000, extrasBy: 'share' });
  assert.deepEqual('owe' in withTip && withTip.owe, { me: 4800, ravi: 1200 });
  const equalTip = owedBy({ amount: 6000, people: ['me', 'ravi'], method: 'items', items: [{ name: 'Steak', price: 4000, people: ['me'] }, { name: 'Salad', price: 1000, people: ['ravi'] }], tip: 1000 });
  assert.deepEqual('owe' in equalTip && equalTip.owe, { me: 4500, ravi: 1500 });
});

test('balances, two payers, simplifying, payments and settled bills', () => {
  const pizza: Expense = { id: 'p', amount: 10000, paid: { me: 6000, ravi: 4000 }, owe: { me: 2500, ravi: 2500, asha: 2500, sam: 2500 }, at: 1 };
  const net = netOf([pizza], []);
  assert.deepEqual(net, { me: 3500, ravi: 1500, asha: -2500, sam: -2500 });
  const fewest = simplify(net);
  assert.equal(fewest.reduce((all, one) => all + one.amount, 0), 5000);
  assert.ok(fewest.length <= 3);
  const pairs = pairwise([pizza], []);
  assert.deepEqual(pairs.find((one) => one.from === 'asha' && one.to === 'me')?.amount, 1500);
  const paid: Payment[] = [{ id: 'x', from: 'asha', to: 'me', amount: 2500, at: 2, status: 'ok' }, { id: 'y', from: 'sam', to: 'me', amount: 1000, at: 3, status: 'ok' }, { id: 'z', from: 'sam', to: 'ravi', amount: 1500, at: 4, status: 'ok' }];
  assert.ok(Object.values(netOf([pizza], paid)).every((cents) => cents === 0));
  assert.ok(settledIDs([pizza], paid).has('p'));
  assert.ok(!settledIDs([pizza], [{ ...paid[0]!, status: 'rejected' }]).has('p'), 'a removed payment counts again');
});

test('repeating bills and spotting a bill in a message', () => {
  assert.equal(nextRepeat('2026-01-31', 'monthly'), '2026-02-28');
  assert.equal(nextRepeat('2026-02-28', 'monthly', 31), '2026-03-31');
  assert.equal(nextRepeat('2026-12-28', 'weekly'), '2027-01-04');
  assert.deepEqual(spotExpense('I paid 40 for pizza'), { amount: 4000, title: 'Pizza' });
  assert.deepEqual(spotExpense('just spent ₹600 on dinner tonight'), { amount: 60000, title: 'Dinner' });
  assert.deepEqual(spotExpense('I paid $12.50 for the cab.'), { amount: 1250, title: 'Cab' });
  assert.equal(spotExpense('see you at 7 for dinner'), undefined);
});

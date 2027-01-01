import assert from 'node:assert/strict';
import test from 'node:test';
import { coinPacks, livePriceIn, livePrices, moneyText, priceOf, purchaseProblem, spendingLimitsIn, walletOf, hostDays, callsAreFree, type WalletRecord } from '../src/core/livePlans.ts';

const DAY = 86_400_000;
const fresh = (): WalletRecord => ({ coins: 0, skips: [], history: [] });

test('each country pays its own price for the plan and coins', () => {
  assert.deepEqual(priceOf('plan', 'IN'), { amount: 99, currency: 'INR' });
  assert.deepEqual(priceOf('plan', 'US'), { amount: 4.99, currency: 'USD' });
  assert.deepEqual(priceOf('plan', 'GB'), { amount: 3.99, currency: 'GBP' });
  assert.deepEqual(priceOf('plan', 'AE'), { amount: 19, currency: 'AED' });
  assert.deepEqual(priceOf('plan-year', 'IN'), { amount: 999, currency: 'INR' });
  assert.deepEqual(priceOf('plan-year', 'US'), { amount: 49.99, currency: 'USD' });
  for (const price of livePrices) assert.ok(price.year < price.month * 12 && price.year >= price.month * 9, `${price.id} yearly saves about two months`);
  assert.deepEqual(priceOf('coins-100', 'IN'), { amount: 49, currency: 'INR' });
  assert.deepEqual(priceOf('coins-500', 'US'), { amount: 4.95, currency: 'USD' });
  assert.equal(livePriceIn('ZZ').id, 'US', 'countries not listed pay US prices');
  assert.ok(coinPacks.every((pack, i) => i === 0 || pack.bonus / pack.coins > coinPacks[i - 1].bonus / coinPacks[i - 1].coins), 'bigger packs give more bonus');
  assert.equal(moneyText(99, 'INR', 'en-IN'), '₹99');
  assert.equal(spendingLimitsIn('US').length, 3);
});

test('the trial: unlimited until it starts, then 7 days, 10 skips a day and 5-minute calls', () => {
  const now = new Date(2026, 11, 27, 12).getTime();
  assert.equal(walletOf(fresh(), now, undefined, false).canCall, true);
  const record = { ...fresh(), trialStartedAt: now, skips: Array.from({ length: 10 }, (_, i) => now - i * 1000) };
  const wallet = walletOf(record, now, undefined, false);
  assert.equal(wallet.callMinutes, 5);
  assert.equal(wallet.canSkip, false);
  assert.equal(wallet.trial.skipsLeft, 0);
  assert.equal(walletOf(record, now + DAY, undefined, false).canSkip, true, 'skips come back the next day');
  const later = walletOf(record, now + 7 * DAY, undefined, false);
  assert.equal(later.canCall, false);
  assert.equal(later.canFollow, false);
  const planned = walletOf({ ...record, plan: { until: now + 8 * DAY, country: 'US' } }, now + 7 * DAY, undefined, false);
  assert.equal(planned.canCall && planned.canSkip && planned.canFollow, true);
  assert.equal(planned.callMinutes, undefined, 'no call time limit with Plus');
});

test('a purchase that would pass the monthly spending limit is stopped', () => {
  const now = new Date(2026, 11, 27).getTime();
  const record: WalletRecord = { ...fresh(), limit: 5, currency: 'USD', history: [{ id: 'a', item: 'plan', amount: 4.99, currency: 'USD', at: now - 1000 }] };
  assert.match(purchaseProblem(record, 'coins-100', now, 'US') ?? '', /spending limit/);
  assert.equal(purchaseProblem({ ...record, history: [{ ...record.history[0], at: new Date(2026, 10, 30).getTime() }] }, 'coins-100', now, 'US'), undefined, 'last month doesn’t count');
});

test('bought skips count after the day’s free ones, and Plus calls have no time limit', () => {
  const now = new Date(2026, 5, 10, 12).getTime();
  const used: WalletRecord = { ...fresh(), trialStartedAt: now - DAY, skips: Array.from({ length: 10 }, (_, i) => now - i * 1000) };
  assert.equal(walletOf(used, now, undefined, false).canSkip, false);
  const bought = walletOf({ ...used, boughtSkips: 3 }, now, undefined, false);
  assert.equal(bought.canSkip, true);
  assert.equal(bought.trial.skipsLeft, 3);
  assert.equal(walletOf({ ...fresh(), plan: { until: now + DAY, country: 'US' } }, now, undefined, false).callMinutes, undefined);
});

test('calls are free for callers for now: no trial end, no skip limit, no call time limit', () => {
  assert.equal(callsAreFree, true);
  const record: WalletRecord = { trialStartedAt: 1_000, coins: 0, skips: Array.from({ length: 30 }, () => 50 * DAY), history: [] };
  const wallet = walletOf(record, 50 * DAY);
  assert.equal(wallet.canCall && wallet.canSkip && wallet.canFollow, true);
  assert.equal(wallet.callMinutes, undefined);
});

test('a host gets 15 free days from their first live', () => {
  assert.equal(hostDays(undefined, 0).isStarted, false);
  assert.equal(hostDays(undefined, 0).daysLeft, 15);
  const start = 10 * DAY;
  assert.equal(hostDays(start, start + DAY / 2).daysLeft, 15);
  assert.equal(hostDays(start, start + 3 * DAY).daysLeft, 12);
  assert.equal(hostDays(start, start + 15 * DAY).isOver, true);
  assert.equal(hostDays(start, start + 15 * DAY).daysLeft, 0);
});

test('a payment splits between the app store, the host and Huddle, and adds up', async () => {
  const { paymentSplit, hostShare, hostEarns, withdrawMinimum, coinsWorth } = await import('../src/core/livePlans.ts');
  const split = paymentSplit(0.99);
  assert.deepEqual(split, { store: 0.15, host: 0.5, huddle: 0.34 });
  assert.equal(Math.round((split.store + split.host + split.huddle) * 100) / 100, 0.99);
  assert.equal(hostShare, 0.51);
  assert.equal(hostEarns(100), 51);
  assert.equal(withdrawMinimum('US'), 10);
  assert.equal(withdrawMinimum('IN'), 490);
  assert.equal(coinsWorth(1000, 'US'), 9.9);
});

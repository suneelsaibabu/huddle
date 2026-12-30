import test from 'node:test';
import assert from 'node:assert/strict';
import { aiMoneySection } from './ownerStats.mjs';

test('AI money: paying people profit after the store share, free people cost a month, credit left and what to keep', () => {
  const html = aiMoneySection({
    month: '2027-01', kinds: { paying: { dollars: 1, people: 2 }, free: { dollars: 3, people: 10 }, owner: { dollars: 0.5, people: 1 } },
    paidIn: { dollars: 9.98, buys: 2, otherCurrency: 0 }, days: { '2027-01-01': 2, '2027-01-02': 3, '2026-12-31': 1 },
  }, { credit: 25, since: '2027-01-01', today: '2027-01-10' });
  assert.match(html, /\$8\.48/, '9.98 less 15%');
  assert.match(html, /Profit from paying people/);
  assert.match(html, /\$7\.48/, 'kept 8.48 − AI cost 1');
  assert.match(html, /\$9\.30/, 'free: $3 in 10 days is about $9.30 in a 31-day month');
  assert.match(html, /\$20\.00/, 'credit $25 − $5 spent since Jan 1');
  assert.match(html, /\$19\.38/, 'keep a month of AI ($15.50) + 25%');
});

test('services list: what each costs, codes and minutes used, and warnings when a trial or renewal is near', async () => {
  const { servicesSection } = await import('./ownerStats.mjs');
  const html = servicesSection({ video: { hasVideo: true, minutes: 4000, freeMinutes: 5000 }, aiMonth: 3.5, codes: 12, keys: { twilio: true }, today: '2027-01-10' });
  assert.match(html, /12 codes this month/);
  assert.match(html, /1000 of 5000 free minutes left/);
  assert.match(html, /Trial ends in 18 days/);
  assert.match(html, /Low: add a paid plan/);
  assert.match(html, /\$3\.50 this month/);
});

test('business tracking: a month picked in the dropdown, profit = kept after the store, less AI and fixed costs', async () => {
  const { businessSection, fixedMonthly } = await import('./ownerStats.mjs');
  const usageMonth = { daily: [{ date: '2027-01-01', active: 5, new: 5, cents: 1000 }, { date: '2027-01-02', active: 4, new: 1, cents: 0 }], people: 6, months: ['2026-12', '2027-01'] };
  const html = businessSection({ month: '2027-01', usageMonth, aiDays: { '2027-01-01': 1, '2027-01-02': 2 } });
  const fixed = (Object.values(fixedMonthly).reduce((a, b) => a + b, 0) / 31) * 2;
  const profit = 10 * 0.85 - 3 - fixed;
  assert.ok(html.includes(`$${Math.abs(profit).toFixed(2)}`));
  assert.match(html, /<option value="2026-12">December 2026/);
  assert.match(html, /selected>January 2027/);
});

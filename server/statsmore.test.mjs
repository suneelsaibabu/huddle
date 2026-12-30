import test from 'node:test';
import assert from 'node:assert/strict';
import { countriesSection, funnelSection, goalsSection, growthSection, makeGoals, weeklySummary } from './statsMore.mjs';
import { makeHealth } from './health.mjs';
import { makeUsage } from './usage.mjs';

test('Plus: started, cancelled, still on after a month, free to paid and days before paying', () => {
  const html = growthSection({ plus: { months: { '2027-01': { started: 4, cancelled: 1, firstPaid: 2, daysToPay: 6 } }, payingNow: 3, after1: { started: 4, still: 3 }, after3: { started: 0, still: 0 }, people: 40 }, month: '2027-01', moneyCents: 2000, people: 40 });
  assert.match(html, /75%/, '3 of 4 still on Plus after a month');
  assert.match(html, /3\.0/, '6 days over 2 people');
  assert.match(html, /\$0\.50/, '$20 over 40 people');
});

test('funnel and countries from what phones send: first-day steps and money by country', () => {
  let clock = Date.parse('2027-01-05T10:00:00Z');
  const usage = makeUsage({ now: () => clock });
  usage.record('phone-1', { since: '2027-01-05', isNew: true, country: 'IN', events: { chats: 1, messages: 2 }, money: [{ kind: 'plus', cents: 199 }] });
  usage.record('phone-2', { since: '2027-01-05', isNew: true, country: 'US', events: { chats: 1 } });
  clock += 86_400_000;
  usage.record('phone-1', { since: '2027-01-05', country: 'IN', events: { askAI: 1 } });
  const month = usage.month('2027-01');
  assert.deepEqual(month.funnel, { newPeople: 2, firstDay: { chats: 2, messages: 1 }, backNext: 1 });
  assert.equal(month.countries.IN.cents, 199);
  assert.match(funnelSection({ funnel: month.funnel }), /Came back the next day<\/span><span>1 · 50%/);
  assert.match(countriesSection({ countries: month.countries }), /IN/);
});

test('goals are saved from the form and shown as progress', () => {
  const goals = makeGoals({});
  goals.set(new URLSearchParams('people=100&paying=10&profit=50'));
  assert.deepEqual(goals.get(), { people: 100, paying: 10, profit: 50 });
  assert.match(goalsSection({ goals: goals.get(), people: 25, paying: 5, profit: 10 }), /25 of 100 · 25%/);
});

test('health counts errors and slow answers; the Monday email lists warnings', () => {
  const health = makeHealth();
  health.seen(200, 200); health.seen(15_000, 502);
  assert.deepEqual(health.report().days[0].errors, 1);
  assert.equal(health.report().days[0].slow, 1);
  const text = weeklySummary({ week: '2027-01-11', people: 12, newPeople: 3, moneyIn: 10, ai: 2, profit: 4.5, payingNow: 2, videoLeft: 900, warnings: ['LiveKit: only 900 free video minutes left this month.'] });
  assert.match(text, /People using Huddle: 12 \(3 new\)/);
  assert.match(text, /Needs you:\n- LiveKit/);
});

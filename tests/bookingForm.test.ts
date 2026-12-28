import assert from 'node:assert/strict';
import test from 'node:test';
import {
  addField, answerLines, answersCents, answersProblem, bookingFrom, changeField, formFor, formProblem, moveField, removeField, startAnswers, startHour, tidyForm, type BookingForm,
} from '../src/core/bookingForm.ts';
import { usualRules } from '../src/core/bookings.ts';
import { businessKinds } from '../src/core/business.ts';

test('every kind of business starts with a form that asks how many people and is ready to save', () => {
  for (const kind of businessKinds) {
    const form = formFor(kind);
    assert.ok(form.people.label && form.people.min >= 1 && form.people.max >= form.people.min, kind);
    assert.equal(formProblem(form), undefined, kind);
  }
  assert.ok(formFor('Cinema').fields.some((item) => item.kind === 'extras' && item.options.some((choice) => /popcorn/i.test(choice.name))));
  assert.ok(formFor('Airline').fields.some((item) => /insurance/i.test(item.label)));
});

test('a business adds, renames, moves and removes its own questions', () => {
  let form: BookingForm = { people: { label: 'Guests', min: 1, max: 6 }, fields: [] };
  form = addField(form, 'choice');
  form = addField(form, 'yesno');
  const [choice, yesno] = form.fields;
  form = changeField(form, choice!.id, { label: 'Seating', options: [{ id: 'in', name: 'Indoor' }, { id: 'out', name: 'Outdoor', cents: 500 }] });
  form = moveField(form, yesno!.id, -1);
  assert.deepEqual(form.fields.map((item) => item.kind), ['yesno', 'choice']);
  assert.equal(removeField(form, yesno!.id).fields.length, 1);
  assert.equal(formProblem(changeField(form, choice!.id, { options: [{ id: 'x', name: '  ' }] })), 'Give “{field}” at least one option.');
  assert.equal(formProblem({ ...form, siteOnly: true }), 'Add your booking page’s link to send customers there.');
  assert.equal(formProblem({ ...form, siteLink: 'http://not-safe.example' }), 'Use your booking page’s https link.');
});

test('saving tidies names and prices and drops empty options', () => {
  const form = tidyForm({ people: { label: '  Tickets ', min: 0, max: 99 }, fields: [{ id: 'f', kind: 'extras', label: ' Food ', options: [{ id: 'a', name: 'Popcorn', cents: 600.4 }, { id: 'b', name: ' ' }, { id: 'c', name: 'Drink', cents: -5 }] }] });
  assert.deepEqual(form.people, { label: 'Tickets', min: 1, max: 50 });
  assert.deepEqual(form.fields[0]!.options, [{ id: 'a', name: 'Popcorn', cents: 600 }, { id: 'c', name: 'Drink' }]);
});

test('customers must answer what’s required, and the total counts per-person prices for everyone', () => {
  const form = formFor('Airline');
  const [from, to, cabin, extras, , insurance] = form.fields;
  let answers = { ...startAnswers(form), people: 2 };
  assert.deepEqual(answersProblem(form, answers), { text: 'Pick {field}.', values: { field: 'From' } }, 'where from and to come first');
  answers = { ...answers, picks: { [from!.id]: 'Dallas', [to!.id]: 'Hyderabad' } };
  assert.deepEqual(answersProblem(form, answers), { text: 'Pick {field}.', values: { field: 'Cabin' } });
  const premium = cabin!.options.find((choice) => choice.name === 'Premium economy')!;
  const bag = extras!.options.find((choice) => choice.name === 'Checked bag')!;
  answers = { ...answers, picks: { ...answers.picks, [cabin!.id]: premium.id, [extras!.id]: { [bag.id]: 3 }, [insurance!.id]: true } };
  assert.equal(answersProblem(form, answers), undefined);
  // Premium economy and insurance for each of 2 passengers, and the 3 bags asked for: 2 × 120 + 2 × 25 + 3 × 35.
  assert.equal(answersCents(form, answers), (2 * 120 + 2 * 25 + 3 * 35) * 100);
  assert.ok(answerLines(form, answers).includes('Travel insurance: Yes'));
  assert.ok(answerLines(form, answers).includes('From: Dallas'));
  assert.deepEqual(answersProblem(form, { ...answers, people: 12 }), { text: 'Pick from {min} to {max}.', values: { min: 1, max: 9 } });
});

test('the time picked becomes the booking’s start, kept in My bookings with the business’s rules', () => {
  const form = formFor('Restaurant');
  const times = form.fields.find((item) => item.kind === 'times')!;
  const answers = { people: 4, day: 1, picks: { [times.id]: times.options.find((choice) => choice.name === '7:00 PM')!.id } };
  assert.equal(startHour(form, answers), 19);
  const now = new Date(2026, 11, 24, 10, 0);
  const booking = bookingFrom(form, answers, { id: 'restaurant', name: 'Thistle & Tamarind', kind: 'Restaurant', rules: usualRules }, now, 'HB2345');
  assert.equal(booking.kind, 'table');
  assert.equal(booking.people, 4);
  assert.equal(new Date(booking.startsAt).getDate(), 25);
  assert.equal(new Date(booking.startsAt).getHours(), 19);
  assert.match(booking.detail, /Guests: 4/);
});

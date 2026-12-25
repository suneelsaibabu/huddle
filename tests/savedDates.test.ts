import assert from 'node:assert/strict';
import test from 'node:test';
import { dueToday, nextOn, tidyDate, wishAsk, type SavedDate } from '../src/core/savedDates.ts';

const mom: SavedDate = { id: 'm', kind: 'Birthday', name: 'Mom', month: 3, day: 14, chatID: 'c', askFirst: false };

test('a date needs a name, a chat and a real day', () => {
  assert.ok('problem' in tidyDate({ ...mom, name: ' ' }));
  assert.ok('problem' in tidyDate({ ...mom, day: 32 }));
  assert.ok('problem' in tidyDate({ ...mom, chatID: '' }));
  assert.ok(!('problem' in tidyDate({ ...mom, month: 2, day: 29 })));
});

test('a wish is due once a year, on the day, and festivals follow their own date', () => {
  assert.deepEqual(dueToday([mom], new Date(2027, 2, 14, 9)).map((date) => date.id), ['m']);
  assert.deepEqual(dueToday([{ ...mom, doneYear: 2027 }], new Date(2027, 2, 14, 9)), []);
  const diwali: SavedDate = { ...mom, id: 'd', kind: 'Festival', name: 'Diwali', festival: 'Diwali', month: 1, day: 1 };
  assert.equal(dueToday([diwali], new Date(2027, 9, 29)).length, 1);
  assert.equal(dueToday([diwali], new Date(2026, 9, 29)).length, 0);
  const leap = { ...mom, month: 2, day: 29 };
  assert.equal(dueToday([leap], new Date(2027, 1, 28)).length, 1);
  assert.equal(nextOn(mom, new Date(2027, 2, 15))?.getFullYear(), 2028);
});

test('the wish ask names the person, the language and the note', () => {
  assert.match(wishAsk({ ...mom, note: 'turning 60' }, 'Telugu', 'Ana'), /birthday wish for Mom[\s\S]*turning 60[\s\S]*Telugu/);
});

test('a wish goes out at 12:00 AM on the day where its person lives', () => {
  const july12 = { ...mom, month: 7, day: 12, timeZone: 'Asia/Kolkata' };
  // 11:59 PM on 11 July in India is 18:29 UTC; 12:00 AM on 12 July is 18:30 UTC.
  assert.equal(dueToday([july12], new Date(Date.UTC(2027, 6, 11, 18, 29))).length, 0);
  assert.equal(dueToday([july12], new Date(Date.UTC(2027, 6, 11, 18, 30))).length, 1);
  assert.equal(dueToday([{ ...july12, timeZone: 'America/Chicago' }], new Date(Date.UTC(2027, 6, 12, 4, 59))).length, 0);
  assert.equal(dueToday([{ ...july12, timeZone: 'America/Chicago' }], new Date(Date.UTC(2027, 6, 12, 5, 0))).length, 1);
});

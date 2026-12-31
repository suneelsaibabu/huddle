import test from 'node:test';
import assert from 'node:assert/strict';
import { dayBounds, dayIn, localDay } from '../src/core/chatDay.ts';

// 2026-12-31 10:00 in India (UTC+5:30), a Thursday.
const now = Date.parse('2026-12-31T04:30:00Z');
const india = 330;

test('a chat question names a day in the person’s own time zone', () => {
  assert.equal(localDay(now, india), '2026-12-31');
  assert.equal(localDay(now, -360), '2026-12-30', 'still yesterday in Dallas');
  assert.equal(dayIn('summarize today', now, india), '2026-12-31');
  assert.equal(dayIn('what did we say yesterday?', now, india), '2026-12-30');
  assert.equal(dayIn('summary of Dec 28', now, india), '2026-12-28');
  assert.equal(dayIn('what happened on 28th December', now, india), '2026-12-28');
  assert.equal(dayIn('what did he send on 12/25', now, india), '2026-12-25');
  assert.equal(dayIn('25/12 messages', now, india), '2026-12-25');
  assert.equal(dayIn('what about 2026-11-03', now, india), '2026-11-03');
  assert.equal(dayIn('on Monday', now, india), '2026-12-28');
  assert.equal(dayIn('last thursday', now, india), '2026-12-24', 'the one before today');
  assert.equal(dayIn('Jan 5', now, india), '2026-01-05', 'a day that hasn’t come yet this year means last year');
  assert.equal(dayIn('what did he say about the trip', now, india), undefined);
  const { start, end } = dayBounds('2026-12-31', india);
  assert.equal(new Date(start).toISOString(), '2026-12-30T18:30:00.000Z');
  assert.equal(end - start, 86_400_000);
});

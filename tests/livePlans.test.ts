import { test } from 'node:test';
import assert from 'node:assert/strict';
import { applyEvent, emptyRoom, envelope } from '../src/core/room.ts';
import { agreedPick, planBooking } from '../src/core/livePlans.ts';
import { alexNext } from '../src/core/demoFriend.ts';

const at = Date.UTC(2026, 11, 25, 12);
const theaters = [{ name: 'Cinemark Legacy', address: '7201 Central Expy, Plano', times: ['3:00 PM', '6:35 PM'], tickets: 'https://example.com/buy' }];
const start = () => {
  let room = applyEvent(applyEvent(emptyRoom, envelope('ana', { type: 'joined', name: 'Ana' }, at)), envelope('ben', { type: 'joined', name: 'Ben' }, at));
  room = applyEvent(room, envelope('ana', { type: 'openPlan', plan: { id: 'p1', kind: 'movie', title: 'Dune: Part Three', day: '2026-12-25', theaters } }, at));
  return room;
};

test('friends pick the same real showtime, then one marks it booked for both', () => {
  let room = start();
  assert.equal(room.messages.at(-1)!.body.kind, 'livePlan');
  room = applyEvent(room, envelope('ana', { type: 'pickPlanTime', planID: 'p1', theater: 0, time: '6:35 PM' }, at + 1));
  room = applyEvent(room, envelope('ana', { type: 'markPlanBought', planID: 'p1' }, at + 2));
  assert.equal(room.plans![0]!.bought, undefined, 'not before both agree');
  room = applyEvent(room, envelope('ben', { type: 'pickPlanTime', planID: 'p1', theater: 0, time: '9:99 PM' }, at + 3));
  assert.equal(room.plans![0]!.picks.ben, undefined, 'a time the theater lacks is ignored');
  room = applyEvent(room, envelope('ben', { type: 'pickPlanTime', planID: 'p1', theater: 0, time: '6:35 PM' }, at + 4));
  room = applyEvent(room, envelope('ben', { type: 'setPlanTickets', planID: 'p1', count: 3 }, at + 5));
  assert.deepEqual(agreedPick(room.plans![0]!, ['ana', 'ben']), { theater: 0, time: '6:35 PM' });
  room = applyEvent(room, envelope('ben', { type: 'markPlanBought', planID: 'p1', code: 'ABC123', totalCents: 4200 }, at + 6));
  const plan = room.plans![0]!;
  assert.deepEqual(plan.bought, { by: 'ben', at: at + 6, code: 'ABC123', totalCents: 4200 });
  const forAna = planBooking(plan, ['ana', 'ben'], { me: 'ana', payerName: 'Ben', sessionID: 's' })!;
  assert.deepEqual([forAna.code, forAna.businessName, forAna.people, forAna.group?.paidByMe, forAna.siteLink], ['ABC123', 'Cinemark Legacy', 3, false, 'https://example.com/buy']);
  assert.equal(new Date(forAna.startsAt).getHours(), 18);
});

test('demo Alex matches the person\'s time', () => {
  let room = start();
  room = applyEvent(room, envelope('ana', { type: 'pickPlanTime', planID: 'p1', theater: 0, time: '3:00 PM' }, at + 1));
  const next = alexNext(room, 'ana', 'ben');
  assert.deepEqual(next[0], { type: 'pickPlanTime', planID: 'p1', theater: 0, time: '3:00 PM' });
});

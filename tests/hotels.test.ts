import assert from 'node:assert/strict';
import test from 'node:test';
import { checkBeforeBooking, providersFor, roomsFor, roomsLeft, setRooms, type HotelOffer, type HotelProvider } from '../src/core/hotels.ts';

const offer: HotelOffer = { providerID: 'x', offerID: 'o', hotel: 'H', city: 'Austin', checkIn: '2027-01-10', nights: 2, guests: 2, cents: 20000 };
const provider = (recheck: HotelProvider['recheck'], regions: HotelProvider['regions'] = 'worldwide', id = 'x'): HotelProvider =>
  ({ id, name: id, regions, isLive: true, search: async () => [offer], recheck });

test('a room is checked again right before booking', async () => {
  assert.deepEqual(await checkBeforeBooking(provider(async () => ({ isAvailable: true, cents: 20000 })), offer), { ok: true, cents: 20000 });
  assert.match((await checkBeforeBooking(provider(async () => ({ isAvailable: false, cents: 0 })), offer) as { problem: string }).problem, /just taken/);
  assert.equal((await checkBeforeBooking(provider(async () => ({ isAvailable: true, cents: 21000 })), offer) as { cents: number }).cents, 21000);
  assert.match((await checkBeforeBooking(provider(async () => { throw new Error('down'); }), offer) as { problem: string }).problem, /Couldn’t reach/);
});

test('India tries its own supplier first, and only live ones are used', () => {
  const all = [provider(async () => ({ isAvailable: true, cents: 1 }), 'worldwide', 'world'), provider(async () => ({ isAvailable: true, cents: 1 }), 'IN', 'india')];
  assert.deepEqual(providersFor('IN', all).map((item) => item.id), ['india', 'world']);
  assert.deepEqual(providersFor('US', all).map((item) => item.id), ['world']);
  assert.deepEqual(providersFor('US'), [], 'none are live until Huddle adds their keys');
});

test('a small hotel sets its rooms per day, and bookings take them', () => {
  let rooms = setRooms({ usual: 5, byDay: {} }, 2, '2027-01-10');
  assert.equal(roomsLeft(rooms, '2027-01-10', 1), 1);
  assert.equal(roomsLeft(rooms, '2027-01-11', 1), 4);
  rooms = setRooms(rooms, 5, '2027-01-10');
  assert.deepEqual(rooms.byDay, {});
  assert.equal(roomsFor(3), 2);
});

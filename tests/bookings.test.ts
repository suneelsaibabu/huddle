import assert from 'node:assert/strict';
import test from 'node:test';
import {
  Bookings, bookingAskIn, cancelTerms, changeExtra, changeLines, changeTerms, isAisle, isProposal, isSeatTaken, layouts, menus, moneyLine, priceOf, rulesFor, rulesText,
  sampleInbox, seatParts, seatProblem, suggestSeats, toggleSeat, type MyBooking,
} from '../src/core/bookings.ts';

const hour = 3_600_000;
const now = new Date('2026-12-23T12:00:00').getTime();
const flight = (startsIn = 72, overrides: Partial<MyBooking> = {}): MyBooking => ({
  code: 'BF1234', businessID: 'airline', businessName: 'Bluefern Air', kind: 'flight', title: 'Austin to Denver', detail: 'BF 122', startsAt: now + startsIn * hour, bookedAt: now - hour,
  people: 1, seats: ['12A'], layout: 'plane', seatKey: 'BF 122@1', extras: [], menu: menus.airline, baseCents: 16800, rules: rulesFor('airline'), paidCents: 16800, status: 'upcoming', history: [], ...overrides,
});
const movie = (startsIn = 30, overrides: Partial<MyBooking> = {}): MyBooking => ({
  ...flight(startsIn), code: 'HD-ABC123', businessID: 'cinema', businessName: 'Starline Cinemas', kind: 'movie', title: 'Midnight Harbor', detail: '', people: 2,
  seats: ['G7', 'G8'], layout: 'cinema', seatKey: 'midnight-harbor/starline/7:15 PM', menu: menus.cinema, baseCents: 3200, rules: rulesFor('cinema'), paidCents: 3200, ...overrides,
});

test('seat maps: rows, aisles, taken seats and picking', () => {
  const plane = layouts.plane;
  assert.deepEqual(seatParts(plane, '12C'), { row: '12', column: 'C' });
  assert.deepEqual(seatParts(plane, '1A'), { row: '1', column: 'A' });
  assert.equal(seatParts(plane, '21A'), undefined);
  assert.ok(isAisle(plane, '7C') && isAisle(plane, '7D') && !isAisle(plane, '7A'));
  assert.ok(isAisle(layouts.cinema, 'G3') && isAisle(layouts.cinema, 'G4') && isAisle(layouts.cinema, 'G11') && !isAisle(layouts.cinema, 'G7'));
  assert.deepEqual([layouts.cinema.rows.length, layouts.cinema.columns.length], [10, 14], 'a full hall');
  const taken = plane.rows.flatMap((row) => plane.columns.map((column) => `${row}${column}`)).filter((seat) => isSeatTaken(plane, 'BF 122@1', seat));
  assert.ok(taken.length > 10 && taken.length < 80, 'some seats are taken, most are free');
  assert.equal(isSeatTaken(plane, 'BF 122@1', taken[0]), true, 'the same on every phone');
  // A taken seat can't be picked, and only as many as there are people.
  assert.deepEqual(toggleSeat(plane, 'BF 122@1', [], taken[0], 1), []);
  const free = plane.rows.flatMap((row) => plane.columns.map((column) => `${row}${column}`)).filter((seat) => !isSeatTaken(plane, 'BF 122@1', seat));
  assert.deepEqual(toggleSeat(plane, 'BF 122@1', [free[0]], free[1], 1), [free[1]]);
  assert.deepEqual(toggleSeat(plane, 'BF 122@1', [free[0], free[1]], free[1], 2), [free[0]]);
});

test('prices add seat extras and food', () => {
  assert.equal(priceOf(flight()), 16800);
  assert.equal(priceOf(flight(72, { seats: ['2A'] })), 16800 + 2500, 'extra legroom row');
  assert.equal(priceOf(flight(72, { extras: [{ id: 'meal', count: 1 }, { id: 'bag', count: 1 }] })), 16800 + 1200 + 3500);
  assert.deepEqual(changeExtra(menus.cinema, [], 'popcorn', 2), [{ id: 'popcorn', count: 2 }]);
  assert.deepEqual(changeExtra(menus.cinema, [{ id: 'popcorn', count: 1 }], 'popcorn', -1), []);
  assert.deepEqual(changeExtra(menus.cinema, [], 'caviar', 1), [], 'only what is on the menu');
});

test('cancelling follows the business’s rules: free, a fee, then no refund', () => {
  // Bluefern: free until 24 h, then 50%, no refund in the last 3 h.
  assert.deepEqual(cancelTerms(flight(72), now), { feeCents: 0, diffCents: 0, payCents: 0, refundCents: 16800 });
  assert.deepEqual(cancelTerms(flight(10), now), { feeCents: 8400, diffCents: 0, payCents: 0, refundCents: 8400 });
  assert.deepEqual(cancelTerms(flight(2), now), { feeCents: 16800, diffCents: 0, payCents: 0, refundCents: 0 });
  assert.match(cancelTerms(flight(-1), now).problem!, /already started/);
  assert.match(cancelTerms(flight(72, { status: 'cancelled' }), now).problem!, /already cancelled/);
  assert.deepEqual(rulesText(rulesFor('airline')).map((line) => line.text), [
    'Free to cancel until {time} before.', 'After that, a {percent}% fee, and no refund in the last {time}.', 'Seats can change for free until {time} before, then for {fee}.', 'Changes close {time} before it starts.',
  ]);
  assert.deepEqual(moneyLine(cancelTerms(flight(10), now), 'Bluefern Air'), { text: 'You get {refund} back. {business} keeps a {fee} fee.', values: { refund: '$84', fee: '$84', business: 'Bluefern Air' } });
});

test('changing seats and food shows the difference and any fee first', () => {
  const free = suggestSeats(flight(), 'aisle')!;
  assert.equal(free.length, 1);
  assert.ok(isAisle(layouts.plane, free[0]) && !isSeatTaken(layouts.plane, 'BF 122@1', free[0]));
  // More than a day ahead, a seat change is free.
  const early = changeTerms(flight(72), { seats: free }, now);
  assert.equal(early.problem, undefined);
  assert.equal(early.payCents, free[0].match(/^[1-4][A-F]$/) ? 2500 : 0);
  // Within a day, Bluefern charges $10 to change seats.
  const late = changeTerms(flight(10), { seats: free }, now);
  assert.equal(late.feeCents, 1000);
  // Food can be added late without the seat fee.
  const meal = changeTerms(flight(10), { extras: [{ id: 'meal', count: 1 }] }, now);
  assert.deepEqual([meal.feeCents, meal.payCents, meal.refundCents], [0, 1200, 0]);
  assert.deepEqual(changeLines(flight(), { extras: [{ id: 'meal', count: 1 }] }), [{ text: 'Add {count} × {name}', values: { count: 1, name: 'Hot meal' } }]);
  // Taking food off gives money back, unless it's too late.
  const withMeal = flight(72, { extras: [{ id: 'meal', count: 1 }], paidCents: 18000 });
  assert.equal(changeTerms(withMeal, { extras: [] }, now).refundCents, 1200);
  assert.equal(changeTerms({ ...withMeal, startsAt: now + 2 * hour }, { extras: [] }, now).refundCents, 0);
  // Closed in the last hour, and taken seats can't be had.
  assert.match(changeTerms(flight(0.5), { extras: [{ id: 'meal', count: 1 }] }, now).problem!, /Changes closed/);
  const taken = layouts.plane.rows.map((row) => `${row}B`).find((seat) => isSeatTaken(layouts.plane, 'BF 122@1', seat))!;
  assert.deepEqual(seatProblem(flight(), [taken]), { text: 'Seat {seats} is taken.', values: { seats: taken } });
  assert.deepEqual(seatProblem(movie(), ['G1']), { text: 'Pick {count} seats.', values: { count: 2 } });
  assert.match(changeTerms(flight(), { seats: ['12A'] }, now).problem!, /what you have now/);
});

test('a group of two moves together, never split by an aisle', () => {
  const seats = suggestSeats(movie(), 'aisle')!;
  assert.equal(seats.length, 2);
  assert.ok(seats.some((seat) => isAisle(layouts.cinema, seat)));
  const [a, b] = seats.map((seat) => seatParts(layouts.cinema, seat)!);
  assert.equal(a.row, b.row);
  assert.equal(Math.abs(Number(a.column) - Number(b.column)), 1);
  const [low, high] = [a, b].map((seat) => Number(seat.column)).sort((x, y) => x - y);
  assert.ok(!(low === 3 && high === 4) && !(low === 11 && high === 12), 'not across the aisle');
  const front = suggestSeats(movie(), 'front')!;
  assert.equal(seatParts(layouts.cinema, front[0])!.row, 'A');
});

test('what a customer asks their AI about a booking', () => {
  const friday = new Date('2026-12-25T19:15:00').getTime();
  const list = [flight(72), movie(0, { startsAt: friday })];
  const at = new Date(now);
  assert.deepEqual(bookingAskIn('cancel Friday’s tickets', list, at), { kind: 'cancel', code: 'HD-ABC123' });
  assert.deepEqual(bookingAskIn('cancel my flight', list, at), { kind: 'cancel', code: 'BF1234' });
  assert.deepEqual(bookingAskIn('move me to an aisle seat on my flight', list, at), { kind: 'seats', wish: 'aisle', code: 'BF1234' });
  assert.deepEqual(bookingAskIn('add 2 popcorn to my movie', list, at), { kind: 'extra', code: 'HD-ABC123', extraID: 'popcorn', count: 2, remove: false });
  assert.deepEqual(bookingAskIn('add a hot meal to my booking', list, at), { kind: 'extra', code: 'BF1234', extraID: 'meal', count: 1, remove: false });
  assert.deepEqual(bookingAskIn('show my bookings', list, at), { kind: 'list' });
  for (const other of ['find a dentist near me', 'cancel', 'mute Maya', 'order pizza', 'movies tonight', 'add Alex to the group']) assert.equal(bookingAskIn(other, list, at), undefined, other);
  assert.equal(bookingAskIn('move me to an aisle seat', [], at), undefined, 'with no bookings, it is left to the rest of AI');
});

test('nothing changes until the customer confirms, and a changed fee means asking again', () => {
  let clock = now;
  const store = new Bookings({ changed: () => {}, now: () => clock, customer: () => 'Suneel' });
  store.add(flight(25));
  assert.equal(store.inbox[0].kind, 'booked');
  const proposal = store.propose('BF1234', 'cancel');
  assert.ok(isProposal(proposal));
  assert.equal(proposal.terms.refundCents, 16800);
  assert.equal(store.find('BF1234')!.status, 'upcoming', 'only shown, not done');
  // Two hours pass: it's now inside the fee window, so the shown refund no longer holds.
  clock += 2 * hour;
  assert.equal(store.canConfirm(proposal.id), false);
  assert.match(store.confirm(proposal.id)!.text, /changed since/);
  assert.equal(store.find('BF1234')!.status, 'upcoming');
  const again = store.propose('BF1234', 'cancel');
  assert.ok(isProposal(again) && again.terms.feeCents === 8400);
  assert.equal(store.confirm(again.id), undefined);
  const cancelled = store.find('BF1234')!;
  assert.equal(cancelled.status, 'cancelled');
  assert.equal(cancelled.paidCents, 8400);
  const entry = store.inboxFor('airline').at(-1)!;
  assert.deepEqual([entry.kind, entry.customer, entry.feeCents, entry.refundCents], ['cancelled', 'Suneel', 8400, 8400]);
  assert.match(store.confirm(again.id)!.text, /already answered/);
});

test('a change from AI is applied only as shown', () => {
  const store = new Bookings({ changed: () => {}, now: () => now });
  store.add(flight(72));
  const ask = bookingAskIn('move me to an aisle seat', store.all, new Date(now))!;
  const proposal = store.proposeFromAsk(ask);
  assert.ok(isProposal(proposal));
  assert.equal(proposal.lines[0].text, 'Seats {from} → {to}');
  store.decline(proposal.id);
  assert.deepEqual(store.find('BF1234')!.seats, ['12A'], 'declined: nothing changed');
  const yes = store.proposeFromAsk(ask);
  assert.ok(isProposal(yes));
  assert.equal(store.confirm(yes.id), undefined);
  assert.deepEqual(store.find('BF1234')!.seats, yes.change!.seats);
  assert.equal(store.find('BF1234')!.history.at(-1)!.text, 'Seats {from} → {to}');
});

test('group bookings kept in a chat change there, and only the payer can', () => {
  const kept = movie(30, { group: { sessionID: 's', cardID: 'c', paidByMe: false, payerName: 'Alex' } });
  const calls: string[] = [];
  const store = new Bookings({ changed: () => {}, now: () => now, elsewhere: () => [kept], applyElsewhere: (booking, proposal) => { calls.push(proposal.action); return booking.group!.paidByMe; } });
  const proposal = store.propose(kept.code, 'cancel');
  assert.ok(isProposal(proposal));
  assert.match(store.confirm(proposal.id)!.text, /Only the person who paid/);
  assert.deepEqual(calls, ['cancel']);
});

test('a business’s inbox shows samples worked out from its own rules', () => {
  const inbox = sampleInbox('mine', rulesFor('restaurant'), now);
  assert.equal(inbox.length, 3);
  assert.ok(inbox.every((entry) => entry.isSample));
  const [late, , early] = inbox;
  assert.ok(late.feeCents > 0 && late.refundCents < 6400, 'cancelled late: a fee');
  assert.deepEqual([early.feeCents, early.refundCents], [0, 4800], 'cancelled early: free');
});

// Booking in the businesses' chats and the Together Tab

import { AirlineChat, quoteCents } from '../src/core/airline.ts';
import { ShopChat, shops } from '../src/core/shops.ts';
import { applyEvent, emptyRoom, envelope, quoteFor, ticketBooking, totalCents, type MovieCard, type Room, type RoomEvent } from '../src/core/room.ts';
import { posterFor, sampleLogos } from '../src/core/pictures.ts';

test('a flight is booked with the seat and meal picked, and lands in My bookings', () => {
  const at = new Date(2026, 11, 23, 10, 0);
  const booked: MyBooking[] = [];
  const chat = new AirlineChat({ language: 'en', changed: () => {}, now: () => at, booked: (booking) => booked.push(booking) });
  assert.equal(chat.bookings[0].seats?.length, 1, 'the sample booking has a seat');
  chat.ask('Flights to Dallas Friday?', 'en');
  const options = chat.messages.at(-1)!.body;
  assert.ok(options.kind === 'flights');
  chat.pick(options.flights[0]);
  const quote = chat.quotes.at(-1)!;
  assert.equal(quote.seats.length, 1, 'a free seat is picked to start with');
  const free = layouts.plane.rows.map((row) => `${row}D`).find((seat) => !isSeatTaken(layouts.plane, `${quote.flight.number}@${quote.flight.departsAt}`, seat) && Number(seat.slice(0, -1)) <= 4)!;
  chat.pickSeat(quote.id, free);
  chat.changeExtra(quote.id, 'meal', 1);
  const ready = chat.quotes.at(-1)!;
  assert.deepEqual(ready.seats, [free]);
  assert.equal(quoteCents(ready), options.flights[0].price * 100 + 2500 + 1200, 'fare, extra legroom and a meal');
  chat.pickSeat(quote.id, free);
  assert.equal(chat.canApprove(chat.quotes.at(-1)!), false, 'no seat, no booking');
  chat.pickSeat(quote.id, free);
  chat.approve(quote.id, 'en');
  assert.equal(booked.length, 1);
  const [mine] = booked;
  assert.deepEqual([mine.seats, mine.extras, mine.paidCents, mine.kind, mine.picture], [[free], [{ id: 'meal', count: 1 }], quoteCents(ready), 'flight', sampleLogos.airline]);
  assert.equal(new Bookings({ changed: () => {} }).all.length, 0);
});

test('a table is booked with food ordered ahead; cancelling in chat points to My bookings', () => {
  const at = new Date(2026, 11, 23, 10, 0);
  const booked: MyBooking[] = [];
  const chat = new ShopChat(shops.find((shop) => shop.id === 'restaurant')!, { language: 'en', changed: () => {}, now: () => at, booked: (booking) => booked.push(booking) });
  chat.ask('Table for 4 on Friday', 'en');
  const items = chat.messages.at(-1)!.body;
  assert.ok(items.kind === 'items');
  chat.pick(items.items[1]);
  const quote = chat.quotes.at(-1)!;
  chat.changeExtra(quote.id, 'noodles', 2);
  chat.changeExtra(quote.id, 'stew', 1);
  chat.approve(quote.id, 'en');
  assert.equal(booked.length, 1);
  assert.deepEqual([booked[0].people, booked[0].kind, booked[0].paidCents, booked[0].extras], [4, 'table', 1400 * 2 + 2100, [{ id: 'noodles', count: 2 }, { id: 'stew', count: 1 }]]);
  assert.equal(new Date(booked[0].startsAt).getDay(), 5);
  chat.ask('cancel my booking', 'en');
  assert.equal(chat.messages.at(-1)!.body.kind, 'manage');
  // A drive-through order isn't a booking.
  const drive = new ShopChat(shops.find((shop) => shop.id === 'drive')!, { language: 'en', changed: () => {}, now: () => at, booked: (booking) => booked.push(booking) });
  drive.choosePlace('riverside', 'en');
  drive.ask('2 cheeseburgers', 'en');
  drive.approve(drive.quotes.at(-1)!.id, 'en');
  assert.equal(booked.length, 1);
});

test('movie tickets with a friend: snacks before the yes, then only the payer changes or cancels, the same on both phones', () => {
  const day = '2026-12-26';
  const show = 'midnight-harbor/starline/7:15 PM';
  const send = (room: Room, sender: string, event: RoomEvent, at = new Date('2026-12-23T12:00:00').getTime()) => applyEvent(room, envelope(sender, event, at));
  let room = [
    ['ana', { type: 'joined', name: 'Ana' }], ['ben', { type: 'joined', name: 'Ben' }],
    ['ana', { type: 'openCard', cardID: 'c', movieID: 'midnight-harbor', day }], ['ana', { type: 'pickShow', cardID: 'c', showID: show }], ['ben', { type: 'pickShow', cardID: 'c', showID: show }],
    ['ben', { type: 'changeSnack', cardID: 'c', snackID: 'popcorn', by: 1 }], ['ana', { type: 'changeSnack', cardID: 'c', snackID: 'drink', by: 1 }],
  ].reduce((next, [sender, event]) => send(next, sender as string, event as RoomEvent), emptyRoom);
  const movieCard = () => room.cards[0] as MovieCard;
  const quote = quoteFor(movieCard())!;
  assert.deepEqual(quote.snacks, [{ id: 'popcorn', count: 1 }, { id: 'drink', count: 1 }]);
  assert.equal(totalCents(quote), 3200 + 750 + 450);
  room = send(room, 'ben', { type: 'approveChoice', cardID: 'c', quote });
  room = send(room, 'ana', { type: 'approvePayment', cardID: 'c', quote });
  const booking = movieCard().booking!;
  assert.equal(booking.paidCents, 4400);
  const mine = ticketBooking(movieCard(), booking, { me: 'ana', payerName: 'Ana', sessionID: 's' });
  assert.deepEqual([mine.kind, mine.people, mine.startsAt, mine.paidCents, mine.picture], ['movie', 2, new Date('2026-12-26T19:15:00').getTime(), 4400, posterFor('midnight-harbor')]);
  // Ben didn't pay, so his change does nothing.
  const moved = suggestSeats(mine, 'aisle')!;
  room = send(room, 'ben', { type: 'changeTickets', cardID: 'c', seats: moved });
  assert.deepEqual(movieCard().booking!.quote.seats, ['G7', 'G8']);
  room = send(room, 'ana', { type: 'changeTickets', cardID: 'c', seats: moved });
  assert.deepEqual(movieCard().booking!.quote.seats, [...moved].sort());
  assert.match(JSON.stringify(room.messages.at(-1)!.body), /Seats changed/);
  // Two days ahead, cancelling is free under the cinema's rules: the full amount comes back.
  room = send(room, 'ana', { type: 'cancelTickets', cardID: 'c' });
  const after = ticketBooking(movieCard(), movieCard().booking!, { me: 'ben', payerName: 'Ana', sessionID: 's' });
  assert.deepEqual([after.status, after.paidCents, after.group?.paidByMe], ['cancelled', 0, false]);
});

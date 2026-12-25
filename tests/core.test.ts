import assert from 'node:assert/strict';
import test from 'node:test';
import { eventAskIn, sampleEvents, timesOf, type LiveEvent } from '../src/core/events.ts';
import { withFinders, huddleAssistant, spellingFix, type Assistant } from '../src/core/assistant.ts';
import { AIChat } from '../src/core/aiChat.ts';
import { dayLabel, isMovieAsk, isTaken, money, nextSaturday, searchMovies } from '../src/core/catalog.ts';
import { alexID, alexNext, demoFriends, demoHistory } from '../src/core/demoFriend.ts';
import { activeCard, applyEvent, emptyRoom, envelope, orderFor, quoteFor, rideQuoteFor, stageOf, totalCents, type RideCard, type Room, type RoomEvent } from '../src/core/room.ts';
import { chatCommandIn } from '../src/core/chatCommands.ts';
import { cardFor, defaultTopics, tidyTopics, viewpoints } from '../src/core/news.ts';
import { deliveryAt, isFoodAsk, restaurantIn } from '../src/core/food.ts';
import { placeAskIn, samplePlaces, searchLink, type Place } from '../src/core/places.ts';
import { moneyIn, regionIn } from '../src/core/countries.ts';
import { isRideAsk, rideAt, ridesFor, tripFrom, uberLink } from '../src/core/rides.ts';
import { answersLeft, count, countryPrices, countsFor, freePlan, placesLeft, plusPlans, priceLabels, topUpAnswers, type AIUse, pricesFor, pricesIn, usageToday } from '../src/core/aiLimit.ts';
import { AirlineChat, airlineAskIn, isFlightAsk } from '../src/core/airline.ts';
import { businesses, businessFor, businessPages, businessPlans, locationPlan, planOf, planPrice } from '../src/core/directory.ts';
import { ShopChat, shops } from '../src/core/shops.ts';
import { groupRequestIn, groupSearchIn, isSameGroupName, tidyGroupName } from '../src/core/groupName.ts';
import { findGroups, isRoute, routeCodes, sameGroup, sampleGroups } from '../src/core/groups.ts';
import { type Audience, adsFor, endOf, sampleVideoAds, videoAdsFor, interestsIn, interestsOf, sampleAds, usualAdChoices, type Ad } from '../src/core/ads.ts';
import { languageRequestIn } from '../src/core/languageRequest.ts';
import { moreLanguages } from '../src/core/moreLanguages.ts';
import { addLanguage, languages, translate, words } from '../src/core/language.ts';
import { commandIn, isSameName, languageOf, requestIn } from '../src/core/understand.ts';
import { ChatSession } from '../src/core/session.ts';
import { liveTransport, localTransport } from '../src/core/transport.ts';
import { makeServer } from '../server/server.mjs';

const cardID = 'card';
const evening = 'midnight-harbor/starline/7:15 PM';
const late = 'midnight-harbor/starline/10:20 PM';
const send = (room: Room, sender: string, event: RoomEvent) => applyEvent(room, envelope(sender, event));
const sendAll = (room: Room, events: [string, RoomEvent][]) => events.reduce((next, [sender, event]) => send(next, sender, event), room);
const card = (room: Room) => {
  const found = activeCard(room);
  assert.ok(found?.kind === 'movie');
  return found;
};
const ride = (room: Room) => {
  const found = activeCard(room);
  assert.ok(found?.kind === 'ride');
  return found;
};

/** Ana opened the card (so Ana pays) and both picked the same show. */
const agreed = () => sendAll(emptyRoom, [
  ['ana', { type: 'joined', name: 'Ana' }],
  ['ben', { type: 'joined', name: 'Ben' }],
  ['ana', { type: 'openCard', cardID, movieID: 'midnight-harbor', day: '2026-12-26' }],
  ['ana', { type: 'pickShow', cardID, showID: evening }],
  ['ben', { type: 'pickShow', cardID, showID: evening }],
]);

test('the total matches the design', () => assert.equal(money(totalCents(quoteFor(card(agreed()))!)), '$32.00'));

test('no total until both pick the same show', () => {
  const room = send(agreed(), 'ben', { type: 'pickShow', cardID, showID: late });
  assert.equal(quoteFor(card(room)), undefined);
  assert.equal(stageOf(card(room)), 'picking');
});

test('books only after the friend and then the payer approve', () => {
  let room = agreed();
  const quote = quoteFor(card(room))!;
  const steps: [string, RoomEvent][] = [
    ['ana', { type: 'approvePayment', cardID, quote }], // the payer alone can't book
    ['ana', { type: 'approveChoice', cardID, quote }],
    ['ana', { type: 'approvePayment', cardID, quote }],
    ['ben', { type: 'approveChoice', cardID, quote }], // agreeing on a show is not paying
    ['ben', { type: 'approvePayment', cardID, quote }], // only the payer approves the total
  ];
  for (const [sender, event] of steps) {
    room = send(room, sender, event);
    assert.equal(card(room).booking, undefined, `${sender} ${event.type}`);
  }
  room = send(room, 'ana', { type: 'approvePayment', cardID, quote });
  assert.equal(card(room).booking?.paidBy, 'ana');
});

test('a different total needs a fresh yes', () => {
  let room = agreed();
  const quote = quoteFor(card(room))!;
  room = send(room, 'ben', { type: 'approveChoice', cardID, quote });
  for (const stale of [{ ...quote, ticketCents: 1 }, { ...quote, feeCents: 0 }, { ...quote, seats: ['E1', 'E2'] }, { ...quote, day: 'x' }]) {
    assert.equal(card(send(room, 'ana', { type: 'approvePayment', cardID, quote: stale })).booking, undefined);
  }
});

test('any change clears approvals', () => {
  const approved = send(agreed(), 'ben', { type: 'approveChoice', cardID, quote: quoteFor(card(agreed()))! });
  assert.deepEqual(card(approved).approvals, ['ben']);
  const changes: RoomEvent[] = [
    { type: 'toggleSeat', cardID, seat: 'G7' }, { type: 'pickShow', cardID, showID: late },
    { type: 'offerToPay', cardID }, { type: 'chooseMovie', cardID, movieID: 'paper-planets' },
  ];
  for (const change of changes) assert.deepEqual(card(send(approved, 'ben', change)).approvals, [], change.type);
});

test('an approval is never reused and a booking is final', () => {
  let room = agreed();
  const quote = quoteFor(card(room))!;
  const yes = envelope('ana', { type: 'approvePayment', cardID, quote });
  room = applyEvent(send(room, 'ben', { type: 'approveChoice', cardID, quote }), yes);
  const booked = card(room);
  room = applyEvent(room, yes);
  room = sendAll(room, [['ana', { type: 'approvePayment', cardID, quote }], ['ben', { type: 'pickShow', cardID, showID: late }]]);
  assert.deepEqual(card(room), booked);
  assert.equal(room.messages.filter((message) => message.body.kind === 'ticket').length, 1);
});

test('friends pick how many tickets, and the total waits until that many seats are picked', () => {
  let room = send(agreed(), 'ana', { type: 'setTickets', cardID, count: 4 });
  assert.equal(card(room).tickets, 4);
  assert.equal(quoteFor(card(room)), undefined);
  const free = ['H1', 'H2', 'H3', 'H4', 'H5', 'H6'].filter((seat) => !isTaken(evening, seat)).slice(0, 2);
  room = sendAll(room, free.map((seat) => ['ben', { type: 'toggleSeat', cardID, seat }] as [string, RoomEvent]));
  assert.equal(quoteFor(card(room))!.seats.length, 4);
  room = send(room, 'ben', { type: 'setTickets', cardID, count: 1 });
  assert.deepEqual(card(room).seats, ['G7']);
  assert.equal(card(send(room, 'ana', { type: 'setTickets', cardID, count: 99 })).tickets, 1);
});

test('taken seats and third people are ignored', () => {
  const taken = ['E1', 'E2', 'E3', 'E4', 'E5', 'E6', 'E7', 'E8'].find((seat) => isTaken(evening, seat))!;
  assert.deepEqual(card(send(agreed(), 'ana', { type: 'toggleSeat', cardID, seat: taken })).seats, ['G7', 'G8']);
  const room = sendAll(agreed(), [['cat', { type: 'joined', name: 'Cat' }], ['cat', { type: 'message', text: 'hi' }]]);
  assert.equal(room.participants.length, 2);
  assert.ok(!room.messages.some((message) => message.sender === 'cat'));
});

test('Alex follows and approves, but never pays', () => {
  let room = demoHistory('me', 'Me').reduce(applyEvent, emptyRoom);
  room = sendAll(room, [
    ['me', { type: 'openCard', cardID, movieID: 'midnight-harbor', day: '2026-12-26' }],
    ['me', { type: 'pickShow', cardID, showID: late }],
  ]);
  for (let i = 0; i < 10; i++) for (const event of alexNext(room, 'me')) room = send(room, alexID, event);
  assert.equal(stageOf(card(room)), 'payment');
  assert.deepEqual(alexNext(room, 'me'), []);
});

test('movie asks, dates and spelling', async () => {
  assert.ok(isMovieAsk('Near by movie tickets chudu'));
  assert.ok(!isMovieAsk('See you at lunch'));
  assert.equal(searchMovies('tickets for paper planets').movies[0].id, 'paper-planets');
  assert.equal(nextSaturday(new Date(2026, 11, 23)), '2026-12-26');
  assert.equal(nextSaturday(new Date(2026, 11, 26)), '2027-01-02');
  assert.equal(dayLabel('2026-12-26'), 'Sat, Dec 26');
  assert.equal(spellingFix("Let's catch the 7 PM shwo.")?.corrected, "Let's catch the 7 PM show.");
  assert.equal(spellingFix('shwo'), undefined, 'still typing');
  assert.equal(spellingFix('movie chudu constructor '), undefined);
  assert.equal((await huddleAssistant.ask('hello', [], 'en')).kind, 'text');
});

test('status cards follow their topic, and politics stays balanced', () => {
  for (const name of ['Politics', 'US politics', 'Election 2028']) assert.deepEqual(cardFor(name).stories.map((story) => story.source), viewpoints);
  assert.ok(cardFor('Cricket').stories.every((story) => story.headline.includes('Cricket')));
  const topic = (name: string) => ({ id: name, name, isOn: true });
  assert.deepEqual(tidyTopics([topic(' Cricket '), topic('cricket'), topic('  '), topic('Food')]).map((item) => item.name), ['Cricket', 'Food']);
  assert.deepEqual(tidyTopics(defaultTopics), defaultTopics);
});

test('only the payer can approve a ride, and only the one on the card', () => {
  const start = sendAll(agreed(), [
    ['ana', { type: 'openRide', cardID: 'ride', pickup: '', dropoff: 'Airport' }],
    ['ben', { type: 'chooseRide', cardID: 'ride', productID: 'uberx' }],
  ]);
  const quote = rideQuoteFor(ride(start))!;
  const approve = (room: Room, sender: string, asked = quote) => ride(send(room, sender, { type: 'approveRide', cardID: 'ride', quote: asked })).approval;
  assert.equal(approve(start, 'ben'), undefined);
  assert.equal(approve(start, 'ana', { ...quote, high: 1 }), undefined);
  for (const change of [
    { type: 'chooseRide', cardID: 'ride', productID: 'uberxl' }, { type: 'setTrip', cardID: 'ride', pickup: '', dropoff: 'Mall' }, { type: 'offerToPay', cardID: 'ride' },
  ] satisfies RoomEvent[]) assert.equal(approve(send(start, 'ben', change), 'ana'), undefined, change.type);
  const done = send(start, 'ana', { type: 'approveRide', cardID: 'ride', quote });
  assert.deepEqual(ride(done).approval, quote);
  assert.deepEqual(ride(send(done, 'ben', { type: 'setTrip', cardID: 'ride', pickup: '', dropoff: 'Mall' })), ride(done), 'an approved ride is final');
});

test('Alex picks a ride once and never approves it', () => {
  let room = demoHistory('me', 'Me').reduce(applyEvent, emptyRoom);
  room = send(room, 'me', { type: 'openRide', cardID: 'ride', pickup: '', dropoff: 'Airport' });
  room = send(room, alexID, { type: 'offerToPay', cardID: 'ride' });
  for (let i = 0; i < 10; i++) for (const event of alexNext(room, 'me')) room = send(room, alexID, event);
  assert.equal(ride(room).productID, 'uberx');
  assert.equal(ride(room).approval, undefined);
  assert.deepEqual(alexNext(room, 'me'), []);
});

test('ride asks and the Uber link', async () => {
  assert.deepEqual(tripFrom('get an Uber to the airport'), { pickup: '', dropoff: 'the airport' });
  assert.deepEqual(tripFrom('Uber from 1 Main St to 5th Ave & Pine please'), { pickup: '1 Main St', dropoff: '5th Ave & Pine' });
  assert.deepEqual(tripFrom('taxi to the mall from here?'), { pickup: '', dropoff: 'the mall' });
  assert.deepEqual(tripFrom('book an uber'), { pickup: '', dropoff: '' });
  assert.ok(isRideAsk('can you book a ride to work') && !isRideAsk('nice bike ride today') && !isRideAsk('a cabin'));
  assert.equal((await huddleAssistant.ask('uber to the movie theater', [], 'en')).kind, 'ride');
  const url = new URL(uberLink({ pickup: '', dropoff: '5th Ave & Pine' }));
  assert.equal(url.origin + url.pathname, 'https://m.uber.com/ul/');
  assert.deepEqual(Object.fromEntries(url.searchParams), {
    action: 'setPickup', pickup: 'my_location', 'dropoff[nickname]': '5th Ave & Pine', 'dropoff[formatted_address]': '5th Ave & Pine',
  });
  assert.deepEqual(ridesFor({ pickup: '', dropoff: 'X' }), ridesFor({ pickup: '', dropoff: 'x' }));
});

test('only the person sharing a ride moves it, after approval, until arrival', () => {
  const at = (progress: number) => ({ cardID: 'ride', progress, milesLeft: 4 * (1 - progress), minutesLeft: 10 });
  let room = sendAll(agreed(), [
    ['ana', { type: 'openRide', cardID: 'ride', pickup: '', dropoff: 'Airport' }],
    ['ana', { type: 'chooseRide', cardID: 'ride', productID: 'uberx' }],
    ['ana', { type: 'startTracking', ...at(0) }],
  ]);
  assert.equal(ride(room).tracking, undefined, 'not approved yet');
  room = sendAll(room, [['ana', { type: 'approveRide', cardID: 'ride', quote: rideQuoteFor(ride(room))! }], ['ana', { type: 'startTracking', ...at(0) }]]);
  room = sendAll(room, [['ben', { type: 'trackRide', ...at(0.9) }], ['ben', { type: 'endTracking', cardID: 'ride', arrived: true }], ['ben', { type: 'startTracking', ...at(0) }]]);
  assert.deepEqual([ride(room).tracking?.by, ride(room).tracking?.progress, ride(room).tracking?.state], ['ana', 0, 'live']);
  room = sendAll(room, [['ana', { type: 'trackRide', ...at(0.5) }], ['ana', { type: 'trackRide', ...at(NaN) }]]);
  assert.equal(ride(room).tracking?.progress, 0.5);
  room = sendAll(room, [['ana', { type: 'endTracking', cardID: 'ride', arrived: true }], ['ana', { type: 'trackRide', ...at(0.2) }], ['ana', { type: 'startTracking', ...at(0) }]]);
  assert.deepEqual([ride(room).tracking?.progress, ride(room).tracking?.state], [1, 'arrived']);
});

test('mute and archive requests', async () => {
  const cases: [string, ReturnType<typeof chatCommandIn>][] = [
    ['@AI mute this chat', { action: 'mute', name: '', length: '8 hours' }],
    ['mute Maya for a week', { action: 'mute', name: 'maya', length: 'a week' }],
    ['Please mute it forever', { action: 'mute', name: '', length: 'always' }],
    ['unmute maya', { action: 'unmute', name: 'maya' }],
    ['archive this chat', { action: 'archive', name: '' }],
    ['@AI unarchive Maya', { action: 'unarchive', name: 'maya' }],
    ['Can you put Maya back in my chats?', { action: 'unarchive', name: 'maya' }],
    ['move maya to archive', { action: 'archive', name: 'maya' }],
    ["@AI where's my chat with Maya?", { action: 'find', name: 'maya' }],
    ['where are my archived chats', { action: 'find', name: '' }],
    ['how do I archive a chat?', { action: 'help' }],
  ];
  for (const [text, expected] of cases) assert.deepEqual(chatCommandIn(text), expected, text);
  for (const text of ['find movie tickets', 'where should we chat', 'get an uber to the archive cafe', 'Maya', 'bring snacks back', 'take a cab back']) assert.equal(chatCommandIn(text), undefined, text);

  const session = new ChatSession({ id: 'demo', me: 'me', myName: 'Me', isDemo: true, transport: localTransport(demoHistory('me', 'Me')),
    settings: { ...settings(), runChatCommand: (text) => !!chatCommandIn(text) }, changed: () => {}, alexDelay: 5 });
  const before = session.room.messages.length;
  session.setDraft('@AI mute this chat');
  await session.sendDraft();
  assert.equal(session.room.messages.length, before, 'the friend never sees it');
  session.stop();
});

const food = (room: Room) => {
  const found = activeCard(room);
  assert.ok(found?.kind === 'food');
  return found;
};

test('friends fill one food order, and only the payer approves exactly what it holds', () => {
  const start = sendAll(agreed(), [
    ['ana', { type: 'openFood', cardID: 'food' }],
    ['ben', { type: 'changeDish', cardID: 'food', dishID: 'pad-thai', by: 1 }],
    ['ben', { type: 'chooseRestaurant', cardID: 'food', restaurantID: 'lantern' }],
    ['ana', { type: 'changeDish', cardID: 'food', dishID: 'pad-thai', by: 1 }],
    ['ben', { type: 'changeDish', cardID: 'food', dishID: 'pad-thai', by: 1 }],
    ['ben', { type: 'changeDish', cardID: 'food', dishID: 'thai-tea', by: 1 }],
    ['ana', { type: 'changeDish', cardID: 'food', dishID: 'thai-tea', by: -1 }],
    ['ana', { type: 'changeDish', cardID: 'food', dishID: 'margherita', by: 1 }],
  ]);
  const order = orderFor(food(start))!;
  assert.deepEqual(order, { restaurantID: 'lantern', lines: [{ dishID: 'pad-thai', count: 2, cents: 1450 }, { dishID: 'thai-tea', count: 1, cents: 450 }], totalCents: 3350 });
  const approve = (room: Room, sender: string, asked = order) => food(send(room, sender, { type: 'approveOrder', cardID: 'food', order: asked })).approval;
  assert.equal(approve(start, 'ben'), undefined);
  assert.equal(approve(start, 'ana', { ...order, totalCents: 1 }), undefined);
  for (const change of [
    { type: 'changeDish', cardID: 'food', dishID: 'soup', by: 1 }, { type: 'sendCardToChat', cardID: 'food' },
  ] satisfies RoomEvent[]) assert.deepEqual(approve(send(start, 'ben', change), 'ana'), order, 'nothing changed');
  for (const change of [
    { type: 'changeDish', cardID: 'food', dishID: 'green-curry', by: 1 }, { type: 'chooseRestaurant', cardID: 'food', restaurantID: 'corner' }, { type: 'offerToPay', cardID: 'food' },
  ] satisfies RoomEvent[]) assert.equal(approve(send(start, 'ben', change), 'ana'), undefined, change.type);
  const done = send(start, 'ana', { type: 'approveOrder', cardID: 'food', order });
  assert.deepEqual(food(send(done, 'ben', { type: 'changeDish', cardID: 'food', dishID: 'pad-thai', by: 1 })), food(done), 'an approved order is final');
});

test('Alex orders one dish and never approves', () => {
  let room = demoHistory('me', 'Me').reduce(applyEvent, emptyRoom);
  room = send(room, 'me', { type: 'openFood', cardID: 'food' });
  room = send(room, alexID, { type: 'offerToPay', cardID: 'food' });
  for (let i = 0; i < 10; i++) for (const event of alexNext(room, 'me')) room = send(room, alexID, event);
  assert.equal(orderFor(food(room))?.totalCents, 1450);
  assert.equal(food(room).approval, undefined);
  assert.deepEqual(alexNext(room, 'me'), []);
});

test('food asks are told apart from rides and movies', async () => {
  const kind = async (text: string) => (await huddleAssistant.ask(text, [], 'en')).kind;
  for (const text of ['order dinner from Uber Eats', 'ubereats', 'get pizza', 'find us some lunch']) assert.equal(await kind(text), 'food', text);
  assert.equal(await kind('get an Uber to dinner'), 'ride');
  assert.equal(await kind('find movie tickets before dinner'), 'movies');
  assert.ok(!isFoodAsk('Dinner after?'));
  assert.equal(restaurantIn('order pizza'), 'corner');
  assert.equal(restaurantIn('order dinner'), undefined);
});

test('in AI mode nothing goes to the friend, and a suggested reply switches back', async () => {
  const session = new ChatSession({ id: 'demo', me: 'me', myName: 'Me', isDemo: true, transport: localTransport(demoHistory('me', 'Me')),
    settings: settings(), changed: () => {}, alexDelay: 5 });
  const before = session.room.messages.length;
  session.setAsking(true);
  for (const text of ['order pizza', '@AI order pizza']) {
    session.setDraft(text);
    await session.submitDraft();
    assert.deepEqual([session.panel.question, session.panel.food?.restaurantID, session.draft], ['order pizza', 'corner', '']);
  }
  assert.equal(session.room.messages.length, before);
  assert.equal(session.room.cards.length, 0);
  assert.equal(session.isAsking, true, 'stays on for the next question');
  session.useReply('Sounds good');
  assert.equal(session.isAsking, false);
  // Tapping a suggested reply puts it in the box to send or change first; nothing goes until Send.
  await new Promise((done) => setTimeout(done, 0));
  assert.equal(session.room.messages.length, before);
  assert.equal(session.draft, 'Sounds good');
  await session.submitDraft();
  const last = session.room.messages.at(-1)!.body;
  assert.deepEqual(last.kind === 'text' && last.text, 'Sounds good');
  session.stop();
});

test('AI understands everyday requests in Telugu, Hindi, Spanish and Italian', () => {
  const commands: [string, string, ReturnType<typeof chatCommandIn>][] = [
    ['naa Maya chat ekkada?', 'te', { action: 'find', name: 'Maya' }],
    ['నా మాయ చాట్ ఎక్కడ ఉంది?', 'te', { action: 'find', name: 'మాయ' }],
    ['ఈ చాట్ మ్యూట్ చేయి', 'te', { action: 'mute', name: '', length: '8 hours' }],
    ['Alex chat tirigi tisukura', 'te', { action: 'unarchive', name: 'Alex' }],
    ['mera Maya ka chat kahan hai', 'hi', { action: 'find', name: 'Maya' }],
    ['Maya ko ek hafte ke liye mute karo', 'hi', { action: 'mute', name: 'Maya', length: 'a week' }],
    ['एलेक्स की चैट वापस लाओ', 'hi', { action: 'unarchive', name: 'एलेक्स' }],
    ['¿Dónde está mi chat con Maya?', 'es', { action: 'find', name: 'Maya' }],
    ['archiva este chat', 'es', { action: 'archive', name: '' }],
    ['silencia a Maya para siempre', 'es', { action: 'mute', name: 'Maya', length: 'always' }],
    ['desarchiva Maya', 'es', { action: 'unarchive', name: 'Maya' }],
    ['¿cómo archivo un chat?', 'es', { action: 'help' }],
    ["dov'è la mia chat con Maya?", 'it', { action: 'find', name: 'Maya' }],
    ['ripristina la chat con Maya', 'it', { action: 'unarchive', name: 'Maya' }],
  ];
  for (const [text, language, expected] of commands) {
    assert.equal(languageOf(text, 'en'), language, text);
    assert.deepEqual(commandIn(text, 'en'), expected, text);
  }
  const requests: [string, ReturnType<typeof requestIn>][] = [
    ['airport ki uber book cheyyi', { kind: 'ride', trip: { pickup: '', dropoff: 'airport' } }],
    ['ఎయిర్‌పోర్ట్‌కి ఉబర్ బుక్ చేయి', { kind: 'ride', trip: { pickup: '', dropoff: 'ఎయిర్‌పోర్ట్' } }],
    ['office se airport tak uber chahiye', { kind: 'ride', trip: { pickup: 'office', dropoff: 'airport' } }],
    ['मुझे एयरपोर्ट के लिए उबर बुक करो', { kind: 'ride', trip: { pickup: '', dropoff: 'एयरपोर्ट' } }],
    ['pide un Uber al aeropuerto por favor', { kind: 'ride', trip: { pickup: '', dropoff: 'aeropuerto' } }],
    ['quiero un taxi de la oficina a la estación de tren', { kind: 'ride', trip: { pickup: 'oficina', dropoff: 'estación de tren' } }],
    ["prenota un Uber da casa all'aeroporto", { kind: 'ride', trip: { pickup: 'casa', dropoff: 'aeroporto' } }],
    ['naaku sinima ticketlu kavali', { kind: 'movies' }],
    ['busca entradas de cine', { kind: 'movies' }],
    ['పిజ్జా ఆర్డర్ చేయి', { kind: 'food', restaurantID: 'corner' }],
    ['mujhe khana order karna hai', { kind: 'food', restaurantID: undefined }],
    ['ordina la cena', { kind: 'food', restaurantID: undefined }],
    ['ciao come va', undefined],
  ];
  for (const [text, expected] of requests) {
    const language = languageOf(text, 'en');
    assert.notEqual(language, 'en', text);
    assert.equal(commandIn(text, 'en'), undefined, text);
    assert.deepEqual(requestIn(text, language), expected, text);
  }
  assert.equal(languageOf('get an Uber to the airport', 'te'), 'en');
  assert.equal(languageOf('pizza', 'hi'), 'hi');
  for (const asked of ['alex', 'అలెక్స్', 'అలెక్స్‌తో', 'एलेक्स']) assert.ok(isSameName('Alex Kim', asked), asked);
  assert.ok(isSameName('Maya', 'మాయ') && isSameName('Maya', 'माया') && !isSameName('Alex', 'మాయ'));
});

test('the airline answers from its own data and books only what the customer approves', async () => {
  const now = new Date(2026, 11, 23, 10, 0); // A Wednesday
  const chat = new AirlineChat({ language: 'en', changed: () => {}, now: () => now, delay: 5 });
  const last = () => chat.messages[chat.messages.length - 1].body;
  chat.ask('Where’s my refund?', 'en');
  assert.equal(last().kind, 'check', 'private, so the customer confirms first');
  assert.equal(chat.confirm(chat.check!.code, 'en'), undefined);
  assert.equal(last().kind, 'refund');

  chat.ask('Flights to Dallas Friday?', 'en');
  const options = last();
  assert.ok(options.kind === 'flights' && options.flights.length === 3);
  assert.ok(options.flights.every((flight) => flight.to === 'Dallas' && new Date(flight.departsAt).getDate() === 25));
  chat.pick(options.flights[0]);
  chat.pick(options.flights[1]);
  assert.equal(chat.bookings.length, 1, 'picking books nothing');
  chat.approve(chat.quotes[0].id, 'en');
  assert.equal(chat.bookings.length, 1, 'an older offer can no longer be approved');
  chat.approve(chat.quotes[1].id, 'en');
  chat.approve(chat.quotes[1].id, 'en');
  assert.deepEqual(chat.bookings.map((item) => item.flight.to), ['Denver', 'Dallas'], 'booked once');

  chat.ask('change my Denver flight to Sunday', 'en');
  const changes = last();
  assert.ok(changes.kind === 'flights' && changes.changing?.code === 'BF7Q2K');
  chat.pick(changes.flights[1], changes.changing);
  const quote = chat.quotes[2];
  assert.equal(quote.amount, changes.flights[1].price - chat.bookings[0].flight.price);
  chat.decline(quote.id, 'en');
  chat.approve(quote.id, 'en');
  assert.equal(new Date(chat.bookings[0].flight.departsAt).getDate(), 28, 'no means no');
  chat.pick(changes.flights[1], changes.changing);
  chat.approve(chat.quotes[3].id, 'en');
  assert.equal(new Date(chat.bookings[0].flight.departsAt).getDate(), 27);
  assert.equal(chat.bookings[0].code, 'BF7Q2K');
  chat.pick(changes.flights[0], changes.changing);
  assert.equal(chat.canApprove(chat.quotes[4]), false, 'an offer for the old booking is void');

  chat.ask('talk to a person', 'en');
  await until(() => chat.messages.some((message) => message.from === 'person'));
  const count = chat.messages.length;
  chat.ask('where is my refund', 'en');
  assert.equal(chat.messages.length, count + 1, 'AI stays out while a person helps');
  chat.backToAI('en');
  chat.stop();
});

test('the airline understands all five languages', () => {
  const now = new Date(2026, 11, 23, 10, 0);
  const kinds: [string, string][] = [['Where’s my refund?', 'refund'], ['Change my flight', 'change'], ['Flights to Dallas Friday', 'flights'], ['My bookings', 'booking'], ['Talk to a person', 'person']];
  for (const { id } of languages) {
    for (const [text, kind] of kinds) {
      const ask = airlineAskIn(translate(id, text), now);
      assert.equal(ask.kind, kind, `${id}: ${text}`);
      if (ask.kind === 'flights') assert.ok(ask.city?.name === 'Dallas' && ask.date?.getDate() === 25, id);
    }
  }
  for (const [text, kind] of [['how much is a flight to New York tomorrow', 'flights'], ['book a flight', 'where'], ['cancel my flight', 'cancel'], ['what time is my flight', 'booking'], ['can I call you', 'call'],
    ['Dallas ki repu flight entha', 'flights'], ['mera refund kahan hai', 'refund'], ['naa flight marchu', 'change'], ['quiero hablar con un agente', 'person'], ['hello', 'help']] as const) {
    assert.equal(airlineAskIn(text, now).kind, kind, text);
  }
  assert.ok(isFlightAsk('flights to Dallas Friday') && isFlightAsk('డల్లాస్‌కు ఫ్లైట్లు'));
  assert.ok(!isFlightAsk('get an Uber to the airport for my flight') && !isFlightAsk('order dinner'));
});

test('AI shows private records only to a customer who confirmed', () => {
  let now = new Date(2026, 11, 23, 10, 0).getTime();
  const chat = new AirlineChat({ language: 'en', changed: () => {}, now: () => new Date(now), phone: '+1 5125550147' });
  const last = () => chat.messages[chat.messages.length - 1].body;
  const shown = () => chat.messages.filter(({ body }) => body.kind === 'refund' || body.kind === 'booking').length;
  chat.ask('Flights to Dallas', 'en');
  assert.equal(last().kind, 'flights', 'prices need no check');
  for (const ask of ['my bookings', 'change my flight', 'where is my refund']) {
    chat.ask(ask, 'en');
    assert.equal(last().kind, 'check', ask);
  }
  assert.equal(chat.confirm('000000', 'en'), 'That didn’t match. Try again.');
  assert.equal(shown(), 0);
  const old = chat.check!.code;
  now += 11 * 60_000;
  assert.equal(chat.confirm(old, 'en'), 'That code has expired. Get a new one.');
  chat.ask('bf7q2k', 'en');
  assert.equal(last().kind, 'refund', 'a booking number typed as a message works too');
  assert.ok(!chat.messages.some(({ body }) => body.kind === 'text' && body.text === 'bf7q2k'), 'and is hidden');
  chat.ask('my bookings', 'en');
  assert.equal(shown(), 2, 'no second check for a while');
  now += 31 * 60_000;
  chat.ask('my bookings', 'en');
  assert.equal(last().kind, 'check', 'then it asks again');
  for (let i = 0; i < 5; i++) chat.confirm('wrong', 'en');
  assert.ok(last().kind === 'contact' && !chat.check);
  chat.ask('my bookings', 'en');
  assert.ok(last().kind === 'contact' && !chat.check, 'too many wrong tries sends the customer to a person');
  chat.stop();
});

test('hotels, restaurants and stores answer in all five languages, and sell only what is approved', () => {
  const now = new Date(2026, 11, 23, 20, 0); // Wednesday evening
  const expected: Record<string, Record<string, string>> = {
    hotel: { 'Rooms for Friday': 'items', 'What time is check-in?': 'Check-in starts at 3 PM and check-out is by 11 AM.', 'Is breakfast included?': 'Breakfast is included with every room. Parking is $15 a night.', 'My bookings': 'order' },
    restaurant: { 'Table for 2 tonight': 'items', 'Table for 4 on Friday': 'items', 'What’s on the menu?': 'On the menu: tamarind noodles $14, roast squash $16 and lamb stew $21.', 'I have an allergy': 'contact', 'My bookings': 'You have no bookings here yet.' },
    store: { 'Where’s my order?': 'delivery', 'What do you sell?': 'items', 'Show me earbuds': 'items', 'How do returns work?': 'Returns are free for 30 days. The refund goes back to your card 3 to 5 days after we get the item.' },
  };
  for (const shop of shops.filter((item) => expected[item.id])) {
    for (const { id: language } of languages) {
      const chat = new ShopChat(shop, { language, changed: () => {}, now: () => now });
      const last = () => chat.messages[chat.messages.length - 1].body;
      assert.deepEqual(shop.quickAsks.slice(0, -1), Object.keys(expected[shop.id]));
      for (const [ask, answer] of Object.entries(expected[shop.id])) {
        chat.ask(translate(language, ask), language);
        if (chat.check) chat.confirm(chat.check.code, language);
        const body = last();
        assert.equal(body.kind === 'text' ? body.text : body.kind, body.kind === 'text' ? translate(language, answer) : answer, `${language}: ${ask}`);
        if (body.kind !== 'items') continue;
        if (ask.includes('Friday')) assert.ok(body.items.every((item) => new Date(item.at!).getDate() === 25), `${language}: ${ask}`);
        if (ask.includes('4')) assert.equal(body.items[0].values!.count, 4);
        if (ask.includes('tonight')) assert.equal(body.items.length, 1, 'times that have passed are left out');
        if (ask.includes('earbuds')) assert.deepEqual(body.items.map((item) => item.name), ['Wireless earbuds']);
        const count = chat.orders.length;
        chat.pick(body.items[0]);
        assert.equal(chat.orders.length, count, 'picking buys nothing');
        chat.decline(chat.quotes[chat.quotes.length - 1].id, language);
      }
      chat.ask(translate(language, shop.quickAsks[0]), language);
      chat.pick({ name: 'Test', detail: '', price: 5 });
      const quote = chat.quotes[chat.quotes.length - 1];
      const count = chat.orders.length;
      chat.approve(quote.id, language);
      chat.approve(quote.id, language);
      assert.equal(chat.orders.length, count + 1, 'bought once');
      chat.stop();
    }
  }
});

test('food is ordered before arriving, changed until the yes, and picked up by number', () => {
  const now = new Date(2026, 11, 23, 12, 0).getTime();
  for (const { id: language } of languages) {
    const chat = new ShopChat(shops.find((shop) => shop.id === 'drive')!, { language, changed: () => {}, now: () => new Date(now), phone: '+1 5125550147' });
    const last = () => chat.messages[chat.messages.length - 1].body;
    const lines = () => chat.basket.map(({ name, count }) => `${count} ${name}`);
    const ask = (text: string) => chat.ask(translate(language, text), language);
    ask('What’s on the menu?');
    assert.equal(last().kind, 'places', 'the location comes first');
    chat.choosePlace('riverside', language);
    assert.ok(last().kind === 'items', language);
    ask('My orders');
    assert.equal(last().kind, 'check', language);
    ask('2 cheeseburgers and fries');
    assert.deepEqual(lines(), ['2 Cheeseburger', '1 Fries'], language);
    ask('Coffee');
    assert.deepEqual(lines(), ['2 Cheeseburger', '1 Fries', '1 Coffee'], language);
    const quote = chat.quotes[chat.quotes.length - 1];
    chat.changeLine(quote.id, 'i0', -1);
    chat.changeLine(quote.id, 'i2', -1);
    assert.deepEqual([lines(), chat.quotes[chat.quotes.length - 1].item.price], [['1 Cheeseburger', '1 Coffee'], 8], language);
    assert.equal(chat.orders.length, 0);
    chat.approve(quote.id, language);
    chat.changeLine(quote.id, 'i0', 1);
    assert.deepEqual([chat.orders.length, chat.orders[0].item.price, chat.basket], [1, 8, []], 'an approved order stays as it was');
    chat.arrive(chat.orders[0].code, language);
    assert.ok(chat.orders[0].pickup!.hereAt);
    const body = last();
    assert.ok(body.kind === 'text' && body.text.includes(String(chat.orders[0].pickup!.number)));
    ask('I have an allergy');
    assert.equal(last().kind, 'contact');
  }
  const chat = new ShopChat(shops.find((shop) => shop.id === 'drive')!, { language: 'en', changed: () => {}, now: () => new Date(now) });
  chat.ask('three burgers, a coffee and an iced tea', 'en');
  assert.equal(chat.basket.length, 0);
  chat.choosePlace('riverside', 'en');
  assert.ok(chat.messages.some(({ body }) => body.kind === 'items'), 'the menu shows with the order');
  assert.deepEqual(chat.basket.map(({ count }) => count), [3, 1, 1]);
  chat.ask('no wait, remove the coffee', 'en');
  assert.deepEqual(chat.basket.map(({ name }) => name), ['Cheeseburger', 'Iced tea']);
  const old = chat.quotes[chat.quotes.length - 1];
  chat.setPay(old.id, 'window');
  chat.choosePlace('airport', 'en');
  assert.deepEqual(chat.basket.map(({ name, price }) => [name, price]), [['Cheeseburger', 7]], 'the new location’s menu and prices');
  assert.ok(!chat.canApprove(old));
  chat.pick({ id: 'i0', name: 'Cheeseburger', detail: '', price: 6, placeID: 'riverside' });
  assert.equal(chat.basket[0].count, 3, 'the other location’s menu is closed');
  chat.ask('a shake', 'en');
  const said = chat.messages[chat.messages.length - 1].body;
  assert.ok(said.kind === 'text' && said.text === 'Not sold at Airport: Vanilla shake.');
  chat.approve(chat.quotes[chat.quotes.length - 1].id, 'en');
  assert.deepEqual([chat.orders[0].item.price, chat.orders[0].pickup!.placeID, chat.orders[0].pickup!.pay], [21, 'airport', 'window']);
});

test('AI finds the right business, and businesses pay for data and people, not answers', () => {
  for (const [text, id] of [['flights to Dallas', 'airline'], ['find me a hotel', 'hotel'], ['message Pebblewick', 'store'], ['book a table for 2', 'restaurant'], ['drive-through near me', 'drive'], ['order at the drive through', 'drive'], ['get an Uber to the hotel', undefined], ['order dinner', undefined], ['find a movie', undefined], ['mute Alex', undefined], ['give me new york plan and hotels estimate for 3 days', undefined], ['plan a trip to Dallas with flights', undefined], ['Quillbrook hotel trip', 'hotel']] as const) {
    assert.equal(businessFor(text), id, text);
  }
  // Businesses pay for listing data, locations and people, never for AI answers.
  assert.deepEqual(businessPlans.map((plan) => planPrice(plan, 'month')), ['$0', '$30', '$100', '$499']);
  assert.ok(businessPlans.every((plan) => !('answers' in plan)));
  assert.deepEqual(businessPlans.map((plan) => [plan.id, plan.locations, plan.sync]), [['free', 1, 'upload'], ['local', 5, 'daily'], ['chain', 50, 'hourly'], ['brand', 0, 'live']]);
  const local = planOf('local');
  assert.equal(planPrice(local, 'year'), '$300');
  assert.equal(planPrice(local, 'month', pricesFor('+91 98')), '₹594');
  assert.equal(planOf('starter').id, 'local', 'an old plan maps to the closest new one');
});

test('AI understands requests to change the language', () => {
  const cases: [string, string | undefined][] = [
    ['switch to Telugu', 'te'], ['@AI please change the language to Hindi', 'hi'], ['change from English to Spanish', 'es'], ['switch to Telugu from Hindi', 'te'],
    ['Italiano', 'it'], ['speak Tamil', 'ta-IN'], ['use Chinese', 'zh-CN'], ['put the app in French', 'fr-FR'], ['in English please', 'en'],
    ['Telugu lo marchu', 'te'], ['telugulo kavali', 'te'], ['తెలుగులోకి మార్చు', 'te'], ['భాషను ఇంగ్లీష్‌కి మార్చండి', 'en'],
    ['Hindi mein karo', 'hi'], ['भाषा हिंदी करो', 'hi'], ['अंग्रेज़ी में बदलो', 'en'],
    ['cambia el idioma a inglés', 'en'], ['pon la app en español', 'es'], ['metti in inglese', 'en'], ["cambia la lingua in italiano", 'it'],
    ['change language', undefined], ['భాష మార్చు', undefined], ['भाषा बदलो', undefined], ['cambiar idioma', undefined], ['cambia lingua', undefined], ['language', undefined],
  ];
  for (const [text, language] of cases) assert.deepEqual(languageRequestIn(text), language ? { language } : {}, text);
  for (const text of ['show Hindi movies', 'order Thai food', 'find a movie in Telugu', 'I want to learn Spanish', 'translate this to Hindi', 'does Alex speak Spanish', 'mute this chat',
    'cambia el asiento', 'get an uber to the airport', 'naa Maya chat ekkada?', 'Maya', 'busca entradas de cine', 'పిజ్జా ఆర్డర్ చేయి', 'mujhe airport ke liye uber chahiye', 'turn off my reply ideas']) {
    assert.equal(languageRequestIn(text), undefined, text);
  }
});

test('every translation is filled in and keeps its blanks', () => {
  const blanks = (text: string) => [...new Set(text.match(/\{\w+\}/g) ?? [])].sort().join();
  for (const text of Object.keys(words)) {
    for (const { id } of languages) {
      const shown = translate(id, text);
      assert.ok(shown.trim(), `${id}: ${text}`);
      assert.equal(blanks(shown), blanks(text), `${id}: ${text}`);
    }
  }
});

test('other languages work once the app has their words', () => {
  addLanguage('fr-FR', { 'Total {total}': 'fr Total {total}' });
  assert.equal(translate('fr-FR', 'Total {total}', { total: '$5' }), 'fr Total $5');
  assert.equal(translate('fr-FR', 'Hello'), 'Hello');
  assert.equal(languageOf('où est la conversation avec Maya', 'fr-FR'), 'fr-FR');
  assert.equal(new Set(moreLanguages.map((item) => item.id)).size, moreLanguages.length);
  for (const item of moreLanguages) assert.ok(/^[a-z]{2,3}-[A-Z]{2}$/.test(item.id) && item.name && item.english, item.id);
  console.log(`languages: ${moreLanguages.length + languages.length}`);
});

const settings = (assistant: Assistant = huddleAssistant) => ({ assistant: () => assistant, readsChats: true, privateIdeas: true });
const until = async (check: () => boolean) => {
  for (let i = 0; i < 200; i++) { if (check()) return; await new Promise((resolve) => setTimeout(resolve, 10)); }
  assert.fail('timed out');
};
const demo = (assistant?: Assistant) => new ChatSession({
  id: 'demo', me: 'me', myName: 'Me', isDemo: true, transport: localTransport(demoHistory('me', 'Me')),
  settings: settings(assistant), changed: () => {}, alexDelay: 5,
});

test('the daily AI limit counts answers, starts again each day and stops questions without sending them', async () => {
  const night = new Date(2026, 11, 23, 23, 59);
  const at = +night;
  const useUp = (use: AIUse, now = at) => { let given = 0; while (answersLeft(use, now)) { use = count(use, countsFor(use, now)); given++; } return { use, given }; };
  const { use, given } = useUp(usageToday(undefined, night));
  assert.equal(given, freePlan.firstWeek);
  const tomorrow = new Date(2026, 11, 24);
  assert.equal(answersLeft(usageToday(use, tomorrow), +tomorrow), freePlan.firstWeek);
  const later = new Date(2026, 11, 30, 23, 59);
  assert.equal(answersLeft(usageToday(use, later), +later), freePlan.answers, 'more only in the first week');
  const toppedUp = usageToday({ ...use, extra: topUpAnswers }, later);
  assert.equal(answersLeft(toppedUp, +later), freePlan.answers + topUpAnswers, 'a top-up lasts until the month ends');
  assert.deepEqual(countsFor(toppedUp, +later), ['used'], 'and is used last');
  const nextMonth = new Date(2027, 0, 1);
  assert.equal(answersLeft(usageToday(toppedUp, nextMonth), +nextMonth), freePlan.answers);
  assert.equal(placesLeft(use), freePlan.places);

  for (const [country, plan] of [['US', plusPlans.full], ['BR', plusPlans.middle], ['IN', plusPlans.low], [undefined, plusPlans.full]] as const) {
    let plus: AIUse = { ...usageToday(use, night), plus: 'month', country };
    assert.deepEqual([answersLeft(plus, at), placesLeft(plus)], [plan.answers, plan.places]);
    let strong = 0;
    for (; answersLeft(plus, at); plus = count(plus, countsFor(plus, at))) if (countsFor(plus, at).includes('strong')) strong++;
    assert.equal(strong, plan.strong);
    assert.equal(answersLeft(usageToday(plus, tomorrow), +tomorrow), 0, 'Plus counts the month, not the day');
    assert.equal(answersLeft(usageToday(plus, nextMonth), +nextMonth), plan.answers);
    assert.equal(answersLeft(count(plus, ['answers'], -1), at), 1);
  }

  let left = 1;
  const session = new ChatSession({ id: 'demo', me: 'me', myName: 'Me', isDemo: true, transport: localTransport(demoHistory('me', 'Me')),
    settings: { ...settings(), canAsk: () => left > 0, answered: () => { left--; } }, changed: () => {}, alexDelay: 5 });
  const before = session.room.messages.length;
  session.setAsking(true);
  session.setDraft('order pizza');
  await session.submitDraft();
  assert.ok(session.panel.food);
  assert.equal(left, 0);
  session.setDraft('order sushi');
  await session.submitDraft();
  assert.equal(session.draft, 'order sushi', 'the question is kept');
  session.setOpen(false);
  assert.ok(session.isAsking, 'and still addressed to AI');
  session.setAsking(false);
  session.setDraft('@AI order pizza');
  await session.submitDraft();
  assert.equal(session.room.messages.length, before);
  session.setDraft('hello');
  await session.submitDraft();
  assert.equal(session.room.messages.length, before + 1, 'chat still works');
  session.stop();
});

test('AI plans use the price of the person\'s country, and a year is $49.90 where a month is $5.99', () => {
  assert.deepEqual(priceLabels(pricesFor('+91 9876543210'), 'en-IN'), { month: '₹99', year: '₹825', topUp: '₹19' });
  assert.deepEqual(priceLabels(pricesFor('+1 5125550147'), 'en-US'), { month: '$5.99', year: '$49.90', topUp: '$0.99' });
  assert.equal(pricesFor('+999 1').id, 'US');
  assert.equal(new Set(countryPrices.map((item) => item.phone)).size, countryPrices.length);
});

test('each person sees one country’s prices: the one they picked, or else their phone number’s', () => {
  assert.equal(pricesIn('IN', '+1 5125550147').id, 'IN', 'the country they picked wins');
  assert.equal(pricesIn(undefined, '+91 98765 43210').id, 'IN');
  assert.equal(pricesIn('XX', '+44 7700 900123').id, 'GB', 'an unknown pick falls back to the phone number');
  assert.equal(pricesIn(undefined, '+999 123').id, 'US');
  assert.equal(planPrice(locationPlan, 'month', pricesIn('IN')), '₹99');
});

test('trip groups all get the same style of name', () => {
  for (const typed of ['delhi to chicho', 'delhi to chicgo', 'DELHI TO CHICAGO', 'Delhi - chicago', 'dehli->chicago', 'delhi 2 chicago', 'from delhi to chicago trip', 'de delhi a chicago', 'दिल्ली से शिकागो', 'ఢిల్లీ నుంచి చికాగో']) {
    assert.equal(tidyGroupName(typed), 'Delhi → Chicago', typed);
  }
  assert.equal(tidyGroupName('hyd to dallas dec 2026'), 'Hyderabad → Dallas · Dec 2026');
});

test('group names that are not trips stay plain', () => {
  assert.equal(tidyGroupName('welcome to chicago'), 'Welcome to Chicago');
  assert.equal(tidyGroupName('casa a la playa'), 'Casa a la playa');
  assert.equal(tidyGroupName('college freinds!!!'), 'College friends!');
  assert.equal(tidyGroupName('dallas tech referrals'), 'Dallas tech referrals');
  assert.equal(tidyGroupName('NEW PARENTS IN DALLAS'), 'New parents in Dallas');
  assert.equal(tidyGroupName(''), '');
});

test('a person can keep their spelling, still in the group style', () => {
  assert.equal(tidyGroupName('delhi to chicho', false), 'Delhi → Chicho');
});

test('every sample group already follows the naming rule', () => {
  for (const { name, kind } of sampleGroups) {
    assert.equal(tidyGroupName(name), name);
    assert.equal(isRoute(name), kind === 'Travel routes');
  }
});

test('a tidy name does not change when tidied again', () => {
  for (const typed of ['delhi to chicho', 'hyd to dallas dec 2026', 'college freinds', 'delhi to dubai to newyork']) {
    const name = tidyGroupName(typed);
    assert.equal(tidyGroupName(name), name);
  }
});

test('groups are found however the route is typed, and repeats are noticed', () => {
  const mine = { id: 'm', kind: 'Travel routes', name: 'Delhi → Chicago', members: 1, isPublic: true } as const;
  const groups = [...sampleGroups, mine];
  for (const typed of ['delhi to chicago', 'delhi to chcago', 'delhi']) assert.deepEqual(findGroups(groups, typed), [mine], typed);
  assert.deepEqual(findGroups(groups, 'chicgo').map((group) => group.name), ['Hyderabad → Chicago', 'Delhi → Chicago']);
  assert.equal(sameGroup(groups, 'hyd to chicgo')?.id, 'hyd-ord');
  assert.equal(sameGroup(groups, 'chicago to delhi'), undefined);
  assert.ok(isSameGroupName('Delhi to Chicago', 'dehli -> chicgo'));
  assert.equal(routeCodes('Delhi → Chicago'), 'DEL → ORD');
  assert.equal(routeCodes('Delhi → Chicho'), 'Delhi → Chicho');
});

test('AI understands asks to make or find a group', () => {
  assert.equal(groupRequestIn('create a group delhi to chicho'), 'delhi to chicho');
  assert.equal(groupRequestIn('new group'), '');
  assert.equal(groupRequestIn('see you with the group later'), undefined);
  assert.equal(groupSearchIn('find the delhi to chicgo group'), 'Delhi → Chicago');
  assert.equal(groupSearchIn('show me groups'), undefined);
});

test('ads follow interests, and never health or politics', () => {
  assert.deepEqual(interestsIn(defaultTopics.map((topic) => topic.name)), []);
  assert.deepEqual(interestsIn(['Health', 'my doctor says rest', 'election day', 'Volunteering at the clinic']), []);
  assert.deepEqual(interestsIn(['Cricket', 'Booked a flight to Rome!']), ['Travel', 'Sports']);
  assert.deepEqual(interestsOf(['Food', 'Music'], { ...usualAdChoices, added: ['Movies'], removed: ['Music'] }), ['Food', 'Movies']);
});

test('ads on Status respect follows, hiding, choices and time', () => {
  const now = 0; // the start of an hour in which the first ad of each group comes first
  const ids = (values: Partial<Parameters<typeof adsFor>[1]>, ads: Ad[] = sampleAds) =>
    adsFor(ads, { likes: ['Travel'], country: 'US', language: 'en', follows: [], choices: usualAdChoices, now, ...values }).map(({ ad, because }) => [ad.businessID, because]);
  assert.deepEqual(ids({}).slice(0, 4), [['airline', 'Travel'], ['hotel', 'Travel'], ['inn', 'Travel'], ['restaurant', undefined]], 'what they like first');
  assert.equal(ids({}).length, sampleAds.length, 'then every other business');
  assert.deepEqual(ids({ follows: ['airline'] })[0], ['hotel', 'Travel']);
  assert.ok(!ids({ follows: ['airline'] }).some(([id]) => id === 'airline'));
  assert.deepEqual(ids({ choices: { ...usualAdChoices, hidden: ['airline', 'hotel', 'inn'] } })[0], ['restaurant', undefined]);
  assert.ok(ids({ choices: { ...usualAdChoices, usesInterests: false } }).every(([, because]) => !because));
  const mine: Ad = { ...sampleAds[0], id: 'x', businessID: 'mine', isMine: true, endsAt: endOf(1, now) };
  assert.equal(ids({}, [mine, ...sampleAds])[0][0], 'mine');
  assert.equal(ids({}, [{ ...mine, isPaid: false }, ...sampleAds])[0][0], 'airline');
  assert.equal(ids({ now: endOf(2, now) }, [mine, ...sampleAds])[0][0], 'airline');
});

test('paid ads go to the audience the business chose, and take turns each hour', () => {
  const hour = 60 * 60_000;
  const shown = (ads: Ad[], values: Partial<Audience> = {}) =>
    adsFor(ads, { likes: ['Travel'], follows: [], country: 'IN', language: 'hi', choices: usualAdChoices, now: 0, ...values }).map(({ ad }) => ad.businessID);
  const [air] = sampleAds;
  assert.deepEqual(shown([{ ...air, country: 'IN' }]), ['airline']);
  assert.deepEqual(shown([{ ...air, country: 'US' }]), []);
  assert.deepEqual(shown([{ ...air, country: 'IN' }], { country: undefined }), [], 'an unknown country never counts as a match');
  assert.deepEqual(shown([{ ...air, language: 'hi' }]), ['airline']);
  assert.deepEqual(shown([{ ...air, language: 'te' }]), []);
  assert.deepEqual(shown([{ ...air, country: 'US', isMine: true }]), ['airline'], 'the owner always sees their own');
  const firsts = [0, 1, 2, 3].map((n) => shown(sampleAds, { now: n * hour })[0]);
  assert.deepEqual(firsts, ['airline', 'hotel', 'inn', 'airline'], 'those who match share the first place');
  assert.deepEqual(shown(sampleAds, { now: hour - 1 }), shown(sampleAds));
  assert.deepEqual(shown(sampleAds, { now: hour }).sort(), sampleAds.map((ad) => ad.businessID).sort(), 'nobody is left out');
});

test('the added businesses answer about themselves', () => {
  const answer = (id: string, ask: string) => {
    const chat = new ShopChat(shops.find((shop) => shop.id === id)!, { language: 'en', changed: () => {}, now: () => new Date(2026, 11, 23, 9, 0) });
    chat.ask(ask, 'en');
    const { body } = chat.messages[chat.messages.length - 1];
    chat.stop();
    return body.kind === 'items' ? body.items.map((item) => item.name) : body.kind === 'text' ? body.text : body.kind;
  };
  assert.deepEqual(answer('electronics', 'do you have a speaker'), ['Bluetooth speaker']);
  assert.deepEqual(answer('books', 'show me a cookbook'), ['Cookbook']);
  assert.match(String(answer('cafe', 'what is on the menu')), /pancakes/);
  assert.equal(answer('inn', 'Rooms for Friday').length, 3);
  assert.equal(new Set(shops.map((shop) => shop.id)).size, shops.length);
});

test('business cards come four to a page, and others come first every five minutes', () => {
  const items = [1, 2, 3, 4, 5, 6, 7, 8, 9];
  const at = (minutes: number) => businessPages(items, minutes * 60_000);
  assert.deepEqual(at(0), [[1, 2, 3, 4], [5, 6, 7, 8], [9]]);
  assert.deepEqual(at(4.9), at(0));
  assert.deepEqual(at(5)[0], [5, 6, 7, 8]);
  assert.deepEqual(at(5).flat().sort(), items, 'nobody is left out');
  assert.deepEqual(businessPages([], 0), []);
});

test('video ads show only in the Huddle spot, while they are paid for', () => {
  const now = 0;
  const mine: Ad = { ...sampleAds[0], id: 'v', businessID: 'mine', isMine: true, video: 'v.mp4', endsAt: endOf(1, now) };
  const all = [...sampleVideoAds, mine];
  const ids = (at = now, choices = usualAdChoices) => videoAdsFor([...all, ...sampleAds], { likes: ['Technology'], country: 'US', language: 'en', choices, now: at }).map(({ ad }) => ad.id);
  assert.deepEqual(ids(), ['v', 'video-store', 'video-airline', 'video-restaurant'], 'own first, then what the person likes, and no ads without a video');
  assert.ok(!ids(endOf(2, now)).includes('v'), 'it stops when the paid time ends');
  assert.ok(!ids(now, { ...usualAdChoices, hidden: ['store'] }).includes('video-store'));
  assert.deepEqual(adsFor(all, { likes: ['Travel'], country: 'US', language: 'en', follows: [], choices: usualAdChoices, now }), []);
  for (const ad of sampleAds) assert.ok(businesses.find((info) => info.id === ad.businessID)?.quickAsks.includes(ad.ask!), `${ad.name} can answer its ad`);
});

test('private results stay private until Share', async () => {
  const session = demo();
  session.setOpen(true);
  await until(() => session.panel.replies.length === 2);
  const before = session.room.applied.length;
  session.setDraft('find movie tickets');
  await session.askPrivately();
  assert.equal(session.panel.movies?.movies.length, 3);
  assert.equal(session.room.applied.length, before, 'nothing was sent');
  session.share(session.panel.movies!.movies[0]);
  await until(() => session.card?.kind === 'movie' && !!session.card.picks[alexID]);
  session.stop();
});

test('the AI tab answers by itself, and nothing reaches a friend until it is shared', async () => {
  let left = 2;
  const histories: number[] = [];
  const assistant: Assistant = { ...huddleAssistant, ask: (question, history, language) => { histories.push(history.length); return huddleAssistant.ask(question, history, language); } };
  const chat = new AIChat({ assistant: () => assistant, language: 'en', canAsk: () => left > 0, answered: () => { left--; }, doChatCommand: () => 'done' }, () => {});
  const session = demo();
  const before = session.room.applied.length;
  await chat.ask('find movie tickets');
  await chat.ask('order pizza');
  assert.deepEqual(chat.turns.map((turn) => turn.answer?.kind), ['movies', 'food']);
  assert.deepEqual(histories, [0, 2], 'earlier turns are context');
  await chat.ask('order sushi');
  assert.deepEqual([chat.turns.length, chat.draft], [2, 'order sushi'], 'over the limit, the question is kept');
  assert.equal(session.room.applied.length, before);
  assert.equal(session.hasPanel, false);

  const [{ answer }] = chat.turns;
  assert.ok(answer?.kind === 'movies');
  session.openCard(answer.result.movies[0], answer.result.day);
  await until(() => session.card?.kind === 'movie');
  session.stop();
});

test('a food order can be for one person, who picks and approves it alone', async () => {
  const chat = new AIChat({ assistant: () => huddleAssistant, language: 'en', canAsk: () => true, answered: () => {}, doChatCommand: () => '' }, () => {});
  const order = () => {
    const found = chat.orderIn(chat.turns[0]);
    return found?.card.kind === 'food' ? { ...found, card: found.card } : undefined;
  };
  await chat.ask('order pizza');
  assert.equal(order(), undefined, 'AI asks who it is for first');
  chat.orderForMe(chat.turns[0].id);
  assert.equal(order()?.card.restaurantID, 'corner');
  const change = (event: RoomEvent) => order()!.person.perform(event);
  const { id } = order()!.card;
  await change({ type: 'changeDish', cardID: id, dishID: 'margherita', by: 1 });
  const total = orderFor(order()!.card)!;
  assert.equal(total.totalCents, 1600);
  assert.equal(order()!.card.approval, undefined, 'nothing is approved without a yes');
  await change({ type: 'approveOrder', cardID: id, order: total });
  assert.deepEqual(order()!.card.approval, total);
  chat.dropOrder(chat.turns[0].id);
  assert.equal(order(), undefined);

  for (const [text, isSolo] of [['order pizza for me', true], ['order pizza just for myself', true], ['order pizza for me and Alex', false], ['order dinner', false]] as const) {
    await chat.ask(text);
    assert.equal(!!chat.turns[chat.turns.length - 1].solo, isSolo, text);
  }
});

test('a friend can be asked to pay for an order, and only their yes places exactly that order', () => {
  const order = { restaurantID: 'corner', lines: [{ dishID: 'margherita', count: 2, cents: 1600 }], totalCents: 3200 };
  const ask = { type: 'requestPayment', cardID: 'food', order } as const;
  const start = send(agreed(), 'ana', ask);
  assert.deepEqual([food(start).payer, food(start).openedBy, start.messages[start.messages.length - 1].body.kind], ['ben', 'ana', 'payRequest']);
  const lines = (count: number, cents = 1600) => ({ ...order, lines: [{ dishID: 'margherita', count, cents }], totalCents: count * cents });
  for (const wrong of [{ ...order, totalCents: 1 }, lines(2, 1), lines(-1), lines(1.5), lines(99), { ...order, restaurantID: 'lantern' }]) {
    assert.equal(send(agreed(), 'ana', { ...ask, order: wrong }).cards.length, agreed().cards.length, 'a made-up order is ignored');
  }
  const approve = { type: 'approveOrder', cardID: 'food', order } as const;
  assert.equal(food(send(start, 'ana', approve)).approval, undefined, 'the person asking cannot say yes for the payer');
  for (const event of [{ type: 'changeDish', cardID: 'food', dishID: 'margherita', by: 1 }, { type: 'chooseRestaurant', cardID: 'food', restaurantID: 'lantern' }] satisfies RoomEvent[]) {
    assert.deepEqual(food(send(start, 'ana', event)), food(start), 'the order cannot change after asking');
  }
  const paid = food(applyEvent(start, envelope('ben', approve, 5000)));
  assert.deepEqual([paid.approval, paid.placedAt], [order, 5000]);
  assert.deepEqual(food(send(send(start, 'ana', { type: 'offerToPay', cardID: 'food' }), 'ana', approve)).approval, order, 'or they pay after all');
});

test('a cab can be booked for someone else, in another country', async () => {
  assert.deepEqual(tripFrom('book cab for my dad who is in india uber'), { pickup: '', dropoff: '', rider: 'Dad', region: 'IN' });
  assert.deepEqual(tripFrom('get an Uber for my mom from 12 Lake Road to the airport'), { pickup: '12 Lake Road', dropoff: 'the airport', rider: 'Mom' });
  assert.deepEqual(tripFrom('uber to Hyderabad airport for my father'), { pickup: '', dropoff: 'Hyderabad airport', rider: 'Father', region: 'IN' });

  const chat = new AIChat({ assistant: () => huddleAssistant, language: 'en', canAsk: () => true, answered: () => {}, doChatCommand: () => '' }, () => {});
  await chat.ask('book cab for my dad who is in india uber');
  const now = () => {
    const found = chat.orderIn(chat.turns[0]);
    assert.ok(found?.card.kind === 'ride', 'it opens right away');
    return { ...found, card: found.card };
  };
  const { card: { id }, person } = now();
  await person.perform({ type: 'setTrip', cardID: id, pickup: '', dropoff: 'Airport', rider: 'Dad', region: 'IN' });
  await person.perform({ type: 'chooseRide', cardID: id, productID: 'uber-go' });
  assert.equal(rideQuoteFor(now().card), undefined, 'the payer\'s own location is not where Dad is');
  await person.perform({ type: 'setTrip', cardID: id, pickup: 'Banjara Hills', dropoff: 'Airport', rider: 'Dad', region: 'IN' });
  await person.perform({ type: 'chooseRide', cardID: id, productID: 'uber-go' });
  const quote = rideQuoteFor(now().card)!;
  assert.deepEqual([quote.name, quote.currency, quote.rider], ['Uber Go', '₹', 'Dad']);
  await person.perform({ type: 'approveRide', cardID: id, quote: { ...quote, rider: 'Someone' } });
  assert.equal(now().card.approval, undefined);
  await person.perform({ type: 'approveRide', cardID: id, quote });
  assert.deepEqual(now().card.approval, quote);
  assert.equal(new URL(uberLink(quote)).searchParams.get('pickup[formatted_address]'), 'Banjara Hills');
});

test('every demo friend answers as themselves', async () => {
  for (const friend of demoFriends) {
    const session = new ChatSession({ id: friend.chatID, me: 'me', myName: 'Me', isDemo: true, transport: localTransport(demoHistory('me', 'Me', Date.now(), friend)), settings: settings(), changed: () => {}, alexDelay: 5 });
    session.openFood('corner');
    await until(() => session.card?.kind === 'food' && !!session.card.dishes[friend.id]);
    assert.equal(session.friendName, friend.name);
    session.stop();
  }
});

test('an order can change until the restaurant starts, and then needs a new yes', () => {
  const order = { restaurantID: 'corner', lines: [{ dishID: 'margherita', count: 1, cents: 1600 }], totalCents: 1600 };
  const at = (room: Room, sender: string, event: RoomEvent, time: number) => applyEvent(room, envelope(sender, event, time));
  const change = { type: 'changeOrder', cardID: 'food' } as const;
  const approve = { type: 'approveOrder', cardID: 'food', order } as const;
  const add = { type: 'changeDish', cardID: 'food', dishID: 'garlic-knots', by: 1 } as const;

  const own = at(sendAll(agreed(), [['ana', { type: 'openFood', cardID: 'food', restaurantID: 'corner' }], ['ana', { ...add, dishID: 'margherita' }]]), 'ana', approve, 1000);
  assert.deepEqual(food(at(own, 'ana', change, 62_000)), food(own), 'too late once the driver has it');
  const reopened = at(own, 'ana', change, 5000);
  assert.deepEqual([food(reopened).approval, food(reopened).placedAt], [undefined, undefined]);
  assert.equal(food(at(at(reopened, 'ana', add, 6000), 'ana', approve, 7000)).approval, undefined, 'the old total is no longer valid');

  const asked = send(agreed(), 'ana', { type: 'requestPayment', cardID: 'food', order });
  assert.deepEqual(food(send(asked, 'ben', change)), food(asked), 'only the person who asked can change it');
  const changing = send(asked, 'ana', change);
  assert.equal(food(send(changing, 'ben', approve)).approval, undefined, 'no paying halfway through a change');
  assert.deepEqual(food(send(changing, 'ben', add)), food(changing));
  const ready = sendAll(changing, [['ana', add], ['ana', { type: 'askAgain', cardID: 'food' }]]);
  assert.equal(food(send(ready, 'ben', approve)).approval, undefined);
  const paid = at(ready, 'ben', { ...approve, order: orderFor(food(ready))! }, 1000);
  assert.equal(food(paid).approval?.totalCents, 2250);
  assert.equal(food(at(paid, 'ana', change, 2000)).isChanging, true, 'and again after it was paid');
  const empty = sendAll(changing, [['ana', { ...add, dishID: 'margherita', by: -1 }], ['ana', { type: 'askAgain', cardID: 'food' }]]);
  assert.equal(food(empty).isChanging, true, 'an empty order cannot be sent');
});

test('"for me" is not part of an address', () => {
  assert.deepEqual(tripFrom('get me an uber to the airport for me'), { pickup: '', dropoff: 'the airport' });
  assert.deepEqual(tripFrom('book an uber for me from work to the airport'), { pickup: 'work', dropoff: 'the airport' });
});

test('a friend can be asked to pay for a ride, and books it for the person who asked', () => {
  const trip = { pickup: '12 Oak St', dropoff: 'Airport' };
  const [first, second] = ridesFor(trip);
  const quote = (ride = first, extra = {}) => ({ ...trip, productID: ride.id, name: ride.name, low: ride.low, high: ride.high, ...extra });
  const ride = (room: Room) => room.cards[room.cards.length - 1] as RideCard;
  const ask = { type: 'requestRide', cardID: 'ride', quote: quote() } as const;
  const start = send(agreed(), 'ana', ask);
  const name = start.participants.find((person) => person.id === 'ana')!.name;
  assert.deepEqual([ride(start).payer, ride(start).openedBy, ride(start).rider, start.messages[start.messages.length - 1].body.kind], ['ben', 'ana', name, 'payRequest']);
  for (const wrong of [quote(first, { low: 1 }), quote(first, { pickup: '' }), quote(first, { dropoff: '' })]) {
    assert.equal(send(agreed(), 'ana', { ...ask, quote: wrong }).cards.length, agreed().cards.length, 'a made-up price or a missing place is ignored');
  }
  const approve = { type: 'approveRide', cardID: 'ride', quote: rideQuoteFor(ride(start))! } as const;
  assert.equal(ride(send(start, 'ana', approve)).approval, undefined, 'the person asking cannot say yes for the payer');
  for (const event of [{ type: 'chooseRide', cardID: 'ride', productID: second.id }, { type: 'setTrip', cardID: 'ride', pickup: 'x', dropoff: 'y' }] satisfies RoomEvent[]) {
    assert.deepEqual(ride(send(start, 'ben', event)), ride(start), 'the payer cannot change where it goes');
  }
  const changed = send(start, 'ana', { type: 'chooseRide', cardID: 'ride', productID: second.id });
  assert.equal(ride(send(changed, 'ben', approve)).approval, undefined, 'a changed ride needs a new yes');
  assert.equal(ride(send(start, 'ben', approve)).approval?.rider, name);
  const own = send(start, 'ana', { type: 'offerToPay', cardID: 'ride' });
  assert.deepEqual([ride(own).payer, ride(own).rider], ['ana', undefined], 'paying for your own ride needs no rider');
  assert.equal(ride(send(own, 'ben', { type: 'offerToPay', cardID: 'ride' })).rider, name);
  assert.equal(ride(send(agreed(), 'ana', { ...ask, quote: quote(first, { rider: 'Dad' }) })).rider, 'Dad');

  const shared = sendAll(agreed(), [['ana', { type: 'openRide', cardID: 'ride', ...trip }], ['ana', { type: 'chooseRide', cardID: 'ride', productID: first.id }]]);
  assert.equal(ride(send(shared, 'ben', ask)).isRequest, undefined, 'only the person who opened it can ask');
  const asked = send(shared, 'ana', ask);
  assert.deepEqual([asked.cards.length, ride(asked).payer], [shared.cards.length, 'ben'], 'a ride already open becomes the request');

  let demo = send(demoHistory('me', 'Me').reduce(applyEvent, emptyRoom), 'me', ask);
  for (const event of alexNext(demo, 'me')) demo = send(demo, alexID, event);
  assert.equal(ride(demo).approval?.rider, 'Me');
  assert.deepEqual(alexNext(demo, 'me'), []);
  const editing = send(send(demoHistory('me', 'Me').reduce(applyEvent, emptyRoom), 'me', ask), 'me', { type: 'setTrip', cardID: 'ride', ...trip });
  assert.ok(!alexNext(editing, 'me').some((event) => event.type === 'chooseRide'), 'Alex waits while it is being changed');
});

test('while the restaurant cooks dishes can only be added, and nothing after pickup', () => {
  const at = (room: Room, event: RoomEvent, seconds: number, sender = 'ana') => applyEvent(room, envelope(sender, event, seconds * 1000));
  const dish = (dishID: string, by: 1 | -1) => ({ type: 'changeDish', cardID: 'food', dishID, by }) as const;
  const change = { type: 'changeOrder', cardID: 'food' } as const;
  const approve = (room: Room) => ({ type: 'approveOrder', cardID: 'food', order: orderFor(food(room))! }) as const;
  const picked = sendAll(agreed(), [['ana', { type: 'openFood', cardID: 'food', restaurantID: 'corner' }], ['ana', dish('margherita', 1)]]);
  const placed = at(picked, approve(picked), 0);
  const open = at(placed, change, 30);
  assert.equal(food(open).before?.order.totalCents, 1600);
  assert.deepEqual(food(at(open, dish('margherita', -1), 31)).dishes.ana, { margherita: 1 }, 'what is being made stays');
  assert.equal(food(at(open, { type: 'chooseRestaurant', cardID: 'food', restaurantID: 'lantern' }, 31)).restaurantID, 'corner');
  const added = at(open, dish('garlic-knots', 1), 32);
  const updated = food(at(added, approve(added), 40));
  assert.deepEqual([updated.approval?.totalCents, updated.placedAt, updated.before], [2250, 0, undefined], 'the same delivery goes on');
  assert.equal(food(at(added, approve(added), 61)).approval, undefined, 'too late after pickup');
  assert.deepEqual(food(at(open, dish('garlic-knots', 1), 61)), food(open));
  const kept = food(at(added, { type: 'keepOrder', cardID: 'food' }, 61));
  assert.deepEqual([kept.approval, kept.dishes, kept.placedAt], [food(placed).approval, food(placed).dishes, 0], 'the first order is still coming');

  const tell = (seconds: number, sender = 'ana') => food(at(placed, { type: 'tellDriver', cardID: 'food', note: ' Leave it at the door ' }, seconds, sender)).driverNote;
  assert.equal(tell(70), 'Leave it at the door');
  assert.equal(tell(200), undefined, 'nobody to tell once it is delivered');
  const asked = at(agreed(), { type: 'requestPayment', cardID: 'food', order: orderFor(food(picked))! }, 0);
  const paid = at(asked, approve(asked), 0, 'ben');
  assert.equal(food(at(paid, { type: 'tellDriver', cardID: 'food', note: 'x' }, 5, 'ben')).driverNote, undefined, 'only the person getting the food');
});

test('a ride booked for someone goes to them with the same driver, code and tracking', async () => {
  const chat = new AIChat({ assistant: () => huddleAssistant, language: 'en', canAsk: () => true, answered: () => {}, doChatCommand: () => '' }, () => {});
  chat.startRide('Ride for Priya', { pickup: 'Banjara Hills', dropoff: 'Airport', rider: 'Priya', region: 'IN' });
  const now = () => { const found = chat.orderIn(chat.turns[0])!; assert.ok(found.card.kind === 'ride'); return { person: found.person, card: found.card }; };
  const quote = rideQuoteFor(now().card)!;
  assert.equal(quote.name, 'Uber Go', 'the first ride is already picked');
  await now().person.perform({ type: 'bookRide', cardID: now().card.id, quote: { ...quote, low: 1 } });
  assert.equal(now().card.bookedAt, undefined, 'only the price that was shown');
  await now().person.perform({ type: 'bookRide', cardID: now().card.id, quote });
  const { card } = now();
  assert.match(card.code!, /^\d{4}$/);
  const share = { type: 'shareRide', cardID: card.id, quote: card.approval!, bookedAt: card.bookedAt!, code: card.code! } as const;
  const shared = send(agreed(), 'ana', share);
  const copy = shared.cards[shared.cards.length - 1] as RideCard;
  assert.deepEqual([copy.rider, copy.code, copy.bookedAt, copy.approval, copy.isCopy], ['Priya', card.code, card.bookedAt, card.approval, true]);
  assert.match(JSON.stringify(shared.messages[shared.messages.length - 1].body), new RegExp(`Code ${card.code}`));
  assert.equal(send(shared, 'ana', share).cards.length, shared.cards.length, 'sending it again adds no second card');
  for (const wrong of [{ ...share, code: 'abcd' }, { ...share, quote: { ...share.quote, high: 1 } }]) assert.equal(send(agreed(), 'ana', wrong).cards.length, agreed().cards.length);
  assert.deepEqual([0, 10, 60, 200].map((seconds) => rideAt(0, seconds * 1000).step), ['finding', 'coming', 'riding', 'done']);
});

test('food can go to anyone in any country, in local money, and be followed by them', async () => {
  const chat = new AIChat({ assistant: () => huddleAssistant, language: 'en', canAsk: () => true, answered: () => {}, doChatCommand: () => '' }, () => {});
  await chat.ask('order pizza for my mom in india');
  const now = () => { const found = chat.orderIn(chat.turns[0])!; assert.ok(found?.card.kind === 'food', 'it opens right away'); return { ...found, card: found.card }; };
  const { card: { id: cardID }, person } = now();
  assert.deepEqual(now().card.to, { name: 'Mom', address: '', region: 'IN' });
  await person.perform({ type: 'changeDish', cardID, dishID: 'margherita', by: 1 });
  const inIndia = orderFor(now().card)!;
  assert.deepEqual([inIndia.region, moneyIn(inIndia.totalCents, 'IN')], ['IN', '₹350']);
  await person.perform({ type: 'approveOrder', cardID, order: inIndia });
  assert.equal(now().card.approval, undefined, 'someone else needs an address');
  await person.perform({ type: 'setDeliverTo', cardID, to: { name: 'Mom', address: '5 Rue Cler, Paris', region: 'FR' } });
  await person.perform({ type: 'approveOrder', cardID, order: inIndia });
  assert.equal(now().card.approval, undefined, 'another country is another price');
  await person.perform({ type: 'approveOrder', cardID, order: orderFor(now().card)! });
  const { card } = now();
  assert.equal(moneyIn(card.approval!.totalCents, card.approval!.region), '€14.40');
  const share = { type: 'shareFood', cardID, order: card.approval!, placedAt: card.placedAt!, to: card.to } as const;
  const shared = send(agreed(), 'ana', share);
  const copy = food(shared);
  assert.deepEqual([copy.to, copy.placedAt, copy.approval], [card.to, card.placedAt, card.approval]);
  for (const sender of ['ana', 'ben']) assert.deepEqual(food(applyEvent(shared, envelope(sender, { type: 'changeOrder', cardID }, card.placedAt))), copy, 'a copy cannot change');
  assert.equal(regionIn('12 Main St, Austin'), undefined);
});

test('Alex pays when asked, once', () => {
  let room = demoHistory('me', 'Me').reduce(applyEvent, emptyRoom);
  room = send(room, 'me', { type: 'requestPayment', cardID: 'food', order: { restaurantID: 'corner', lines: [{ dishID: 'margherita', count: 1, cents: 1600 }], totalCents: 1600 } });
  for (const event of alexNext(room, 'me')) room = send(room, alexID, event);
  assert.equal(food(room).approval?.totalCents, 1600);
  assert.deepEqual(alexNext(room, 'me'), []);
});

test('a delivery goes through each step in order', () => {
  const steps = [0, 25, 65, 95, 105, 9999].map((seconds) => deliveryAt(1000, 1000 + seconds * 1000));
  assert.deepEqual(steps.map((item) => item.step), ['placed', 'cooking', 'driving', 'driving', 'delivered', 'delivered']);
  assert.ok(steps[2].minutesLeft > steps[3].minutesLeft && steps[3].progress > steps[2].progress);
  assert.equal(deliveryAt(5000, 0).step, 'placed', 'another phone\'s clock may be behind');
});

test('the AI tab shows what went wrong, and ignores answers after signing out', async () => {
  const settings = { language: 'en', canAsk: () => true, answered: () => {}, doChatCommand: () => assert.fail('signed out') };
  const failing = new AIChat({ ...settings, assistant: () => ({ ask: async () => { throw new Error('No connection'); }, replies: async () => [] }) }, () => {});
  await failing.ask('hello');
  assert.equal(failing.turns[0].problem, 'No connection');
  const stopped = new AIChat({ ...settings, assistant: () => ({ ask: async () => ({ kind: 'command', command: { action: 'help' } }), replies: async () => [] }) }, () => {});
  const asking = stopped.ask('hello');
  stopped.stop();
  await asking;
  assert.equal(stopped.turns[0].answer, undefined);
});

test('the Together Tab minimizes and maximizes, and a card the person opens shows in full', () => {
  const session = demo();
  session.openFood();
  session.minimizeTogether(true);
  assert.deepEqual([session.showTogether, session.isTogetherMinimized, !!session.card], [true, true, true]);
  session.minimizeTogether(false);
  assert.equal(session.isTogetherMinimized, false);
  session.minimizeTogether(true);
  session.openRide({ pickup: '', dropoff: 'the airport' });
  assert.equal(session.isTogetherMinimized, false);
  session.stop();
});

test('a dismissed question does not come back', async () => {
  let finish = () => {};
  const slow: Assistant = { ask: () => new Promise((resolve) => { finish = () => resolve({ kind: 'text', text: 'late' }); }), replies: async () => [] };
  const session = demo(slow);
  session.setDraft('hello');
  const asking = session.askPrivately();
  session.clearPanel();
  finish();
  await asking;
  assert.equal(session.panel.answer, undefined);
  session.stop();
});

test('two people book together through the server', async () => {
  const server = makeServer({ waitMs: 500 });
  await new Promise<void>((done) => server.listen(0, '127.0.0.1', done));
  const address = `http://127.0.0.1:${(server.address() as { port: number }).port}`;
  const join = (me: string, myName: string) => new ChatSession({
    id: 'live', me, myName, isDemo: false, transport: liveTransport(address, 'test-room', me), settings: settings(), changed: () => {},
  });
  const ana = join('ana', 'Ana');
  const ben = join('ben', 'Ben');
  try {
    await until(() => ana.friendName === 'Ben' && ben.friendName === 'Ana');
    ana.setDraft('@AI find movie tickets nearby');
    await ana.sendDraft();
    await until(() => !!ben.card);
    const id = ben.card!.id;
    await ben.perform({ type: 'pickShow', cardID: id, showID: evening });
    await ana.perform({ type: 'pickShow', cardID: id, showID: evening });
    await until(() => !!quoteFor(card(ben.room)));
    await ben.perform({ type: 'approveChoice', cardID: id, quote: quoteFor(card(ben.room))! });
    await until(() => stageOf(card(ana.room)) === 'payment');
    await ana.perform({ type: 'approvePayment', cardID: id, quote: quoteFor(card(ana.room))! });
    await until(() => !!card(ben.room).booking && !!card(ana.room).booking);
    assert.deepEqual(ana.room, ben.room);
  } finally {
    ana.stop(); ben.stop(); server.closeAllConnections(); server.close();
  }
});

test('AI finds any kind of place, not just food', () => {
  assert.deepEqual(placeAskIn('find a dentist near me and send it to Alex'), { what: 'dentist', near: '' });
  assert.deepEqual(placeAskIn('search for near by dentist'), { what: 'dentist', near: '' });
  assert.deepEqual(placeAskIn('I need a good emergency plumber in Irving, Texas?'), { what: 'emergency plumber', near: 'Irving, Texas' });
  assert.deepEqual(placeAskIn('Nearest pharmacy'), { what: 'pharmacy', near: '' });
  assert.deepEqual(placeAskIn('show passport photo shops near me'), { what: 'passport photo shops', near: '' });
  for (const other of ['hello', 'what is the nearest planet', 'my dentist was nice', 'where is my chat with Alex']) assert.equal(placeAskIn(other), undefined, other);
  assert.equal(new URL(searchLink({ what: 'dentist', near: 'Irving' })).searchParams.get('query'), 'dentist near Irving');
});

test('a place found by AI reaches a friend as a details card, without anything odd in it', async () => {
  const assistant = withFinders(huddleAssistant, { places: async (ask) => samplePlaces(ask), events: async () => [] });
  const answer = await assistant.ask('find a dentist near me', [], 'en');
  assert.ok(answer.kind === 'places' && answer.places?.length === 3 && answer.places.every((place) => place.isSample));
  const last = (place: unknown) => { const room = send(agreed(), 'ana', { type: 'sharePlace', place: place as Place }); return room.messages[room.messages.length - 1].body; };
  const place = { id: 'x', name: 'Bright Dental', address: '1 Main St', phone: '+1 512 555 0142', rating: 4.5, ratings: 20, isOpen: true };
  assert.deepEqual(last(place), { kind: 'place', place });
  assert.deepEqual(last({ ...place, phone: 'evil', rating: 99, link: 'https://bad.example' }), { kind: 'place', place: { id: 'x', name: 'Bright Dental', address: '1 Main St', rating: undefined, ratings: 20, isOpen: true } });
  assert.notEqual(last({ id: 'x' }).kind, 'place');
});

test('AI understands requests for concerts and events, and leaves movies and rides alone', async () => {
  const wednesday = new Date(2026, 11, 23, 10);
  const read = (text: string) => eventAskIn(text, wednesday);
  assert.deepEqual(read('find concerts near me this weekend and send to Alex'), { what: 'concerts', near: '', from: '2026-12-25', to: '2026-12-27' });
  assert.deepEqual(read('show me comedy shows in Austin, Texas tomorrow'), { what: 'comedy shows', near: 'Austin, Texas', from: '2026-12-24', to: '2026-12-24' });
  assert.deepEqual(read('Coldplay tickets'), { what: 'Coldplay', near: '' });
  assert.deepEqual(read('book 2 tickets for Dallas Mavericks on Friday'), { what: 'Dallas Mavericks', near: '', from: '2026-12-25', to: '2026-12-25' });
  assert.deepEqual(read('what basketball games are happening in Dallas next month?'), { what: 'basketball games', near: 'Dallas', from: '2027-01-01', to: '2027-01-31' });
  assert.deepEqual(read('concerts'), { what: 'concerts', near: '' });
  for (const other of ['hello', 'find tickets', 'find tickets for tonight', 'movie tickets', 'flight tickets to Delhi', 'the concert was great', "I'll find the tickets", 'show movies this weekend']) assert.equal(read(other), undefined, other);
  assert.deepEqual(timesOf({ what: 'x', near: '', from: '2026-12-23', to: '2026-12-23' }, +wednesday), { after: +wednesday, before: +new Date(2026, 11, 24) });
  assert.deepEqual(timesOf({ what: 'x', near: '', from: 'soon', to: '2026-02-31' }, +wednesday), { after: +wednesday });
  const kind = async (text: string, language: Parameters<Assistant['ask']>[2] = 'en') => (await huddleAssistant.ask(text, [], language)).kind;
  assert.deepEqual(await Promise.all([kind('get an Uber to the concert'), kind('find a concert'), kind('find tickets'), kind('busca conciertos', 'es'), kind('సినిమా టికెట్లు', 'te')]), ['ride', 'events', 'movies', 'events', 'movies']);
});

test('an event reaches a friend, and only a known ticket site can sell it', async () => {
  const assistant = withFinders(huddleAssistant, { places: async () => [], events: async (ask) => sampleEvents(ask) });
  const answer = await assistant.ask('find concerts in Dallas', [], 'en');
  assert.ok(answer.kind === 'events' && answer.events?.length === 3 && answer.events.every((event) => event.isSample && !event.url));
  const last = (event: unknown) => { const room = send(agreed(), 'ana', { type: 'shareEvent', event: event as LiveEvent }); return room.messages[room.messages.length - 1].body; };
  const event = { id: 'x', name: 'Big Show', day: '2026-12-25', time: '19:30', venue: 'Hall', city: 'Dallas, TX', url: 'https://www.ticketmaster.com/event/1' };
  assert.deepEqual(last(event), { kind: 'event', event });
  for (const url of ['https://ticketmaster.com.evil.example/1', 'http://www.ticketmaster.com/1', 'https://notticketmaster.com/1', 'https://www.ticketmaster.com@evil.example/1', 'javascript:alert(1)', undefined]) {
    const { url: _, ...rest } = event;
    assert.deepEqual(last({ ...event, url }), { kind: 'event', event: rest });
  }
  assert.notEqual(last({ ...event, day: '2026-02-31' }).kind, 'event');
});

test('replying from the box sends which message it answers, then clears; forwarding marks it in the other chat', async () => {
  const make = () => new ChatSession({ id: 'demo', me: 'me', myName: 'Me', isDemo: true, transport: localTransport(demoHistory('me', 'Me')),
    settings: settings(), changed: () => {}, alexDelay: 10_000 });
  const session = make();
  const answered = session.room.messages.find((message) => message.sender !== 'me')!;
  session.startReply(answered.id);
  session.setDraft('Sounds great');
  await session.submitDraft();
  await new Promise((done) => setTimeout(done, 0));
  const sent = session.room.messages.at(-1)!;
  assert.deepEqual([sent.replyTo, session.replyingTo], [answered.id, undefined]);
  const other = make();
  await other.forward('Meet at 7');
  await new Promise((done) => setTimeout(done, 0));
  assert.equal(other.room.messages.at(-1)!.forwarded, true);
  session.stop(); other.stop();
});

test('editing with AI: no request fixes the words, a request changes them as asked, and a failure changes nothing', async () => {
  const asked: string[] = [];
  const fake = { ...huddleAssistant, ask: async (prompt: string) => { asked.push(prompt); if (prompt.includes('fail')) throw new Error('No connection'); return { kind: 'text', text: '<message>Hi there!</message>' }; } } as Assistant;
  const session = demo(fake);
  assert.equal(await session.rewriteText('hi ther'), 'Hi there!');
  assert.match(asked[0]!, /Correct the grammar/);
  assert.equal(await session.rewriteText('hi', 'make it shorter'), 'Hi there!');
  assert.match(asked[1]!, /way asked: make it shorter/);
  assert.equal(await session.rewriteText('hi', 'fail'), undefined);
  assert.equal(session.sendProblem, 'No connection');
  session.stop();
});

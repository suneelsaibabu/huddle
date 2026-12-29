import assert from 'node:assert/strict';
import test from 'node:test';
import { eventAskIn, sampleEvents, timesOf, type LiveEvent } from '../src/core/events.ts';
import { withFinders, huddleAssistant, isMovieAsk, spellingFix, type Assistant } from '../src/core/assistant.ts';
import { AIChat } from '../src/core/aiChat.ts';
import { dayLabel, nextSaturday, showDayIn } from '../src/core/catalog.ts';
import { demoFriends, demoHistory } from '../src/core/demoFriend.ts';
import { applyEvent, emptyRoom, envelope, type Room, type RoomEvent } from '../src/core/room.ts';
import { chatCommandIn } from '../src/core/chatCommands.ts';
import { cardFor, defaultTopics, tidyTopics, viewpoints } from '../src/core/news.ts';
import { placeAskIn, samplePlaces, searchLink, type Place } from '../src/core/places.ts';
import { isRideAsk, tripFrom, uberLink } from '../src/core/rides.ts';
import { answersLeft, count, countryPrices, countsFor, freePlan, placesLeft, plusIn, plusPlans, priceLabels, topUpAnswers, type AIUse, pricesFor, pricesIn, usageToday } from '../src/core/aiLimit.ts';
import { AirlineChat, airlineAskIn, isFlightAsk } from '../src/core/airline.ts';
import { businesses, businessFor, businessPages, businessPlans, locationPlan, planOf, planPrice } from '../src/core/directory.ts';
import { ShopChat, shops } from '../src/core/shops.ts';
import { groupRequestIn, groupSearchIn, tidyGroupName } from '../src/core/groupName.ts';
import { findIn, tidyInvite, kindNames } from '../src/core/groups.ts';
import { type Audience, adsFor, endOf, sampleVideoAds, videoAdsFor, interestsIn, interestsOf, sampleAds, usualAdChoices, type Ad } from '../src/core/ads.ts';
import { languageRequestIn } from '../src/core/languageRequest.ts';
import { moreLanguages } from '../src/core/moreLanguages.ts';
import { addLanguage, languages, translate, words } from '../src/core/language.ts';
import { commandIn, isSameName, languageOf, requestIn } from '../src/core/understand.ts';
import { ChatSession } from '../src/core/session.ts';
import { liveTransport, localTransport } from '../src/core/transport.ts';
import { makeServer } from '../server/server.mjs';

const send = (room: Room, sender: string, event: RoomEvent) => applyEvent(room, envelope(sender, event));
const sendAll = (room: Room, events: [string, RoomEvent][]) => events.reduce((next, [sender, event]) => send(next, sender, event), room);
/** Ana and Ben, in one chat. */
const agreed = () => sendAll(emptyRoom, [['ana', { type: 'joined', name: 'Ana' }], ['ben', { type: 'joined', name: 'Ben' }], ['ana', { type: 'message', text: 'Hi' }]]);

test('movie asks, dates and spelling', async () => {
  assert.ok(isMovieAsk('Near by movie tickets chudu'));
  assert.ok(!isMovieAsk('See you at lunch'));
  // Showtimes are for today unless the question names a day.
  const wed = new Date(2026, 11, 23);
  assert.deepEqual(['movies tonight', 'movies tomorrow', 'movies this weekend', 'showtimes friday', 'kalki on sunday'].map((text) => showDayIn(text, wed)),
    ['2026-12-23', '2026-12-24', '2026-12-26', '2026-12-25', '2026-12-27']);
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

test('food asks look for real places to eat, and there are no sample showtimes or menus', async () => {
  const ask = (text: string) => huddleAssistant.ask(text, [], 'en');
  for (const text of ['order dinner from Uber Eats', 'get pizza', 'order some lunch']) assert.equal((await ask(text)).kind, 'places', text);
  assert.equal((await ask('get an Uber to dinner')).kind, 'ride');
  // On the phone alone, a movie ask says showtimes need the server; it never shows made-up ones.
  const movies = await ask('find movie tickets before dinner');
  assert.ok(movies.kind === 'text' && /Huddle’s server/.test(movies.text));
  assert.equal((await ask('Dinner after?')).kind, 'text');
});

test('in AI mode nothing goes to the friend, and a suggested reply switches back', async () => {
  const session = new ChatSession({ id: 'demo', me: 'me', myName: 'Me', isDemo: true, transport: localTransport(demoHistory('me', 'Me')),
    settings: settings(), changed: () => {}, alexDelay: 5 });
  const before = session.room.messages.length;
  session.setAsking(true);
  for (const text of ['uber to the airport', '@AI uber to the airport']) {
    session.setDraft(text);
    await session.submitDraft();
    assert.deepEqual([session.panel.question, session.panel.trip?.dropoff, session.draft], ['uber to the airport', 'the airport', '']);
  }
  assert.equal(session.room.messages.length, before);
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
    ['పిజ్జా ఆర్డర్ చేయి', { kind: 'food' }],
    ['mujhe khana order karna hai', { kind: 'food' }],
    ['ordina la cena', { kind: 'food' }],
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
  session.setDraft('uber to the airport');
  await session.submitDraft();
  assert.ok(session.panel.trip);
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

test('AI plans use the price of the person\'s country, and a year costs about 8 and a third months', () => {
  assert.deepEqual(priceLabels(pricesFor('+91 9876543210'), 'en-IN'), { month: '₹149', year: '₹1,241', topUp: '₹19', search20: '₹99', search50: '₹249' });
  assert.deepEqual(priceLabels(pricesFor('+1 5125550147'), 'en-US'), { month: '$4.99', year: '$41.60', topUp: '$0.99', search20: '$0.99', search50: '$2.49' });
  assert.equal(pricesFor('+999 1').id, 'US');
  assert.equal(new Set(countryPrices.map((item) => item.phone)).size, countryPrices.length);
});

test('every country\'s Plus and search packs cover what Claude charges, even when every search is used', () => {
  // Rough dollars per unit of each currency, and the tax already in store prices.
  const rates: Record<string, [number, number]> = { USD: [1, 0], GBP: [0.79, 0.2], EUR: [0.92, 0.22], MXN: [19.5, 0.16], BRL: [5.6, 0.1], ZAR: [18.2, 0.15], INR: [87, 0.18], IDR: [16300, 0.11], PHP: [58, 0.12], PKR: [280, 0.15], BDT: [121, 0.15], NGN: [1550, 0.075], KES: [129, 0.16] };
  for (const country of countryPrices) {
    const [rate, tax] = rates[country.currency]!;
    const net = (local: number) => ((local / (1 + tax)) * 0.85) / rate;
    const plus = plusIn(country.id);
    const cost = plus.answers * 0.001 + plus.searches * 0.03 + plus.strong * 30 * 0.04;
    assert.ok(cost <= net(country.plusMonth) * 0.85, `${country.id} Plus costs ${cost.toFixed(2)} of ${net(country.plusMonth).toFixed(2)}`);
    assert.ok(20 * 0.03 <= net(country.pack20) * 0.85 && 50 * 0.03 <= net(country.pack50) * 0.85, `${country.id} packs`);
  }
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

test('a tidy name does not change when tidied again', () => {
  for (const typed of ['delhi to chicho', 'hyd to dallas dec 2026', 'college freinds', 'delhi to dubai to newyork']) {
    const name = tidyGroupName(typed);
    assert.equal(tidyGroupName(name), name);
  }
});

test('the person’s groups are found by name, kind or city; invite codes are tidied', () => {
  const run = { id: 'a', name: 'Morning runners', kind: 'Sports and fitness', about: '', city: 'Irving', isPublic: true, members: 3 } as const;
  const trip = { id: 'b', name: 'Hyderabad → Dallas', kind: 'Travel companions', about: 'Help elders on the way', isPublic: true, members: 40 } as const;
  assert.deepEqual(findIn([run, trip], 'irving'), [run]);
  assert.deepEqual(findIn([run, trip], 'travel'), [trip]);
  assert.deepEqual(findIn([run, trip], 'elders'), [trip]);
  assert.equal(findIn([run, trip], '').length, 2);
  assert.equal(tidyInvite(' g1a2b 3c4d '), 'G1A2B3C4D');
  assert.ok(kindNames.length >= 15 && kindNames.includes('Seniors'));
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
  session.setDraft('uber to the airport');
  await session.askPrivately();
  assert.equal(session.panel.trip?.dropoff, 'the airport');
  assert.equal(session.room.applied.length, before, 'nothing was sent');
  session.setDraft('what should we do tonight?');
  await session.askPrivately();
  session.shareAnswer();
  await until(() => session.room.messages.some((message) => message.body.kind === 'sharedAnswer'));
  session.stop();
});

test('the AI tab answers by itself, and nothing reaches a friend until it is shared', async () => {
  let left = 2;
  const histories: number[] = [];
  const assistant: Assistant = { ...huddleAssistant, ask: (question, history, language) => { histories.push(history.length); return huddleAssistant.ask(question, history, language); } };
  const chat = new AIChat({ assistant: () => assistant, language: 'en', canAsk: () => left > 0, answered: () => { left--; }, doChatCommand: () => 'done' }, () => {});
  const session = demo();
  const before = session.room.applied.length;
  await chat.ask('uber to the airport');
  await chat.ask('order pizza');
  assert.deepEqual(chat.turns.map((turn) => turn.answer?.kind), ['ride', 'places']);
  assert.deepEqual(histories, [0, 2], 'earlier turns are context');
  await chat.ask('order sushi');
  assert.deepEqual([chat.turns.length, chat.draft], [2, 'order sushi'], 'over the limit, the question is kept');
  assert.equal(session.room.applied.length, before);
  assert.equal(session.hasPanel, false);
  session.stop();
});

test('every demo friend answers as themselves', async () => {
  for (const friend of demoFriends) {
    const session = new ChatSession({ id: friend.chatID, me: 'me', myName: 'Me', isDemo: true, transport: localTransport(demoHistory('me', 'Me', Date.now(), friend)), settings: settings(), changed: () => {}, alexDelay: 5 });
    session.setDraft('Free this weekend?');
    await session.sendDraft();
    await until(() => session.room.messages.at(-1)?.sender === friend.id);
    assert.equal(session.friendName, friend.name);
    session.stop();
  }
});

test('"for me" is not part of an address', () => {
  assert.deepEqual(tripFrom('get me an uber to the airport for me'), { pickup: '', dropoff: 'the airport' });
  assert.deepEqual(tripFrom('book an uber for me from work to the airport'), { pickup: 'work', dropoff: 'the airport' });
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

test('two people chat through the server and see the same room', async () => {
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
    ana.setDraft('Movie on Saturday?');
    await ana.sendDraft();
    await until(() => ben.room.messages.some((message) => message.body.kind === 'text' && message.body.text === 'Movie on Saturday?'));
    ben.setDraft('Yes!');
    await ben.sendDraft();
    await until(() => ana.room.messages.at(-1)?.sender === 'ben');
    assert.deepEqual(ana.room.messages, ben.room.messages);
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
  assert.deepEqual(await Promise.all([kind('get an Uber to the concert'), kind('find a concert'), kind('find tickets'), kind('busca conciertos', 'es'), kind('సినిమా టికెట్లు', 'te')]), ['ride', 'events', 'text', 'events', 'text']);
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

test('call history: missed calls, favorites, filters and days', async () => {
  const { byDay, callWords, favoritesOf, filterCalls, lengthText, missedSince } = await import('../src/core/calls.ts');
  const day = 86_400_000;
  const now = new Date(2027, 0, 10, 12).getTime();
  const ben = { username: 'ben', name: 'Ben' };
  const cal = { username: 'cal', name: 'Cal' };
  const calls = [
    { id: '1', isVideo: false, at: now - 1000, isOutgoing: false, with: ben, state: 'missed' as const },
    { id: '2', isVideo: true, at: now - day, isOutgoing: true, with: ben, state: 'answered' as const, seconds: 200 },
    { id: '3', isVideo: false, at: now - 3 * day, isOutgoing: true, with: cal, state: 'missed' as const },
  ];
  assert.equal(callWords(calls[0]!), 'Missed');
  assert.equal(callWords(calls[2]!), 'No answer', 'a call you made that nobody picked up is not "missed"');
  assert.equal(missedSince(calls, now - 5000), 1);
  assert.equal(missedSince(calls, now), 0);
  assert.deepEqual(filterCalls(calls, 'Missed').map((call) => call.id), ['1']);
  assert.deepEqual(filterCalls(calls, 'Video').map((call) => call.id), ['2']);
  assert.deepEqual(filterCalls(calls, 'All', 'ca').map((call) => call.id), ['3']);
  assert.deepEqual(favoritesOf(calls, ['cal'], [ben, cal]).map((one) => one.username), ['cal', 'ben'], 'starred first, then called often');
  assert.deepEqual(byDay(calls, now, () => 'Thursday').map((group) => group.title), ['Today', 'Yesterday', 'Thursday']);
  assert.equal(lengthText(200), '3 min');
  assert.equal(lengthText(3900), '1 hr 5 min');
});

test('contacts: numbers become +country form, with your own country code when they have none', async () => {
  const { fullNumber } = await import('../src/core/friends.ts');
  assert.equal(fullNumber('(512) 555-0147', '+1'), '+15125550147');
  assert.equal(fullNumber('1 512 555 0147', '+1'), '+15125550147');
  assert.equal(fullNumber('+91 98765 43210', '+1'), '+919876543210');
  assert.equal(fullNumber('098765 43210', '+91'), '+919876543210', 'a trunk 0 goes');
  assert.equal(fullNumber('0044 20 7946 0958', '+1'), '+442079460958');
  assert.equal(fullNumber('123', '+1'), undefined);
});

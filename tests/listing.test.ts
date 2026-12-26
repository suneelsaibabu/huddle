import assert from 'node:assert/strict';
import test from 'node:test';
import { huddleAssistant, withFinders } from '../src/core/assistant.ts';
import { ShopChat, shops } from '../src/core/shops.ts';
import { brandTotal, fitsPlan, locationPlan, planFor, planOf, planPrice } from '../src/core/directory.ts';
import { pricesFor } from '../src/core/aiLimit.ts';
import {
  answerFromListings, applyLive, claimed, dealsAt, ended, hoursIn, inviteCode, invitedBy, inviteOwner, isLiveLink, isShown, isStale, itemsAt, listingText,
  locationsByDistance, milesBetween, nearbyListings, openState, readRows, sampleInviteCode, sampleListings, sampleLiveSource, samplePoint, withData, withLocation, type Listing,
} from '../src/core/listing.ts';

const at = (time: string) => new Date(`2026-12-23T${time}`);
const listings = sampleListings(at('12:00').getTime());
const ask = (question: string, time = '22:30') => answerFromListings(question, listings, { here: samplePoint, now: at(time) });
const say = (question: string, time?: string) => { const reply = ask(question, time); return reply && listingText(reply, 'en'); };
const tumbleweed = listings.find((listing) => listing.id === 'drive')!;

test('one brand, many locations: the nearest comes first, each with its own hours, prices and deals', () => {
  const order = locationsByDistance(tumbleweed, samplePoint).map(({ location }) => location.id);
  assert.deepEqual(order, ['riverside', 'hilltop', 'airport']);
  // Seen from near the airport, the airport location is nearest.
  assert.equal(locationsByDistance(tumbleweed, tumbleweed.locations[2].at)[0].location.id, 'airport');
  const [riverside, hilltop, airport] = tumbleweed.locations;
  assert.equal(itemsAt(tumbleweed, airport).find((item) => item.name === 'Cheeseburger')!.price, 7, 'the airport adds $1');
  assert.ok(!itemsAt(tumbleweed, hilltop).some((item) => item.name === 'Chicken sandwich'));
  assert.deepEqual(dealsAt(tumbleweed, riverside, Date.now()).map((deal) => deal.id), ['two-burgers', 'shake-fries']);
  assert.deepEqual(dealsAt(tumbleweed, hilltop, Date.now()).map((deal) => deal.id), ['two-burgers'], 'a deal for one location stays there');
  assert.deepEqual(openState(hilltop, at('23:30')), { isOpen: false, opensAt: 6 });
  assert.deepEqual(openState(riverside, at('23:30')), { isOpen: true, until: 0 });
  assert.equal(openState(airport, at('03:00')).always, true);
  assert.deepEqual(openState({ id: 'late', name: 'Late', address: '', hours: [11, 26] }, new Date('2026-12-24T01:00:00')), { isOpen: true, until: 2 }, 'open past midnight');
  assert.equal(openState({ id: 'sun', name: 'Sun', address: '', hours: [7, 20], closedOn: [0] }, new Date('2026-12-27T12:00:00')).isOpen, false, 'closed on Sundays');
  assert.ok(Math.abs(milesBetween({ latitude: 30.2672, longitude: -97.7431 }, { latitude: 32.7767, longitude: -96.797 }) - 182) < 3, 'Austin to Dallas');
  assert.deepEqual(nearbyListings(listings, samplePoint, at('12:00')).slice(0, 2).map((match) => match.name), ['Quillbrook Hotel', 'Thistle & Tamarind']);
});

test('a customer’s AI answers from the listed data, with no AI and no guessing', () => {
  assert.equal(say('who has a deal on burgers near me'), 'The closest deal is at Tumbleweed Burgers, Riverside: 2 cheeseburgers for $10. It’s at 214 Sample Street, 0.8 miles away. Tumbleweed Burgers at Riverside has Cheeseburger $6, Chicken sandwich $7, Grilled chicken wrap $8.');
  assert.equal(say('Is Tumbleweed open now?'), 'Tumbleweed Burgers at Riverside is open until 12 AM.');
  assert.equal(say('Is Marigold open?'), 'Marigold Café at East Side is closed now. It opens at 7 AM.');
  assert.equal(say('how much is a desk lamp'), 'Pebblewick Store at North has Desk lamp $38.');
  assert.match(say('any deals near me?')!, /^The closest deal is at Quillbrook Hotel, Downtown: Third night 20% off\./);
  // A store with few left says so.
  assert.match(say('price of wireless earbuds')!, /Wireless earbuds \$49 \(4 left\)/);
  // Asking for what isn't listed, or about allergies, goes to the business's people.
  for (const question of ['does Tumbleweed have onion rings?', 'Is Tumbleweed gluten free?']) {
    const reply = ask(question)!;
    assert.equal(reply.handoff?.listingID, 'drive', question);
    assert.equal(reply.handoff?.chatID, 'drive');
  }
  // Everything else is left to the rest of Huddle AI.
  for (const question of ['find a dentist near me', 'order pizza', 'order chicken', 'get an uber to the airport', 'what did Alex say yesterday', 'gluten free food near me', 'mute Maya']) {
    assert.equal(ask(question), undefined, question);
  }
  assert.equal(ask('any deals on pizza near me'), undefined, 'nobody lists pizza');
  assert.equal(say('any deals on coffee?'), 'None of the businesses near you list a deal on that right now.');
});

test('scheduled items, such as flights, answer with the next one that hasn’t left', () => {
  const airline: Listing = {
    id: 'air', name: 'Bluefern Air', kind: 'Airline', about: '', deals: [], sync: 'live', syncedAt: 0,
    locations: [{ id: 'aus', name: 'Austin airport', address: 'Terminal 1', at: samplePoint, hours: [0, 24] }],
    items: [
      { id: 'bf100', name: 'BF 100 to Dallas', price: 89, at: '2026-12-23T09:00', category: 'flight' },
      { id: 'bf102', name: 'BF 102 to Dallas', price: 109, at: '2026-12-23T15:30', category: 'flight', left: 3 },
    ],
  };
  const reply = answerFromListings('next flight to Dallas', [airline], { here: samplePoint, now: at('12:00') })!;
  assert.equal(listingText(reply, 'en'), 'The next one is BF 102 to Dallas at 3:30 PM, $109.');
});

test('a business uploads a sheet of items, locations and deals, and is told what it couldn’t use', () => {
  const read = readRows([
    ['Type', 'Name', 'Price', 'Address', 'Latitude', 'Longitude', 'Hours', 'Deal', 'Ends'],
    ['item', 'Taco', '$3.50'],
    ['item', 'Taco', '4'],
    ['location', 'Oak Street', '', '1 Oak St', '30.30', '-97.70', '7am-10pm'],
    ['deal', '', '', '', '', '', '', 'Tacos 2 for $6', '2027-01-31'],
    ['deal', '', '', '', '', '', '', 'Old deal', '2025-01-01'],
    ['', 'Mystery', ''],
    ['location', 'Elm', '', '2 Elm St', '', '', '9-17'],
    ['location', 'Pine', '', '3 Pine St', '30.1', '-97.8', ''],
    [],
  ], Date.parse('2026-12-23'));
  assert.deepEqual(read.items, [{ id: 'taco', name: 'Taco', price: 3.5 }, { id: 'taco-2', name: 'Taco', price: 4 }]);
  assert.deepEqual(read.locations.map(({ id, hours, at: point }) => [id, hours, !!point]), [['oak-street', [7, 22], true], ['elm', [9, 17], false]]);
  assert.deepEqual(read.deals.map((deal) => deal.title), ['Tacos 2 for $6']);
  assert.deepEqual(read.problems.map((problem) => problem.values?.line), [6, 7, 8, 9]);
  // Without a type column, the columns a row fills decide.
  const menu = readRows([['Dish', 'Price', 'Description'], ['Pho', '12', 'Beef noodle soup']]);
  assert.deepEqual(menu.items, [{ id: 'pho', name: 'Pho', price: 12, detail: 'Beef noodle soup' }]);
  assert.equal(readRows([['a', 'b'], ['1', '2']]).problems.length, 1, 'a sheet with no known column names');
  assert.deepEqual([hoursIn('6-23'), hoursIn('11 AM to 2 AM'), hoursIn('Open 24 hours'), hoursIn('6:30 - 22:00'), hoursIn('noon')], [[6, 23], [11, 26], [0, 24], [6.5, 22], undefined]);
  const updated = withData(tumbleweed, { items: read.items, deals: [] }, 5);
  assert.deepEqual([updated.items.length, updated.deals.length, updated.locations, updated.syncedAt], [2, 2, tumbleweed.locations, 5], 'an empty section keeps what was there');
});

test('a live link keeps prices and seats current, and data that isn’t synced goes stale', async () => {
  assert.ok(isLiveLink('https://api.example.com/huddle') && !isLiveLink('http://api.example.com') && !isLiveLink('javascript:alert(1)'));
  const store = listings.find((listing) => listing.id === 'store')!;
  const update = await sampleLiveSource(() => 2 * 60_000)('https://api.pebblewick.example/stock', store);
  const live = applyLive(store, { ...update, items: [...update.items!, { id: 'lamp', price: -5 }] }, 99);
  assert.equal(live.syncedAt, 99);
  assert.equal(live.items.find((item) => item.id === 'earbuds')!.left, 2);
  assert.equal(live.items.find((item) => item.id === 'lamp')!.price, 38, 'a price below zero is ignored');
  await assert.rejects(sampleLiveSource()('http://insecure.example', store));
  const hour = 3_600_000;
  assert.deepEqual([isStale({ sync: 'live', syncedAt: 0 }, 60_000), isStale({ sync: 'live', syncedAt: 0 }, 3 * 60_000)], [false, true]);
  assert.deepEqual([isStale({ sync: 'hourly', syncedAt: 0 }, hour), isStale({ sync: 'daily', syncedAt: 0 }, 49 * hour), isStale({ sync: 'upload', syncedAt: 0 }, 29 * 24 * hour)], [false, true, false]);
});

test('plans are priced on locations, syncing and people; a brand pays for its page and each owner for their location', () => {
  const brand = planOf('brand');
  assert.equal(brand.locations, 0, 'no locations come with the brand page');
  assert.equal(planPrice(brand, 'month'), '$499');
  assert.equal(planPrice(locationPlan, 'month'), '$5');
  assert.deepEqual([planPrice(locationPlan, 'month', pricesFor('+91 98')), planPrice(brand, 'year')], ['₹99', '$4,990']);
  // 40,000 locations, like a worldwide chain run by local owners: $200,000 from the owners and $499 from the brand.
  assert.equal(brandTotal(40_000), '$200,499');
  assert.deepEqual([planFor(1).id, planFor(2).id, planFor(51).id, planFor(5000).id], ['free', 'local', 'brand', 'brand']);
  assert.deepEqual([fitsPlan(planOf('local'), 6), fitsPlan(brand, 6000)], [false, true]);
});

test('a brand invites each location’s owner, who joins with a code, pays, and runs its hours and local menu', () => {
  const downtown = () => tumbleweed.locations.find((location) => location.id === 'downtown')!;
  // Invited but not joined: customers don't see it, even right next to it.
  assert.ok(!locationsByDistance(tumbleweed, downtown().at).some(({ location }) => location.id === 'downtown'));
  assert.equal(invitedBy(listings, 'nope12'), undefined);
  assert.equal(invitedBy(listings, 'twd 4k8')?.location.id, 'downtown', 'codes ignore case and spaces');
  // The owner joins, and changes a price and what it sells.
  const mine = { ...claimed(downtown(), ' Maya ', 1000), prices: { i0: 5 }, lacks: ['i3'], localItems: [{ id: 'local-taco', name: 'Breakfast taco', price: 4 }] };
  assert.deepEqual(mine.owner, { status: 'active', name: 'Maya', since: 1000 });
  const brand = withLocation(tumbleweed, mine);
  assert.equal(invitedBy([brand], sampleInviteCode), undefined, 'a code works once');
  assert.equal(locationsByDistance(brand, mine.at)[0].location.id, 'downtown');
  const menu = itemsAt(brand, mine);
  assert.equal(menu.find((item) => item.id === 'i0')!.price, 5);
  assert.ok(!menu.some((item) => item.id === 'i3') && menu.some((item) => item.name === 'Breakfast taco'));
  assert.match(listingText(answerFromListings('breakfast taco near me', [brand], { here: mine.at, now: at('09:00') })!, 'en'), /Tumbleweed Burgers at Downtown has Breakfast taco \$4/);
  // The owner ends their plan, and the location is hidden again. The brand's page itself stays.
  const gone = withLocation(brand, ended(mine));
  assert.ok(!locationsByDistance(gone, mine.at).some(({ location }) => location.id === 'downtown'));
  assert.equal(locationsByDistance(gone, mine.at).length, 3);
  // A brand's new invite makes a code a person can read and type.
  const code = inviteCode(() => 0.5);
  assert.match(code, /^[2-9A-HJ-NP-Z]{6}$/);
  const invited = inviteOwner(tumbleweed, { id: 'lake', name: 'Lake', address: '1 Lake Rd', hours: [7, 21] }, code);
  assert.equal(invitedBy([invited], code)?.location.name, 'Lake');
  // Locations of a business that isn't a brand need no owner.
  assert.ok(isShown({ isBrand: false }, { id: 'x', name: 'X', address: '', hours: [0, 24] }));
});

test('Huddle AI answers business data first, for free, and leaves other asks alone', async () => {
  const assistant = withFinders(huddleAssistant, {
    places: async () => [], events: async () => [],
    listings: async (question) => answerFromListings(question, listings, { here: samplePoint, now: at('22:30') }),
  });
  const answer = await assistant.ask('who has a deal on burgers near me', [], 'en');
  assert.equal(answer.kind, 'listings');
  assert.equal((await assistant.ask('find a dentist near me', [], 'en')).kind, 'places');
  assert.equal((await assistant.ask('order dinner', [], 'en')).kind, 'places', 'real places to eat, not sample menus');
});

test('a business chat can answer from its data on the phone, before its own flow', () => {
  const chat = new ShopChat(shops.find((shop) => shop.id === 'drive')!, { language: 'en', changed: () => {}, delay: 0 });
  chat.answerWithData('Are you open now?', 'Tumbleweed Burgers at Riverside is open until 12 AM.');
  assert.deepEqual(chat.messages.slice(-2).map(({ from, body }) => [from, body.kind === 'text' && body.text]), [['me', 'Are you open now?'], ['ai', 'Tumbleweed Burgers at Riverside is open until 12 AM.']]);
  assert.deepEqual(locationsByDistance(tumbleweed).map(({ location }) => location.id), shops.find((shop) => shop.id === 'drive')!.places!.map((place) => place.id), 'the brand page and the drive-through chat share the locations customers see');
});

// Made-up businesses that rent rooms, book tables or sell things. Each is only data, so another business is one more entry.
// Everything here is sample data. A real business would connect its own system in place of it.
import { BusinessChat, addDays, dateIn, is, type BaseQuote, type BusinessInfo, type ChatOptions, type CommonBody, type DeskCard } from './business.ts';
import { translate, type Language, type Values } from './language.ts';
import { timeLabel } from './catalog.ts';
import { makeID } from './room.ts';
import { fold, matcher, tokensOf } from './understand.ts';
import { changeExtra, menus, priceOf, rulesFor, type ExtraLine, type MyBooking } from './bookings.ts';
import { sampleLogos } from './pictures.ts';

/** Something to book or buy. `at` is when it starts, for bookings. */
export type Item = { id?: string; name: string; detail: string; values?: Values; price: number; at?: number; lines?: BasketLine[]; placeID?: string };
/** One dish in an order to pick up. */
export type BasketLine = { id: string; name: string; price: number; count: number };
/** When a food order is ready, and the number to give at the pickup lane. */
export type Pickup = { number: number; readyAt: number; hereAt?: number; placeID: string; pay: Pay };
/** On the phone now, or to the person at the pickup window. */
export type Pay = 'card' | 'window';
/** One of a restaurant's locations. They share its page, but each has its own menu, prices and wait. */
export type ShopPlace = { id: string; name: string; address: string; miles: number; minutes: number; extra: number; lacks: string[] };
/** `extras` are food ordered ahead with a table, or add-ons with a room. */
export type Order = { code: string; item: Item; pickup?: Pickup; extras?: ExtraLine[] };
export type ShopQuote = BaseQuote & { item: Item; pay?: Pay; extras?: ExtraLine[] };
export type Delivery = { code: string; item: Item; packedAt: number; shippedAt: number; expectedAt: number };
export type ShopBody = { kind: 'places' } | { kind: 'items'; items: Item[] } | { kind: 'order'; order: Order } | { kind: 'delivery'; delivery: Delivery };

type Test = ReturnType<typeof matcher>;
/** The first rule whose words are in the message decides the answer. */
type Rule = { is: Test; isMine?: boolean } & ({ does: 'offer' | 'orders' | 'delivery' } | { does: 'say' | 'contact'; text: string });
export type Shop = BusinessInfo & {
  codeStart: string;
  rules: Rule[];
  items: (Omit<Item, 'at'> & { is?: Test; hour?: number; minute?: number })[];
  /** Shown above and below what's on offer, and when the customer picks. */
  offer: string;
  priceNote: string;
  question: string;
  approve: string;
  done: string;
  /** Bookings show a day, or a day and a time. */
  when?: 'day' | 'time';
  /** Food ordered here first and picked up at the drive-through, without its ordering line. */
  pickup?: boolean;
  /** Nearest first. Sample distances: a real restaurant's come from where the phone is. */
  places?: ShopPlace[];
  help: string;
  has?: { item: number; inDays: number };
};

const myBookings: Rule = { is: is.booking, isMine: true, does: 'orders' };

/** Food to order ahead with a table, or add-ons with a room, from the business's own menu. */
export const extrasMenu = (shop: Shop) => (shop.when ? menus[shop.id] ?? [] : []);

/** A table or room as the customer's My bookings keeps it. Rooms start at check-in, 3 PM. */
export function shopBooking(shop: Shop, { code, item, extras = [] }: Order, at: number): MyBooking {
  const day = new Date(item.at ?? at);
  const startsAt = shop.when === 'day' ? new Date(day.getFullYear(), day.getMonth(), day.getDate(), 15).getTime() : item.at ?? at;
  const booking: MyBooking = {
    code, businessID: shop.id, businessName: shop.name, kind: shop.kind === 'Hotel' ? 'room' : 'table', title: item.name, titleValues: item.values, detail: item.detail,
    startsAt, bookedAt: at, people: Number(item.values?.count ?? 2), seats: [], extras, menu: extrasMenu(shop), baseCents: item.price * 100,
    rules: rulesFor(shop.id), paidCents: 0, status: 'upcoming', history: [{ text: 'Booked', at }], picture: sampleLogos[shop.id],
  };
  return { ...booking, paidCents: priceOf(booking) };
}
const booked = 'You’re booked. This is a test, so no money was charged.';

const dishes = [
  { name: 'Cheeseburger', detail: 'With lettuce, tomato and pickles', price: 6, is: matcher('cheeseburger* burger* hamburg* hamburgues* చీజ్బర్గర్* బర్గర్* चीज़बर्गर* चीजबर्गर* बर्गर*') },
  { name: 'Chicken sandwich', detail: 'Crispy, with slaw', price: 7, is: matcher('sandwich* chicken pollo panin* శాండ్విచ్* చికెన్* सैंडविच* चिकन*') },
  { name: 'Fries', detail: 'Salted', price: 3, is: matcher('fries fry patatas papas patatine ఫ్రైస్* फ्राइज* फ्राइज़* फ्राई*') },
  { name: 'Vanilla shake', detail: '16 ounces', price: 5, is: matcher('shake* milkshake* batido* malteada* frullato* షేక్* शेक*') },
  { name: 'Iced tea', detail: 'Unsweetened', price: 2, is: matcher('tea iced helado freddo టీ चाय') },
  { name: 'Coffee', detail: 'Hot, 12 ounces', price: 2, is: matcher('coffee* cafe caffe కాఫీ* कॉफी* कॉफ़ी*') },
  { name: 'Grilled chicken wrap', detail: 'With greens and lime', price: 8, is: matcher('grill* wrap* griglia* parrilla గ్రిల్* ర్యాప్* ग्रिल* रैप*') },
];

export const shops: Shop[] = [
  {
    id: 'hotel', name: 'Quillbrook Hotel', kind: 'Hotel', about: 'Rooms in the center of Austin', person: 'Omar', hours: [0, 24], codeStart: 'QB',
    canHelp: ['Room prices and booking', 'Your bookings', 'Check-in, breakfast and parking'],
    quickAsks: ['Rooms for Friday', 'What time is check-in?', 'Is breakfast included?', 'My bookings', 'Talk to a person'],
    rules: [
      myBookings,
      { is: matcher('check* checkin checkout entrada salida ingresso arrivo చెక్* चेक*'), does: 'say', text: 'Check-in starts at 3 PM and check-out is by 11 AM.' },
      { is: matcher('breakfast* desayuno* colazione parking* parcheggio estacionamiento బ్రేక్ఫాస్ట్* అల్పాహారం* టిఫిన్* పార్కింగ్* नाश्ता* नाश्ते पार्किंग*'), does: 'say', text: 'Breakfast is included with every room. Parking is $15 a night.' },
      { is: matcher('room* stay* night* book* suite* hotel* tonight habitacion* cuarto* noche* camera camere stanza* notte notti reserv* prenot* gadi* kamra kamre రూమ్* గది* గదు* రాత్రి* బుక్* హోటల్* कमरा कमरे रूम* रात* बुक* होटल*'), does: 'offer' },
    ],
    items: [
      { name: 'Queen room', detail: 'Sleeps {count}', values: { count: 2 }, price: 129 },
      { name: 'King room', detail: 'Sleeps {count}', values: { count: 2 }, price: 159 },
      { name: 'Family suite', detail: 'Sleeps {count}', values: { count: 4 }, price: 219 },
    ],
    offer: 'Here are the rooms free that night.', priceNote: 'Prices for one night, taxes included.', question: 'AI: Book this room for {total}?', approve: 'Approve and book', done: booked, when: 'day',
    help: 'I can help with rooms, your bookings, check-in, breakfast and parking. Or ask to talk to a person.', has: { item: 1, inDays: 6 },
  },
  {
    id: 'restaurant', name: 'Thistle & Tamarind', kind: 'Restaurant', about: 'Dinner every day, tables for up to 8', person: 'Priya', hours: [12, 23], codeStart: 'TT',
    canHelp: ['Booking a table', 'Your bookings', 'The menu'],
    quickAsks: ['Table for 2 tonight', 'Table for 4 on Friday', 'What’s on the menu?', 'I have an allergy', 'My bookings', 'Talk to a person'],
    rules: [
      myBookings,
      { is: matcher('allerg* alerg* అలెర్జీ* ఎలర్జీ* एलर्जी*'), does: 'contact', text: 'For allergies, please check with a person at the restaurant. I don’t want to guess.' },
      { is: matcher('menu* carta serve dish* platos piatti మెనూ* మెను* मेन्यू* मेनू*'), does: 'say', text: 'On the menu: tamarind noodles $14, roast squash $16 and lamb stew $21.' },
      { is: matcher('table* seat* book* tonight dinner mesa* tavol* cena* reserv* prenot* టేబుల్* బుక్* డిన్నర్* टेबल* मेज बुक* डिनर*'), does: 'offer' },
    ],
    items: [[18, 0], [19, 30], [21, 0]].map(([hour, minute]) => ({ name: 'Table for {count}', detail: '', price: 0, hour, minute })),
    offer: 'Here are the tables free that day.', priceNote: 'Booking a table is free.', question: 'AI: Book this table? It’s free.', approve: 'Approve and book', done: booked, when: 'time',
    help: 'I can help with tables, your bookings and the menu. Or ask to talk to a person.',
  },
  {
    id: 'store', name: 'Pebblewick Store', kind: 'Store', about: 'Everyday things, delivered', person: 'Leo', hours: [8, 20], codeStart: 'PW',
    canHelp: ['Finding and buying products', 'Where your order is', 'Returns'],
    quickAsks: ['Where’s my order?', 'What do you sell?', 'Show me earbuds', 'How do returns work?', 'Talk to a person'],
    rules: [
      { is: matcher('return* refund* devol* reembols* reso resi restitu* rimbors* రిటర్న్* రీఫండ్* रिटर्न* रिफंड* वापस* वापसी*'), does: 'say', text: 'Returns are free for 30 days. The refund goes back to your card 3 to 5 days after we get the item.' },
      { is: matcher('earbud* headphone* earphone* audifono* auricular* auricolar* ఇయర్బడ్* ఇయర్ఫోన్* ईयरबड* इयरबड* backpack* bag mochila* zain* బ్యాక్ప్యాక్* बैकपैक* lamp* lampar* lampad* ల్యాంప్* लैंप* लैम्प*'), does: 'offer' },
      { is: matcher('order* delivery package track* pedido* envio paquete ordin* pacco consegna ఆర్డర్* డెలివరీ* ऑर्डर* डिलीवरी*'), does: 'delivery' },
      { is: matcher('sell* buy* shop* product* price* cost* venden vendes comprar vend* compr* prodott* అమ్ము* అమ్మ* కొన* ధర* बेच* खरीद* कीमत*'), does: 'offer' },
    ],
    items: [
      { name: 'Wireless earbuds', detail: 'Black, 24-hour battery', price: 49, is: matcher('earbud* headphone* earphone* audifono* auricular* auricolar* ఇయర్బడ్* ఇయర్ఫోన్* ईयरबड* इयरबड*') },
      { name: 'Everyday backpack', detail: 'Gray, fits a laptop', price: 64, is: matcher('backpack* bag mochila* zain* బ్యాక్ప్యాక్* बैकपैक*') },
      { name: 'Desk lamp', detail: 'White, three brightness levels', price: 38, is: matcher('lamp* lampar* lampad* ల్యాంప్* लैंप* लैम्प*') },
    ],
    offer: 'Here’s what I found.', priceNote: 'Taxes and delivery included.', question: 'AI: Buy this for {total}?', approve: 'Approve and buy', done: 'Order placed. This is a test, so no money was charged.',
    help: 'I can help you find products, track an order or return something. Or ask to talk to a person.',
  },
  {
    id: 'drive', name: 'Tumbleweed Burgers', kind: 'Restaurant', about: 'Drive-through: order here, then skip the ordering line', person: 'Dana', hours: [6, 24], codeStart: 'TB', pickup: true,
    canHelp: ['Ordering before you arrive', 'When your order is ready', 'The menu'],
    quickAsks: ['What’s on the menu?', '2 cheeseburgers and fries', 'Do you have grilled chicken?', 'My orders', 'I have an allergy', 'Talk to a person'],
    rules: [
      { is: matcher('allerg* alerg* అలెర్జీ* ఎలర్జీ* एलर्जी*'), does: 'contact', text: 'For allergies, please check with a person at the restaurant. I don’t want to guess.' },
      { is: (token) => dishes.some((dish) => dish.is(token)), does: 'offer' },
      { is: matcher('order orders pedido pedidos ordine ordini ready lista pronto ఆర్డర్* ऑर्डर*'), isMine: true, does: 'orders' },
      { is: matcher('menu* carta food eat drink* hungry order* pedir comer ordinare mangiare మెనూ* మెను* మెనులో* తిన* मेन्यू* मेनू* खाना खाने'), does: 'offer' },
    ],
    items: dishes,
    places: [
      { id: 'riverside', name: 'Riverside', address: '214 Sample Street', miles: 0.8, minutes: 12, extra: 0, lacks: [] },
      { id: 'hilltop', name: 'Hilltop', address: '90 Example Avenue', miles: 2.3, minutes: 8, extra: 0, lacks: ['Chicken sandwich'] },
      { id: 'airport', name: 'Airport', address: '7 Test Road', miles: 6.1, minutes: 15, extra: 1, lacks: ['Vanilla shake', 'Iced tea'] },
    ],
    offer: 'Tap what you’d like, or just tell me.', priceNote: 'Taxes included. Each tap adds one.', question: 'AI: Place this order for {total}?', approve: 'Approve and order', done: 'Order placed. This is a test, so no money was charged.',
    help: 'Tell me what you’d like to eat or drink. Or ask to talk to a person.',
  },
];

const [hotel, restaurant, store] = shops;
/** A second store: the same service with other things to sell. */
const anotherStore = (info: Pick<Shop, 'id' | 'name' | 'about' | 'person' | 'codeStart' | 'quickAsks' | 'items'>): Shop => ({
  ...store, ...info,
  // The second rule offers what the message names.
  rules: store.rules.map((rule, i) => (i === 1 ? { does: 'offer', is: (token) => info.items.some((item) => item.is?.(token)) } : rule)),
});
shops.push(
  {
    ...restaurant, id: 'cafe', name: 'Marigold Café', about: 'Breakfast and coffee, all day', person: 'Nina', codeStart: 'MC',
    rules: restaurant.rules.map((rule) => (rule.does === 'say' ? { ...rule, text: 'On the menu: pancakes $11, avocado toast $12 and coffee $4.' } : rule)),
  },
  {
    ...hotel, id: 'inn', name: 'Larkspur Inn', about: 'Quiet rooms by the lake', person: 'Sofia', codeStart: 'LI', has: undefined,
    items: hotel.items.map((item, i) => ({ ...item, price: [89, 109, 149][i] })),
  },
  anotherStore({
    id: 'electronics', name: 'Copperline Electronics', about: 'Chargers, speakers and laptop stands', person: 'Marcus', codeStart: 'CE',
    quickAsks: ['Where’s my order?', 'What do you sell?', 'How do returns work?', 'Talk to a person'],
    items: [
      { name: 'Phone charger', detail: 'Fast charging', price: 25, is: matcher('charger* cargador* caricator* caricabatter* ఛార్జర్* चार्जर*') },
      { name: 'Bluetooth speaker', detail: 'Small and loud', price: 45, is: matcher('speaker* altavoz* parlante* altoparlant* స్పీకర్* स्पीकर*') },
      { name: 'Laptop stand', detail: 'Fits most laptops', price: 32, is: matcher('stand* soporte* supporto స్టాండ్* स्टैंड*') },
    ],
  }),
  anotherStore({
    id: 'books', name: 'Inkwell Books', about: 'Books and gifts, delivered', person: 'Hana', codeStart: 'IB',
    quickAsks: ['Where’s my order?', 'What do you sell?', 'How do returns work?', 'Talk to a person'],
    items: [
      { name: 'Mystery novel', detail: 'Paperback', price: 16, is: matcher('novel* novela* romanz* నవల* उपन्यास*') },
      { name: 'Cookbook', detail: '60 easy recipes', price: 28, is: matcher('cookbook* recipe* receta* ricett* వంట* रेसिपी*') },
      { name: 'Reading light', detail: 'Clips onto a book', price: 14, is: matcher('light* luz luce లైట్* लाइट*') },
    ],
  }),
);

const isHavingAsk = (text: string) => { const tokens = tokensOf(text); return tokens.some(having) && !tokens.some(wanting); };
const maxTable = 8;
const maxCount = 20;
const grilled = matcher('grill* wrap* griglia* parrilla గ్రిల్* ర్యాప్* ग्रिल* रैप*');
const chicken = matcher('chicken pollo చికెన్* चिकन*');
const having = matcher('have has got sell tienen tiene hay avete unda unnaya hai milega ఉందా ఉన్నాయా मिलेगा मिलता');
const wanting = matcher('i want give can add need quiero vorrei kavali chahiye');
const removing = matcher('remove without sin quita* senza togli* తీసేయ* వద్దు हटा* बिना');
const numberWords = ['two dos due rendu రెండు दो', 'three tres tre moodu మూడు तीन', 'four cuatro quattro naalugu నాలుగు चार'].map(matcher);

/** What one location sells, at its own prices. */
export const menuAt = ({ items }: Shop, place: ShopPlace) => items.map(({ name, detail, price }, i) => ({ id: `i${i}`, name, detail, price: price + place.extra, placeID: place.id })).filter(({ name }) => !place.lacks.includes(name));

/** Several dishes as one thing to pay for. */
export const basketItem = (lines: BasketLine[], place?: ShopPlace): Item => ({ name: 'Your order', detail: 'Pick up at {place}', values: { place: place?.name ?? '' }, placeID: place?.id, price: lines.reduce((sum, { price, count }) => sum + price * count, 0), lines });

export class ShopChat extends BusinessChat<ShopBody, ShopQuote> {
  readonly shop: Shop;
  orders: Order[] = [];
  readonly delivery?: Delivery;
  /** The location they're ordering from. */
  place?: ShopPlace;
  /** What they asked for before picking a location. */
  protected wanted = '';

  constructor(shop: Shop, options: ChatOptions) {
    super(shop, options);
    this.shop = shop;
    const start = this.now();
    if (shop.has) this.orders = [{ code: `${shop.codeStart}4T8M`, item: this.itemsOn(addDays(start, shop.has.inDays), '')[shop.has.item] }];
    if (shop.kind === 'Store') {
      this.delivery = { code: `${shop.codeStart}9R3D`, item: this.itemsOn(start, '')[1], packedAt: addDays(start, -2).getTime(), shippedAt: addDays(start, -1).getTime(), expectedAt: addDays(start, 2).getTime() };
    }
    this.say('Hi! I’m {business}’s AI. How can I help?', options.language, { business: shop.name });
  }

  /** Opens the location a message names. */
  protected goToNamed(text: string, language: Language): boolean {
    const place = this.shop.places?.find(({ name }) => tokensOf(text).some(({ plain }) => plain === fold(name)));
    if (!place || place === this.place) return false;
    this.choosePlace(place.id, language);
    return true;
  }
  protected choices(body: ShopBody | CommonBody) {
    if (body.kind === 'places') return (this.shop.places ?? []).map(({ id }) => () => this.choosePlace(id, this.askedIn));
    return body.kind === 'items' ? body.items.map((item) => () => void this.pick(item)) : [];
  }

  protected answer(text: string, language: Language) {
    if (this.goToNamed(text, language)) return undefined;
    const tokens = tokensOf(text);
    const has = (test: Test) => tokens.some(test);
    if (has(is.person)) return this.talkToPerson(language);
    if (has(is.cancel)) return this.shop.when ? this.offerManage(language) : this.offerContact('I can’t cancel that yet. A person can do it for you.', language);
    const rule = this.shop.rules.find((item) => has(item.is) && (!item.isMine || has(is.mine)));
    switch (rule?.does) {
      case 'say': return this.say(rule.text, language);
      case 'contact': return this.offerContact(rule.text, language);
      case 'orders': {
        const show = () => {
          this.say(this.shop.pickup ? (this.orders.length ? 'Here are your orders.' : 'You have no orders here yet.') : this.orders.length ? 'Here are your bookings.' : 'You have no bookings here yet.', language);
          this.orders.forEach((order) => this.add('ai', { kind: 'order', order }));
        };
        // Food ordered in this chat is already theirs.
        return this.shop.pickup && this.orders.length ? show() : this.askPrivate(language, show);
      }
      case 'delivery':
        return this.askPrivate(language, () => {
          this.say('Your order is on its way.', language);
          this.add('ai', { kind: 'delivery', delivery: this.delivery! });
          this.orders.forEach((order) => this.add('ai', { kind: 'order', order }));
        });
      case 'offer': return this.showItems(text, language);
      default:
        if (this.shop.pickup && isHavingAsk(text)) return this.showItems(text, language);
        if (has(is.call)) return this.offerContact('You can call customer care or chat with a person.', language);
        return this.say(this.shop.help, language);
    }
  }

  private showItems(text: string, language: Language) {
    const { shop } = this;
    if (shop.pickup) {
      if (!this.place) return this.askPlace(text, language);
      if (this.tellIfSold(text, language) || this.addNamed(text, language)) return;
      if (isHavingAsk(text)) this.say('I can’t find that on the menu at {place}.', language, { place: this.place.name });
      this.say(shop.offer, language);
      return this.add('ai', { kind: 'items', items: menuAt(shop, this.place) });
    }
    if (shop.kind === 'Restaurant' && this.peopleIn(text) > maxTable) return this.offerContact('For more than 8 people, please ask a person at the restaurant.', language);
    const now = this.now();
    let items = this.itemsOn(dateIn(text, now) ?? now, text).filter((item) => !this.hasPassed(item));
    if (!items.length) items = this.itemsOn(addDays(now, 1), text);
    this.say(shop.offer, language);
    this.add('ai', { kind: 'items', items });
  }

  /** Answers "do they have grilled chicken?" and offers to add it. */
  private tellIfSold(text: string, language: Language): boolean {
    const named = isHavingAsk(text) ? this.linesIn(text) : [];
    const sold = this.sellable(named);
    if (!sold.length) return false;
    const names = sold.map(({ name, price }) => `${translate(language, name)}, $${price}`).join('. ');
    this.say('Yes, {place} has {names}. Want me to add it to your order?', language, { place: this.place!.name, names });
    this.offered = () => {
      this.say('Here’s your order. Change it, or say yes when it’s right.', language);
      this.setBasket(this.basketWith(sold));
    };
    return true;
  }

  /** Puts the dishes a message names in the order. Says so if this location doesn't sell one. */
  private addNamed(text: string, language: Language): boolean {
    const named = this.linesIn(text);
    if (!named.length) return false;
    const menu = menuAt(this.shop, this.place!);
    const sold = this.sellable(named);
    const missing = named.filter((line) => !menu.some((item) => item.id === line.id));
    if (missing.length) this.say('Not sold at {place}: {names}.', language, { place: this.place!.name, names: missing.map((line) => translate(language, line.name)).join(', ') });
    if (sold.length) {
      this.say('Here’s your order. Change it, or say yes when it’s right.', language);
      this.setBasket(this.basketWith(sold, tokensOf(text).some(removing)));
    }
    return true;
  }
  /** Only what this location sells, at its prices. */
  private sellable(lines: BasketLine[]) {
    const menu = menuAt(this.shop, this.place!);
    return lines.flatMap((line) => { const item = menu.find(({ id }) => id === line.id); return item ? [{ ...line, price: item.price }] : []; });
  }

  private askedIn: Language = 'en';
  protected askPlace(text: string, language: Language) {
    this.askedIn = language;
    this.wanted = text;
    this.say('Which location will you pick up from? The nearest is first.', language);
    this.add('ai', { kind: 'places' });
  }
  changePlace(language: Language) { this.askPlace('', language); }
  /** The store picked last time for this brand, set quietly when the chat opens again. */
  usePlace(id: string) {
    const place = this.shop.places?.find((item) => item.id === id);
    if (place && !this.place) this.place = place;
  }

  /** Shows that location's menu, with what they'd already asked for in the order. */
  choosePlace(id: string, language: Language) {
    const place = this.shop.places?.find((item) => item.id === id);
    if (!place || (place === this.place && !this.wanted)) return;
    const [before, wanted] = [this.basket, this.wanted];
    this.place = place;
    this.wanted = '';
    this.say('You’re ordering from {place}. Here’s its menu.', language, { place: place.name });
    this.showMenu(before, wanted, language);
  }
  protected showMenu(before: BasketLine[], wanted: string, language: Language) {
    this.add('ai', { kind: 'items', items: menuAt(this.shop, this.place!) });
    const kept = this.sellable(before);
    if (kept.length < before.length) this.say('Some of your order isn’t sold here, so it was taken off.', language);
    if (kept.length) this.setBasket(kept);
    if (!this.tellIfSold(wanted, language)) this.addNamed(wanted, language);
  }

  /** Only with a server. See shopsLive.ts. */
  protected showCard(_card: DeskCard) {}

  private peopleIn(text: string) { return Number(text.match(/\d+/)?.[0] ?? 2) || 2; }

  /** Everything on offer that day, or only what the message names. */
  private itemsOn(date: Date, text: string): Item[] {
    const tokens = tokensOf(text);
    const named = this.shop.items.filter((item) => item.is && tokens.some(item.is));
    return (named.length ? named : this.shop.items).map(({ name, detail, values, price, hour, minute }) => ({
      id: `i${this.shop.items.findIndex((item) => item.name === name)}`, name, detail, price, values: values ?? { count: this.peopleIn(text) },
      at: this.shop.when && new Date(date.getFullYear(), date.getMonth(), date.getDate(), hour ?? 23, minute ?? 59).getTime(),
    }));
  }

  private hasPassed(item: Item) { return item.at !== undefined && item.at <= this.now().getTime(); }

  /** The dishes a message names, each with the number said before it. */
  protected linesIn(text: string): BasketLine[] {
    const lines: BasketLine[] = [];
    let count = 1;
    const tokens = tokensOf(text);
    // "Grilled chicken" is one dish, not two.
    const isGrilled = tokens.some(grilled);
    for (const token of tokens) {
      if (isGrilled && chicken(token)) continue;
      const word = numberWords.findIndex((test) => test(token));
      const said = Number(token.plain) || (word >= 0 ? word + 2 : 0);
      const index = this.shop.items.findIndex((item) => item.is?.(token));
      if (index >= 0) {
        const { name, price } = this.shop.items[index];
        if (!lines.some((line) => line.name === name)) lines.push({ id: `i${index}`, name, price, count: Math.min(maxCount, count) });
        count = 1;
      } else if (said >= 2) count = said;
    }
    return lines;
  }

  /** What's in the order that is waiting for a yes. */
  get basket(): BasketLine[] {
    const quote = this.quotes[this.quotes.length - 1];
    return (quote && !quote.result && quote.item.lines) || [];
  }
  private basketWith(lines: BasketLine[], isLess = false): BasketLine[] {
    const more = lines.filter((line) => !isLess && !this.basket.some((old) => old.id === line.id));
    return [...this.basket.map((old) => {
      const line = lines.find((item) => item.id === old.id);
      return line ? { ...old, count: isLess ? 0 : Math.min(maxCount, old.count + line.count) } : old;
    }), ...more].filter((line) => line.count > 0);
  }
  protected setBasket(lines: BasketLine[]) { if (lines.length) this.offer({ id: makeID(), item: basketItem(lines, this.place), pay: this.pay }); else this.clearBasket(); }
  private clearBasket() { const quote = this.quotes[this.quotes.length - 1]; if (quote?.item.lines) this.updateQuote(quote.id, { result: 'declined' }); }

  /** One more or one fewer of a dish, before the customer's yes. */
  changeLine(quoteID: string, lineID: string, by: number) {
    const lines = this.basket.map((line) => (line.id === lineID ? { ...line, count: Math.min(maxCount, line.count + by) } : line)).filter((line) => line.count > 0);
    this.updateQuote(quoteID, lines.length ? { item: basketItem(lines, this.place) } : { result: 'declined' });
  }

  private get pay(): Pay { return this.quotes[this.quotes.length - 1]?.pay ?? 'card'; }
  setPay(quoteID: string, pay: Pay) { this.updateQuote(quoteID, { pay }); }

  /** The customer is at the drive-through. */
  arrive(code: string, language: Language) {
    this.orders = this.orders.map((order) => (order.code === code && order.pickup ? { ...order, pickup: { ...order.pickup, hereAt: this.now().getTime() } } : order));
    const order = this.orders.find((item) => item.code === code);
    if (order) this.greet(order, language);
  }
  protected greet({ pickup }: Order, language: Language) {
    if (!pickup) return;
    this.say(pickup.readyAt <= this.now().getTime() ? 'Go to the pickup lane and give number {number}. You can skip the ordering line.' : 'They know you’re here. Your order is ready about {time}. Then use the pickup lane and give number {number}.', language, { number: pickup.number, time: timeLabel(pickup.readyAt) });
  }

  protected recordCodes() { return [...this.orders, ...(this.delivery ? [this.delivery] : [])].map((order) => order.code); }

  /** A menu shown earlier for another location can't be ordered from. */
  canPick(item: Item) { return item.placeID === this.place?.id; }
  /** One more or one fewer dish to order ahead, or add-on, before the yes. */
  changeExtra(quoteID: string, extraID: string, by: number) {
    const quote = this.quotes.find((item) => item.id === quoteID);
    if (quote) this.updateQuote(quoteID, { extras: changeExtra(extrasMenu(this.shop), quote.extras ?? [], extraID, by) });
  }
  pick(item: Item) {
    if (!this.canPick(item)) return undefined;
    if (!this.shop.pickup) return this.offer({ id: makeID(), item, extras: [] });
    return this.setBasket(this.basketWith([{ id: item.id!, name: item.name, price: item.price, count: 1 }]));
  }
  protected isStillOffered({ item }: ShopQuote) { return !this.hasPassed(item) && this.canPick(item); }
  protected complete({ item, pay = 'card', extras }: ShopQuote, language: Language) {
    const { place } = this;
    const pickup = item.lines && place && { number: 10 + Math.floor(Math.random() * 90), readyAt: this.now().getTime() + place.minutes * 60_000, placeID: place.id, pay };
    this.finishOrder({ code: this.newCode(this.shop.codeStart), item, pickup, ...(extras?.length && { extras }) }, language);
  }
  protected finishOrder(order: Order, language: Language) {
    this.orders = [...this.orders, order];
    if (this.shop.when && !order.item.lines) this.booked(shopBooking(this.shop, order, this.now().getTime()));
    this.say(this.shop.done, language);
    this.add('ai', { kind: 'order', order });
  }
}

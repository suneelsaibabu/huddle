// Made-up businesses that rent rooms, book tables or sell things. Each is only data, so another business is one more entry.
// Everything here is sample data. A real business would connect its own system in place of it.
import { BusinessChat, addDays, dateIn, is, type BaseQuote, type BusinessInfo, type ChatOptions } from './business.ts';
import type { Language, Values } from './language.ts';
import { makeID } from './room.ts';
import { matcher, tokensOf } from './understand.ts';

/** Something to book or buy. `at` is when it starts, for bookings. */
export type Item = { name: string; detail: string; values?: Values; price: number; at?: number };
export type Order = { code: string; item: Item };
export type ShopQuote = BaseQuote & { item: Item };
export type Delivery = { code: string; item: Item; packedAt: number; shippedAt: number; expectedAt: number };
export type ShopBody = { kind: 'items'; items: Item[] } | { kind: 'order'; order: Order } | { kind: 'delivery'; delivery: Delivery };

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
  help: string;
  has?: { item: number; inDays: number };
};

const myBookings: Rule = { is: is.booking, isMine: true, does: 'orders' };
const booked = 'You’re booked. This is a test, so no money was charged.';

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

const maxTable = 8;

export class ShopChat extends BusinessChat<ShopBody, ShopQuote> {
  readonly shop: Shop;
  orders: Order[] = [];
  readonly delivery?: Delivery;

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

  protected answer(text: string, language: Language) {
    const tokens = tokensOf(text);
    const has = (test: Test) => tokens.some(test);
    if (has(is.person)) return this.talkToPerson(language);
    if (has(is.cancel)) return this.offerContact('I can’t cancel that yet. A person can do it for you.', language);
    const rule = this.shop.rules.find((item) => has(item.is) && (!item.isMine || has(is.mine)));
    switch (rule?.does) {
      case 'say': return this.say(rule.text, language);
      case 'contact': return this.offerContact(rule.text, language);
      case 'orders':
        return this.askPrivate(language, () => {
          this.say(this.orders.length ? 'Here are your bookings.' : 'You have no bookings here yet.', language);
          this.orders.forEach((order) => this.add('ai', { kind: 'order', order }));
        });
      case 'delivery':
        return this.askPrivate(language, () => {
          this.say('Your order is on its way.', language);
          this.add('ai', { kind: 'delivery', delivery: this.delivery! });
          this.orders.forEach((order) => this.add('ai', { kind: 'order', order }));
        });
      case 'offer': return this.showItems(text, language);
      default:
        if (has(is.call)) return this.offerContact('You can call customer care or chat with a person.', language);
        return this.say(this.shop.help, language);
    }
  }

  private showItems(text: string, language: Language) {
    const { shop } = this;
    if (shop.kind === 'Restaurant' && this.peopleIn(text) > maxTable) return this.offerContact('For more than 8 people, please ask a person at the restaurant.', language);
    const now = this.now();
    let items = this.itemsOn(dateIn(text, now) ?? now, text).filter((item) => !this.hasPassed(item));
    if (!items.length) items = this.itemsOn(addDays(now, 1), text);
    this.say(shop.offer, language);
    this.add('ai', { kind: 'items', items });
  }

  private peopleIn(text: string) { return Number(text.match(/\d+/)?.[0] ?? 2) || 2; }

  /** Everything on offer that day, or only what the message names. */
  private itemsOn(date: Date, text: string): Item[] {
    const tokens = tokensOf(text);
    const named = this.shop.items.filter((item) => item.is && tokens.some(item.is));
    return (named.length ? named : this.shop.items).map(({ name, detail, values, price, hour, minute }) => ({
      name, detail, price, values: values ?? { count: this.peopleIn(text) },
      at: this.shop.when && new Date(date.getFullYear(), date.getMonth(), date.getDate(), hour ?? 23, minute ?? 59).getTime(),
    }));
  }

  private hasPassed(item: Item) { return item.at !== undefined && item.at <= this.now().getTime(); }

  protected recordCodes() { return [...this.orders, ...(this.delivery ? [this.delivery] : [])].map((order) => order.code); }

  pick(item: Item) { this.offer({ id: makeID(), item }); }
  protected isStillOffered({ item }: ShopQuote) { return !this.hasPassed(item); }
  protected complete({ item }: ShopQuote, language: Language) {
    const order = { code: this.newCode(this.shop.codeStart), item };
    this.orders = [...this.orders, order];
    this.say(this.shop.done, language);
    this.add('ai', { kind: 'order', order });
  }
}

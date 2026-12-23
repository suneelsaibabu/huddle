// A pretend hotel, restaurant, drive-through or store's own system. Everything in it is made up.
import { menuAt, shops } from '../src/core/shops.ts';
import { addDays, clockIn, digits, isDay, luckOf, newCode, rulesAbout, searchIn, serve } from './pretend.mjs';

const colors = ['Black', 'White', 'Gray', 'Blue', 'Green', 'Red'];
/** More to sell than the phone's few samples, in every color. */
const moreItems = {
  store: [['Water bottle', 'Steel, 24 ounces', 22], ['Throw blanket', 'Soft cotton', 35], ['Umbrella', 'Folds small', 18], ['Notebook', '200 pages', 9], ['Kitchen timer', 'Magnetic back', 12], ['Yoga mat', 'Extra thick', 29], ['Beach towel', 'Dries fast', 24], ['Travel mug', 'Keeps drinks hot 6 hours', 19]],
  electronics: [['Charging cable', 'USB-C, 6 feet', 12], ['Power bank', 'Two full phone charges', 34], ['Webcam', 'Full HD', 42], ['Wireless mouse', 'Quiet clicks', 21], ['Keyboard', 'Bluetooth', 48]],
  books: [['Travel journal', '120 pages', 15], ['Bookends', 'Set of two', 20], ['Bookmark', 'Leather', 6]],
};
const allergies = ['Allergies', 'The kitchen must answer allergy questions. Please ask a person.'];
const rules = {
  Hotel: [['Check-in and check-out', 'Check-in starts at 3 PM and check-out is by 11 AM. Bags can be left at the desk on both days.'], ['Breakfast', 'Breakfast is included with every room, 7 AM to 10 AM.'], ['Parking', 'Parking is $15 a night.'], ['Cancelling a room', 'Free until 6 PM the day before. After that, one night is charged.'], ['Pets', 'Dogs up to 40 pounds stay for $25 a night.']],
  Restaurant: [allergies, ['Tables', 'Booking is free. A table is held for 15 minutes. For more than 8 people, ask a person.'], ['Cancelling a table', 'Free at any time. A person at the restaurant does it for you.']],
  Pickup: [allergies, ['Drive-through pickup', 'Order here first, then use the pickup lane and give your number. The pickup lane has no ordering line. The kitchen keeps an order warm for 30 minutes.'], ['Changing or cancelling an order', 'You can change an order until you approve it. After that the kitchen has started, so ask a person.']],
  Store: [['Returns and refunds', 'Returns are free for 30 days. The refund goes back to the card 3 to 5 days after the store gets the item.'], ['Delivery', 'Delivery is free and takes 2 to 4 days.'], ['Broken or wrong items', 'A broken or wrong item is replaced free. A person can start it.']],
};
const maxTable = 8;

export function makeShopAPI({ id, key, now = Date.now, others = 5000 }) {
  const shop = shops.find((item) => item.id === id);
  const today = () => clockIn(now()).slice(0, 10);
  const products = shop.items.map(({ name, detail, price }) => ({ name, detail, price })).concat((moreItems[id] ?? []).flatMap(([name, detail, price]) => colors.map((color) => ({ name: `${name}, ${color.toLowerCase()}`, detail, price }))));
  const sold = new Map();
  const orders = new Map();
  const byPhone = new Map();

  /** Every price and what's left come from here, for an item's `id`: its kind, number, people and day. */
  const itemWith = (itemID) => {
    const [, index, people, day] = /^i(\d+)(?:-(\d+)-(\d{4}-\d\d-\d\d))?$/.exec(itemID ?? '') ?? [];
    const base = shop.items[index] ?? products[index];
    if (!products[index] || !!shop.when !== !!day || (day && (!isDay(day) || day < today()))) return undefined;
    const luck = luckOf(`${id} ${itemID}`);
    if (!shop.when) return { id: itemID, ...products[index], left: 2 + (luck % 40) - (sold.get(itemID) ?? 0) };
    const isBusy = [5, 6].includes(new Date(`${day}T00:00:00Z`).getUTCDay());
    const count = Number(people);
    if (shop.when === 'time') {
      const time = `${String(base.hour).padStart(2, '0')}:${String(base.minute).padStart(2, '0')}`;
      return count >= 1 && count <= maxTable ? { id: itemID, name: `Table for ${count}`, detail: '', price: 0, at: `${day}T${time}`, left: (luck % 4) - (sold.get(itemID) ?? 0) } : undefined;
    }
    const sleeps = base.values.count;
    return count <= sleeps ? { id: itemID, name: base.name, detail: `Sleeps ${sleeps}`, price: base.price + (isBusy ? 30 : 0), at: `${day}T23:59`, left: (luck % 7) - (sold.get(itemID) ?? 0) } : undefined;
  };
  const isFree = (item) => !!item && item.left > 0 && (!item.at || item.at > clockIn(now()));

  const keep = (order) => { orders.set(order.code, order); byPhone.set(order.phone, [...(byPhone.get(order.phone) ?? []), order.code]); return order; };
  const shipped = () => ({ packed: addDays(today(), -2), shipped: addDays(today(), -1), expected: addDays(today(), 2) });
  for (let i = 0; i < others; i++) {
    const item = itemWith(shop.when ? `i${i % shop.items.length}-2-${addDays(today(), i % 60)}` : `i${i % products.length}`);
    // Six characters after the start, so a guess never opens one of these.
    keep({ code: `${shop.codeStart}${(0x100000 + i).toString(16).toUpperCase()}`, phone: `1555${String(i).padStart(7, '0')}`, item });
  }
  /** Whoever tries the demo gets something of their own to ask about. A drive-through starts empty. */
  const welcome = (phone) => {
    byPhone.set(phone, []);
    if (shop.pickup) return;
    keep({ code: newCode(shop.codeStart, orders), phone, item: itemWith(shop.when ? `i1-2-${addDays(today(), 6)}` : 'i1'), ...(!shop.when && { delivery: shipped() }) });
  };
  const shown = ({ phone, item, ...order }) => ({ ...order, ...(item && { item: { ...item, left: undefined } }) });

  const placeWith = (place) => shop.places?.find((item) => item.id === place);
  /** Only what this location sells, at its prices. */
  const linesOf = (wanted, place) => {
    const menu = menuAt(shop, place);
    const counts = new Map();
    for (const line of Array.isArray(wanted) ? wanted.slice(0, 30) : []) if (menu.some((item) => item.id === line?.id)) counts.set(line.id, Math.min(20, (counts.get(line.id) ?? 0) + Math.floor(Number(line.count) || 0)));
    return [...counts].filter(([, count]) => count > 0).map(([lineID, count]) => { const { name, price } = menu.find((item) => item.id === lineID); return { id: lineID, name, price, count }; });
  };
  const totalOf = (lines) => lines.reduce((sum, { price, count }) => sum + price * count, 0);

  return serve(key, {
    'GET /find': ({ search, date, people, most, place }) => {
      if (shop.pickup) {
        const menu = placeWith(place) && menuAt(shop, placeWith(place));
        return menu && search ? searchIn(menu, search, ({ name, detail }) => [name, detail], 5) : menu;
      }
      if (shop.when) {
        if (!isDay(date)) return undefined;
        return shop.items.map((_, i) => itemWith(`i${i}-${Math.max(1, Math.floor(Number(people) || 2))}-${date}`)).filter(isFree);
      }
      const all = products.map((_, i) => itemWith(`i${i}`)).filter((item) => isFree(item) && item.price <= (Number(most) || Infinity));
      return search ? searchIn(all, search, ({ name, detail }) => [name, detail], 5) : all.slice(0, 5);
    },
    'GET /rules': ({ about }) => rulesAbout(rules[shop.pickup ? 'Pickup' : shop.kind], about),
    'GET /orders': ({ phone }) => {
      const owner = digits(phone);
      if (owner.length < 7) return undefined;
      if (!byPhone.has(owner)) welcome(owner);
      return byPhone.get(owner).map((code) => shown(orders.get(code)));
    },
    'POST /price': ({ lines, place: placeID }) => {
      const place = placeWith(placeID);
      const found = place && linesOf(lines, place);
      return found && { lines: found, total: totalOf(found), minutes: place.minutes };
    },
    /** `amount` is what the customer said yes to, so a price that moved is refused. */
    'POST /orders': ({ phone, item: itemID, lines, place: placeID, pay, amount }) => {
      const owner = digits(phone);
      if (owner.length < 7) return undefined;
      if (!byPhone.has(owner)) welcome(owner);
      const code = newCode(shop.codeStart, orders);
      if (shop.pickup) {
        const place = placeWith(placeID);
        if (!place || !['card', 'window'].includes(pay)) return undefined;
        const found = linesOf(lines, place);
        if (!found.length || found.length !== lines.length || totalOf(found) !== amount) return { status: 409 };
        return shown(keep({ code, phone: owner, lines: found, total: amount, pickup: { number: 10 + (orders.size % 90), readyAt: now() + place.minutes * 60_000, placeID, pay } }));
      }
      const item = itemWith(itemID);
      if (!isFree(item) || item.price !== amount) return { status: 409 };
      sold.set(itemID, (sold.get(itemID) ?? 0) + 1);
      return shown(keep({ code, phone: owner, item }));
    },
    'POST /here': ({ phone, code }) => {
      const order = orders.get(code);
      if (!order?.pickup || order.phone !== digits(phone)) return { status: 409 };
      order.pickup.hereAt ??= now();
      return shown(order);
    },
  });
}

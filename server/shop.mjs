// What the AI of a hotel, restaurant, drive-through or store can look up, and how to fetch it.
import { clockOf, connect, isDay, tool, weekdayOf } from './connect.mjs';

const search = { type: 'string', description: 'A few English words, or empty for everything' };
const [date, people] = [{ type: 'string', description: 'YYYY-MM-DD' }, { type: 'integer', description: 'How many people. 2 if they don’t say' }];
const finders = {
  day: tool('find_rooms', 'Rooms free for one night, with live prices.', { date, people }),
  time: tool('find_tables', 'Tables free on a day, for up to 8 people.', { date, people }),
  menu: tool('see_menu', 'The menu with live prices. Call it before set_order.', { search }),
  products: tool('find_products', 'Products in stock, with live prices.', { search, most: { type: 'integer', description: 'The most they want to pay in dollars, or 0' } }),
};
const setOrder = tool('set_order', 'Shows the customer their whole order with its total, for their yes. It replaces the order so far, so include everything they still want.', {
  lines: { type: 'array', items: { type: 'object', additionalProperties: false, required: ['id', 'count'], properties: { id: { type: 'string', description: 'From see_menu' }, count: { type: 'integer' } } } },
});

/** `shop` is its entry in src/core/shops.ts. */
export function shopBusiness({ shop, now = Date.now, ...options }) {
  const call = connect(options);
  const ordersOf = (phone) => call('/orders', { query: { phone } });
  const priced = (lines, place) => call('/price', { body: { place, lines: (Array.isArray(lines) ? lines : []).slice(0, 30).map((line) => ({ id: String(line?.id), count: Number(line?.count) || 0 })) } });
  const isPlace = (place) => !!shop.places?.some(({ id }) => id === place);
  const finder = finders[shop.pickup ? 'menu' : shop.when ?? 'products'];
  const linesText = (lines) => lines.map(({ id, name, price, count }) => ({ id, name, count, price: `$${price}` }));
  /** What Claude reads about an item. */
  const briefly = ({ id, at, price, left, ...item }) => ({
    ...item, ...(shop.pickup && { id }), price: price ? `$${price}` : 'free', ...(!shop.pickup && left <= 5 && { left }),
    ...(at && { day: at.slice(0, 10), weekday: weekdayOf(at.slice(0, 10)), ...(shop.when === 'time' && { time: clockOf(at.slice(11)) }) }),
  });

  return {
    about: `${shop.name}: ${shop.about}`,
    how: shop.pickup ? 'When they say what they want to eat or drink, call see_menu, then set_order. If they ask whether you have something, say so with its price and ask if they want it added.' : `To book or buy, call ${finder.name} and tell the customer to pick one.`,
    tools: () => [
      finder, ...(shop.pickup ? [setOrder] : []),
      tool('my_orders', `This customer’s own ${shop.when ? 'bookings' : 'orders, with where they are now'}.`),
      tool('shop_rules', 'The business’s own rules and information, such as opening details, returns, cancelling, parking or pickup. It never answers allergy questions: call offer_person for those.', { about: search }),
    ],
    /** A location's menu, and the order so far at its prices. */
    async look({ place, lines }) {
      if (!isPlace(place)) return [];
      const [items, order] = await Promise.all([call('/find', { query: { place } }), lines?.length ? priced(lines, place) : { lines: [] }]);
      return [{ kind: 'items', items }, ...(order.lines.length ? [{ kind: 'basket', lines: order.lines }] : [])];
    },
    /** The order they're putting together, with prices fetched again. */
    async before({ lines, place }) {
      if (!shop.pickup) return '';
      const from = `<location>${shop.places.find(({ id }) => id === place)?.name ?? 'not picked yet'}</location>\n`;
      if (!lines?.length || !isPlace(place)) return `${from}\n`;
      const { lines: found } = await priced(lines, place);
      return from + (found.length ? `<order_so_far>${JSON.stringify(linesText(found))}</order_so_far>\n\n` : '\n');
    },
    isPrivate: (name) => name === 'my_orders',
    async lookUp(name, input, { phone, today, cards, place }) {
      if (shop.pickup && [finder.name, setOrder.name].includes(name) && !isPlace(place)) {
        cards.set('places', { kind: 'places' });
        return 'They haven’t picked a location. The app now shows the locations, nearest first. Ask them to pick one.';
      }
      switch (name) {
        case finder.name: {
          if (shop.when && !(isDay(input.date) && input.date >= today)) return 'That day has passed or isn’t clear. Ask which day.';
          const items = await call('/find', { query: { place, search: input.search?.slice(0, 200), date: input.date, people: input.people, most: input.most || undefined } });
          if (items.length) cards.set('items', { kind: 'items', items });
          return items.length ? items.map(briefly) : 'Nothing is free or in stock for that.';
        }
        case setOrder.name: {
          const { lines, total, minutes } = await priced(input.lines, place);
          if (!lines.length) return 'None of that is on the menu.';
          cards.delete('items');
          cards.set('basket', { kind: 'basket', lines });
          return { lines: linesText(lines), total: `$${total}`, ready: `about ${minutes} minutes after they approve` };
        }
        case 'my_orders': {
          const orders = await ordersOf(phone);
          cards.set('orders', { kind: 'orders', orders });
          return orders.length ? orders.map(({ code, item, lines, total, delivery, pickup }) => ({
            code, ...(item && briefly(item)), ...(lines && { lines: linesText(lines), total: `$${total}` }),
            ...(delivery && { packed: delivery.packed, shipped: delivery.shipped, arrivesBy: `${weekdayOf(delivery.expected)}, ${delivery.expected}` }),
            ...(pickup && { pickupNumber: pickup.number, status: pickup.readyAt <= now() ? 'ready for pickup' : `ready in about ${Math.ceil((pickup.readyAt - now()) / 60_000)} minutes` }),
          })) : `They have no ${shop.when ? 'bookings' : 'orders'} here.`;
        }
        case 'shop_rules': return call('/rules', { query: { about: String(input.about).slice(0, 200) } });
        default: return 'No such tool.';
      }
    },
    owns: async (phone, code) => (await ordersOf(phone)).some((order) => order.code === code),
    book: (phone, { item, lines, place, pay, amount }, once) => call('/orders', { body: { phone, item, lines, place, pay, amount }, once }),
    /** The customer is at the pickup lane. */
    more: async (phone, { code }) => ({ booking: await call('/here', { body: { phone, code } }) }),
  };
}

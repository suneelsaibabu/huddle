// A hotel's, restaurant's, drive-through's or store's chat when Huddle's server is on. Cards show the business's own records, not AI's words.
import { timeOf } from './airlineLive.ts';
import type { DeskCard } from './business.ts';
import type { Language } from './language.ts';
import { ShopChat, basketItem, shops, type BasketLine, type Delivery, type Item, type Order, type Pickup, type ShopQuote } from './shops.ts';

type DeskItem = Omit<Item, 'at'> & { at?: string };
type DeskOrder = { code: string; item?: DeskItem; lines?: BasketLine[]; delivery?: { packed: string; shipped: string; expected: string }; pickup?: Pickup };
type ShopCard = { kind: 'items'; items: DeskItem[] } | { kind: 'orders'; orders: DeskOrder[] } | { kind: 'basket'; lines: BasketLine[] } | { kind: 'places' };

const itemFrom = ({ at, ...item }: DeskItem): Item => ({ ...item, at: at ? timeOf(at) : undefined });
const placeWith = (id?: string) => shops.flatMap((shop) => shop.places ?? []).find((place) => place.id === id);
const orderFrom = ({ code, item, lines, pickup }: DeskOrder): Order => ({ code, item: item ? itemFrom(item) : basketItem(lines ?? [], placeWith(pickup?.placeID)), pickup });

export class LiveShopChat extends ShopChat {
  orders: Order[] = [];
  readonly delivery?: Delivery = undefined;

  protected answer(text: string, language: Language) {
    if (this.goToNamed(text, language)) return;
    if (this.shop.pickup && !this.place && this.linesIn(text).length) this.askPlace(text, language);
    else this.askDesk(text, language, this.order());
  }
  private order(lines = this.basket) { return { lines, place: this.place?.id }; }

  /** The menu comes straight from the restaurant's system, without AI. */
  protected showMenu(before: BasketLine[], wanted: string, language: Language) {
    void this.request('look', this.order(before), language, ({ cards = [] }) => {
      cards.forEach((card) => this.showCard(card));
      if (this.basket.length < before.length) this.say('Some of your order isn’t sold here, so it was taken off.', language);
      if (this.linesIn(wanted).length) this.askDesk(wanted, language, this.order());
    });
  }

  protected complete({ id, item, pay, extras }: ShopQuote, language: Language) {
    // Extras go along, but the sample server doesn't keep them yet; My bookings on the phone does.
    void this.request('book', { item: item.id, lines: item.lines, place: item.placeID, pay, amount: item.price, quote: id, extras }, language, ({ booking }) => this.finishOrder({ ...orderFrom(booking as DeskOrder), ...(extras?.length && { extras }) }, language));
  }

  arrive(code: string, language: Language) {
    void this.request('more', { code }, language, ({ booking }) => {
      const order = orderFrom(booking as DeskOrder);
      this.remember([order]);
      this.greet(order, language);
    });
  }

  protected showCard(shown: DeskCard) {
    const card = shown as ShopCard;
    if (card.kind === 'items') this.add('ai', { kind: 'items', items: card.items.map(itemFrom) });
    if (card.kind === 'places') this.add('ai', { kind: 'places' });
    if (card.kind === 'basket') this.setBasket(card.lines);
    if (card.kind !== 'orders') return;
    this.remember(card.orders.map(orderFrom));
    for (const order of card.orders) {
      const { code, item } = orderFrom(order);
      const { delivery } = order;
      if (delivery) this.add('ai', { kind: 'delivery', delivery: { code, item, packedAt: timeOf(delivery.packed), shippedAt: timeOf(delivery.shipped), expectedAt: timeOf(delivery.expected) } });
      else this.add('ai', { kind: 'order', order: orderFrom(order) });
    }
  }

  private remember(orders: Order[]) { this.orders = [...this.orders.filter((old) => !orders.some((item) => item.code === old.code)), ...orders]; }
}

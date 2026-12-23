// Turns what's on screen into words to say. Amounts and times come from the cards themselves.
import { AirlineChat, type AirlineBody, type Flight } from './airline.ts';
import { timeLabel } from './catalog.ts';
import type { AIAnswer } from './aiChat.ts';
import type { CommonBody } from './business.ts';
import type { AnyBusinessChat } from './directory.ts';
import { localeOf, translate, type Language, type Values } from './language.ts';
import type { ShopBody } from './shops.ts';
import { listingText } from './listing.ts';

const mostRead = 6;
const dayOf = (at: number, language: Language) => new Date(at).toLocaleDateString(localeOf(language), { weekday: 'long', month: 'long', day: 'numeric' });

/** Signs that a voice would read out or trip on. */
export const readable = (text: string) => text.replace(/^\s*[•·-]\s*/gm, '').replace(/→/g, ', ').replace(/\s*[•·]\s*/g, ', ').replace(/([.,:!?।])\s*\n\s*/g, '$1 ').replace(/\s*\n\s*/g, '. ').replace(/([.!?।])[.,\s]*\./g, '$1').replace(/\s+/g, ' ').trim();

export function spokenBody(chat: AnyBusinessChat, body: AirlineBody | ShopBody | CommonBody, language: Language): string {
  const say = (text: string, values?: Values) => translate(language, text, values);
  const flight = ({ to, departsAt, price }: Flight) => `${say('{place} on {day} at {time}', { place: to, day: dayOf(departsAt, language), time: timeLabel(departsAt) })}, $${price}`;
  switch (body.kind) {
    case 'text': return body.text;
    // The code isn't read out, because others may hear it.
    case 'check': return say('Enter the code on your screen, or say your booking number.');
    case 'places': return chat instanceof AirlineChat ? '' : (chat.shop.places ?? []).map(({ name, miles }) => `${name}, ${say('{miles} mi', { miles })}`).join('. ');
    case 'items': return body.items.slice(0, mostRead).map((item) => [say(item.name, item.values), item.at && !(chat instanceof AirlineChat) && chat.shop.when === 'time' && timeLabel(item.at), item.price > 0 && `$${item.price}`].filter(Boolean).join(', ')).join('. ');
    case 'flights': return body.flights.slice(0, mostRead).map(flight).join('. ');
    case 'booking': return flight(body.booking.flight);
    case 'refund': return say('${amount}, in your account by {day}.', { amount: body.refund.amount, day: dayOf(body.refund.expectedAt, language) });
    case 'delivery': return say('{item} arrives by {day}.', { item: say(body.delivery.item.name), day: dayOf(body.delivery.expectedAt, language) });
    case 'order': return body.order.pickup
      ? say('Your pickup number is {number}. It’s ready about {time}.', { number: body.order.pickup.number, time: timeLabel(body.order.pickup.readyAt) }) : say(body.order.item.name, body.order.item.values);
    case 'quote': {
      const quote = chat.quotes.find(({ id }) => id === body.quoteID);
      if (!quote) return '';
      if ('flight' in quote) return `${flight(quote.flight)}. ${say('Should I go ahead?')}`;
      if (!('item' in quote)) return '';
      const { item, pay } = quote;
      const what = item.lines ? item.lines.map((line) => `${line.count} ${say(line.name)}`).join(', ') : say(item.name, item.values);
      const total = item.price ? say('That’s ${total}.', { total: item.price }) : '';
      return [`${what}.`, total, item.lines && say(pay === 'window' ? 'You’ll pay at the pickup window.' : 'It goes on your test card.'), say(item.lines ? 'Shall I place the order?' : 'Should I go ahead?')].filter(Boolean).join(' ');
    }
    default: return '';
  }
}

export function spokenAnswer(answer: AIAnswer, language: Language): string {
  const list = (names: string[]) => (names.length ? `${translate(language, 'Here’s what I found.')} ${names.slice(0, 3).join('. ')}` : translate(language, 'I couldn’t find any.'));
  switch (answer.kind) {
    case 'text': return answer.text;
    case 'movies': return list(answer.result.movies.map((movie) => movie.title));
    case 'places': return list((answer.places ?? []).map((place) => place.name));
    case 'events': return list((answer.events ?? []).map((event) => event.name));
    case 'listings': return listingText(answer.reply, language);
    case 'booking': return answer.text ? translate(language, answer.text, answer.values) : translate(language, 'Here’s what would change, and what it costs. Tap Confirm if it’s right.');
    default: return translate(language, 'It’s on your screen. Fill in the rest there.');
  }
}

// Food orders. Restaurants, menus, prices, payment and delivery are samples: real ones need Uber's approved API.
import { isMovieAsk } from './catalog.ts';
import type { Region } from './countries.ts';
import { isRideAsk } from './rides.ts';

export type Dish = { id: string; name: string; cents: number };
export type Restaurant = { id: string; name: string; kind: string; minutes: string; words: RegExp; menu: Dish[] };

export const restaurants: Restaurant[] = [
  { id: 'lantern', name: 'Lantern Thai', kind: 'Thai', minutes: '25–35', words: /\b(thai|noodles?|curry|asian)\b/i, menu: [
    { id: 'pad-thai', name: 'Pad Thai', cents: 1450 }, { id: 'green-curry', name: 'Green curry', cents: 1550 },
    { id: 'spring-rolls', name: 'Spring rolls', cents: 700 }, { id: 'thai-tea', name: 'Thai iced tea', cents: 450 },
  ] },
  { id: 'corner', name: 'Corner Slice', kind: 'Pizza', minutes: '20–30', words: /\b(pizzas?|italian|slices?)\b/i, menu: [
    { id: 'margherita', name: 'Margherita pizza', cents: 1600 }, { id: 'pepperoni', name: 'Pepperoni pizza', cents: 1800 },
    { id: 'garlic-knots', name: 'Garlic knots', cents: 650 }, { id: 'lemon-soda', name: 'Lemon soda', cents: 350 },
  ] },
  { id: 'fieldhouse', name: 'Fieldhouse Bowls', kind: 'Healthy', minutes: '15–25', words: /\b(healthy|salads?|bowls?|vegan|vegetarian)\b/i, menu: [
    { id: 'grain-bowl', name: 'Roasted veggie bowl', cents: 1350 }, { id: 'chicken-bowl', name: 'Chicken bowl', cents: 1500 },
    { id: 'soup', name: 'Tomato soup', cents: 750 }, { id: 'green-juice', name: 'Green juice', cents: 600 },
  ] },
];

/** The most of one dish each person can add. */
export const dishLimit = 9;

export const deliverySteps = ['placed', 'cooking', 'driving', 'delivered'] as const;
export type Delivery = { step: (typeof deliverySteps)[number]; /** Of the drive, from 0 to 1. */ progress: number; minutesLeft: number };
/** Who gets the food and where. An empty name is the person ordering. */
export type DeliverTo = { name: string; address: string; region?: Region };

/** The number is one of those kept for made-up people, so it reaches nobody. */
export const sampleDriver = { name: 'Jordan', car: 'Silver Toyota Prius', plate: 'HDL 0142', phone: '+1 512 555 0142' };
export const driverNoteLength = 160;

/** A sample delivery, sped up to under two minutes. Real tracking needs the delivery company's updates. */
export function deliveryAt(placedAt: number, now: number): Delivery {
  const [cooking, driving, delivered] = [20, 60, 105];
  const seconds = Math.max(0, now - placedAt) / 1000;
  if (seconds >= delivered) return { step: 'delivered', progress: 1, minutesLeft: 0 };
  const progress = Math.max(0, (seconds - driving) / (delivered - driving));
  return { step: seconds < cooking ? 'placed' : seconds < driving ? 'cooking' : 'driving', progress, minutesLeft: Math.max(1, Math.ceil(12 * (1 - progress))) };
}

/** From here on nothing can be added to the order. */
export const isPickedUp = (placedAt: number, now: number) => ['driving', 'delivered'].includes(deliveryAt(placedAt, now).step);

export const findRestaurant = (id?: string) => restaurants.find((item) => item.id === id);
/** The restaurant a request hints at, such as "order pizza". */
export const restaurantIn = (text: string) => restaurants.find((item) => item.words.test(text) || text.toLowerCase().includes(item.name.toLowerCase()))?.id;

export const isFoodAsk = (text: string) => /\buber\s?eats\b/i.test(text)
  || (!isRideAsk(text) && !isMovieAsk(text) && /\b(order|get|find|want|bring)\b.*\b(food|dinner|lunch|breakfast|takeout|take-out|delivery|thai|noodles|curry|pizza|salad)\b/i.test(text));

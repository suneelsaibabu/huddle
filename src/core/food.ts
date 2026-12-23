// Food orders for Uber Eats. Restaurants, menus and prices are samples: real ones need Uber's approved API.
import { isMovieAsk } from './catalog.ts';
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

/** Opens the Uber Eats app or site. Uber documents no way to fill in an order from another app. */
export const uberEatsLink = 'https://www.ubereats.com/';

export const findRestaurant = (id?: string) => restaurants.find((item) => item.id === id);
/** The restaurant a request hints at, such as "order pizza". */
export const restaurantIn = (text: string) => restaurants.find((item) => item.words.test(text) || text.toLowerCase().includes(item.name.toLowerCase()))?.id;

export const isFoodAsk = (text: string) => /\buber\s?eats\b/i.test(text)
  || (!isRideAsk(text) && !isMovieAsk(text) && /\b(order|get|find|want|bring)\b.*\b(food|dinner|lunch|breakfast|takeout|take-out|delivery|thai|noodles|curry|pizza|salad)\b/i.test(text));

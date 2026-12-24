// Live seats for one show or trip, from Huddle's server, so every phone sees the same taken and held seats.
// With no server, such as the web preview, the same rules run on this phone only.
import { serverURL } from '../storage.ts';
import { confirm, hold, newBook, release, viewFor, type SeatBook, type SeatView } from './seatHolds.ts';

/** This phone, while the app is open. A hold lasts minutes, so it needn't outlive the app. */
export const seatPerson = `p${Date.now().toString(36)}${Math.random().toString(36).slice(2, 10)}`;
const empty: SeatView = { taken: [], mine: [], booked: [] };

export type SeatAnswer = { view: SeatView; gone?: string[]; expired?: boolean; problem?: string };

export interface SeatSource {
  look(key: string): Promise<SeatAnswer>;
  hold(key: string, seats: string[]): Promise<SeatAnswer>;
  release(key: string): Promise<SeatAnswer>;
  book(key: string): Promise<SeatAnswer>;
}

const offline = "Couldn't reach Huddle. Check your connection and try again.";

function serverSource(url: string, by: string): SeatSource {
  const path = (key: string) => `${url}/seats/${key.split('/').map(encodeURIComponent).join('/')}`;
  const send = async (key: string, action: string, seats?: string[]): Promise<SeatAnswer> => {
    try {
      const response = await fetch(`${path(key)}/${action}`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ by, seats }) });
      const body = await response.json();
      return { view: { ...empty, ...body }, gone: body.gone, expired: body.expired };
    } catch {
      return { view: empty, problem: offline };
    }
  };
  return {
    look: async (key) => {
      try {
        const response = await fetch(`${path(key)}?by=${encodeURIComponent(by)}`);
        return { view: { ...empty, ...(await response.json()) } };
      } catch {
        return { view: empty, problem: offline };
      }
    },
    hold: (key, seats) => send(key, 'hold', seats),
    release: (key) => send(key, 'release'),
    book: (key) => send(key, 'book'),
  };
}

export function localSource(by: string, now = Date.now): SeatSource {
  const books = new Map<string, SeatBook>();
  const bookOf = (key: string) => { let book = books.get(key); if (!book) { book = newBook(); books.set(key, book); } return book; };
  return {
    look: async (key) => ({ view: viewFor(bookOf(key), by, now()) }),
    hold: async (key, seats) => { const held = hold(bookOf(key), seats, by, now()); return held.ok ? { view: held.view } : { view: held.view, gone: held.gone }; },
    release: async (key) => { release(bookOf(key), by); return { view: viewFor(bookOf(key), by, now()) }; },
    book: async (key) => { const done = confirm(bookOf(key), by, now()); return { view: viewFor(bookOf(key), by, now()), ...(!done.ok && { expired: true }) }; },
  };
}

export const seatSource: SeatSource = serverURL ? serverSource(serverURL.replace(/\/$/, ''), seatPerson) : localSource(seatPerson);

// What customers book on a business's seat maps: a movie and its times on a screen, a bus trip, or an event in a hall.
import type { PlanKind } from './seatPlans.ts';

export type ShowTime = { id: string; at: number };
/** `title`: the movie, bus number or event. `from` and `to` are a bus trip's. */
export type Showing = { id: string; title: string; plan: string; from?: string; to?: string; times: ShowTime[] };

export const showingWords: Record<PlanKind, { title: string; add: string; section: string; empty: string }> = {
  cinema: { title: 'Movie name', add: 'Add a movie', section: 'Movies and show times', empty: 'Add the movies you show, with their screen and times.' },
  bus: { title: 'Bus number, such as Bus 12', add: 'Add a trip', section: 'Bus trips', empty: 'Add each trip: bus number, from, to, and when it leaves.' },
  hall: { title: 'Event name', add: 'Add an event', section: 'Events', empty: 'Add each event, with its hall and times.' },
};

/** Days to choose from when adding a time: today and the next four weeks. */
export const nextDays = (now: number, count = 28) => Array.from({ length: count }, (_, i) => { const day = new Date(now); day.setHours(0, 0, 0, 0); day.setDate(day.getDate() + i); return day.getTime(); });
/** Times of day every half hour, from 6 am to 11:30 pm, in minutes. */
export const dayTimes = Array.from({ length: 36 }, (_, i) => 360 + i * 30);
export const timeAt = (day: number, minutes: number) => day + minutes * 60_000;

/** Times still to come, soonest first. A time just started stays a little while, for latecomers. */
export const upcomingTimes = (show: Showing, now: number) => show.times.filter((time) => time.at > now - 15 * 60_000).sort((a, b) => a.at - b.at);

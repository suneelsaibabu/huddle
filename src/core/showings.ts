// What customers book on a business's seat maps: a movie and its times on a screen, a bus trip, or an event in a hall.
import type { PlanKind } from './seatPlans.ts';

export type ShowTime = { id: string; at: number };
/** `title`: the movie, bus number or event. `from` and `to` are a bus trip's. */
/** `plan` is the seat map's id, or empty when customers just ask for a number of tickets. */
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

/** What Huddle AI read from a schedule. `plan` is a seat map's name, or empty when it didn't match one. */
export type ScheduleReading = { shows: { title: string; plan: string; from: string; to: string; times: string[] }[]; unsure: string[] };

/** "2026-12-31T19:30" as this phone's own time. */
export const localTime = (text: string) => {
  const [date, clock] = text.split('T');
  const [year, month, day] = date!.split('-').map(Number);
  const [hour, minute] = clock!.split(':').map(Number);
  return new Date(year!, month! - 1, day!, hour, minute).getTime();
};
const sameName = (a = '', b = '') => a.trim().toLowerCase() === b.trim().toLowerCase();

/**
 * A schedule's shows added to what the business has: a show with the same title, map and route gets the new times
 * added, and times already past are left out. Returns the showings and how many times were added.
 */
export function mergeSchedule(showings: Showing[], picked: { title: string; plan: string; from?: string; to?: string; times: string[] }[], now: number, idOf: (i: number) => string) {
  const next = showings.map((show) => ({ ...show, times: [...show.times] }));
  let added = 0;
  picked.forEach((one, i) => {
    const times = [...new Set(one.times.map(localTime))].filter((at) => Number.isFinite(at) && at > now);
    if (!times.length) return;
    let show = next.find((old) => sameName(old.title, one.title) && old.plan === one.plan && sameName(old.from, one.from) && sameName(old.to, one.to));
    if (!show) { show = { id: idOf(i), title: one.title, plan: one.plan, ...(one.from && { from: one.from }), ...(one.to && { to: one.to }), times: [] }; next.push(show); }
    for (const at of times) if (!show.times.some((time) => time.at === at)) { show.times.push({ id: `time-${at.toString(36)}`, at }); added += 1; }
    show.times.sort((a, b) => a.at - b.at);
  });
  return { showings: next, added };
}

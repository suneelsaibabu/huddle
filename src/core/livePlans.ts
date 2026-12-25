// Doing something real together: a movie, a restaurant or an event found on the web. Both friends pick the same place and
// time, choose how many people, and one of them books on the place's own site, since real places sell only there.
// Then it's in both people's My bookings.
import type { LiveTheater } from './liveMovies.ts';
import { usualRules, type MyBooking } from './bookings.ts';

export type PlanPick = { theater: number; time: string };
export const planKinds = ['movie', 'place', 'event'] as const;
export type PlanKind = (typeof planKinds)[number];
/** Times to pick from when a place has none of its own, such as a restaurant. */
export const usualSlots = ['12:30 PM', '6:00 PM', '6:30 PM', '7:00 PM', '7:30 PM', '8:00 PM', '8:30 PM'];
export type LivePlan = {
  id: string; by: string; kind: PlanKind; title: string; day: string; theaters: LiveTheater[];
  picks: Record<string, PlanPick>; tickets: number;
  /** Who bought the tickets, when, and what they say they paid and the theater's code. */
  bought?: { by: string; at: number; code?: string; totalCents?: number };
};
export const planLimits = { tickets: 10, theaters: 3, times: 8, title: 120, code: 30, mostCents: 500_000 };

const tidyText = (value: unknown, length: number) => (typeof value === 'string' ? value.trim().replace(/\s+/g, ' ').slice(0, length) : '');

/** A plan as sent, tidied, or nothing if it isn't one. */
export function tidyPlan(plan: { id?: unknown; kind?: unknown; title?: unknown; day?: unknown; theaters?: unknown }, by: string): LivePlan | undefined {
  const kind = planKinds.find((item) => item === plan.kind) ?? 'movie';
  const title = tidyText(plan.title, planLimits.title);
  const day = typeof plan.day === 'string' && /^\d{4}-\d\d-\d\d$/.test(plan.day) ? plan.day : '';
  const theaters = (Array.isArray(plan.theaters) ? plan.theaters : []).slice(0, planLimits.theaters).flatMap((item: Partial<LiveTheater>) => {
    const name = tidyText(item?.name, 80);
    const times = (Array.isArray(item?.times) ? item.times : []).map((time) => tidyText(time, 12)).filter(Boolean).slice(0, planLimits.times);
    const tickets = typeof item?.tickets === 'string' && /^https?:\/\/\S+$/.test(item.tickets) ? item.tickets : '';
    return name && times.length ? [{ name, address: tidyText(item?.address, 160), times, tickets }] : [];
  });
  if (typeof plan.id !== 'string' || !plan.id || !title || !day || !theaters.length) return undefined;
  return { id: plan.id, by, kind, title, day, theaters, picks: {}, tickets: 2 };
}

const isPick = (plan: LivePlan, pick: PlanPick) => !!plan.theaters[pick.theater]?.times.includes(pick.time);

/** A person's showtime. Changing anything before it's bought is fine; after, it stays as bought. */
export function pickTime(plan: LivePlan, person: string, pick: PlanPick): LivePlan {
  return plan.bought || !isPick(plan, pick) ? plan : { ...plan, picks: { ...plan.picks, [person]: { theater: pick.theater, time: pick.time } } };
}
export function setTickets(plan: LivePlan, count: number): LivePlan {
  const tickets = Math.round(count);
  return plan.bought || !(tickets >= 1 && tickets <= planLimits.tickets) ? plan : { ...plan, tickets };
}

/** The showtime everyone in the chat picked, once they all agree. */
export function agreedPick(plan: LivePlan, people: string[]): PlanPick | undefined {
  const picks = people.map((person) => plan.picks[person]);
  const [first] = picks;
  return first && picks.every((pick) => pick && pick.theater === first.theater && pick.time === first.time) ? first : undefined;
}

/** Marks the tickets bought, once everyone agreed. Only once. */
export function markBought(plan: LivePlan, person: string, people: string[], at: number, code?: unknown, totalCents?: unknown): LivePlan {
  if (plan.bought || !agreedPick(plan, people)) return plan;
  const cents = Number(totalCents);
  const tidyCode = tidyText(code, planLimits.code);
  return { ...plan, bought: { by: person, at, ...(tidyCode && { code: tidyCode }), ...(Number.isInteger(cents) && cents > 0 && cents <= planLimits.mostCents && { totalCents: cents }) } };
}

/** "7:30 PM" on a day, as a time on this phone. */
export function startsAt(day: string, time: string): number {
  const [, hours = '12', minutes = '00', half = 'PM'] = time.match(/(\d{1,2})(?::(\d\d))?\s*([AP]M)?/i) ?? [];
  const hour = (Number(hours) % 12) + (half.toUpperCase() === 'PM' ? 12 : 0);
  const [year, month, date] = day.split('-').map(Number);
  return new Date(year!, month! - 1, date!, hour, Number(minutes)).getTime();
}

/** Words for each kind, for the plan's card. */
export const planWords: Record<PlanKind, { people: string; book: string; where: string }> = {
  movie: { people: 'How many tickets?', book: 'Buy {count} tickets on their site', where: 'theater' },
  place: { people: 'How many people?', book: 'Book a table for {count} on their site', where: 'place' },
  event: { people: 'How many tickets?', book: 'Buy {count} tickets on their site', where: 'event' },
};

/** A bought plan, as a booking in My bookings on every phone in the chat. */
export function planBooking(plan: LivePlan, people: string[], who: { me: string; payerName: string; sessionID: string }): MyBooking | undefined {
  const pick = agreedPick(plan, people);
  const place = pick && plan.theaters[pick.theater];
  if (!plan.bought || !pick || !place) return undefined;
  return {
    code: plan.bought.code || `HP${plan.id.slice(-5)}`, businessID: `web-${place.name}`, businessName: place.name, kind: plan.kind === 'place' ? 'table' : 'movie',
    title: plan.title, detail: `${pick.time}${place.address ? ` · ${place.address}` : ''}`, startsAt: startsAt(plan.day, pick.time), bookedAt: plan.bought.at,
    people: plan.tickets, seats: [], extras: [], menu: [], baseCents: plan.bought.totalCents ?? 0, rules: usualRules, paidCents: plan.bought.totalCents ?? 0,
    status: 'upcoming', history: [{ text: 'Booked on their site', at: plan.bought.at, ...(plan.bought.totalCents && { chargeCents: plan.bought.totalCents }) }],
    group: { sessionID: who.sessionID, cardID: plan.id, paidByMe: plan.bought.by === who.me, payerName: who.payerName },
    ...(place.tickets && { siteLink: place.tickets }),
  };
}

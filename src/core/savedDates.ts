// Saved dates: birthdays, anniversaries and festivals. On the day, AI writes a fresh wish and sends it to the chosen chat,
// or keeps it for a yes first when the person picked "Ask me first". The phone does it while Huddle is open; in the
// finished app, Huddle's server sends it on time even when the phone is off.

export const dateKinds = ['Birthday', 'Anniversary', 'Festival', 'Other'] as const;
export type DateKind = (typeof dateKinds)[number];

export type SavedDate = {
  id: string; kind: DateKind;
  /** Whose day it is, such as Mom, or the festival's name. */ name: string;
  /** 1 to 12, and 1 to 31. A festival with a moving date uses `festival` instead. */ month: number; day: number;
  /** A festival from the list below, whose date changes each year. */ festival?: string;
  /** The chat the wish goes to. */ chatID: string;
  /** Keep the wish for a yes, instead of sending it by itself. */ askFirst: boolean;
  /** Something for AI to use, such as "turning 60" or "loves cricket". */ note?: string;
  /** The year a wish was last sent or offered, so it happens once a year. */ doneYear?: number;
  /** Where the person getting it lives, so it arrives at 12:00 AM on their day. This phone's time when missing. */ timeZone?: string;
};

/** Time zones to pick from for who gets a wish. */
export const wishZones = [
  { label: 'My time', zone: '' },
  { label: 'India', zone: 'Asia/Kolkata' },
  { label: 'US Eastern', zone: 'America/New_York' },
  { label: 'US Central', zone: 'America/Chicago' },
  { label: 'US Mountain', zone: 'America/Denver' },
  { label: 'US Pacific', zone: 'America/Los_Angeles' },
  { label: 'UK', zone: 'Europe/London' },
  { label: 'Europe', zone: 'Europe/Berlin' },
  { label: 'Gulf', zone: 'Asia/Dubai' },
  { label: 'Singapore', zone: 'Asia/Singapore' },
  { label: 'Australia East', zone: 'Australia/Sydney' },
] as const;

/** The year, month and day it is now in a time zone, or on this phone. */
export function dateIn(now: Date, timeZone?: string): { year: number; month: number; day: number } {
  if (!timeZone) return { year: now.getFullYear(), month: now.getMonth() + 1, day: now.getDate() };
  try {
    const parts = new Intl.DateTimeFormat('en-US', { timeZone, year: 'numeric', month: 'numeric', day: 'numeric' }).formatToParts(now);
    const part = (type: string) => Number(parts.find((item) => item.type === type)?.value);
    return { year: part('year'), month: part('month'), day: part('day') };
  } catch {
    return { year: now.getFullYear(), month: now.getMonth() + 1, day: now.getDate() };
  }
}

/** A wish written for today, waiting for the person's yes. */
export type PendingWish = { dateID: string; chatID: string; text: string; year: number };

/** Festivals, with the dates they fall on. Dates that follow the moon change each year: check them before each year. */
export const festivals: { name: string; dates: Record<number, [number, number]> }[] = [
  { name: 'New Year', dates: { 2026: [1, 1], 2027: [1, 1], 2028: [1, 1] } },
  { name: 'Sankranti', dates: { 2026: [1, 14], 2027: [1, 14], 2028: [1, 15] } },
  { name: 'Ugadi', dates: { 2026: [3, 19], 2027: [4, 7], 2028: [3, 27] } },
  { name: 'Holi', dates: { 2026: [3, 4], 2027: [3, 22], 2028: [3, 11] } },
  { name: 'Eid al-Fitr', dates: { 2026: [3, 20], 2027: [3, 10], 2028: [2, 27] } },
  { name: 'Raksha Bandhan', dates: { 2026: [8, 28], 2027: [8, 17], 2028: [8, 5] } },
  { name: 'Diwali', dates: { 2026: [11, 8], 2027: [10, 29], 2028: [10, 17] } },
  { name: 'Christmas', dates: { 2026: [12, 25], 2027: [12, 25], 2028: [12, 25] } },
];

export const dateLimits = { name: 40, note: 120, dates: 100 };

/** The month and day it falls on in a year, or nothing for a festival not listed for that year. */
export function dayIn(date: Pick<SavedDate, 'month' | 'day' | 'festival'>, year: number): [number, number] | undefined {
  if (date.festival) return festivals.find((item) => item.name === date.festival)?.dates[year];
  return [date.month, date.day];
}

/** A date as typed, tidied, or why it can't be saved. */
export function tidyDate(date: Omit<SavedDate, 'doneYear'>): SavedDate | { problem: string } {
  const name = date.name.trim().replace(/\s+/g, ' ').slice(0, dateLimits.name);
  if (!name) return { problem: 'Add whose day it is, such as Mom.' };
  if (!date.chatID) return { problem: 'Pick who gets the wish.' };
  if (date.festival) {
    if (!festivals.some((item) => item.name === date.festival)) return { problem: 'Pick a festival from the list.' };
  } else {
    const days = [31, 29, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31][date.month - 1];
    if (!days || !Number.isInteger(date.day) || date.day < 1 || date.day > days) return { problem: 'Check the month and day.' };
  }
  const note = date.note?.trim().slice(0, dateLimits.note);
  return { ...date, name, ...(note ? { note } : { note: undefined }) };
}

/**
 * Dates whose day has begun where the person getting the wish lives, from 12:00 AM, and that haven't had their wish this year.
 * A birthday on 12 July goes out at 12:00 AM on 12 July in their time zone. 29 February falls on the 28th in other years.
 */
export function dueToday(dates: SavedDate[], now: Date): SavedDate[] {
  return dates.filter((date) => {
    const today = dateIn(now, date.timeZone);
    if (date.doneYear === today.year) return false;
    const found = dayIn(date, today.year);
    if (!found) return false;
    const isLeap = new Date(today.year, 1, 29).getDate() === 29;
    const [month, day] = found[0] === 2 && found[1] === 29 && !isLeap ? [2, 28] : found;
    return month === today.month && day === today.day;
  });
}

/** The ask for AI: a short, warm wish, new each year. */
export const wishAsk = (date: SavedDate, language: string, from: string) =>
  `Write a short, warm ${date.kind === 'Festival' ? `${date.name} wish` : date.kind === 'Other' ? `message for ${date.name}'s special day` : `${date.kind.toLowerCase()} wish for ${date.name}`} that I, ${from}, will send in a chat.${date.note ? ` Use this: ${date.note}.` : ''} Write it in ${language}, in two or three lines, with at most two emoji. Reply with only the wish, ready to send, and make it different from a usual card.`;

/** When the next one is, for the list. */
export function nextOn(date: SavedDate, now: Date): Date | undefined {
  for (const year of [now.getFullYear(), now.getFullYear() + 1]) {
    const found = dayIn(date, year);
    if (!found) continue;
    const on = new Date(year, found[0] - 1, found[1]);
    if (on >= new Date(now.getFullYear(), now.getMonth(), now.getDate()) && date.doneYear !== year) return on;
  }
  return undefined;
}

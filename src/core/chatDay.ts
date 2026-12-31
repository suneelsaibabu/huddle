// Which day a question about a chat means, such as "what did we say yesterday?" or "summary of Dec 28", in the
// person's own time zone. Used by Huddle AI in a chat: a summary covers one day, today unless they name another.

const months = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
const weekdays = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'];

/** The person's local day, as YYYY-MM-DD, for a moment. `offsetMinutes` is their clock minus UTC, such as 330 for India. */
export const localDay = (at: number, offsetMinutes: number) => new Date(at + offsetMinutes * 60_000).toISOString().slice(0, 10);
/** The moments a local day starts and ends. */
export function dayBounds(day: string, offsetMinutes: number) {
  const start = Date.parse(`${day}T00:00:00Z`) - offsetMinutes * 60_000;
  return { start, end: start + 86_400_000 };
}
export const isDay = (value: unknown): value is string => typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value) && !Number.isNaN(Date.parse(`${value}T00:00:00Z`));

/** The day a question names, or nothing if it names none. Never a day after today. */
export function dayIn(question: string, now: number, offsetMinutes: number): string | undefined {
  const ask = question.toLowerCase();
  const today = localDay(now, offsetMinutes);
  const back = (days: number) => localDay(now - days * 86_400_000, offsetMinutes);
  if (/\b(day before yesterday)\b/.test(ask)) return back(2);
  if (/\b(yesterday|last night)\b/.test(ask)) return back(1);
  if (/\b(today|this morning|tonight)\b/.test(ask)) return today;
  const iso = ask.match(/\b(\d{4})-(\d{1,2})-(\d{1,2})\b/);
  if (iso) return pick(Number(iso[1]), Number(iso[2]), Number(iso[3]), today);
  const year = Number(today.slice(0, 4));
  // "Dec 28", "december 28th", "28 dec", "28th of december".
  const monthWord = months.find((month) => new RegExp(`\\b${month}[a-z]*\\b`).test(ask));
  if (monthWord) {
    const month = months.indexOf(monthWord) + 1;
    const near = ask.match(new RegExp(`\\b(\\d{1,2})(?:st|nd|rd|th)?\\s+(?:of\\s+)?${monthWord}|${monthWord}[a-z]*\\.?\\s+(\\d{1,2})(?:st|nd|rd|th)?\\b`));
    const date = Number(near?.[1] ?? near?.[2]);
    if (date) return pick(year, month, date, today) ?? pick(year - 1, month, date, today);
  }
  // "12/28" (month first) or "28/12" when the first number can't be a month.
  const slash = ask.match(/\b(\d{1,2})[/.](\d{1,2})(?:[/.](\d{2,4}))?\b/);
  if (slash) {
    const [a, b] = [Number(slash[1]), Number(slash[2])];
    const [month, date] = a > 12 ? [b, a] : [a, b];
    const asked = slash[3] ? (slash[3].length === 2 ? 2000 + Number(slash[3]) : Number(slash[3])) : year;
    return pick(asked, month, date, today) ?? (slash[3] ? undefined : pick(year - 1, month, date, today));
  }
  // "on Monday", "last friday": the latest one before today.
  const weekday = weekdays.findIndex((day) => new RegExp(`\\b${day}[a-z]*\\b`).test(ask));
  if (weekday >= 0) {
    const todayIndex = new Date(`${today}T00:00:00Z`).getUTCDay();
    const daysBack = ((todayIndex - weekday + 7) % 7) || 7;
    return back(daysBack);
  }
  return undefined;
}

function pick(year: number, month: number, date: number, today: string) {
  if (month < 1 || month > 12 || date < 1 || date > 31) return undefined;
  const day = `${year}-${String(month).padStart(2, '0')}-${String(date).padStart(2, '0')}`;
  const parsed = new Date(`${day}T00:00:00Z`);
  if (Number.isNaN(parsed.getTime()) || parsed.getUTCDate() !== date) return undefined;
  return day <= today ? day : undefined;
}

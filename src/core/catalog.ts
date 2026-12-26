// Days, times and money as the app shows them, and the shape of a cinema hall for businesses' seat maps.

/** A full hall, front row A nearest the screen. Aisles come after seats 3 and 11. */
export const seatRows = ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H', 'J', 'K'];
export const seatsPerRow = 14;
export const aislesAfter = [2, 10];

/** Which seats a show has already sold, the same on every phone, until a business sends its own. */
export function isTaken(showID: string, seat: string): boolean {
  return [...(showID + seat)].reduce((sum, letter) => sum + letter.charCodeAt(0), 0) % 5 === 0;
}

const pad = (value: number) => String(value).padStart(2, '0');
const isoOf = (day: Date) => `${day.getFullYear()}-${pad(day.getMonth() + 1)}-${pad(day.getDate())}`;
const weekdays = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'];

export function nextSaturday(now: Date): string {
  return isoOf(new Date(now.getFullYear(), now.getMonth(), now.getDate() + (6 - now.getDay() || 7)));
}

/** The day a question asks showtimes for: "tomorrow", "Friday", "this weekend", or else today. */
export function showDayIn(text: string, now = new Date()): string {
  const lower = text.toLowerCase();
  const ahead = (days: number) => isoOf(new Date(now.getFullYear(), now.getMonth(), now.getDate() + days));
  if (/\b(tomorrow|tmrw|tomorow|tommorow)\b/.test(lower)) return ahead(1);
  if (/\b(this )?weekend\b/.test(lower)) return now.getDay() === 6 || now.getDay() === 0 ? ahead(0) : nextSaturday(now);
  const named = weekdays.findIndex((day) => new RegExp(`\\b${day}|\\b${day.slice(0, 3)}\\b`).test(lower));
  return named < 0 ? ahead(0) : ahead((named - now.getDay() + 7) % 7);
}

export const money = (cents: number) => `$${Math.floor(cents / 100)}.${pad(cents % 100)}`;

/** "2026-12-26" becomes "Sat, Dec 26". */
export function dayLabel(iso: string): string {
  const [year, month, day] = iso.split('-').map(Number);
  const date = new Date(year, month - 1, day);
  const weekday = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'][date.getDay()];
  const name = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'][date.getMonth()];
  return `${weekday}, ${name} ${date.getDate()}`;
}

export function timeLabel(at: number): string {
  const date = new Date(at);
  return `${date.getHours() % 12 || 12}:${pad(date.getMinutes())} ${date.getHours() < 12 ? 'AM' : 'PM'}`;
}

// Made-up movies, theaters and prices. No ticket source has been chosen yet; a real one replaces this file.

export type Movie = {
  id: string; title: string; rating: string; runtime: string; genre: string;
  starline: string[]; grand: string[];
};
export type Show = { id: string; time: string };
export type Theater = { id: string; name: string; detail: string; ticketCents: number; shows: Show[] };
export type MovieSearchResult = { movies: Movie[]; day: string };

export const movies: Movie[] = [
  { id: 'midnight-harbor', title: 'Midnight Harbor', rating: 'PG-13', runtime: '2h 14m', genre: 'Drama',
    starline: ['4:30 PM', '7:15 PM', '10:20 PM'], grand: ['6:45 PM', '9:30 PM'] },
  { id: 'paper-planets', title: 'Paper Planets', rating: 'PG', runtime: '1h 48m', genre: 'Family',
    starline: ['3:50 PM', '6:10 PM'], grand: ['5:20 PM', '8:00 PM'] },
  { id: 'the-long-signal', title: 'The Long Signal', rating: 'R', runtime: '2h 05m', genre: 'Sci-fi',
    starline: ['8:40 PM'], grand: ['7:00 PM', '10:05 PM'] },
];

export const feePerTicketCents = 150;
/** Tickets a movie card starts with: one for each friend. Either can change it, up to `mostTickets`. */
export const ticketCount = 2;
export const mostTickets = 10;
/** A full hall, front row A nearest the screen. Aisles come after seats 3 and 11. */
export const seatRows = ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H', 'J', 'K'];
export const seatsPerRow = 14;
export const aislesAfter = [2, 10];
export const suggestedSeats = ['G7', 'G8'];

export const findMovie = (id: string) => movies.find((movie) => movie.id === id);

export function theatersFor(movie: Movie): Theater[] {
  const shows = (theater: string, times: string[]) => times.map((time) => ({ id: `${movie.id}/${theater}/${time}`, time }));
  return [
    { id: 'starline', name: 'Starline Cinemas', detail: '0.8 mi · Dolby', ticketCents: 1450, shows: shows('starline', movie.starline) },
    { id: 'grand', name: 'Grand Avenue 12', detail: '2 mi · Recliners', ticketCents: 1600, shows: shows('grand', movie.grand) },
  ];
}

export function findShow(movieID: string, showID: string): { theater: Theater; show: Show } | undefined {
  const movie = findMovie(movieID);
  if (!movie) return undefined;
  for (const theater of theatersFor(movie)) {
    const show = theater.shows.find((item) => item.id === showID);
    if (show) return { theater, show };
  }
  return undefined;
}

export const isSeat = (seat: string) =>
  seatRows.some((row) => Array.from({ length: seatsPerRow }, (_, i) => `${row}${i + 1}`).includes(seat));

/** Gives the same answer on every phone. */
export function isTaken(showID: string, seat: string): boolean {
  if (suggestedSeats.includes(seat)) return false;
  return [...(showID + seat)].reduce((sum, letter) => sum + letter.charCodeAt(0), 0) % 5 === 0;
}

const movieWords = ['movie', 'movies', 'film', 'films', 'cinema', 'cinemas', 'theater', 'theaters',
  'theatre', 'theatres', 'showtimes', 'tickets', 'sinima'];

export function isMovieAsk(text: string): boolean {
  const lower = text.toLowerCase();
  return lower.split(/[^a-z]+/).some((word) => movieWords.includes(word))
    || movies.some((movie) => lower.includes(movie.title.toLowerCase()));
}

/** A movie named in the text comes first; the rest stay available. */
export function searchMovies(text: string, now = new Date()): MovieSearchResult {
  const lower = text.toLowerCase();
  const named = movies.filter((movie) => lower.includes(movie.title.toLowerCase()));
  return { movies: [...named, ...movies.filter((movie) => !named.includes(movie))], day: nextSaturday(now) };
}

const pad = (value: number) => String(value).padStart(2, '0');

export function nextSaturday(now: Date): string {
  const day = new Date(now.getFullYear(), now.getMonth(), now.getDate() + (6 - now.getDay() || 7));
  return `${day.getFullYear()}-${pad(day.getMonth() + 1)}-${pad(day.getDate())}`;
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

// Movies playing near the person, with real theaters, showtimes and ticket links, found on the web by Huddle's server.
export type LiveTheater = { name: string; address: string; times: string[]; tickets: string };
export type LiveMovie = { title: string; rating: string; runtime: string; about: string; theaters: LiveTheater[] };
export type LiveMovies = { movies: LiveMovie[]; where: string; day: string };

/** Movies with at least one theater, and only web links. */
export function tidyLiveMovies(found: LiveMovies): LiveMovies {
  const link = (url: string) => (/^https:\/\/\S+$/.test(url ?? '') ? url : '');
  return {
    ...found,
    movies: (found.movies ?? []).map((movie) => ({
      ...movie,
      theaters: (movie.theaters ?? []).filter((theater) => theater.name).map((theater) => ({ ...theater, times: (theater.times ?? []).slice(0, 8), tickets: link(theater.tickets) })).slice(0, 3),
    })).filter((movie) => movie.title && movie.theaters.length),
  };
}

/** A map search for a place, which opens Apple Maps on iPhone and Google Maps elsewhere. */
export const mapLink = (name: string, address: string, isApple: boolean) =>
  isApple ? `https://maps.apple.com/?q=${encodeURIComponent(`${name} ${address}`)}` : `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(`${name} ${address}`)}`;

/** Words to send a friend about one movie. */
export const movieMessage = (movie: LiveMovie, day: string) =>
  [`${movie.title} · ${day}`, ...movie.theaters.map((theater) => `${theater.name}: ${theater.times.join(', ')}${theater.tickets ? `\n${theater.tickets}` : ''}`)].join('\n');

/** All of it as a message, with lists, for a chat. */
export const liveMoviesText = (found: LiveMovies) =>
  [`**Movies near ${found.where} · ${found.day}**`, ...found.movies.flatMap((movie) => [`\n**${movie.title}**${movie.rating ? ` · ${movie.rating}` : ''}${movie.runtime ? ` · ${movie.runtime}` : ''}`,
    ...movie.theaters.map((theater) => `- ${theater.name}: ${theater.times.join(', ') || 'times on their site'}`)])].join('\n');

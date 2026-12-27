// CineChat's Cinema spotlight: famous directors and heroes from cinemas around the world, for the banner on the Live
// screen. From TMDB, The Movie Database, when server/.env has TMDB_API_KEY, which Huddle's owner adds. For each
// cinema (by the films' original language) it takes the best-known popular films, and from each film its director
// and its lead. Fetched at most once a day and shared by everyone, so a phone asking costs nothing. Facts only:
// the banner never says these people use or endorse Huddle.

const DAY = 24 * 60 * 60_000;
const RETRY = 10 * 60_000;

/** The cinemas, by TMDB's language code, and the name the banner gives each. */
export const spotlightCinemas = [
  { code: 'te', language: 'Telugu', label: 'Telugu cinema' },
  { code: 'hi', language: 'Hindi', label: 'Hindi cinema' },
  { code: 'ta', language: 'Tamil', label: 'Tamil cinema' },
  { code: 'ml', language: 'Malayalam', label: 'Malayalam cinema' },
  { code: 'kn', language: 'Kannada', label: 'Kannada cinema' },
  { code: 'en', language: 'English', label: 'Hollywood' },
  { code: 'ko', language: 'Korean', label: 'Korean cinema' },
  { code: 'ja', language: 'Japanese', label: 'Japanese cinema' },
  { code: 'es', language: 'Spanish', label: 'Spanish-language cinema' },
];
const filmsPerCinema = 6;

const photo = (path, size) => (typeof path === 'string' && /^\/[\w-]+\.(jpg|png)$/.test(path) ? `https://image.tmdb.org/t/p/${size}${path}` : undefined);
const clean = (text, length) => String(text ?? '').replace(/\s+/g, ' ').trim().slice(0, length);

export function makeSpotlight({ key, now = Date.now, fetcher = fetch }) {
  let kept; // { at, people }
  let loading;
  const ask = async (path) => {
    const isToken = key.length > 40;
    const address = `https://api.themoviedb.org/3/${path}${path.includes('?') ? '&' : '?'}${isToken ? '' : `api_key=${encodeURIComponent(key)}`}`;
    const answer = await fetcher(address, { headers: isToken ? { authorization: `Bearer ${key}`, accept: 'application/json' } : { accept: 'application/json' }, signal: AbortSignal.timeout(8000) });
    if (!answer.ok) throw new Error(String(answer.status));
    return answer.json();
  };
  const cinema = async ({ code, language, label }) => {
    // Well-known films people are watching now: popular, with enough votes that they're not obscure.
    const found = await ask(`discover/movie?with_original_language=${code}&sort_by=popularity.desc&vote_count.gte=150&include_adult=false&page=1`);
    const films = (found?.results ?? []).filter((film) => !film.adult && film.title).slice(0, filmsPerCinema);
    const people = [];
    for (const film of films) {
      try {
        const credits = await ask(`movie/${Number(film.id)}/credits`);
        const director = (credits?.crew ?? []).find((one) => one.job === 'Director' && photo(one.profile_path, 'w185'));
        const lead = (credits?.cast ?? []).slice(0, 3).find((one) => one.gender === 2 && photo(one.profile_path, 'w185'));
        const shared = { known: clean(film.title, 60), backdrop: photo(film.backdrop_path, 'w780'), cinema: label, language };
        if (director) people.push({ id: `p${Number(director.id)}`, name: clean(director.name, 40), role: 'Director', photo: photo(director.profile_path, 'w185'), ...shared });
        if (lead) people.push({ id: `p${Number(lead.id)}`, name: clean(lead.name, 40), role: 'Hero', photo: photo(lead.profile_path, 'w185'), ...shared });
      } catch { /* One film's credits failing leaves the rest. */ }
    }
    return people;
  };
  const load = async () => {
    const lists = await Promise.all(spotlightCinemas.map((one) => cinema(one).catch(() => [])));
    const seen = new Set();
    const people = lists.flat().filter((person) => person.name && !seen.has(person.id) && seen.add(person.id));
    kept = { at: now(), people };
    return people;
  };
  /** Everyone in the spotlight, fetched again after a day (or 10 minutes after a failed try). */
  const people = async () => {
    if (!key) return [];
    if (kept && now() - kept.at < (kept.people.length ? DAY : RETRY)) return kept.people;
    loading ??= load().finally(() => { loading = undefined; });
    try { return await loading; } catch { kept = { at: now(), people: [] }; return []; }
  };
  return {
    people,
    /** GET /talk/spotlight: the list, and TMDB's credit line, which its terms ask for. */
    async handle(req, res, { reply }) {
      if (req.method !== 'GET') { reply(res, 405, { error: 'Not allowed' }); return true; }
      reply(res, 200, { people: await people(), credit: key ? 'Photos and facts from TMDB. This product uses the TMDB API but is not endorsed or certified by TMDB.' : '' });
      return true;
    },
  };
}

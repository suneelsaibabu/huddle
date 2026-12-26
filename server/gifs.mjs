// GIF search for chats and CineChat, through GIPHY. On only when server/.env has GIPHY_API_KEY, which Huddle's owner adds.
// Only signed-in phones can search; what they type goes to GIPHY, nothing else about them. Answers are cached for 10 minutes.
import { isGifURL } from './talk.mjs';

const MINUTE = 60_000;

/** Answers /gifs?q=…, and says whether it did. `knows(pass)` says whether a pass belongs to a signed-in phone. */
export function makeGifs({ key, knows = () => false, now = Date.now, fetcher = fetch }) {
  const kept = new Map();
  const asked = new Map(); // pass → when it searched, at most 30 a minute
  return async (req, res, url, { reply }) => {
    if (url.pathname !== '/gifs') return false;
    const pass = req.headers.authorization?.match(/^Bearer (\S{20,200})$/)?.[1];
    if (!pass || !knows(pass)) { reply(res, 401, { error: 'Sign in to Huddle to search GIFs.' }); return true; }
    if (!key) { reply(res, 503, { error: 'GIF search is off: Huddle’s server needs a GIPHY key.' }); return true; }
    const times = (asked.get(pass) ?? []).filter((at) => now() - at < MINUTE);
    if (times.length >= 30) { reply(res, 429, { error: 'Slow down a little.' }); return true; }
    asked.set(pass, [...times, now()]);
    if (asked.size > 5000) asked.clear();
    const query = String(url.searchParams.get('q') ?? '').replace(/\s+/g, ' ').trim().slice(0, 50);
    const language = /^[a-z]{2}$/.test(url.searchParams.get('lang') ?? '') ? url.searchParams.get('lang') : 'en';
    const cacheKey = `${language}:${query.toLowerCase()}`;
    const hit = kept.get(cacheKey);
    if (hit && now() - hit.at < 10 * MINUTE) { reply(res, 200, { gifs: hit.gifs }); return true; }
    try {
      // Rated G or PG only: these show in public rooms.
      const address = new URL(`https://api.giphy.com/v1/gifs/${query ? 'search' : 'trending'}`);
      for (const [name, value] of Object.entries({ api_key: key, limit: '24', rating: 'pg', bundle: 'messaging_non_clips', ...(query && { q: query, lang: language }) })) address.searchParams.set(name, value);
      const answer = await fetcher(address, { signal: AbortSignal.timeout(8000) });
      if (!answer.ok) throw new Error(String(answer.status));
      const { data } = await answer.json();
      const gifs = (Array.isArray(data) ? data : []).map((gif) => {
        const shown = gif?.images?.fixed_width;
        const small = gif?.images?.fixed_width_small ?? shown;
        return { id: String(gif?.id ?? ''), title: String(gif?.title ?? '').slice(0, 60), url: shown?.url, preview: small?.url, width: Number(shown?.width), height: Number(shown?.height) };
      }).filter((gif) => isGifURL(gif.url) && isGifURL(gif.preview) && gif.width > 0 && gif.height > 0);
      if (kept.size > 500) kept.clear();
      kept.set(cacheKey, { at: now(), gifs });
      reply(res, 200, { gifs });
    } catch {
      reply(res, 502, { error: 'GIFs couldn’t load. Try again.' });
    }
    return true;
  };
}

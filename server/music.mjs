// Songs for Status, through Apple Music (MusicKit). On only when server/.env has APPLE_MUSIC_KEY_ID, APPLE_TEAM_ID and
// APPLE_MUSIC_KEY_FILE, which Huddle's owner adds. The key file stays on this server: Huddle signs Apple's token here, so
// phones never see the key or the token. Phones get each song's name, artist, picture, its 30-second preview and its
// Apple Music link. A search is shared by everyone in the same country for a day, so Apple is asked as little as possible.
import { readFileSync } from 'node:fs';
import { createPrivateKey, sign } from 'node:crypto';

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;

/** Apple's own addresses only: a song's picture, preview and page can't point anywhere else. */
const isApple = (value, hosts) => {
  try { const url = new URL(String(value)); return url.protocol === 'https:' && hosts.some((host) => url.hostname === host || url.hostname.endsWith(`.${host}`)); } catch { return false; }
};
export const isPreviewURL = (value) => isApple(value, ['apple.com', 'itunes.apple.com', 'mzstatic.com']);
export const isArtworkURL = (value) => isApple(value, ['mzstatic.com', 'apple.com']);
export const isSongPage = (value) => isApple(value, ['music.apple.com']);

/** A signed Apple Music developer token, good for 12 hours. Apple allows up to 6 months. */
export function developerToken({ keyId, teamId, key, now = Date.now }) {
  const at = Math.floor(now() / 1000);
  const part = (value) => Buffer.from(JSON.stringify(value)).toString('base64url');
  const body = `${part({ alg: 'ES256', kid: keyId })}.${part({ iss: teamId, iat: at, exp: at + 12 * 3600 })}`;
  const signature = sign('sha256', Buffer.from(body), { key: createPrivateKey(key), dsaEncoding: 'ieee-p1363' }).toString('base64url');
  return `${body}.${signature}`;
}

/** One song from Apple's answer, in Huddle's shape, or nothing when it isn't a song Huddle can show. */
export function songOf(item) {
  const a = item?.attributes ?? {};
  const artwork = typeof a.artwork?.url === 'string' ? a.artwork.url.replace('{w}', '300').replace('{h}', '300') : '';
  const preview = a.previews?.[0]?.url;
  const song = {
    id: String(item?.id ?? '').slice(0, 40), title: String(a.name ?? '').slice(0, 80), artist: String(a.artistName ?? '').slice(0, 80),
    album: String(a.albumName ?? '').slice(0, 80) || undefined, artwork, preview, link: a.url, isExplicit: a.contentRating === 'explicit' || undefined,
  };
  return /^[A-Za-z0-9.-]{1,40}$/.test(song.id) && song.title && song.artist && isArtworkURL(song.artwork) && isPreviewURL(song.preview) && isSongPage(song.link) ? song : undefined;
}

/**
 * Answers /music/on (whether songs are on, and whether they can go on photos, videos and words) and /music/songs?q=…&country=…
 * (a search, or the country's top songs when nothing is typed). Only signed-in phones can search.
 */
export function makeMusic({ keyId, teamId, keyFile, key: givenKey, onPosts = true, knows = () => false, now = Date.now, fetcher = fetch, log = () => {} }) {
  let key = givenKey;
  if (!key && keyFile) {
    try { key = readFileSync(keyFile, 'utf8'); } catch { log('Songs for Status: off, the Apple Music key file couldn’t be read.'); }
  }
  const isOn = !!(keyId && teamId && key);
  let token;
  const tokenNow = () => {
    if (!token || now() - token.at > 6 * HOUR) token = { at: now(), value: developerToken({ keyId, teamId, key, now }) };
    return token.value;
  };
  const kept = new Map();
  const asked = new Map(); // pass → when it searched: at most 30 a minute and 300 a day
  return async (req, res, url, { reply }) => {
    if (!url.pathname.startsWith('/music/')) return false;
    if (url.pathname === '/music/on') { reply(res, 200, { on: isOn, onPosts: isOn && onPosts }); return true; }
    if (url.pathname !== '/music/songs') return false;
    const pass = req.headers.authorization?.match(/^Bearer (\S{20,200})$/)?.[1];
    if (!pass || !knows(pass)) { reply(res, 401, { error: 'Sign in to Huddle to find songs.' }); return true; }
    if (!isOn) { reply(res, 503, { error: 'Songs are off: Huddle’s server needs an Apple Music key.' }); return true; }
    const times = (asked.get(pass) ?? []).filter((at) => now() - at < 24 * HOUR);
    if (times.filter((at) => now() - at < MINUTE).length >= 30 || times.length >= 300) { reply(res, 429, { error: 'Slow down a little.' }); return true; }
    asked.set(pass, [...times, now()]);
    if (asked.size > 5000) asked.clear();
    const query = String(url.searchParams.get('q') ?? '').replace(/\s+/g, ' ').trim().slice(0, 60);
    const country = /^[a-z]{2}$/i.test(url.searchParams.get('country') ?? '') ? url.searchParams.get('country').toLowerCase() : 'us';
    const cacheKey = `${country}:${query.toLowerCase()}`;
    const hit = kept.get(cacheKey);
    if (hit && now() - hit.at < (query ? 24 : 6) * HOUR) { reply(res, 200, { songs: hit.songs }); return true; }
    try {
      const address = query
        ? new URL(`https://api.music.apple.com/v1/catalog/${country}/search?types=songs&limit=25&term=${encodeURIComponent(query)}`)
        : new URL(`https://api.music.apple.com/v1/catalog/${country}/charts?types=songs&limit=25`);
      const answer = await fetcher(address, { headers: { authorization: `Bearer ${tokenNow()}` }, signal: AbortSignal.timeout(8000) });
      if (!answer.ok) throw new Error(String(answer.status));
      const found = await answer.json();
      const items = query ? found?.results?.songs?.data : found?.results?.songs?.[0]?.data;
      const songs = (Array.isArray(items) ? items : []).map(songOf).filter(Boolean);
      if (kept.size > 2000) kept.clear();
      kept.set(cacheKey, { at: now(), songs });
      reply(res, 200, { songs });
    } catch (error) {
      log(`Apple Music: ${error?.message ?? 'no answer'}`);
      reply(res, 502, { error: 'Songs couldn’t load. Try again.' });
    }
    return true;
  };
}

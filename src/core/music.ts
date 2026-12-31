// Songs for Status, as in Instagram: a song goes on a photo, a video or words, or on its own, and its 30-second preview
// plays while friends watch. The songs come from Apple Music through Huddle's server, which keeps Apple's key.
// The full song opens in Apple Music or Spotify.

export type Song = { id: string; title: string; artist: string; album?: string; artwork: string; preview: string; link: string; isExplicit?: boolean; /** On a status: no card shows, the song only plays. */ hidesCard?: boolean; /** Where its card sits on the status, from 0 to 1 across and down. */ at?: { x: number; y: number }; /** The part that plays, as in Instagram: seconds into the preview where its 15 seconds start. */ start?: number };

/** Apple's previews are 30 seconds; a status plays 15 of them, picked by dragging. */
export const previewSeconds = 30;
export const songPartSeconds = 15;
/** Where a song's part starts, kept inside the preview and to the half second. */
export const partStartOf = (value: unknown) => (typeof value === 'number' && Number.isFinite(value) ? Math.round(Math.min(previewSeconds - songPartSeconds, Math.max(0, value)) * 2) / 2 : 0);

const isFrom = (value: unknown, hosts: string[]) => {
  try { const url = new URL(String(value)); return url.protocol === 'https:' && hosts.some((host) => url.hostname === host || url.hostname.endsWith(`.${host}`)); } catch { return false; }
};

const placeOf = (at: unknown) => {
  const { x, y } = (at ?? {}) as { x?: unknown; y?: unknown };
  return typeof x === 'number' && typeof y === 'number' && Number.isFinite(x) && Number.isFinite(y) ? { x: Math.min(0.95, Math.max(0.05, x)), y: Math.min(0.92, Math.max(0.08, y)) } : undefined;
};

/** Where a song's card sits when it hasn't been moved: low in the middle, clear of the words. */
export const songCardAt = { x: 0.5, y: 0.68 };

/** A song from the server or from a saved post, checked: only Apple's own picture, preview and page. */
export function tidySong(value: unknown): Song | undefined {
  const one = value as Partial<Song> | undefined;
  if (!one || typeof one !== 'object') return undefined;
  const text = (item: unknown, most: number) => (typeof item === 'string' ? item.trim().slice(0, most) : '');
  const song: Song = { id: text(one.id, 40), title: text(one.title, 80), artist: text(one.artist, 80), artwork: text(one.artwork, 300), preview: text(one.preview, 400), link: text(one.link, 300),
    ...(text(one.album, 80) && { album: text(one.album, 80) }), ...(one.isExplicit === true && { isExplicit: true }), ...(one.hidesCard === true && { hidesCard: true }), ...(placeOf(one.at) && { at: placeOf(one.at) }), ...(partStartOf(one.start) > 0 && { start: partStartOf(one.start) }) };
  return song.id && song.title && song.artist && isFrom(song.artwork, ['mzstatic.com', 'apple.com']) && isFrom(song.preview, ['apple.com', 'mzstatic.com']) && isFrom(song.link, ['music.apple.com'])
    ? song : undefined;
}

/** Spotify's search for the same song: it needs no key, and opens the Spotify app when it's on the phone. */
export const spotifyLink = (song: Pick<Song, 'title' | 'artist'>) => `https://open.spotify.com/search/${encodeURIComponent(`${song.title} ${song.artist}`)}`;

/** How long a status with a song plays, as in Instagram. */
export const songStatusMs = 15_000;

/** How many songs can be saved, newest first. */
export const savedSongsMost = 200;
/** Saves a song to the top of the saved list, or takes it off if it's there. Only the song is kept, not where its card sat. */
export function toggleSavedSong(saved: Song[], song: Song): Song[] {
  if (saved.some((one) => one.id === song.id)) return saved.filter((one) => one.id !== song.id);
  const { hidesCard: _hides, at: _at, start: _start, ...plain } = song;
  return [plain, ...saved].slice(0, savedSongsMost);
}

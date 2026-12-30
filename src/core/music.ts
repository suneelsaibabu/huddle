// Songs for Status, as in Instagram: a song goes on a photo, a video or words, or on its own, and its 30-second preview
// plays while friends watch. The songs come from Apple Music through Huddle's server, which keeps Apple's key.
// The full song opens in Apple Music or Spotify.

export type Song = { id: string; title: string; artist: string; album?: string; artwork: string; preview: string; link: string; isExplicit?: boolean };

const isFrom = (value: unknown, hosts: string[]) => {
  try { const url = new URL(String(value)); return url.protocol === 'https:' && hosts.some((host) => url.hostname === host || url.hostname.endsWith(`.${host}`)); } catch { return false; }
};

/** A song from the server or from a saved post, checked: only Apple's own picture, preview and page. */
export function tidySong(value: unknown): Song | undefined {
  const one = value as Partial<Song> | undefined;
  if (!one || typeof one !== 'object') return undefined;
  const text = (item: unknown, most: number) => (typeof item === 'string' ? item.trim().slice(0, most) : '');
  const song: Song = { id: text(one.id, 40), title: text(one.title, 80), artist: text(one.artist, 80), artwork: text(one.artwork, 300), preview: text(one.preview, 400), link: text(one.link, 300),
    ...(text(one.album, 80) && { album: text(one.album, 80) }), ...(one.isExplicit === true && { isExplicit: true }) };
  return song.id && song.title && song.artist && isFrom(song.artwork, ['mzstatic.com', 'apple.com']) && isFrom(song.preview, ['apple.com', 'mzstatic.com']) && isFrom(song.link, ['music.apple.com'])
    ? song : undefined;
}

/** Spotify's search for the same song: it needs no key, and opens the Spotify app when it's on the phone. */
export const spotifyLink = (song: Pick<Song, 'title' | 'artist'>) => `https://open.spotify.com/search/${encodeURIComponent(`${song.title} ${song.artist}`)}`;

/** How long a status with a song plays, as in Instagram. */
export const songStatusMs = 15_000;

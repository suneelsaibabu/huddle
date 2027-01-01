// What's playing and how the video looks on a live: the host's song (on or off, how loud) and filter. Every phone
// plays the song itself, at the same place in it as the host, worked out from the server's clock.

export type LiveStage = {
  song: { id: string; title: string; seconds: number; url: string } | null;
  isOn: boolean;
  /** 0 to 1. */
  volume: number;
  /** When the song started, by the server's clock. */
  songAt: number;
  filter: LiveFilter;
  /** The server's clock when it answered. */
  now: number;
};
export type LiveFilter = 'none' | 'warm' | 'cool' | 'glow' | 'mono';

/** The filters, as a colour laid over the video, and how it's laid: tinted, or drained to grey. */
export const liveFilters: { id: LiveFilter; name: string; tint: string; blend?: 'saturation' | 'soft-light' }[] = [
  { id: 'none', name: 'None', tint: '#00000000' },
  { id: 'warm', name: 'Warm', tint: '#FF9F4A40', blend: 'soft-light' },
  { id: 'cool', name: 'Cool', tint: '#4A9FFF40', blend: 'soft-light' },
  { id: 'glow', name: 'Glow', tint: '#FF7AC638', blend: 'soft-light' },
  { id: 'mono', name: 'Mono', tint: '#808080', blend: 'saturation' },
];

/**
 * Where in the song to be now, in seconds: the time since it started, by the server's clock, wrapped round the song's
 * length because songs play on repeat. `offset` is the server's clock minus this phone's.
 */
export function songPosition(stage: Pick<LiveStage, 'songAt' | 'song'>, phoneNow: number, offset: number) {
  if (!stage.song || stage.song.seconds <= 0) return 0;
  const seconds = Math.max(0, (phoneNow + offset - stage.songAt) / 1000);
  return seconds % stage.song.seconds;
}

/** How far this phone's clock is from the server's, from one answer: half the trip is taken off. */
export function clockOffset(serverNow: number, askedAt: number, answeredAt: number) {
  return serverNow - (askedAt + (answeredAt - askedAt) / 2);
}

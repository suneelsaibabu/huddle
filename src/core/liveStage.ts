import { looks, type LookId } from './photoLooks.ts';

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
export type LiveFilter = LookId;

/** The same looks as photos on Status, laid over the live video as a colour: tinted, drained to grey, and so on. */
export const liveFilters: { id: LiveFilter; name: string; tint: string; blend?: NonNullable<(typeof looks)[number]['over']>['blend'] }[] =
  looks.map((one) => ({ id: one.id, name: one.id === 'none' ? 'None' : one.name, tint: one.over?.color ?? '#00000000', blend: one.over?.blend }));
export const liveFilterIds: readonly string[] = looks.map((one) => one.id);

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

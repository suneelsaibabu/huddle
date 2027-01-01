import { looks, type LookId } from './photoLooks.ts';

// What's playing and how the video looks on a live: the host's song (on or off, how loud) and filter. Every phone
// plays the song itself, at the same place in it as the host, worked out from the server's clock.

export type StageSong = { id: string; title: string; seconds: number; url: string };
export type LiveStage = {
  /** The song playing when the server answered. */
  song: StageSong | null;
  /** The host's songs, 1 to 4, played one after another and round again, from `playlistAt`. */
  playlist?: StageSong[];
  playlistAt?: number;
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

/** Which of the host's songs is playing now, and where in it, in seconds: the list goes round and round. */
export function nowPlaying(stage: Pick<LiveStage, 'songAt' | 'song' | 'playlist' | 'playlistAt'>, phoneNow: number, offset: number): { song: StageSong | null; at: number; index: number; count: number } {
  const list = stage.playlist?.length ? stage.playlist : stage.song ? [stage.song] : [];
  const start = stage.playlist?.length ? stage.playlistAt ?? stage.songAt : stage.songAt;
  const total = list.reduce((sum, one) => sum + Math.max(0, one.seconds), 0);
  if (!list.length || total <= 0) return { song: list[0] ?? null, at: 0, index: 0, count: list.length };
  let into = Math.max(0, (phoneNow + offset - start) / 1000) % total;
  for (let index = 0; index < list.length; index += 1) {
    if (into < list[index]!.seconds || index === list.length - 1) return { song: list[index]!, at: Math.min(into, list[index]!.seconds), index, count: list.length };
    into -= list[index]!.seconds;
  }
  return { song: list[0]!, at: 0, index: 0, count: list.length };
}

/** How far this phone's clock is from the server's, from one answer: half the trip is taken off. */
export function clockOffset(serverNow: number, askedAt: number, answeredAt: number) {
  return serverNow - (askedAt + (answeredAt - askedAt) / 2);
}

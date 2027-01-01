import assert from 'node:assert/strict';
import test from 'node:test';
import { clockOffset, liveFilters, nowPlaying, songPosition } from '../src/core/liveStage.ts';

test('every phone plays the song at the same place, wrapping round on repeat', () => {
  const stage = { songAt: 1_000_000, song: { id: 's', title: 'S', seconds: 40, url: '/x' } };
  assert.equal(songPosition(stage, 1_010_000, 0), 10);
  assert.equal(songPosition(stage, 1_005_000, 5_000), 10, 'a phone 5 s behind the server');
  assert.equal(songPosition(stage, 1_050_000, 0), 10, '50 s into a 40 s song is 10 s into the repeat');
  assert.equal(songPosition({ ...stage, song: null }, 2_000_000, 0), 0);
});

test('the clock offset takes half the trip off', () => {
  assert.equal(clockOffset(10_500, 10_000, 10_200), 400);
});

test('filters: none first, and mono drains colour', () => {
  assert.equal(liveFilters[0].id, 'none');
  assert.equal(liveFilters.find((one) => one.id === 'mono')?.blend, 'saturation');
});

test('a host’s songs play one after another, then round again, in step on every phone', () => {
  const a = { id: 'a', title: 'A', seconds: 30, url: '/a' }, b = { id: 'b', title: 'B', seconds: 20, url: '/b' };
  const stage = { song: a, playlist: [a, b], playlistAt: 1_000_000, songAt: 1_000_000 };
  assert.deepEqual(nowPlaying(stage, 1_010_000, 0), { song: a, at: 10, index: 0, count: 2 });
  assert.deepEqual(nowPlaying(stage, 1_035_000, 0), { song: b, at: 5, index: 1, count: 2 });
  assert.deepEqual(nowPlaying(stage, 1_055_000, 0), { song: a, at: 5, index: 0, count: 2 }, 'after the last song, the first again');
  assert.equal(nowPlaying(stage, 1_030_000, 5_000).song, b, 'a phone 5 s behind the server');
  assert.deepEqual(nowPlaying({ song: a, songAt: 1_000_000 }, 1_040_000, 0), { song: a, at: 10, index: 0, count: 1 }, 'one song repeats');
});

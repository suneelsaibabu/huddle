import assert from 'node:assert/strict';
import test from 'node:test';
import { clockOffset, liveFilters, songPosition } from '../src/core/liveStage.ts';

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

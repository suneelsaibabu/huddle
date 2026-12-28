import assert from 'node:assert/strict';
import test from 'node:test';
import { blend, centredCrop, combine, dragCrop, identity, looks, noAdjust, photoMatrix, tidyTrim } from '../src/core/photoLooks.ts';

const apply = (m: number[], [r, g, b]: [number, number, number]) => [0, 1, 2].map((row) => m[row * 5]! * r + m[row * 5 + 1]! * g + m[row * 5 + 2]! * b + m[row * 5 + 4]!);
const near = (a: number[], b: number[]) => a.every((value, i) => Math.abs(value - b[i]!) < 1e-6);

test('no look and no adjustment leave a photo as it was', () => {
  assert.ok(near(photoMatrix('none', 1, noAdjust), identity));
  assert.ok(near(blend(looks.find((one) => one.id === 'vivid')!.matrix, 0), identity), 'strength 0 is no change');
  assert.ok(near(combine(identity, identity), identity));
});

test('black and white makes every colour gray, and warmth adds red and takes blue', () => {
  const [r, g, b] = apply(photoMatrix('mono', 1, noAdjust), [0.9, 0.2, 0.1]);
  assert.ok(Math.abs(r! - g!) < 1e-6 && Math.abs(g! - b!) < 1e-6);
  const [wr, , wb] = apply(photoMatrix('none', 1, { ...noAdjust, warmth: 1 }), [0.5, 0.5, 0.5]);
  assert.ok(wr! > 0.5 && wb! < 0.5);
  const [br] = apply(photoMatrix('none', 1, { ...noAdjust, brightness: 1 }), [0.5, 0.5, 0.5]);
  assert.ok(br! > 0.5);
});

test('a crop shape fits in the middle, and dragging keeps the crop inside the picture and in its shape', () => {
  assert.deepEqual(centredCrop(1000, 500, 1), { x: 250, y: 0, width: 500, height: 500 });
  const size = { width: 1000, height: 800 };
  const start = { x: 100, y: 100, width: 400, height: 400 };
  const grown = dragCrop(start, 'bottomRight', 2000, 50, size, 1);
  assert.equal(grown.width, grown.height, 'stays square');
  assert.ok(grown.x + grown.width <= 1000 && grown.y + grown.height <= 800, 'inside the picture');
  assert.deepEqual([grown.x, grown.y], [100, 100], 'the opposite corner stays put');
  const moved = dragCrop(start, 'move', -500, 9000, size);
  assert.deepEqual(moved, { x: 0, y: 400, width: 400, height: 400 });
  const small = dragCrop(start, 'topLeft', 1000, 1000, size);
  assert.ok(small.width >= 60 && small.height >= 60, 'never smaller than 60 pixels');
});

test('a trim stays inside the video, at least a second and at most 30', () => {
  assert.deepEqual(tidyTrim(-3, 100, 45, 30), { start: 0, end: 30 });
  assert.deepEqual(tidyTrim(10, 10.2, 45, 30), { start: 10, end: 11 });
  assert.deepEqual(tidyTrim(44.8, 50, 45, 30), { start: 44, end: 45 });
});

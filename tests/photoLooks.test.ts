import assert from 'node:assert/strict';
import test from 'node:test';
import { adjustSliders, blend, blurOf, centredCrop, combine, cropShapes, dragCrop, identity, pinchCrop, isAdjusted, looks, needsDetail, noAdjust, photoMatrix, straightenCrop, tidyTrim } from '../src/core/photoLooks.ts';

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

test('16 filters, each with its own name, and none of them breaks a photo', () => {
  assert.equal(looks.length, 16);
  assert.equal(new Set(looks.map((one) => one.id)).size, 16);
  for (const look of looks) {
    const out = apply(photoMatrix(look.id, 1, noAdjust), [0.5, 0.4, 0.3]);
    assert.ok(out.every((value) => Number.isFinite(value) && value > -0.2 && value < 1.2), look.id);
  }
});

test('saturation, tint and fade change the colours; no changes means none to save', () => {
  const [r, g, b] = apply(photoMatrix('none', 1, { ...noAdjust, saturation: -1 }), [0.9, 0.2, 0.1]);
  assert.ok(Math.abs(r! - g!) < 1e-6 && Math.abs(g! - b!) < 1e-6, 'no saturation is gray');
  const [, tg] = apply(photoMatrix('none', 1, { ...noAdjust, tint: 1 }), [0.5, 0.5, 0.5]);
  assert.ok(tg! < 0.5, 'tint towards magenta takes green');
  const [fr] = apply(photoMatrix('none', 1, { ...noAdjust, fade: 1 }), [0, 0, 0]);
  assert.ok(fr! > 0, 'fade lifts black');
  assert.equal(isAdjusted(noAdjust), false);
  assert.equal(isAdjusted({ ...noAdjust, vignette: 0.3 }), true);
  assert.equal(needsDetail({ ...noAdjust, saturation: 1 }), false, 'a colour change needs no shader');
  assert.equal(needsDetail({ ...noAdjust, sharpen: 0.5 }), true);
  assert.equal(blurOf({ ...noAdjust, blur: 1 }, 1000, 500), 10);
  assert.equal(adjustSliders.length, 11);
});

test('straightening cuts a box of the same shape that hides the turned corners', () => {
  assert.deepEqual(straightenCrop(1200, 800, 0), { width: 1200, height: 800 });
  const cut = straightenCrop(1200, 800, 10);
  assert.ok(Math.abs(cut.width / cut.height - 1.5) < 1e-9, 'same shape');
  // Each corner of the cut, turned back by 10°, must sit inside the photo.
  const a = (10 * Math.PI) / 180;
  for (const [x, y] of [[cut.width / 2, cut.height / 2], [cut.width / 2, -cut.height / 2]]) {
    const rx = Math.abs(x! * Math.cos(a) - y! * Math.sin(a));
    const ry = Math.abs(x! * Math.sin(a) + y! * Math.cos(a));
    assert.ok(rx <= 600 + 1e-6 && ry <= 400 + 1e-6);
  }
  assert.ok(cropShapes.some((one) => one.name === '16:9'));
});

test('pinching the crop zooms in around its middle, keeps its shape, and stays inside the photo', () => {
  const size = { width: 1000, height: 800 };
  const start = { x: 100, y: 100, width: 400, height: 300 };
  const zoomed = pinchCrop(start, 2, size);
  assert.deepEqual(zoomed, { x: 200, y: 175, width: 200, height: 150 });
  const out = pinchCrop(start, 0.1, size);
  assert.ok(out.width <= size.width && out.height <= size.height && out.x >= 0 && out.y >= 0);
  assert.ok(Math.abs(out.width / out.height - 4 / 3) < 0.001);
  assert.ok(pinchCrop(start, 100, size).width >= 60);
});

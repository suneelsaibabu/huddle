import test from 'node:test';
import assert from 'node:assert/strict';
import { tidyAllWords, tidyWords, trashFrom, wordSizes, wordsInk, wordsMost, wordsPlace } from '../src/core/postWords.ts';

const piece = { id: 'w1', text: 'Sunset', color: '#FFD60A', look: 'dark', size: 32, at: { x: 0.3, y: 0.6 } };

test('words on a picture keep their place, color, box and size', () => {
  assert.deepEqual(tidyWords(piece), piece);
  assert.equal(tidyWords({ ...piece, font: 'serif' })?.font, 'serif');
  assert.equal(tidyWords({ ...piece, font: 'clean' })?.font, undefined);
});

test('odd words are fixed or dropped, never shown as they came', () => {
  assert.equal(tidyWords({ ...piece, text: '   ' }), undefined);
  assert.equal(tidyWords({ ...piece, at: { x: Number.NaN, y: 0 } }), undefined);
  assert.equal(tidyWords({ ...piece, color: 'url(evil)' })?.color, '#FFFFFF');
  assert.equal(tidyWords({ ...piece, look: 'huge' })?.look, 'plain');
  assert.equal(tidyWords({ ...piece, size: 999 })?.size, wordSizes.high);
  assert.deepEqual(tidyWords({ ...piece, at: { x: -2, y: 5 } })?.at, wordsPlace({ x: -2, y: 5 }));
  assert.equal(tidyAllWords(Array.from({ length: 20 }, (_, i) => ({ ...piece, id: `w${i}` }))).length, wordsMost);
  assert.deepEqual(tidyAllWords('nope'), []);
});

test('words can be dragged down far enough to reach the trash', () => {
  assert.ok(wordsPlace({ x: 0.5, y: 1 }).y >= trashFrom);
});

test('white words on a white box turn black so they can be read', () => {
  assert.equal(wordsInk({ color: '#FFFFFF', look: 'light' }), '#000000');
  assert.equal(wordsInk({ color: '#FFFFFF', look: 'dark' }), '#FFFFFF');
});

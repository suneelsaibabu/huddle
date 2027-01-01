import assert from 'node:assert/strict';
import test from 'node:test';
import { languageChips, learn, phoneLanguageCode, reelsOrder, type ReelLive } from '../src/core/liveReels.ts';

const live = (id: string, over: Partial<ReelLive> = {}): ReelLive => ({ id, name: id, viewers: 0, startedAt: 0, ...over });

test('language chips put the phone language first, then the country', () => {
  assert.deepEqual(languageChips('IN', 'te', 'en').slice(0, 3), ['te', 'en', 'hi']);
  assert.equal(languageChips('US', 'en')[0], 'en');
  assert.equal(phoneLanguageCode('te-IN'), 'te');
});

test('my country shows local lives and stars in my language; far lives only in World', () => {
  const lives = [live('hyd', { country: 'IN', language: 'te' }), live('ny', { country: 'US', language: 'en' }), live('star', { country: 'US', language: 'te', isStar: true }), live('bigstar', { country: 'US', language: 'en', isStar: true })];
  const choice = { scope: 'country' as const, country: 'IN', languages: ['te', 'hi'], interest: {} };
  assert.deepEqual(reelsOrder(lives, choice).map((one) => one.id), ['hyd', 'star']);
  assert.equal(reelsOrder(lives, { ...choice, scope: 'world' }).length, 4);
});

test('a chip shows one language; the phone language comes first, then region, then interest', () => {
  const lives = [live('hindi', { country: 'IN', language: 'hi', viewers: 900 }), live('telugu', { country: 'IN', language: 'te' }), live('cricket', { country: 'IN', language: 'te', topic: 'sports' })];
  const choice = { scope: 'country' as const, country: 'IN', languages: ['te', 'hi'], interest: learn({}, 'sports', 'watch') };
  assert.deepEqual(reelsOrder(lives, choice).map((one) => one.id), ['cricket', 'telugu', 'hindi']);
  assert.deepEqual(reelsOrder(lives, { ...choice, language: 'hi' }).map((one) => one.id), ['hindi']);
});

test('stars show now and then: one after every four others', () => {
  const lives = [...'abcdefgh'].map((id) => live(id, { country: 'IN', language: 'te' })).concat([live('s1', { country: 'IN', language: 'te', isStar: true, viewers: 99 })]);
  const order = reelsOrder(lives, { scope: 'country', country: 'IN', languages: ['te'], interest: {} }).map((one) => one.id);
  assert.equal(order.indexOf('s1'), 4);
});

test('skips lower a topic and follows raise it, within limits', () => {
  let interest = {};
  for (let i = 0; i < 30; i += 1) interest = learn(interest, 'news', 'skip');
  assert.equal((interest as Record<string, number>).news, -20);
  assert.equal(learn({}, 'music', 'follow').music, 3);
});

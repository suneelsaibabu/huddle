import test from 'node:test';
import assert from 'node:assert/strict';
import { colorOfName, startsGroup, talkRoomOf, talkText, visibleTalk, withTalk, type TalkMessage } from '../src/core/movieTalk.ts';

const message = (n: number, userId: string, text = `m${n}`, sentAt = n * 1000): TalkMessage => ({ n, id: `id${n}`, userId, name: userId, text, sentAt });

test('each language has its own room', () => {
  assert.equal(talkRoomOf('Telugu'), 'movies-telugu');
  assert.equal(talkRoomOf('Hindi'), 'movies-hindi');
});

test('heard messages are added once each, in order, keeping the newest', () => {
  const shown = withTalk([message(2, 'ana')], [message(3, 'ben'), message(1, 'cat'), message(2, 'ana')]);
  assert.deepEqual(shown.map((one) => one.n), [1, 2, 3]);
  assert.deepEqual(withTalk(shown, [message(4, 'dev')], 2).map((one) => one.n), [3, 4]);
});

test('hidden people and reported messages are not shown', () => {
  const all = [message(1, 'ana'), message(2, 'spam'), message(3, 'ben')];
  assert.deepEqual(visibleTalk(all, ['spam'], ['id3']).map((one) => one.userId), ['ana']);
});

test('messages from one person close together share one name', () => {
  const all = [message(1, 'ana', 'a', 0), message(2, 'ana', 'b', 60_000), message(3, 'ana', 'c', 5 * 60_000), message(4, 'ben', 'd', 5 * 60_000)];
  assert.deepEqual(all.map((_, i) => startsGroup(all, i)), [true, false, true, true]);
});

test('a name keeps its color, and only real words are sent', () => {
  assert.equal(colorOfName('ana'), colorOfName('ana'));
  assert.equal(talkText('  hi  '), 'hi');
  assert.equal(talkText('   '), undefined);
  assert.equal(talkText('x'.repeat(501)), undefined);
});

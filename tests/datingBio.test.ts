import assert from 'node:assert/strict';
import test from 'node:test';
import { bioAsk, bioFrom } from '../src/core/datingBio.ts';

test('a dating bio from AI: only the interests picked, at most 150 letters, and nothing that breaks the rules', () => {
  const ask = bioAsk({ kind: 'write', interests: ['Movies', 'Cricket', 'Spying', 'Food', 'Music'], tone: 'Funny' }, 'Telugu');
  assert.match(ask, /They like: Movies, Cricket, Food\. Use only these\./);
  assert.match(ask, /in Telugu/);
  assert.match(ask, /funny/);
  assert.match(bioAsk({ kind: 'change', change: 'Fix spelling', text: 'i lov moviez' }, 'English'), /<bio>\ni lov moviez\n<\/bio>/);
  assert.equal(bioFrom('"Movie nights and cricket on Sundays."'), 'Movie nights and cricket on Sundays.');
  const long = bioFrom('I love movies. '.repeat(20));
  assert.ok(long && [...long].length <= 150);
  assert.equal(bioFrom('Text me on WhatsApp 98765 43210'), undefined);
  assert.equal(bioFrom('find me on insta'), undefined);
});

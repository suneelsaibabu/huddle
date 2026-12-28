import { test } from 'node:test';
import assert from 'node:assert/strict';
import { adParts, writeAsk, writtenFrom } from '../src/core/writeAsk.ts';

test('AI writes from what was typed and the business, and is told to make nothing up', () => {
  const ask = writeAsk('ad', 'make it better', 'Cake fresh today', { name: 'Bussy LLC', kind: 'Restaurant' }, 'Italian');
  assert.match(ask, /in Italian/);
  assert.match(ask, /Bussy LLC, a restaurant/);
  assert.match(ask, /Never make up prices, discounts/);
  assert.match(ask, /<text>\nCake fresh today\n<\/text>/);
});

test('an ad comes back as a title of 40 and details of 120, and other text fits its box', () => {
  const ad = writtenFrom('ad', 'Title: Fresh chocolate cake\nDetails: Baked this morning with pistachios. Come try a slice!');
  assert.deepEqual(adParts(ad!), { title: 'Fresh chocolate cake', text: 'Baked this morning with pistachios. Come try a slice!' });
  assert.ok([...adParts(writtenFrom('ad', `${'Long '.repeat(20)}\nok`)!).title].length <= 40);
  assert.ok([...writtenFrom('offer', 'Weekdays before 6 pm, but not on holidays or the days around them, and only in store')!].length <= 60);
  assert.equal(writtenFrom('news', '“Try our new cake!”'), 'Try our new cake!');
  assert.equal(writtenFrom('about', '  '), undefined);
});

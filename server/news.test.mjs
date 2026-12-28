import assert from 'node:assert/strict';
import test from 'node:test';
import { newsRequest, storiesFrom } from './news.mjs';
import { relatedFor } from '../src/core/news.ts';

const now = Date.parse('2026-12-28T12:00:00Z');
const ask = (about) => newsRequest({ topic: 'Politics', language: 'te', country: 'US', now, ...about });
const search = (request) => request.tools.find((tool) => tool.name === 'web_search');

test('a card mixes a little local news, the country and the world, searching the wider area', () => {
  const request = ask({ city: 'Frisco', region: 'Texas' });
  const words = request.messages[0].content;
  assert.match(words, /up to 2 from near the reader, in <area>Frisco, Texas, United States<\/area> \(its wider metro area/);
  assert.match(words, /only if there is real local news/);
  assert.match(words, /If there is no local news, use more from United States and the world instead/);
  assert.deepEqual(search(request).user_location, { type: 'approximate', country: 'US', city: 'Frisco', region: 'Texas' });
  assert.match(words, /Write in తెలుగు/);
});

test('without a city it is the country and the world', () => {
  const request = ask({});
  assert.match(request.messages[0].content, /4 or 5 from United States and 1 or 2 from around the world/);
  assert.deepEqual(search(request).user_location, { type: 'approximate', country: 'US' });
});

test('each story keeps where it is from, and nothing else', () => {
  const url = 'https://www.example-news.com/a';
  const content = [
    { type: 'web_search_tool_result', content: [{ url }, { url: 'https://other.example/b' }] },
    { type: 'tool_use', name: 'show_news', input: { related: [], stories: [
      { headline: 'Council votes', summary: 'The council voted.', url, where: 'near' },
      { headline: 'Odd', summary: 'Odd one.', url: 'https://other.example/b', where: 'moon' },
    ] } },
  ];
  const [near, odd] = storiesFrom(content);
  assert.equal(near.where, 'near');
  assert.equal(odd.where, undefined);
});

test('sports filters follow the country; politics and health are the same everywhere', () => {
  assert.deepEqual(relatedFor('Sports', [], 'US'), ['NFL', 'NBA', 'MLB', 'Soccer', 'College']);
  assert.ok(relatedFor('Sports', [], 'IN').includes('Cricket'));
  assert.ok(!relatedFor('Sports', [], 'US').includes('Cricket'));
  assert.deepEqual(relatedFor('Sports', ['Fútbol', 'Boxeo'], 'MX'), ['Fútbol', 'Boxeo'], 'others use what AI suggests');
  assert.deepEqual(relatedFor('Politics', [], 'IN'), relatedFor('Politics', [], 'US'));
  assert.deepEqual(relatedFor('Health', [], 'GB'), relatedFor('Health', [], 'US'));
  assert.ok(relatedFor('Markets and news', [], 'IN').includes('Sensex & Nifty'));
});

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
  assert.match(words, /near: news on it in <area>Frisco, Texas, United States<\/area>, its wider metro area/);
  assert.match(words, /national: news on it across United States as a whole.*Always 2 stories/);
  assert.match(words, /world: news on it from other countries.*Always 2 stories/);
  const lists = request.tools.find((tool) => tool.name === 'show_news').input_schema.required;
  assert.deepEqual(lists, ['near', 'national', 'world', 'related'], 'three lists, so the country is never left out');
  assert.deepEqual(search(request).user_location, { type: 'approximate', country: 'US', city: 'Frisco', region: 'Texas' });
  assert.match(words, /Write in తెలుగు/);
});

test('without a city it is the country and the world', () => {
  const request = ask({});
  assert.match(request.messages[0].content, /national, news on it across United States from its national outlets, 4 stories/);
  assert.deepEqual(search(request).user_location, { type: 'approximate', country: 'US' });
});

test('stories come in order, near, national, world, each saying where it is from', () => {
  const url = 'https://www.example-news.com/a';
  const content = [
    { type: 'web_search_tool_result', content: [{ url }, { url: 'https://other.example/b' }] },
    { type: 'tool_use', name: 'show_news', input: { related: [], world: [{ headline: 'Summit ends', summary: 'Leaders met.', url: 'https://other.example/b' }],
      near: [{ headline: 'Council votes', summary: 'The council voted.', url }], national: [] } },
  ];
  assert.deepEqual(storiesFrom(content).map(({ where }) => where), ['near', 'world']);
  // Cards written before, as one list, still read.
  const old = [content[0], { type: 'tool_use', name: 'show_news', input: { related: [], stories: [{ headline: 'Odd', summary: 'Odd one.', url, where: 'moon' }] } }];
  assert.equal(storiesFrom(old)[0].where, undefined);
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

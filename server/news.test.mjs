import assert from 'node:assert/strict';
import test from 'node:test';
import { newsRequest } from './news.mjs';

const now = Date.parse('2026-12-28T12:00:00Z');
const ask = (about) => newsRequest({ topic: 'Politics', language: 'te', country: 'US', now, ...about });
const search = (request) => request.tools.find((tool) => tool.name === 'web_search');

test('local news asks for the city and state, and searches from there', () => {
  const request = ask({ scope: 'local', city: 'Austin', region: 'Texas' });
  assert.match(request.messages[0].content, /local news from <place>Austin, Texas, United States<\/place>/);
  assert.deepEqual(search(request).user_location, { type: 'approximate', country: 'US', city: 'Austin', region: 'Texas' });
  assert.match(request.messages[0].content, /Write in తెలుగు/);
});

test('national news is the country, and world news is from no one place', () => {
  const national = ask({ scope: 'national' });
  assert.match(national.messages[0].content, /Only national news from United States/);
  assert.deepEqual(search(national).user_location, { type: 'approximate', country: 'US' });
  const world = ask({ scope: 'world' });
  assert.match(world.messages[0].content, /Only international news/);
  assert.equal(search(world).user_location, undefined);
});

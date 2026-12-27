import assert from 'node:assert/strict';
import test from 'node:test';
import { liveTitleAsk, liveTitleFrom, liveTitleProblem } from '../src/core/liveTitle.ts';

test('a live title: short, no links or phone numbers, and AI only uses the topic and what was typed', () => {
  assert.equal(liveTitleProblem(''), undefined);
  assert.equal(liveTitleProblem('Sunday cricket chat 🏏'), undefined);
  assert.ok(liveTitleProblem('Call me +1 555 123 4567'));
  assert.ok(liveTitleProblem('follow my instagram'));
  assert.ok(liveTitleProblem('x'.repeat(81)));
  assert.match(liveTitleAsk('Fitness', '', 'Telugu'), /about Fitness/);
  assert.match(liveTitleAsk('Fitness', '', 'Telugu'), /Write in Telugu/);
  assert.match(liveTitleAsk(undefined, 'morning yoga', 'English'), /<title>\nmorning yoga\n<\/title>/);
  assert.equal(liveTitleFrom('"Morning yoga with me 🧘"'), 'Morning yoga with me 🧘');
  assert.equal(liveTitleFrom('<title>Join my live</title>'), 'Join my live');
  assert.equal(liveTitleFrom('Visit www.example.com'), undefined);
});

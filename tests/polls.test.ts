import assert from 'node:assert/strict';
import test from 'node:test';
import { applyEvent, emptyRoom, envelope } from '../src/core/room.ts';
import { counts, isClosed, localOptions, movieIn, optionsFrom, tidyPoll, winner } from '../src/core/polls.ts';
import { movies } from '../src/core/catalog.ts';

const now = Date.UTC(2026, 11, 25, 12);

test('a poll needs a question, two different options and a sensible deadline', () => {
  assert.equal(tidyPoll({ id: 'p', question: 'Which?', options: ['A', ' a '], closesAt: now + 3_600_000 }, 'ana', now), undefined);
  assert.equal(tidyPoll({ id: 'p', question: 'Which?', options: ['A', 'B'], closesAt: now + 60_000 }, 'ana', now), undefined);
  assert.deepEqual(tidyPoll({ id: 'p', question: ' Which? ', options: ['A', 'B', ''], closesAt: now + 3_600_000 }, 'ana', now)?.options, ['A', 'B']);
});

test('people vote and change their vote until it closes, and the most votes wins', () => {
  const closesAt = now + 3_600_000;
  let room = emptyRoom;
  for (const [id, name] of [['ana', 'Ana'], ['ben', 'Ben']]) room = applyEvent(room, envelope(id!, { type: 'joined', name: name! }, now));
  room = applyEvent(room, envelope('ana', { type: 'openPoll', poll: { id: 'p1', question: 'Which movie Friday?', options: [movies[0]!.title, movies[1]!.title], closesAt } }, now));
  assert.equal(room.messages.at(-1)!.body.kind, 'poll');
  room = applyEvent(room, envelope('ana', { type: 'vote', pollID: 'p1', option: 0 }, now + 1));
  room = applyEvent(room, envelope('ana', { type: 'vote', pollID: 'p1', option: 1 }, now + 2));
  room = applyEvent(room, envelope('ben', { type: 'vote', pollID: 'p1', option: 1 }, now + 3));
  room = applyEvent(room, envelope('ben', { type: 'vote', pollID: 'p1', option: 0 }, closesAt + 1));
  const poll = room.polls![0]!;
  assert.deepEqual(counts(poll), [0, 2]);
  assert.ok(isClosed(poll, now + 4, 2), 'everyone voted');
  assert.equal(winner(poll), 1);
  assert.equal(movieIn(poll.options[1]!)?.id, movies[1]!.id);
});

test('AI options are read from its lines, and movie polls offer the movies on now', () => {
  assert.deepEqual(optionsFrom('- **Biryani House**\n2. Dosa Corner\n\n* Pizza'), ['Biryani House', 'Dosa Corner', 'Pizza']);
  assert.ok((localOptions('which movie friday?') ?? []).every((title) => movieIn(title)));
  assert.equal(localOptions('where for dinner?'), undefined);
});

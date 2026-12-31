import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

// The player needs the phone's audio, so this checks the order that broke once: a new song must stay wanted after
// the old one is stopped, or it never starts.
test('a new song is still wanted after the old one stops', () => {
  const code = readFileSync(new URL('../src/ui/songPlayer.ts', import.meta.url), 'utf8');
  const body = code.slice(code.indexOf('export function playSong'));
  assert.ok(body.indexOf('stopSong();') < body.indexOf('wanted = url;\n'), 'wanted is set after stopSong');
});

test('a muted song starts silent, so the next status stays muted until tapped again', () => {
  const code = readFileSync(new URL('../src/ui/songPlayer.ts', import.meta.url), 'utf8');
  assert.match(code, /player\.volume = isMuted \? 0 : 1;/);
});

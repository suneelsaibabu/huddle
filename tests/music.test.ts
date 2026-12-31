import test from 'node:test';
import assert from 'node:assert/strict';
import { partStartOf, previewSeconds, savedSongsMost, songPartSeconds, spotifyLink, tidySong, toggleSavedSong } from '../src/core/music.ts';

const song = { id: '1', title: 'Naatu Naatu', artist: 'Rahul Sipligunj', artwork: 'https://is1-ssl.mzstatic.com/a.jpg', preview: 'https://audio-ssl.itunes.apple.com/p.m4a', link: 'https://music.apple.com/in/song/1' };

test('a song keeps only Apple’s own picture, preview and page', () => {
  assert.deepEqual(tidySong(song), song);
  assert.equal(tidySong({ ...song, preview: 'https://evil.example/p.m4a' }), undefined);
  assert.equal(tidySong({ ...song, link: 'http://music.apple.com/x' }), undefined);
  assert.equal(tidySong({ ...song, title: '' }), undefined);
});

test('Open in Spotify searches for the song and artist', () => {
  assert.equal(spotifyLink(song), 'https://open.spotify.com/search/Naatu%20Naatu%20Rahul%20Sipligunj');
});

test('a song can be kept with its card off, so it only plays', () => {
  assert.equal(tidySong({ ...song, hidesCard: true })?.hidesCard, true);
  assert.equal(tidySong({ ...song, hidesCard: 'yes' })?.hidesCard, undefined);
});

test('a song is saved to the top, saved once, unsaved by tapping again, and kept without its card spot', () => {
  const one = { id: '1', title: 'One', artist: 'A', artwork: 'https://is1-ssl.mzstatic.com/a.jpg', preview: 'https://audio-ssl.itunes.apple.com/a.m4a', link: 'https://music.apple.com/us/song/1', hidesCard: true, at: { x: 0.2, y: 0.3 } };
  const two = { ...one, id: '2', title: 'Two' };
  let saved = toggleSavedSong([], one);
  assert.deepEqual(saved.map((song) => song.id), ['1']);
  assert.equal(saved[0].hidesCard, undefined);
  assert.equal(saved[0].at, undefined);
  saved = toggleSavedSong(saved, two);
  assert.deepEqual(saved.map((song) => song.id), ['2', '1']);
  saved = toggleSavedSong(saved, one);
  assert.deepEqual(saved.map((song) => song.id), ['2']);
  const many = Array.from({ length: savedSongsMost }, (_, i) => ({ ...one, id: `m${i}` }));
  assert.equal(toggleSavedSong(many, two).length, savedSongsMost);
  assert.equal(toggleSavedSong(many, two)[0].id, '2');
});

test('the part of a song that plays stays inside the 30-second preview, and is kept with the post', () => {
  assert.equal(partStartOf(7.3), 7.5);
  assert.equal(partStartOf(-4), 0);
  assert.equal(partStartOf(40), previewSeconds - songPartSeconds);
  assert.equal(partStartOf('x'), 0);
  assert.equal(tidySong({ ...song, start: 9 })?.start, 9);
  assert.equal(tidySong({ ...song, start: 0 })?.start, undefined);
  assert.equal(toggleSavedSong([], { ...song, start: 9 })[0]?.start, undefined, 'a saved song keeps the whole song');
});

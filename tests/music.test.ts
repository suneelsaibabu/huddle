import test from 'node:test';
import assert from 'node:assert/strict';
import { spotifyLink, tidySong } from '../src/core/music.ts';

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

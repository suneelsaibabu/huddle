import test from 'node:test';
import assert from 'node:assert/strict';
import { generateKeyPairSync, createPublicKey, verify } from 'node:crypto';
import { developerToken, makeMusic, songOf } from './music.mjs';

const { privateKey } = generateKeyPairSync('ec', { namedCurve: 'P-256' });
const key = privateKey.export({ type: 'pkcs8', format: 'pem' });
const apple = (id, extra = {}) => ({ id, attributes: { name: `Song ${id}`, artistName: 'Singer', albumName: 'Album', artwork: { url: 'https://is1-ssl.mzstatic.com/image/{w}x{h}bb.jpg' },
  previews: [{ url: 'https://audio-ssl.itunes.apple.com/preview.m4a' }], url: `https://music.apple.com/in/song/${id}`, ...extra } });

function call(handler, path, pass) {
  return new Promise((done) => {
    const res = {};
    const reply = (_, status, body) => done({ status, body });
    void handler({ headers: pass ? { authorization: `Bearer ${pass}` } : {} }, res, new URL(`http://x${path}`), { reply }).then((handled) => { if (!handled) done({ status: 404 }); });
  });
}
const pass = 'p'.repeat(24);

test('Apple’s token is signed on the server with the MusicKit key', () => {
  const token = developerToken({ keyId: 'KEY123', teamId: 'TEAM456', key, now: () => 1_000_000 });
  const [head, body, signature] = token.split('.');
  assert.deepEqual(JSON.parse(Buffer.from(head, 'base64url')), { alg: 'ES256', kid: 'KEY123' });
  assert.equal(JSON.parse(Buffer.from(body, 'base64url')).iss, 'TEAM456');
  assert.ok(verify('sha256', Buffer.from(`${head}.${body}`), { key: createPublicKey(privateKey), dsaEncoding: 'ieee-p1363' }, Buffer.from(signature, 'base64url')));
});

test('only Apple’s own pictures, previews and pages are kept', () => {
  assert.equal(songOf(apple('1')).artwork, 'https://is1-ssl.mzstatic.com/image/300x300bb.jpg');
  assert.equal(songOf(apple('2', { previews: [{ url: 'https://evil.example/a.m4a' }] })), undefined);
  assert.equal(songOf(apple('3', { url: 'https://evil.example/song' })), undefined);
});

test('songs are off without a key, need sign-in, and one search is shared by everyone in a country', async () => {
  const off = makeMusic({ knows: () => true });
  assert.deepEqual((await call(off, '/music/on')).body, { on: false, onPosts: false });
  assert.equal((await call(off, '/music/songs?q=x', pass)).status, 503);
  const asked = [];
  const fetcher = async (address, options) => { asked.push({ address: String(address), auth: options.headers.authorization });
    return { ok: true, json: async () => (String(address).includes('/charts') ? { results: { songs: [{ data: [apple('9')] }] } } : { results: { songs: { data: [apple('1'), apple('2', { previews: [] })] } } }) }; };
  const music = makeMusic({ keyId: 'K', teamId: 'T', key, onPosts: false, knows: (one) => one === pass, fetcher });
  assert.deepEqual((await call(music, '/music/on')).body, { on: true, onPosts: false });
  assert.equal((await call(music, '/music/songs?q=naatu')).status, 401);
  const found = await call(music, '/music/songs?q=Naatu&country=IN', pass);
  assert.deepEqual(found.body.songs.map((song) => song.id), ['1'], 'a song with no preview is left out');
  assert.match(asked[0].address, /catalog\/in\/search\?types=songs&limit=25&term=Naatu/);
  assert.match(asked[0].auth, /^Bearer .+\..+\..+$/);
  await call(music, '/music/songs?q=naatu&country=in', pass);
  assert.equal(asked.length, 1, 'the same search is kept');
  assert.deepEqual((await call(music, '/music/songs?country=in', pass)).body.songs.map((song) => song.id), ['9'], 'top songs when nothing is typed');
});

import test from 'node:test';
import assert from 'node:assert/strict';
import { makeAI } from './ai.mjs';
import { makeEar } from './hear.mjs';

const sound = Buffer.from('pretend m4a audio').toString('base64');

test('Expo Go’s recordings become text on the server, and the key never leaves it', async () => {
  const sent = [];
  const fetch = async (url, request) => {
    sent.push({ url, request, form: Object.fromEntries([...request.body.entries()].map(([name, value]) => [name, typeof value === 'string' ? value : value.type])) });
    return new Response(JSON.stringify({ text: ' what time is it in Tokyo ' }), { status: 200 });
  };
  const ai = makeAI({ claude: {}, hear: makeEar({ key: 'secret', fetch, log: () => {} }), dailyDollars: 1, log: () => {} });
  const { body: { token } } = await ai({ method: 'POST', path: 'accounts', address: '10.0.0.1' });
  const hear = (body) => ai({ method: 'POST', path: 'hear', token, body });

  const answer = await hear({ audio: sound, format: 'm4a', language: 'te' });
  assert.deepEqual([answer.status, answer.body.text], [200, 'what time is it in Tokyo']);
  assert.equal(sent[0].url, 'https://api.openai.com/v1/audio/transcriptions');
  assert.equal(sent[0].request.headers.authorization, 'Bearer secret');
  assert.deepEqual(sent[0].form, { file: 'audio/mp4', model: 'gpt-transcribe', response_format: 'json', language: 'te' });
  assert.ok(!JSON.stringify(answer.body).includes('secret'));

  for (const body of [{ audio: sound, format: 'exe' }, { audio: 'not base64!', format: 'm4a' }, { audio: 'A'.repeat(500_000), format: 'm4a' }]) {
    assert.deepEqual([(await hear(body)).status, sent.length], [400, 1], JSON.stringify(body).slice(0, 40));
  }
  assert.equal((await ai({ method: 'POST', path: 'hear', token: 'unknown', body: { audio: sound, format: 'm4a' } })).status, 401);
});

test('without a speech key, or when it fails, the phone is told to type', async () => {
  const off = makeAI({ claude: {}, dailyDollars: 1, log: () => {} });
  const { body: { token } } = await off({ method: 'POST', path: 'accounts', address: '10.0.0.2' });
  assert.deepEqual(await off({ method: 'POST', path: 'hear', token, body: { audio: sound, format: 'm4a' } }).then(({ status, body }) => [status, body.code]), [501, 'hear-off']);

  const broken = makeAI({ claude: {}, hear: makeEar({ key: 'secret', fetch: async () => new Response('busy', { status: 500 }), log: () => {} }), dailyDollars: 1, log: () => {} });
  const joined = await broken({ method: 'POST', path: 'accounts', address: '10.0.0.3' });
  const failed = await broken({ method: 'POST', path: 'hear', token: joined.body.token, body: { audio: sound, format: 'm4a' } });
  assert.deepEqual([failed.status, failed.body.code], [502, 'hear']);
});

test('a phone’s own plain recording (wav) is allowed up to about a minute, and counted by its real length', async () => {
  const { bytesPerSecond, maxWavCharacters, maxAudioCharacters } = await import('./hear.mjs');
  assert.equal(bytesPerSecond('wav'), 32_000);
  assert.equal(bytesPerSecond('m4a'), 4000);
  assert.ok(maxWavCharacters > maxAudioCharacters);
  // A minute of 16 kHz speech, in base64, fits.
  assert.ok(Math.ceil((60 * 32_000 * 4) / 3) < maxWavCharacters);
});

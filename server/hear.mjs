// Turns a short recording into text, for phones that can't do it themselves (Expo Go has no speech recognizer).
// Recordings are sent to OpenAI's speech-to-text and never kept. Without a key it's off, and those phones type instead.

/** OpenAI's price for a minute of audio with gpt-transcribe, December 2026. Check it before launch. */
export const pricePerMinute = 0.0045;
/** The longest recording the phone sends, in seconds, and the most audio that can take as base64. */
export const longestSeconds = 60;
export const maxAudioCharacters = 400_000;
/** A phone's own recognizer keeps plain 16 kHz sound (wav), about 32 KB a second, so a minute of it is bigger. */
export const maxWavCharacters = 2_800_000;
/** About how many bytes one second of each kind of recording takes, to count clear voice time. */
export const bytesPerSecond = (format) => (format === 'wav' ? 32_000 : 4000);
const formats = { m4a: 'audio/mp4', mp4: 'audio/mp4', wav: 'audio/wav', webm: 'audio/webm', mp3: 'audio/mpeg' };

/** `key` is an OpenAI API key. Answers `{ text }`, or throws an error whose `code` the phone understands. */
export function makeEar({ key, model = 'gpt-transcribe', fetch: get = fetch, log = console.error }) {
  return async ({ audio, format, language }) => {
    const fail = (code) => Object.assign(new Error(code), { code });
    if (!key) throw fail('hear-off');
    const type = formats[format];
    if (typeof audio !== 'string' || !audio || audio.length > (format === 'wav' ? maxWavCharacters : maxAudioCharacters) || !type || !/^[A-Za-z0-9+/=\s]+$/.test(audio)) throw fail('request');
    const form = new FormData();
    form.append('file', new Blob([Buffer.from(audio, 'base64')], { type }), `speech.${format}`);
    form.append('model', model);
    form.append('response_format', 'json');
    // The two-letter language helps with short phrases. A person who speaks another language is still understood.
    if (/^[a-z]{2}$/.test(language ?? '')) form.append('language', language);
    let response;
    try {
      response = await get('https://api.openai.com/v1/audio/transcriptions', { method: 'POST', headers: { authorization: `Bearer ${key}` }, body: form, signal: AbortSignal.timeout(30_000) });
    } catch (error) {
      log(`Speech to text: ${error.message}`);
      throw fail('hear');
    }
    if (!response.ok) {
      log(`Speech to text: ${response.status} ${(await response.text().catch(() => '')).slice(0, 200)}`);
      throw fail('hear');
    }
    const body = await response.json().catch(() => ({}));
    return { text: typeof body.text === 'string' ? body.text.trim().slice(0, 1000) : '' };
  };
}

// Translates the app's screens into one more language, once for everyone.
import { mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';
import { objectSchema } from '../src/core/claudeTasks.ts';
import { nameOf, words } from '../src/core/language.ts';

const texts = Object.keys(words);
const partSize = 40;
const blanks = (text) => [...new Set(text.match(/\{\w+\}/g) ?? [])].sort().join();

const requestFor = (part, language) => ({
  max_tokens: 16_000,
  output_config: { effort: 'low', format: { type: 'json_schema', schema: objectSchema({ translations: { type: 'array', items: { type: 'string' } } }) } },
  messages: [{ role: 'user', content: `Translate these screen texts of Huddle, a chat app, into ${nameOf(language)}, in the same order, one translation for each.
Use short, plain, polite wording that fits on phone buttons. Keep words in {braces}, brand names, prices and symbols exactly as they are. Words about approving, booking and paying must keep their exact meaning.
${JSON.stringify(part)}` }],
});

/** `ask(request)` sends one request to Claude and returns its message. `file` is where the AI's own file is kept. */
export function makeTranslator({ ask, file }) {
  const known = new Map();
  const working = new Map();
  const fileFor = (language) => file && file.replace(/(\.json)?$/, `-words-${language}.json`);

  /** What's translated so far. A text whose translation lost a blank is null, and stays in English. */
  const wordsIn = (language) => {
    if (!known.has(language)) {
      let saved = {};
      try { if (file) saved = JSON.parse(readFileSync(fileFor(language), 'utf8')); } catch (error) { if (error.code !== 'ENOENT') throw error; }
      known.set(language, saved);
    }
    return known.get(language);
  };
  const missing = (language) => texts.filter((text) => !Object.hasOwn(wordsIn(language), text));

  const translate = async (language) => {
    const done = wordsIn(language);
    const left = missing(language);
    const parts = Array.from({ length: Math.ceil(left.length / partSize) }, (_, i) => left.slice(i * partSize, (i + 1) * partSize));
    let problem;
    await Promise.all(Array.from({ length: 6 }, async () => {
      for (let part = parts.shift(); part && !problem; part = parts.shift()) {
        try {
          const message = await ask(requestFor(part, language));
          if (message.stop_reason !== 'end_turn') throw new Error(message.stop_reason);
          const { translations } = JSON.parse(message.content.filter((block) => block.type === 'text').pop().text);
          if (translations.length !== part.length) throw new Error('a different number of texts');
          part.forEach((text, i) => { done[text] = translations[i].trim() && blanks(translations[i]) === blanks(text) ? translations[i] : null; });
        } catch (error) { problem = error; }
      }
    }));
    if (file) {
      mkdirSync(dirname(file), { recursive: true });
      writeFileSync(`${fileFor(language)}.new`, JSON.stringify(done), { mode: 0o600 });
      renameSync(`${fileFor(language)}.new`, fileFor(language));
    }
    if (problem) throw problem;
  };

  return {
    isDone: (language) => !missing(language).length,
    isWorking: (language) => working.has(language),
    /** Whether enough is translated to use, though a newer app may have a few more texts. */
    isUsable: (language) => missing(language).length < texts.length / 10,
    words: (language) => Object.fromEntries(Object.entries(wordsIn(language)).filter(([, translation]) => translation)),
    /** Starts the work, or joins it. What's finished is kept even if the rest fails. */
    work: (language) => {
      if (!working.has(language)) {
        const work = translate(language).finally(() => working.delete(language));
        work.catch(() => {}); // Someone may have stopped waiting for it.
        working.set(language, work);
      }
      return working.get(language);
    },
  };
}

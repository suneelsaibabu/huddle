// Calls Claude with the person's own API key. The Anthropic SDK doesn't support React Native, so this uses fetch.
import { dayOf } from './events.ts';
import { answerFrom, askPrompt, askSchema, objectSchema, rules, transcript, type AskOutput, type Schema } from './claudeTasks.ts';
import { nameOf, words, type Language } from './language.ts';
import type { Assistant } from './assistant.ts';

function explain(status: number, message?: string): string {
  if (status === 401) return "Claude didn't accept that API key. Check it in You › Connect your AI.";
  if (status === 429) return 'Claude is limiting requests on your key. Wait a moment and try again.';
  if (status >= 500) return 'Claude is having trouble right now. Try again soon.';
  return message ?? `Claude couldn't answer (error ${status}).`;
}

function claudeRequest(apiKey: string) {
  return async function request<Output>(prompt: string, schema: Schema): Promise<Output> {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 60_000);
    let response: Response;
    let body: any;
    try {
      response = await fetch('https://api.anthropic.com/v1/messages', {
        method: 'POST',
        signal: controller.signal,
        headers: {
          'content-type': 'application/json',
          'x-api-key': apiKey,
          'anthropic-version': '2026-10-21',
          'anthropic-beta': 'server-side-fallback-2026-07-01',
        },
        body: JSON.stringify({
          model: 'claude-opus-5-6',
          max_tokens: 16000,
          system: rules,
          fallbacks: 'default',
          output_config: { effort: 'low', format: { type: 'json_schema', schema } },
          messages: [{ role: 'user', content: prompt }],
        }),
      });
      body = await response.json().catch(() => undefined);
    } catch {
      throw new Error("Couldn't reach Claude. Check your connection and try again.");
    } finally {
      clearTimeout(timer);
    }
    if (!response.ok) throw new Error(explain(response.status, body?.error?.message));
    const text = body?.content?.filter((block: any) => block.type === 'text').pop()?.text;
    try {
      if (body?.stop_reason !== 'end_turn') throw new Error('unfinished');
      return JSON.parse(text);
    } catch {
      throw new Error("Claude couldn't answer that. Try asking another way.");
    }
  };
}

const blanks = (text: string) => [...new Set(text.match(/\{\w+\}/g) ?? [])].sort().join();

/** The app's words in another language. Anything Claude gets wrong is left out, so it shows in English. */
export async function translateApp(apiKey: string, language: Language): Promise<Record<string, string>> {
  const request = claudeRequest(apiKey);
  const texts = Object.keys(words);
  const parts = Array.from({ length: Math.ceil(texts.length / 40) }, (_, i) => texts.slice(i * 40, (i + 1) * 40));
  const translated = await Promise.all(parts.map((part) => request<{ translations: string[] }>(
    `Translate these screen texts of Huddle, a chat app, into ${nameOf(language)}, in the same order, one translation for each.
Use short, plain, polite wording that fits on phone buttons. Keep words in {braces}, brand names, prices and symbols exactly as they are. Words about approving, booking and paying must keep their exact meaning.
${JSON.stringify(part)}`,
    objectSchema({ translations: { type: 'array', items: { type: 'string' } } }))));
  const result: Record<string, string> = {};
  parts.forEach((part, i) => {
    const { translations } = translated[i];
    if (translations.length !== part.length) throw new Error("Claude couldn't finish the translation. Try again.");
    part.forEach((text, j) => { if (translations[j].trim() && blanks(translations[j]) === blanks(text)) result[text] = translations[j]; });
  });
  return result;
}

export function claudeAssistant(apiKey: string): Assistant {
  const request = claudeRequest(apiKey);
  return {
    ask: async (question, history, language) => answerFrom(await request<AskOutput>(askPrompt(question, history, language, dayOf(new Date())), askSchema), question, language),
    async replies(history) {
      const output = await request<{ replies: string[] }>(
        `${transcript(history)}Suggest two different replies the user could send next, each under eight words, in the language and script the chat is using.`,
        objectSchema({ replies: { type: 'array', items: { type: 'string' } } }));
      return output.replies.slice(0, 2);
    },
  };
}

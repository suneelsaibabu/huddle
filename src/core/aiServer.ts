// Huddle's own server, which asks Claude and finds places with Huddle's keys. It counts each phone's answers.
import type { AIUse, Period } from './aiLimit.ts';
import { huddleAssistant, type Answer, type Assistant } from './assistant.ts';
import { answerFrom, type AskOutput } from './claudeTasks.ts';
import type { News } from './news.ts';
import type { Place, PlaceAsk } from './places.ts';

type Settings = {
  url: string;
  token: { read(): Promise<string | null>; save(token: string): Promise<void> };
  /** The server's count, after anything that changes it. */
  counted(use: AIUse): void;
  /** Today's answers are used up. */
  ranOut(): void;
};

/** What the person is told for each of the server's codes. */
const problems: Record<string, string> = {
  limit: "You've used today's AI answers",
  budget: 'Huddle AI has reached today’s limit. Upgrade to Huddle Plus for more, or try again tomorrow. Movies, rides, food and chats still work.',
  purchases: "Plans aren't on sale yet.",
  news: "Couldn't get the news. Try again in a few minutes.",
  topics: "That's enough new topics for today. Try again tomorrow.",
  off: "Huddle AI isn't set up on the server yet.",
};
const offline = "Couldn't reach Huddle AI. Check your connection and try again.";

export class ServerProblem extends Error {
  readonly code: string;
  constructor(code: string) { super(problems[code] ?? "Huddle AI couldn't answer that. Try again."); this.code = code; }
}

export class AIServer {
  private readonly settings: Settings;
  private joining?: Promise<string>;
  constructor(settings: Settings) { this.settings = settings; }

  private async send(path: string, method: string, body?: unknown, token?: string) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 75_000);
    try {
      const response = await fetch(`${this.settings.url.replace(/\/+$/, '')}/ai/${path}`, {
        method, signal: controller.signal, body: body === undefined ? undefined : JSON.stringify(body),
        headers: { 'content-type': 'application/json', ...(token && { authorization: `Bearer ${token}` }) },
      });
      return { status: response.status, body: await response.json() };
    } catch {
      throw new Error(offline);
    } finally {
      clearTimeout(timer);
    }
  }

  /** This phone's pass to the server. Asking twice at once still makes only one. */
  private pass(isNew = false): Promise<string> {
    if (!this.joining || isNew) {
      const joining = (async () => {
        const saved = isNew ? null : await this.settings.token.read();
        if (saved) return saved;
        const { status, body } = await this.send('accounts', 'POST', {});
        if (status !== 200) throw new ServerProblem(body.code);
        await this.settings.token.save(body.token);
        return body.token as string;
      })();
      this.joining = joining;
      joining.catch(() => { if (this.joining === joining) this.joining = undefined; });
    }
    return this.joining!;
  }

  private async call(path: string, method: string, body?: unknown) {
    let answer = await this.send(path, method, body, await this.pass());
    // The server no longer knows this phone, so it starts again.
    if (answer.status === 401) answer = await this.send(path, method, body, await this.pass(true));
    if (answer.body.use) this.settings.counted(answer.body.use);
    if (answer.status !== 200) {
      // Today's own answers, or the server's daily spending, ran out: both offer Huddle Plus.
      if (answer.body.code === 'limit' || answer.body.code === 'budget') this.settings.ranOut();
      throw new ServerProblem(answer.body.code);
    }
    return answer.body;
  }

  refresh() { return this.call('use', 'GET'); }
  buy(purchase: Period | 'topUp' | 'end') { return this.call('plan', 'POST', { purchase }); }
  async places(ask: PlaceAsk, at: { latitude: number; longitude: number } | undefined, language: string): Promise<Place[]> {
    return (await this.call('places', 'POST', { ...ask, at, language })).places;
  }

  async news(topic: string, language: string, country?: string): Promise<News> { return (await this.call('news', 'POST', { topic, language, country })).card; }

  /** Simple requests are handled on the phone, for free. Only the rest goes to Claude. */
  readonly assistant: Assistant = {
    ask: async (question, history, language): Promise<Answer> => {
      const simple = await huddleAssistant.ask(question, history, language);
      if (simple.kind !== 'text') return simple;
      const { output } = await this.call('ask', 'POST', { question, history, language }) as { output: AskOutput };
      return answerFrom(output, question, language);
    },
    replies: (history) => huddleAssistant.replies(history),
  };
}


import type { Answer, Assistant, ChatLine } from './assistant.ts';
import type { ChatCommand } from './chatCommands.ts';
import type { Language } from './language.ts';
import { makeID } from './room.ts';
import { languageOf } from './understand.ts';

export type AIAnswer = Exclude<Answer, { kind: 'command' }>;
/** A question and what came back. With neither an answer nor a problem, AI is still looking. */
export type AITurn = { id: string; question: string; language: Language; answer?: AIAnswer; problem?: string };

export type AIChatSettings = {
  assistant(): Assistant;
  language: Language;
  /** Whether the person may ask AI now. If not, this shows them why. */
  canAsk(): boolean;
  /** AI gave an answer, which counts toward the day's limit. */
  answered(): void;
  /** Does what the person asked about a chat. Returns what to tell them. */
  doChatCommand(command: ChatCommand, language: Language): string;
};

const lineFor = (answer: AIAnswer): string => {
  switch (answer.kind) {
    case 'text': return answer.text;
    case 'movies': return `Showed movies: ${answer.result.movies.map((movie) => movie.title).join(', ')}`;
    case 'ride': return `Showed an Uber ride from ${answer.trip.pickup || 'here'} to ${answer.trip.dropoff || 'a place not chosen yet'}`;
    case 'food': return 'Showed an Uber Eats order';
  }
};

/** The person's own chat with AI. It belongs to no friend: nothing here is shared until they pick someone to share it with. */
export class AIChat {
  turns: AITurn[] = [];
  draft = '';
  private isStopped = false;
  private readonly settings: AIChatSettings;
  private readonly changed: () => void;

  constructor(settings: AIChatSettings, changed: () => void) {
    this.settings = settings;
    this.changed = changed;
  }

  stop() { this.isStopped = true; }
  setDraft(text: string) { this.draft = text; this.changed(); }

  async ask(text: string) {
    const question = text.trim();
    if (!question) return;
    if (!this.settings.canAsk()) return this.setDraft(question);
    const history = this.history;
    const { id, language } = this.add(question);
    try {
      const answer = await this.settings.assistant().ask(question, history, language);
      if (this.isStopped) return;
      this.settings.answered();
      this.finish(id, { answer: answer.kind === 'command' ? { kind: 'text', text: this.settings.doChatCommand(answer.command, language) } : answer });
    } catch (error) {
      this.finish(id, { problem: error instanceof Error ? error.message : 'Something went wrong. Try again.' });
    }
  }

  /** Keeps a question the phone answered by itself. */
  note(question: string, text: string) { this.finish(this.add(question).id, { answer: { kind: 'text', text } }); }

  private add(question: string): AITurn {
    const turn: AITurn = { id: makeID(), question, language: languageOf(question, this.settings.language) };
    this.turns = [...this.turns, turn];
    this.changed();
    return turn;
  }

  private finish(id: string, result: Pick<AITurn, 'answer' | 'problem'>) {
    this.turns = this.turns.map((turn) => (turn.id === id ? { ...turn, ...result } : turn));
    this.changed();
  }

  private get history(): ChatLine[] {
    return this.turns.slice(-6).flatMap(({ question, answer }) =>
      answer ? [{ isMe: true, text: question }, { isMe: false, isAI: true, text: lineFor(answer) }] : []);
  }
}

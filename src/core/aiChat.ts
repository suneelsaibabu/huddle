import { liveMoviesText } from './liveMovies.ts';
import type { Answer, Assistant, ChatLine } from './assistant.ts';
import type { ChatCommand } from './chatCommands.ts';
import type { Language } from './language.ts';
import { makeID } from './room.ts';
import { languageOf } from './understand.ts';
import { listingText } from './listing.ts';

/** A button under an answer about the chats: open a friend's chat, or a doc in it. */
export type ChatLink = { chatID: string; docID?: string; label: string };
export type AIAnswer = Exclude<Answer, { kind: 'command' }> | { kind: 'text'; text: string; links?: ChatLink[] };
/** A question and what came back. With neither an answer nor a problem, AI is still looking. */
export type AITurn = { id: string; question: string; language: Language; answer?: AIAnswer; problem?: string; /** What the person asked to change about the answer, such as As a list, while it's rewritten. */ changing?: string; };

/** The ask sent to change an answer: the question again, and what to change about the last answer. */
export const changeAsk = (question: string, change: string) => `${question}\n\nChange your last answer: ${change}`;
/** Asks for a three-line catch-up of the chat lines sent with it. */
export const catchUpAsk = (count: number) =>
  `Catch me up on the last ${count} messages in this chat, which I missed. Answer in exactly three short lines starting with "- ": what happened, what was decided, and anything someone asked me or wants from me (say "Nothing asked of you" if none). Use names. Don't add anything else.`;
/** A summary of the whole chat for the person's own page about it: what it's been about lately and what's still open. */
export const chatSummaryAsk = () =>
  `Sum up this chat for me in at most six short lines starting with "- ": what we've been talking about lately, plans made (with days and times), and anything still open or waiting on someone. Use names. Don't add anything else.`;
/** Asks for a translation only, with nothing added. */
export const translateAsk = (text: string, to: string) =>
  `Translate this message into ${to}. Reply with only the translation, keeping names, emoji and the tone. If it's already in ${to}, reply with it unchanged.\n\n<message>\n${text.slice(0, 2000)}\n</message>`;
/** Fixes a message before it's sent. Spelling and grammar only: the person's own words, tone and language stay. */
export const polishAsk = (text: string) =>
  `Correct the grammar and punctuation of this chat message and its misspelled words, so it reads naturally. Keep its meaning, tone, language, slang, emoji and length, and add nothing. Reply with only the corrected message.\n\n<message>\n${text.slice(0, 1500)}\n</message>`;
/** What AI can do to a status the person typed, one tap each. */
export const statusChanges = ['Make it better', 'Funnier', 'Shorter', 'Add emoji'] as const;
/** Ideas for a status when nothing is typed yet. */
export const statusIdeas = ['Movie night', 'Weekend vibes', 'Good morning', 'Feeling grateful', 'Busy day at work', 'Foodie moment'] as const;
/**
 * Writes a status update, at most 140 characters: from what the person typed, changed the way they asked, or from an idea.
 * It stays in the person's language and in their own voice, and makes nothing up about them beyond what they gave.
 */
export const statusAsk = (how: string, typed: string, language: string) =>
  `Write one short status update for a messaging app, under 110 characters (count them; it must fit in 140), in ${language}, in a warm, natural first-person voice. ` +
  (typed.trim()
    ? `Start from the person's own words below and ${how.slice(0, 200)}. Keep their meaning and don't add facts about them.\n\n<status>\n${typed.slice(0, 500)}\n</status>\n`
    : `It's about: ${how.slice(0, 200)}. Keep it general: no names, places or plans that weren't given. `) +
  `Reply with only the status, no quotes.`;

/**
 * A status cut to fit 140 characters without stopping mid-word: at the last full sentence when that keeps most of it, else
 * at the last whole word, with an ellipsis.
 */
export function fitStatus(text: string, most = 140) {
  const letters = [...text.trim()];
  if (letters.length <= most) return text.trim();
  const cut = letters.slice(0, most).join('');
  const sentence = Math.max(cut.lastIndexOf('. '), cut.lastIndexOf('! '), cut.lastIndexOf('? '), cut.lastIndexOf('.\n'));
  if (sentence >= most * 0.55) return cut.slice(0, sentence + 1).trim();
  const word = cut.slice(0, most - 1).lastIndexOf(' ');
  return `${(word > 0 ? cut.slice(0, word) : cut.slice(0, most - 1)).replace(/[\s,;:–-]+$/, '')}…`;
}

/** Changes a sent message the way the person asks, such as "shorter" or "say sorry too". */
export const rewriteAsk = (text: string, how: string) =>
  `Rewrite this chat message the way asked: ${how.slice(0, 300)}. Keep its language, and keep any table, list or code in the same shape unless asked otherwise. Reply with only the new message.\n\n<message>\n${text.slice(0, 3000)}\n</message>`;
/** Quick changes, one tap each, for an answer that isn't in the shape wanted. */
export const quickChanges = ['As a list', 'As a table', 'Shorter', 'More detail', 'As code', 'As a form to fill in'] as const;

export type AIChatSettings = {
  assistant(): Assistant;
  language: Language;
  /** Whether the person may ask AI now. If not, this shows them why. */
  canAsk(question: string): boolean;
  /** Answers questions about what was said in the person's own chats. */
  recall?(question: string, language: Language): Promise<string> | undefined;
  /** Buttons for what that answer found, such as a doc to open. */
  recallLinks?(question: string, language: Language): ChatLink[];
  /** AI gave an answer, which counts toward the day's limit. */
  answered(answer: Answer): void;
  /** Does what the person asked about a chat. Returns what to tell them. */
  doChatCommand(command: ChatCommand, language: Language): string;
};

const lineFor = (answer: AIAnswer): string => {
  switch (answer.kind) {
    case 'text': return answer.text;
    case 'liveMovies': return liveMoviesText(answer.found);
    case 'ride': return `Gave an Uber link to ${answer.trip.dropoff || 'a place not chosen yet'}`;
    case 'places': return `Showed places for ${answer.ask.what}: ${(answer.places ?? []).map((place) => place.name).join(', ') || 'none found'}`;
    case 'listings': return listingText(answer.reply, 'en');
    case 'booking': return answer.proposalID ? 'Showed a change to a booking, waiting for a tap to confirm' : answer.text ?? 'Showed bookings';
    case 'events': return `Showed events for ${answer.ask.what}: ${(answer.events ?? []).map((event) => `${event.name} on ${event.day}`).join(', ') || 'none found'}`;
  }
};

/** The person's own chat with AI. It belongs to no friend: nothing here is shared until they pick someone to share it with. */
export class AIChat {
  turns: AITurn[] = [];
  draft = '';
  /** The question being edited in the message box, which is asked again in its place. */
  editingID?: string;
  private isStopped = false;
  private readonly settings: AIChatSettings;
  private readonly changed: () => void;

  constructor(settings: AIChatSettings, changed: () => void) {
    this.settings = settings;
    this.changed = changed;
  }

  stop() { this.isStopped = true; }
  setDraft(text: string) { this.draft = text; this.changed(); }
  /**
   * A key typed in the box. The words are kept at once, but the rest of the app is told only when the box turns empty or
   * not, or once typing pauses, so each key doesn't redraw every screen.
   */
  typeDraft(text: string) {
    const flips = !this.draft.trim() !== !text.trim();
    this.draft = text;
    clearTimeout(this.typingTimer);
    if (flips) this.changed();
    else this.typingTimer = setTimeout(() => this.changed(), 250);
  }
  private typingTimer?: ReturnType<typeof setTimeout>;
  /** Puts a question back in the message box to edit, so the keyboard never covers it. */
  startEdit(id: string) { const turn = this.turns.find((item) => item.id === id); if (!turn) return; this.editingID = id; this.draft = turn.question; this.changed(); }
  cancelEdit() { this.editingID = undefined; this.draft = ''; this.changed(); }

  async ask(text: string) {
    const question = text.trim();
    if (!question) return;
    const recalled = this.settings.recall?.(question, languageOf(question, this.settings.language));
    if (recalled) {
      const { id } = this.add(question);
      const links = this.settings.recallLinks?.(question, languageOf(question, this.settings.language)) ?? [];
      return this.update(id, { answer: { kind: 'text', text: await recalled, ...(links.length && { links }) } });
    }
    if (!this.settings.canAsk(question)) return this.setDraft(question);
    const history = this.history;
    const { id, language } = this.add(question);
    try {
      const answer = await this.settings.assistant().ask(question, history, language);
      if (this.isStopped) return;
      this.settings.answered(answer);
      this.update(id, { answer: answer.kind === 'command' ? { kind: 'text', text: this.settings.doChatCommand(answer.command, language) } : answer });
    } catch (error) {
      this.update(id, { problem: error instanceof Error ? error.message : 'Something went wrong. Try again.' });
    }
  }

  /**
   * Rewrites an answer the way the person asks, such as as a list, shorter, or as code, in place of the old one.
   * They don't repeat their question: it and the old answer go along with the change.
   */
  async refine(id: string, instruction: string) {
    const turn = this.turns.find((item) => item.id === id);
    const change = instruction.trim().slice(0, 300);
    if (!turn?.answer || !change) return;
    const ask = changeAsk(turn.question, change);
    if (!this.settings.canAsk(ask)) return;
    const history = [...this.historyBefore(id), { isMe: true, text: turn.question }, { isMe: false, isAI: true, text: lineFor(turn.answer) }];
    const before = turn.answer;
    this.update(id, { changing: change, problem: undefined });
    try {
      const answer = await this.settings.assistant().ask(ask, history, turn.language);
      if (this.isStopped) return;
      this.settings.answered(answer);
      this.update(id, { changing: undefined, answer: answer.kind === 'text' ? answer : before });
    } catch (error) {
      this.update(id, { changing: undefined, problem: error instanceof Error ? error.message : 'Something went wrong. Try again.' });
    }
  }

  /** Asks an edited question in place of the old one, so the conversation reads as if it had been asked that way. */
  async editQuestion(id: string, text: string) {
    const question = text.trim();
    const turn = this.turns.find((item) => item.id === id);
    if (!turn || !question || question === turn.question) return;
    if (!this.settings.canAsk(question)) return;
    const history = this.historyBefore(id);
    this.update(id, { question, answer: undefined, problem: undefined, changing: undefined });
    try {
      const answer = await this.settings.assistant().ask(question, history, turn.language);
      if (this.isStopped) return;
      this.settings.answered(answer);
      this.update(id, { answer: answer.kind === 'command' ? { kind: 'text', text: this.settings.doChatCommand(answer.command, turn.language) } : answer });
    } catch (error) {
      this.update(id, { problem: error instanceof Error ? error.message : 'Something went wrong. Try again.' });
    }
  }

  private historyBefore(id: string): ChatLine[] {
    const at = this.turns.findIndex((turn) => turn.id === id);
    return this.turns.slice(Math.max(0, at - 6), at).flatMap(({ question, answer }) =>
      answer ? [{ isMe: true, text: question }, { isMe: false, isAI: true, text: lineFor(answer) }] : []);
  }

  /** Shows an answer the phone worked out by itself, such as a change to a booking. */
  show(question: string, answer: AIAnswer) { this.update(this.add(question).id, { answer }); }

  /** Keeps a question the phone answered by itself. */
  note(question: string, text: string) { this.update(this.add(question).id, { answer: { kind: 'text', text } }); }

  private add(question: string): AITurn {
    const turn: AITurn = { id: makeID(), question, language: languageOf(question, this.settings.language) };
    this.turns = [...this.turns, turn];
    this.changed();
    return turn;
  }

  private update(id: string, result: Partial<Pick<AITurn, 'answer' | 'problem' | 'changing' | 'question'>>) {
    this.turns = this.turns.map((turn) => (turn.id === id ? { ...turn, ...result } : turn));
    this.changed();
  }

  private get history(): ChatLine[] {
    return this.turns.slice(-6).flatMap(({ question, answer }) =>
      answer ? [{ isMe: true, text: question }, { isMe: false, isAI: true, text: lineFor(answer) }] : []);
  }
}

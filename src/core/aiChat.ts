import { liveMoviesText } from './liveMovies.ts';
import type { Answer, Assistant, ChatLine } from './assistant.ts';
import type { ChatCommand } from './chatCommands.ts';
import type { Language } from './language.ts';
import type { DeliverTo } from './food.ts';
import { personIn, ridesFor, type Trip } from './rides.ts';
import { activeCard, applyEvent, emptyRoom, envelope, makeID, type FoodCard, type RideCard, type Room, type RoomEvent } from './room.ts';
import { languageOf } from './understand.ts';
import { listingText } from './listing.ts';

export type AIAnswer = Exclude<Answer, { kind: 'command' }>;
/** A question and what came back. With neither an answer nor a problem, AI is still looking. */
export type AITurn = { id: string; question: string; language: Language; answer?: AIAnswer; problem?: string; /** What the person asked to change about the answer, such as As a list, while it's rewritten. */ changing?: string; /** A food order or ride only this person sees. It follows the shared order's rules, in a room nobody else is in. */ solo?: Room };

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
/** Changes a sent message the way the person asks, such as "shorter" or "say sorry too". */
export const rewriteAsk = (text: string, how: string) =>
  `Rewrite this chat message the way asked: ${how.slice(0, 300)}. Keep its language, and keep any table, list or code in the same shape unless asked otherwise. Reply with only the new message.\n\n<message>\n${text.slice(0, 3000)}\n</message>`;
/** Quick changes, one tap each, for an answer that isn't in the shape wanted. */
export const quickChanges = ['As a list', 'As a table', 'Shorter', 'More detail', 'As code', 'As a form to fill in'] as const;

/** This person, in an order of their own. */
const me = 'me';
/** "Order pizza for me" already says who it's for. */
const isJustForMe = (text: string) => /\b(for|just) (just )?(me|myself)\b(?!\s*(and|&|\+))/i.test(text);

export type AIChatSettings = {
  assistant(): Assistant;
  language: Language;
  /** Whether the person may ask AI now. If not, this shows them why. */
  canAsk(question: string): boolean;
  /** Answers questions about what was said in the person's own chats. */
  recall?(question: string, language: Language): Promise<string> | undefined;
  /** AI gave an answer, which counts toward the day's limit. */
  answered(answer: Answer): void;
  /** Does what the person asked about a chat. Returns what to tell them. */
  doChatCommand(command: ChatCommand, language: Language): string;
};

const lineFor = (answer: AIAnswer): string => {
  switch (answer.kind) {
    case 'text': return answer.text;
    case 'movies': return `Showed movies: ${answer.result.movies.map((movie) => movie.title).join(', ')}`;
    case 'liveMovies': return liveMoviesText(answer.found);
    case 'ride': return `Showed an Uber ride from ${answer.trip.pickup || 'here'} to ${answer.trip.dropoff || 'a place not chosen yet'}`;
    case 'food': return 'Showed an Uber Eats order';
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
    if (recalled) { const { id } = this.add(question); return this.update(id, { answer: { kind: 'text', text: await recalled } }); }
    if (!this.settings.canAsk(question)) return this.setDraft(question);
    const history = this.history;
    const { id, language } = this.add(question);
    try {
      const answer = await this.settings.assistant().ask(question, history, language);
      if (this.isStopped) return;
      this.settings.answered(answer);
      // Food for someone else, or in another country.
      const { name = '', region } = personIn(question);
      if (answer.kind === 'food' && (name || region)) answer.to = { name, address: '', region };
      this.update(id, { answer: answer.kind === 'command' ? { kind: 'text', text: this.settings.doChatCommand(answer.command, language) } : answer });
      // A ride for someone else is booked by this person, so there's nothing to ask.
      if ((answer.kind === 'ride' && answer.trip.rider) || (answer.kind === 'food' && name) || ((answer.kind === 'food' || answer.kind === 'ride') && isJustForMe(question))) this.orderForMe(id);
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
    this.update(id, { question, answer: undefined, problem: undefined, solo: undefined, changing: undefined });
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

  /** Starts a food order or ride that no friend sees. */
  orderForMe(id: string) {
    const answer = this.turns.find((turn) => turn.id === id)?.answer;
    if (answer?.kind !== 'food' && answer?.kind !== 'ride') return;
    const events: RoomEvent[] = [{ type: 'joined', name: 'You' },
      answer.kind === 'food' ? { type: 'openFood', cardID: makeID(), restaurantID: answer.restaurantID, to: answer.to } : { type: 'openRide', cardID: makeID(), ...answer.trip }];
    this.update(id, { solo: events.reduce((room, event) => applyEvent(room, envelope(me, event)), emptyRoom) });
  }

  /** A ride for someone, with the first kind of ride picked, so one yes books it. */
  startRide(question: string, trip: Trip) {
    const turn = this.start(question, { kind: 'ride', trip });
    const order = this.orderIn(turn);
    if (order) void order.person.perform({ type: 'chooseRide', cardID: order.card.id, productID: ridesFor(trip)[0].id });
  }

  /** Food for someone, ready for picking dishes. */
  startFood(question: string, to: DeliverTo) { this.start(question, { kind: 'food', to }); }

  private start(question: string, answer: AIAnswer): AITurn {
    const { id } = this.add(question);
    this.update(id, { answer });
    this.orderForMe(id);
    return this.turns.find((turn) => turn.id === id)!;
  }

  /** Another order for this person, beside one that can't change any more. */
  orderMore(question: string, restaurantID?: string, to?: DeliverTo) { this.start(question, { kind: 'food', restaurantID, to }); }

  /** Goes back to asking who the order is for. */
  dropOrder(id: string) { this.update(id, { solo: undefined }); }

  /** The order went to a friend to pay, so it can't also be placed here. */
  orderSent(id: string, text: string) { this.update(id, { solo: undefined, answer: { kind: 'text', text } }); }

  /** The order in a turn, with what its card needs to change it. */
  orderIn({ id, solo }: AITurn): { card: FoodCard | RideCard; person: { me: string; nameOf(id: string): string; perform(event: RoomEvent): Promise<boolean> } } | undefined {
    const card = solo && activeCard(solo);
    if (!card || card.kind === 'movie') return undefined;
    const perform = async (event: RoomEvent) => {
      const room = this.turns.find((turn) => turn.id === id)?.solo;
      if (room) this.update(id, { solo: applyEvent(room, envelope(me, event)) });
      return !!room;
    };
    return { card, person: { me, nameOf: () => 'You', perform } };
  }

  private add(question: string): AITurn {
    const turn: AITurn = { id: makeID(), question, language: languageOf(question, this.settings.language) };
    this.turns = [...this.turns, turn];
    this.changed();
    return turn;
  }

  private update(id: string, result: Partial<Pick<AITurn, 'answer' | 'problem' | 'solo' | 'changing' | 'question'>>) {
    this.turns = this.turns.map((turn) => (turn.id === id ? { ...turn, ...result } : turn));
    this.changed();
  }

  private get history(): ChatLine[] {
    return this.turns.slice(-6).flatMap(({ question, answer }) =>
      answer ? [{ isMe: true, text: question }, { isMe: false, isAI: true, text: lineFor(answer) }] : []);
  }
}

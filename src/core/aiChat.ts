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
export type AITurn = { id: string; question: string; language: Language; answer?: AIAnswer; problem?: string; /** A food order or ride only this person sees. It follows the shared order's rules, in a room nobody else is in. */ solo?: Room };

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

  private update(id: string, result: Pick<AITurn, 'answer' | 'problem' | 'solo'>) {
    this.turns = this.turns.map((turn) => (turn.id === id ? { ...turn, ...result } : turn));
    this.changed();
  }

  private get history(): ChatLine[] {
    return this.turns.slice(-6).flatMap(({ question, answer }) =>
      answer ? [{ isMe: true, text: question }, { isMe: false, isAI: true, text: lineFor(answer) }] : []);
  }
}

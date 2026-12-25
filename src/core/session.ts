import type { LiveEvent } from './events.ts';
import { searchLink, type Place } from './places.ts';
import type { DeliverTo } from './food.ts';
import type { ChatCommand } from './chatCommands.ts';
import type { Language } from './language.ts';
import { languageOf } from './understand.ts';
import type { Answer, Assistant, ChatLine } from './assistant.ts';
import { findShow, isMovieAsk, searchMovies, type Movie, type MovieSearchResult } from './catalog.ts';
import { alexNext } from './demoFriend.ts';
import type { Trip } from './rides.ts';
import { activeCard, applyEvent, emptyRoom, envelope, findDoc, makeID, type FoodCard, type FoodOrder, type RideCard, type RideQuote, type Room, type RoomEvent } from './room.ts';
import { phoneEdit, phoneEditHelp, preview, type DocChange, type DocContent, type DocEdit } from './docs.ts';
import type { Transport, TransportUpdate } from './transport.ts';
import { listingText } from './listing.ts';
import { liveMoviesText, type LiveMovies, type LiveTheater } from './liveMovies.ts';
import type { PlanKind } from './livePlans.ts';
import { localOptions, optionsAsk, optionsFrom } from './polls.ts';
import { catchUpAsk, chatSummaryAsk, changeAsk, polishAsk, rewriteAsk, translateAsk } from './aiChat.ts';

/** Everything in the "Only you see this" box. */
export type PrivatePanel = {
  replies: string[]; question: string; isThinking: boolean;
  movies?: MovieSearchResult; /** The language of the question. */ language?: Language; trip?: Trip; food?: { restaurantID?: string }; places?: Place[]; /** Google Maps' own search, once the month's place searches are used up. */ placesLink?: string; events?: LiveEvent[]; /** Real showtimes near the person. */ liveMovies?: LiveMovies; answer?: string; problem?: string;
  /** What the person asked to change about the answer, while it's rewritten. */ changing?: string;
};
const emptyPanel: PrivatePanel = { replies: [], question: '', isThinking: false };

/** AI's suggested change to a shared doc. It stays on this phone until the person taps Save. */
export type DocAsk = { docID: string; ask: string; isThinking: boolean; edit?: DocEdit; problem?: string };

export type SessionSettings = { /** Huddle's server is there, so real data is used and the built-in samples aren't. */ isLive?: boolean;
  /** Where the phone is, to send a friend; nothing if not allowed. */ locate?(): Promise<{ latitude: number; longitude: number; label?: string } | undefined>;
  /** Follows the phone for a live location; gives back how to stop. */ watchLocation?(moved: (spot: { latitude: number; longitude: number }) => void): Promise<() => void>; assistant(): Assistant; /** Writes out speech in any language, from base64 audio. */ transcribe?: (audio: string, format: string) => Promise<string>; readsChats: boolean; privateIdeas: boolean;
  /** Mutes, archives or finds a chat if that's what the text asks. Returns whether it did. */
  runChatCommand?(text: string, chatID: string): boolean;
  /** Asks Huddle's server for doc changes, for requests too hard for the phone. Missing without a server. */
  editDoc?(content: DocContent, ask: string, language: Language): Promise<DocEdit>;
  /** The same, for a request the assistant has already understood. */
  doChatCommand?(command: ChatCommand, chatID: string, language: Language): void;
  language?: Language;
  /** Whether the person may ask AI now. If not, this shows them why. */
  canAsk?(question: string): boolean;
  /** Answers questions about what was said in the person's own chats. */
  recall?(question: string, language: Language, chatID: string): Promise<string> | undefined;
  /** AI gave an answer, which counts toward the day's limit. */
  answered?(answer: Answer): void;
};

/** One conversation. `room` is shared with the friend; `panel` and `draft` never leave this phone. */
/** The time of the newest message this person sent, or 0. */
const newestFrom = (room: Room, person?: string) => room.messages.reduce((newest, message) => (message.sender === person && message.sentAt > newest ? message.sentAt : newest), 0);

export class ChatSession {
  room: Room = emptyRoom;
  panel = emptyPanel;
  draft = '';
  /** The message box is talking to private AI instead of the friend. */
  isAsking = false;
  showTogether = false;
  /** Only the Together Tab's top bar shows, so the chat has the room. */
  isTogetherMinimized = false;
  /** An older card this person went back to. */
  private chosenCardID?: string;
  offline?: string;
  sendProblem?: string;
  /** The shared doc open on this screen. */
  openDocID?: string;
  docAsk?: DocAsk;
  private docAskNumber = 0;

  readonly id: string;
  readonly me: string;
  readonly isDemo: boolean;
  private readonly myName: string;
  private readonly transport: Transport;
  private readonly settings: SessionSettings;
  private readonly changed: () => void;
  private readonly alexDelay: number;
  private readonly stopTransport: () => void;
  private isOpen = false;
  private readCount = 0;
  /** Raised to make any answer still on its way arrive to nobody. */
  private askNumber = 0;
  private alexTimer?: ReturnType<typeof setTimeout>;

  constructor(options: {
    id: string; me: string; myName: string; isDemo: boolean; transport: Transport;
    settings: SessionSettings; changed: () => void; alexDelay?: number;
  }) {
    this.id = options.id;
    this.me = options.me;
    this.myName = options.myName;
    this.isDemo = options.isDemo;
    this.transport = options.transport;
    this.settings = options.settings;
    this.changed = options.changed;
    this.alexDelay = options.alexDelay ?? 1600;
    this.stopTransport = this.transport.start((update) => this.receive(update));
  }

  stop() {
    this.stopLive();
    this.stopTransport();
    clearTimeout(this.alexTimer);
    this.askNumber++;
  }

  // Reading

  get friend() { return this.room.participants.find((person) => person.id !== this.me); }
  get friendName() { return this.friend?.name ?? 'Waiting for a friend'; }
  /** The card on this screen: the newest, unless the person picked another. */
  get card() { return this.room.cards.find((card) => card.id === this.chosenCardID) ?? activeCard(this.room); }
  get unread() {
    // Whoever has written since has read what came before.
    const lastMine = this.room.messages.map((message) => message.sender).lastIndexOf(this.me);
    return this.room.messages.slice(Math.max(this.readCount, lastMine + 1)).filter((message) => message.sender !== this.me).length;
  }
  get hasPanel() { return this.panel !== emptyPanel; }

  nameOf(id: string) {
    return id === this.me ? 'You' : this.room.participants.find((person) => person.id === id)?.name ?? 'Friend';
  }

  /** Messages from others that came in while this person was away, counted when they opened the chat. */
  missed = 0;
  setOpen(isOpen: boolean) {
    if (isOpen && !this.isOpen) this.missed = this.unread;
    this.isOpen = isOpen;
    // A question left in the box stays addressed to AI, so it can't go to the friend by mistake.
    this.isAsking = this.isAsking && !!this.draft.trim();
    if (isOpen) {
      this.readCount = this.room.messages.length;
      this.sendReadReceipt();
      this.refreshSuggestions();
    }
    this.changed();
  }

  setAsking(isAsking: boolean) { this.isAsking = isAsking; this.changed(); }
  setDraft(text: string) { this.draft = text; this.changed(); }
  /**
   * A key typed in the box. The words are kept at once, but the rest of the app is told only when the box turns empty or
   * not, or once typing pauses, so each key doesn't redraw every screen.
   */
  typeDraft(text: string) {
    const flips = !this.draft.trim() !== !text.trim() || this.polishedFrom !== undefined;
    this.polishedFrom = undefined;
    this.draft = text;
    clearTimeout(this.typingTimer);
    if (flips) this.changed();
    else this.typingTimer = setTimeout(() => this.changed(), 250);
  }
  private typingTimer?: ReturnType<typeof setTimeout>;
  setTogether(isShown: boolean) {
    this.showTogether = isShown;
    this.isTogetherMinimized = false;
    this.changed();
  }
  minimizeTogether(isMinimized: boolean) { this.isTogetherMinimized = isMinimized; this.changed(); }
  showCard(id: string) { this.chosenCardID = id; this.changed(); }
  clearProblem() { this.sendProblem = undefined; this.changed(); }

  // Docs and sheets

  get openDoc() { return this.openDocID ? findDoc(this.room, this.openDocID) : undefined; }

  /** Sends a doc or sheet into the chat. Returns whether it went. */
  async shareDoc(doc: DocContent, fileName?: string) {
    const docID = makeID();
    const isSent = await this.perform({ type: 'shareDoc', docID, doc, fileName });
    if (isSent) this.showDoc(docID);
    return isSent;
  }

  showDoc(docID?: string) {
    if (docID !== this.openDocID) this.clearDocAsk();
    this.openDocID = docID;
    this.changed();
  }

  /** A change made by hand goes to everyone at once. */
  editDoc(docID: string, changes: DocChange[]) {
    return changes.length ? this.perform({ type: 'editDoc', docID, changes }) : Promise.resolve(false);
  }

  /** Asks AI to change the open doc. Its changes show only here until Save. */
  async askDoc(docID: string, question: string) {
    const doc = findDoc(this.room, docID);
    const ask = question.trim();
    if (!doc || !ask) return;
    const number = ++this.docAskNumber;
    const show = (value: Partial<DocAsk>) => { this.docAsk = { docID, ask, isThinking: false, ...value }; this.changed(); };
    // Simple requests are worked out on the phone, for free.
    const simple = phoneEdit(doc, ask);
    if (simple) return show({ edit: simple });
    if (!this.settings.editDoc) return show({ problem: phoneEditHelp });
    show({ isThinking: true });
    try {
      const edit = await this.settings.editDoc(doc, ask, languageOf(ask, this.settings.language ?? 'en'));
      if (number !== this.docAskNumber) return;
      show(edit.changes.length ? { edit } : { problem: edit.summary || 'AI didn’t find anything to change. Try saying which line or cell.' });
    } catch (error) {
      if (number === this.docAskNumber) show({ problem: error instanceof Error ? error.message : 'Something went wrong. Try again.' });
    }
  }

  /** How many of AI's changes still fit the doc, which someone may have changed since. */
  get docAskFit() {
    const doc = this.docAsk && findDoc(this.room, this.docAsk.docID);
    const changes = this.docAsk?.edit?.changes ?? [];
    return doc ? { fits: preview(doc, changes).applied, of: changes.length } : { fits: 0, of: changes.length };
  }

  /** The person's yes to AI's changes. Only now does anyone else see them. */
  async saveDocAsk() {
    const { docAsk } = this;
    if (!docAsk?.edit || !this.docAskFit.fits) return false;
    const isSent = await this.perform({ type: 'editDoc', docID: docAsk.docID, changes: docAsk.edit.changes, summary: docAsk.edit.summary, byAI: true });
    if (isSent) this.clearDocAsk();
    return isSent;
  }

  clearDocAsk() {
    this.docAskNumber++;
    this.docAsk = undefined;
    this.changed();
  }

  // Shared actions

  /** Sends the message box to whoever it's set to: private AI or the friend. */
  /** The person's own message being changed in the message box. */
  editingID?: string;
  startEditing(messageID: string) {
    const message = this.room.messages.find((item) => item.id === messageID);
    if (!message || message.sender !== this.me || (message.body.kind !== 'text' && message.body.kind !== 'sharedAnswer')) return;
    // It's edited right in its bubble, with room for a table's cells.
    this.editingID = messageID;
    this.changed();
  }
  stopEditing() { this.editingID = undefined; this.changed(); }
  saveEdit(text: string) {
    const messageID = this.editingID;
    this.editingID = undefined;
    this.changed();
    return messageID && text.trim() ? this.perform({ type: 'editMessage', messageID, text: text.trim() }) : undefined;
  }

  /** The message box is saying how to change AI's answer, rather than asking something new. */
  isChangingAnswer = false;
  setChangingAnswer(isOn: boolean) { this.isChangingAnswer = isOn && !!this.panel.answer; if (this.isChangingAnswer) this.isAsking = true; this.changed(); }

  submitDraft() {
    if (this.isChangingAnswer && this.panel.answer) {
      const change = this.draft;
      this.draft = '';
      this.isChangingAnswer = false;
      return this.refineAnswer(change);
    }
    return this.isAsking ? this.askPrivately() : this.sendDraft();
  }

  async sendDraft() {
    const text = this.draft.trim();
    if (!text) return;
    this.draft = '';
    this.clearPanel();
    // Asking AI to mute or archive the chat isn't something the friend should see.
    if (/^@ai\b/i.test(text)) {
      if (this.settings.runChatCommand?.(text, this.id)) return;
      if (this.settings.canAsk?.(text) === false) return this.setDraft(text);
    }
    const replyTo = this.replyingTo;
    this.replyingTo = undefined;
    if (!(await this.perform({ type: 'message', text, ...(replyTo && { replyTo }) }))) {
      if (!this.draft) this.setDraft(text);
      this.replyingTo = replyTo;
      return;
    }
    if (/^@ai\b/i.test(text)) await this.ask(text.slice(3), true);
  }

  // Location

  /** Asks the person how to share their location, from + or when AI is asked to send it. */
  isSharingLocation = false;
  locationProblem?: string;
  showLocation(isOn = true) { this.isSharingLocation = isOn; this.locationProblem = undefined; this.changed(); }
  private stopWatching?: () => void;
  private liveTimer?: ReturnType<typeof setTimeout>;
  /** Sends where the person is, once or live for some minutes. A live one follows them while Huddle is open. */
  async shareLocation(liveMinutes?: number) {
    const spot = await this.settings.locate?.();
    if (!spot) { this.locationProblem = 'Allow location for Huddle in Settings to share where you are.'; this.changed(); return; }
    this.isSharingLocation = false;
    this.changed();
    if (!(await this.perform({ type: 'location', ...spot, ...(liveMinutes && { liveMinutes }) })) || !liveMinutes) return;
    const mine = [...this.room.messages].reverse().find((message) => message.sender === this.me && message.body.kind === 'location' && message.body.liveUntil);
    if (mine) void this.followLive(mine.id);
  }
  private async followLive(id: string) {
    this.stopLive();
    const message = this.room.messages.find((item) => item.id === id);
    if (!message || message.body.kind !== 'location' || !message.body.liveUntil || !this.settings.watchLocation) return;
    this.liveID = id;
    this.stopWatching = await this.settings.watchLocation((spot) => { void this.perform({ type: 'locationUpdate', id, ...spot }); });
    this.liveTimer = setTimeout(() => this.stopLive(), Math.max(0, message.body.liveUntil - Date.now()));
  }
  /** The live location being followed now, if any. */
  liveID?: string;
  /** Stops following, and with `tell`, tells the friend that live location (this one, or the one given) is over. */
  stopLive(tell = false, given?: string) {
    const id = given ?? this.liveID;
    this.stopWatching?.();
    this.stopWatching = undefined;
    clearTimeout(this.liveTimer);
    this.liveID = undefined;
    if (tell && id) void this.perform({ type: 'stopLocation', id });
  }

  /** The message being answered, shown above the box until it's sent or cancelled, as in WhatsApp. */
  replyingTo?: string;
  startReply(messageID: string) { this.replyingTo = messageID; this.isAsking = false; this.changed(); }
  cancelReply() { this.replyingTo = undefined; this.changed(); }
  /** Words sent on from another chat, marked Forwarded. */
  forward(text: string) { return this.perform({ type: 'message', text: text.slice(0, 4000), forwarded: true }); }

  async perform(event: RoomEvent): Promise<boolean> {
    try {
      await this.transport.send(envelope(this.me, event));
      return true;
    } catch (error) {
      this.sendProblem = error instanceof Error ? error.message : 'No connection';
      this.changed();
      return false;
    }
  }

  // Private AI

  /** Takes the text in the message box as a private question. */
  async askPrivately() {
    const question = this.draft.trim().replace(/^@ai\b[\s,:]*/i, '');
    if (!question) return;
    this.draft = '';
    if (this.settings.runChatCommand?.(question, this.id)) return this.clearPanel();
    const language = languageOf(question, this.settings.language ?? 'en');
    const recalled = this.settings.recall?.(question, language, this.id);
    if (recalled) {
      const number = ++this.askNumber;
      this.panel = { ...emptyPanel, question, language, isThinking: true };
      this.changed();
      const answer = await recalled;
      if (number !== this.askNumber) return;
      this.panel = { ...emptyPanel, question, language, answer };
      return this.changed();
    }
    if (this.settings.canAsk?.(question) === false) return this.setDraft(question);
    await this.ask(question, false);
  }

  share(movie: Movie) {
    this.isAsking = false;
    if (this.panel.movies) this.openCard(movie, this.panel.movies.day);
    this.clearPanel();
  }

  shareRide() {
    this.isAsking = false;
    if (this.panel.trip) this.openRide(this.panel.trip);
    this.clearPanel();
  }

  shareFood() {
    this.isAsking = false;
    if (this.panel.food) this.openFood(this.panel.food.restaurantID);
    this.clearPanel();
  }

  shareAnswer() {
    this.isAsking = false;
    if (this.panel.answer) void this.perform({ type: 'sharedAnswer', text: this.panel.answer });
    this.clearPanel();
  }

  /** A suggested reply goes in the message box, to send as it is or change first. */
  useReply(reply: string) {
    this.isAsking = false;
    this.clearPanel();
    this.setDraft(reply);
  }

  /** While AI fixes the words in the box. */
  isPolishing = false;
  /** The words before AI's fix, so one tap puts them back. */
  polishedFrom?: string;
  /** AI fixes the spelling and grammar of what's in the box, in place. Nothing is sent. */
  /** AI's fixed or changed version of some words, or nothing if it couldn't. With no `how`, it fixes spelling and grammar. */
  async rewriteText(text: string, how?: string): Promise<string | undefined> {
    try {
      const answer = await this.settings.assistant().ask(how?.trim() ? rewriteAsk(text, how.trim()) : polishAsk(text), [], this.settings.language ?? 'en');
      this.settings.answered?.(answer);
      const fixed = answer.kind === 'text' ? answer.text.trim().replace(/^<message>\s*|\s*<\/message>$/g, '') : '';
      return fixed || undefined;
    } catch (error) {
      this.sendProblem = error instanceof Error ? error.message : 'AI couldn’t change it this time.';
      this.changed();
      return undefined;
    }
  }

  async polishDraft() {
    const text = this.draft.trim();
    if (!text || this.isPolishing) return;
    this.isPolishing = true;
    this.changed();
    try {
      const answer = await this.settings.assistant().ask(polishAsk(text), [], this.settings.language ?? 'en');
      this.settings.answered?.(answer);
      const fixed = answer.kind === 'text' ? answer.text.trim().replace(/^<message>\s*|\s*<\/message>$/g, '') : '';
      // Only if the person hasn't changed the words meanwhile.
      if (fixed && this.draft.trim() === text && fixed !== text) { this.polishedFrom = this.draft; this.draft = fixed; }
    } catch (error) {
      this.sendProblem = error instanceof Error ? error.message : 'AI couldn’t fix it this time.';
    }
    this.isPolishing = false;
    this.changed();
  }
  undoPolish() {
    if (this.polishedFrom === undefined) return;
    this.draft = this.polishedFrom;
    this.polishedFrom = undefined;
    this.changed();
  }

  /** Sends a recorded voice note to the friend. */
  sendVoiceNote(note: { audio: string; seconds: number; bars: number[] }) {
    return this.perform({ type: 'voiceNote', ...note });
  }

  /** Sends a photo to the friend. */
  sendPhoto(photo: { image: string; width: number; height: number }) {
    return this.perform({ type: 'photo', ...photo });
  }

  clearPanel() {
    this.askNumber++;
    this.panel = emptyPanel;
    this.isChangingAnswer = false;
    this.changed();
  }

  /** Sums up what was missed in three lines: what was decided, and anything asked of this person. Only they see it. */
  /** The chat's own summary, for its info page. */
  summary: { text?: string; isLoading?: boolean; problem?: string } = {};
  async summarizeChat() {
    const lines = this.room.messages.slice(-200).flatMap(({ sender, body }) =>
      body.kind === 'text' || body.kind === 'sharedAnswer' ? [{ isMe: sender === this.me, text: `${this.nameOf(sender)}: ${body.text.slice(0, 300)}` }] : []);
    if (!lines.length) { this.summary = { text: 'No messages to sum up yet.' }; this.changed(); return; }
    this.summary = { isLoading: true };
    this.changed();
    try {
      const answer = await this.settings.assistant().ask(chatSummaryAsk(), lines, this.settings.language ?? 'en');
      this.settings.answered?.(answer);
      this.summary = answer.kind === 'text' ? { text: answer.text } : { problem: 'Couldn’t sum up this chat. Try again.' };
    } catch (error) {
      this.summary = { problem: error instanceof Error ? error.message : 'Couldn’t sum up this chat. Try again.' };
    }
    this.changed();
  }

  /** Where the chat should scroll to, such as a message picked in search. */
  jumpToID?: string;
  jumpTo(messageID?: string) { this.jumpToID = messageID; this.changed(); }

  async catchUp() {
    const count = Math.min(Math.max(this.missed, 1), 60);
    const lines = this.room.messages.slice(-count - 10).flatMap(({ sender, body }) =>
      body.kind === 'text' || body.kind === 'sharedAnswer' ? [{ isMe: sender === this.me, text: `${this.nameOf(sender)}: ${body.text.slice(0, 400)}` }] : []);
    this.missed = 0;
    if (!lines.length) return;
    const language = this.settings.language ?? 'en';
    const question = catchUpAsk(count);
    const number = ++this.askNumber;
    this.panel = { ...emptyPanel, question: 'Catch me up', language, isThinking: true };
    this.changed();
    try {
      const answer = await this.settings.assistant().ask(question, lines, language);
      this.settings.answered?.(answer);
      if (number !== this.askNumber) return;
      this.panel = { ...emptyPanel, question: 'Catch me up', language, answer: answer.kind === 'text' ? answer.text : 'Nothing much to catch up on.' };
    } catch (error) {
      if (number !== this.askNumber) return;
      this.panel = { ...emptyPanel, question: 'Catch me up', language, problem: error instanceof Error ? error.message : 'Something went wrong. Try again.' };
    }
    this.changed();
  }

  /** What was said in voice messages, written out on this phone, by message id. Any language is heard. */
  voiceTexts: Record<string, { text?: string; isLoading?: boolean; problem?: string }> = {};
  async hearVoice(messageID: string) {
    const message = this.room.messages.find((item) => item.id === messageID);
    const transcribe = this.settings.transcribe;
    if (message?.body.kind !== 'voice' || this.voiceTexts[messageID]?.text || this.voiceTexts[messageID]?.isLoading) return;
    if (!transcribe) {
      this.voiceTexts = { ...this.voiceTexts, [messageID]: { problem: 'Writing out voice messages needs Huddle’s AI server.' } };
      return this.changed();
    }
    this.voiceTexts = { ...this.voiceTexts, [messageID]: { isLoading: true } };
    this.changed();
    try {
      const text = (await transcribe(message.body.audio, 'm4a')).trim();
      this.voiceTexts = { ...this.voiceTexts, [messageID]: text ? { text } : { problem: 'No words were heard in this one.' } };
    } catch (error) {
      this.voiceTexts = { ...this.voiceTexts, [messageID]: { problem: error instanceof Error ? error.message : 'Couldn’t write this one out.' } };
    }
    this.changed();
  }

  /** Options for a poll: the movies on now for a movie question, or else AI's ideas. */
  async suggestPollOptions(question: string): Promise<string[]> {
    const local = localOptions(question);
    if (local?.length) return local;
    try {
      const answer = await this.settings.assistant().ask(optionsAsk(question), [], this.settings.language ?? 'en');
      this.settings.answered?.(answer);
      return answer.kind === 'text' ? optionsFrom(answer.text) : [];
    } catch {
      return [];
    }
  }

  /** Translations of friends' messages into this person's language, by message id. */
  translations: Record<string, { text?: string; isLoading?: boolean; problem?: string }> = {};
  /** Shows a message in this person's language. */
  async translate(messageID: string, to: string) {
    const message = this.room.messages.find((item) => item.id === messageID);
    const text = message && (message.body.kind === 'text' || message.body.kind === 'sharedAnswer') ? message.body.text
      : message?.body.kind === 'voice' ? this.voiceTexts[messageID]?.text : undefined;
    if (!text || this.translations[messageID]?.text || this.translations[messageID]?.isLoading) return;
    this.translations = { ...this.translations, [messageID]: { isLoading: true } };
    this.changed();
    try {
      const answer = await this.settings.assistant().ask(translateAsk(text, to), [], (this.settings.language ?? 'en'));
      this.settings.answered?.(answer);
      this.translations = { ...this.translations, [messageID]: answer.kind === 'text' ? { text: answer.text } : { problem: 'Couldn’t translate this one.' } };
    } catch (error) {
      this.translations = { ...this.translations, [messageID]: { problem: error instanceof Error ? error.message : 'Couldn’t translate this one.' } };
    }
    this.changed();
  }

  /** Rewrites the private answer the way the person asks, such as as a list, without asking the question again. */
  async refineAnswer(instruction: string) {
    const { question, answer, language } = this.panel;
    const change = instruction.trim().slice(0, 300);
    if (!question || !answer || !change) return;
    const number = ++this.askNumber;
    this.panel = { ...this.panel, isThinking: true, changing: change };
    this.changed();
    try {
      const history = [...(this.settings.readsChats ? this.recentLines : []), { isMe: true, text: question }, { isMe: false, isAI: true, text: answer }];
      const changed = await this.settings.assistant().ask(changeAsk(question, change), history, language ?? this.settings.language ?? 'en');
      this.settings.answered?.(changed);
      if (number !== this.askNumber) return;
      this.panel = { ...this.panel, isThinking: false, changing: undefined, answer: changed.kind === 'text' ? changed.text : answer };
    } catch (error) {
      if (number !== this.askNumber) return;
      this.panel = { ...this.panel, isThinking: false, changing: undefined, problem: error instanceof Error ? error.message : 'Something went wrong. Try again.' };
    }
    this.changed();
  }

  private async ask(text: string, askedInChat: boolean) {
    const question = text.trim();
    if (!question) return;
    const number = ++this.askNumber;
    const language = languageOf(question, this.settings.language ?? 'en');
    const show = (panel: Partial<PrivatePanel>) => { this.panel = { ...emptyPanel, question, language, ...panel }; this.changed(); };
    show({ isThinking: true });
    try {
      const answer = await this.settings.assistant().ask(question, this.settings.readsChats ? this.recentLines : [], language);
      this.settings.answered?.(answer);
      if (number !== this.askNumber) return;
      if (answer.kind === 'command') {
        this.clearPanel();
        this.settings.doChatCommand?.(answer.command, this.id, language);
      } else if (answer.kind === 'text') {
        // @AI in the chat: everyone in it sees the answer, as a card under the question.
        if (!askedInChat) return show({ answer: answer.text });
        this.clearPanel();
        void this.perform({ type: 'sharedAnswer', text: answer.text, question });
      }
      else if (answer.kind === 'listings') show({ answer: listingText(answer.reply, language) });
      // Bookings are changed from the AI tab or My bookings, never from a chat with a friend.
      else if (answer.kind === 'booking') show({ answer: answer.text ?? '' });
      else if (answer.kind === 'ride') {
        const trip = { ...answer.trip, dropoff: answer.trip.dropoff || (answer.trip.rider ? '' : this.bookedTheater) };
        if (!askedInChat) return show({ trip });
        this.clearPanel();
        this.openRide(trip);
      } else if (answer.kind === 'food') {
        if (!askedInChat) return show({ food: { restaurantID: answer.restaurantID } });
        this.clearPanel();
        this.openFood(answer.restaurantID);
      } else if (answer.kind === 'places') {
        const places = answer.places ?? [];
        if (answer.isOver) return show({ placesLink: searchLink(answer.ask) });
        if (!askedInChat || !places.length) return show({ places });
        this.clearPanel();
        this.sharePlace(places[0]);
      } else if (answer.kind === 'events') {
        const events = answer.events ?? [];
        if (!askedInChat || !events.length) return show({ events });
        this.clearPanel();
        this.shareEvent(events[0]);
      } else if (answer.kind === 'liveMovies') {
        // Real showtimes: privately, or with @AI as a card both friends see.
        if (!askedInChat) return show({ liveMovies: answer.found });
        this.clearPanel();
        void this.perform({ type: 'sharedAnswer', text: liveMoviesText(answer.found), question });
      } else if (!askedInChat) show({ movies: answer.result });
      else {
        // Asked out loud with @AI, so the result is for both friends.
        this.clearPanel();
        this.openCard(answer.result.movies[0], answer.result.day);
      }
    } catch (error) {
      if (number === this.askNumber) show({ problem: error instanceof Error ? error.message : 'Something went wrong. Try again.' });
    }
  }

  /** Sends a place's details card into the chat. */
  sharePlace(place: Place) { void this.perform({ type: 'sharePlace', place }); }

  /** Sends an event's card, with its link for tickets, into the chat. */
  shareEvent(event: LiveEvent) { void this.perform({ type: 'shareEvent', event }); }

  openRide(trip: Trip) {
    this.setTogether(true);
    this.chosenCardID = undefined;
    void this.perform({ type: 'openRide', cardID: makeID(), ...trip });
  }

  openFood(restaurantID?: string, to?: DeliverTo) {
    this.setTogether(true);
    this.chosenCardID = undefined;
    void this.perform({ type: 'openFood', cardID: makeID(), restaurantID, to });
  }

  /** Asks the friend to pay for an order. Returns whether the request was sent. */
  requestPayment(order: FoodOrder, to?: DeliverTo) {
    this.setTogether(true);
    this.chosenCardID = undefined;
    return this.perform({ type: 'requestPayment', cardID: makeID(), order, to });
  }

  /** Gives the friend a booked ride or placed order to follow. */
  shareBooking(card: RideCard | FoodCard) {
    this.setTogether(true);
    this.chosenCardID = undefined;
    const { id: cardID } = card;
    if (card.kind === 'food') return card.approval && card.placedAt !== undefined && this.perform({ type: 'shareFood', cardID, order: card.approval, placedAt: card.placedAt, to: card.to, note: card.driverNote });
    return card.approval && card.bookedAt !== undefined && card.code && this.perform({ type: 'shareRide', cardID, quote: card.approval, bookedAt: card.bookedAt, code: card.code });
  }

  /** Asks the friend to book and pay for a ride. Returns whether the request was sent. */
  requestRide(quote: RideQuote, cardID = makeID()) {
    this.setTogether(true);
    this.chosenCardID = undefined;
    return this.perform({ type: 'requestRide', cardID, quote });
  }

  /** Where to go when an ask for a ride doesn't say. */
  private get bookedTheater(): string {
    const booking = this.room.cards.flatMap((card) => (card.kind === 'movie' && card.booking ? [card.booking] : [])).pop();
    return (booking && findShow(booking.quote.movieID, booking.quote.showID)?.theater.name) ?? '';
  }

  /** Opens a plan to do something real together: friends pick the same place and time, then one books on its site. */
  openPlan(kind: PlanKind, title: string, day: string, options: LiveTheater[]) {
    this.clearPanel();
    void this.perform({ type: 'openPlan', plan: { id: makeID(), kind, title, day, theaters: options } });
  }

  openCard(movie: Movie, day: string) {
    this.setTogether(true);
    this.chosenCardID = undefined;
    void this.perform({ type: 'openCard', cardID: makeID(), movieID: movie.id, day });
  }

  /** Offers replies when the friend wrote last, and movie options when they're talking about one. */
  private async refreshSuggestions() {
    const last = this.room.messages[this.room.messages.length - 1];
    if (!this.settings.privateIdeas || !this.isOpen || this.panel.question
      || !last || last.sender === this.me || last.body.kind !== 'text') return;
    const number = ++this.askNumber;
    // The built-in sample movies only show on a phone without Huddle's server.
    const movieIdea = !this.settings.isLive && !this.card && isMovieAsk(last.body.text) ? searchMovies(last.body.text) : undefined;
    this.panel = movieIdea ? { ...emptyPanel, movies: movieIdea } : emptyPanel;
    const replies = await this.settings.assistant().replies(this.recentLines).catch(() => []);
    if (number !== this.askNumber || !replies.length) return;
    this.panel = { ...emptyPanel, movies: movieIdea, replies };
    this.changed();
  }

  private get recentLines(): ChatLine[] {
    return this.room.messages.slice(-12).flatMap(({ sender, body }) =>
      body.kind === 'text' || body.kind === 'sharedAnswer' ? [{ isMe: sender === this.me, text: body.text }] : []);
  }

  // Incoming

  private receive(update: TransportUpdate) {
    switch (update.type) {
      case 'connected':
        this.offline = undefined;
        if (!this.room.participants.some((person) => person.id === this.me)) void this.perform({ type: 'joined', name: this.myName });
        break;
      case 'disconnected':
        this.offline = update.reason;
        break;
      case 'reset':
        this.room = emptyRoom;
        this.readCount = 0;
        break;
      case 'events':
        this.room = update.events.reduce(applyEvent, this.room);
        if (this.isOpen) { this.readCount = this.room.messages.length; this.sendReadReceipt(); }
        if (update.events.some((item) => item.sender !== this.me)) void this.refreshSuggestions();
        if (this.isDemo) this.letAlexRespond();
        break;
    }
    this.changed();
  }

  /** Tells the friend, with blue ticks, that this person has seen their messages. Sent once per new message. */
  private sentReadUpTo = 0;
  private sendReadReceipt() {
    const upTo = newestFrom(this.room, this.friend?.id);
    if (!upTo || upTo <= Math.max(this.sentReadUpTo, this.room.readUpTo?.[this.me] ?? 0)) return;
    this.sentReadUpTo = upTo;
    void this.perform({ type: 'read', upTo });
  }

  private letAlexRespond() {
    clearTimeout(this.alexTimer);
    this.alexTimer = setTimeout(() => {
      const { friend } = this;
      // The sample friend reads what was sent before answering.
      const mine = newestFrom(this.room, this.me);
      if (friend && mine > (this.room.readUpTo?.[friend.id] ?? 0)) void this.transport.send(envelope(friend.id, { type: 'read', upTo: mine }));
      if (friend) for (const event of alexNext(this.room, this.me, friend.id)) void this.transport.send(envelope(friend.id, event));
    }, this.alexDelay);
  }
}

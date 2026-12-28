// What every business page shares: a chat where the customer's own Huddle AI answers first from the business's data, a person who can take over, and offers the customer must approve.
import { translate, type Language, type Values } from './language.ts';
import { makeID } from './room.ts';
import { dayOf } from './events.ts';
import { matcher, tokensOf } from './understand.ts';
import type { MyBooking } from './bookings.ts';

export const businessKinds = ['Airline', 'Bus company', 'Cinema', 'Hotel', 'Restaurant', 'Store', 'Clinic', 'Salon', 'Event venue', 'Other'] as const;
export type BusinessKind = (typeof businessKinds)[number];

/** What customers see about a business. Texts are in English and translated on screen. */
export type BusinessInfo = {
  id: string;
  name: string;
  kind: BusinessKind;
  about: string;
  aboutValues?: Values;
  /** Who answers when a customer asks for a person, and between which hours. */
  person: string;
  hours: [number, number];
  canHelp: string[];
  quickAsks: string[];
};

export type Message<Body> = { id: string; at: number; from: 'me' | 'ai' | 'person'; body: Body | CommonBody };
export type CommonBody = { kind: 'text'; text: string } | { kind: 'contact' } | { kind: 'manage' } | { kind: 'quote'; quoteID: string } | { kind: 'check'; checkID: string };
export type BaseQuote = { id: string; result?: 'approved' | 'declined' };
/** `booked` hears of each booking made in a chat, for the customer's My bookings. */
export type ChatOptions = { language: Language; changed: () => void; now?: () => Date; delay?: number; phone?: string; desk?: Desk; booked?: (booking: MyBooking) => void };

/** Something to show from the business's own system. Each chat knows its own kinds. */
export type DeskCard = { kind: string };
export type DeskAnswer = { text?: string; cards?: DeskCard[]; needsCheck?: boolean; booking?: unknown; testCode?: string };
/** Asks a business's AI on Huddle's server. Errors have a `code`. */
export type Desk = (action: 'answer' | 'code' | 'confirm' | 'book' | 'more' | 'look', body: Record<string, unknown>) => Promise<DeskAnswer>;
const codeOf = (error: unknown) => (error as { code?: string })?.code;

/** The customer proves who they are before AI shows their records. `run` is what they asked for. */
type Check = { id: string; code: string; expiresAt: number; run: () => void };
const minute = 60_000;
const maxTries = 5;

export const is = {
  person: matcher('person people human agent* representative operator* care someone persona* vyakti* manishi* manishito insaan వ్యక్తి* మనిషి* ఏజెంట్* व्यक्ति* इंसान* एजेंट*'),
  cancel: matcher('cancel* annull* రద్దు* క్యాన్సిల్* కాన్సిల్* रद्द* कैंसल* कैंसिल*'),
  call: matcher('call phone llamar llamada* chiamare chiamata telefono కాల్* ఫోన్* कॉल* फोन*'),
  booking: matcher('booking* bookings trip trips reservation* reserva reservas prenotazion* బుకింగ్* बुकिंग*'),
  mine: matcher('my mi mis mio mia mie miei naa na mera meri mere నా मेरा मेरी मेरे'),
  price: matcher('price* prices cost* fare* much precio* cuesta prezz* costa ధర* कीमत* किराया*'),
  today: matcher('today tonight hoy oggi stasera eeroju ivala ఈరోజు ఇవాళ आज aaj'),
  tomorrow: matcher('tomorrow manana domani repu repati రేపు* రేపటి* kal कल'),
};
type Matcher = ReturnType<typeof matcher>;
const yes = matcher('yes yeah yep yup ok okay sure ahead approve confirm place si certo avunu sare haan ha అవును సరే हाँ हां ठीक');
const no = matcher('no nope nah kaadu vaddu nahi nahin కాదు వద్దు नहीं');
const fillers = matcher('please it that the order do go now thanks thank you yes a and all va bene por favor per favore जी है पर');
const isOnly = (text: string, main: Matcher) => { const tokens = tokensOf(text); return tokens.length <= 6 && tokens.some(main) && tokens.every((token) => main(token) || fillers(token)); };
/** A plain yes, with nothing else asked for. */
export const isYes = (text: string) => isOnly(text, yes);
/** "That's final", "no changes", "confirm it": the customer is happy with a booking as it is. */
export const isFinal = (text: string) => isYes(text) || /\b(final|that'?s (it|all|fine)|no changes?|nothing (else|to change)|confirm|go ahead|book it|looks good|perfect)\b/i.test(text);
export const isNo = (text: string) => isOnly(text, no);

const places = ['first 1st nearest closest primero primera primo prima cerca* vicin* modati daggar* pehla pehli మొదటి* దగ్గర* पहला पहली पास', 'second 2nd segund* second* rendo* doosra doosri రెండో* రెండవ* दूसरा दूसरी', 'third 3rd tercer* terz* moodo* teesra teesri మూడో* మూడవ* तीसरा तीसरी'].map(matcher);
/** Which of the choices just shown is meant, such as "the second one". */
export function choiceIn(text: string): number | undefined {
  const tokens = tokensOf(text);
  const index = tokens.length <= 5 ? places.findIndex((test) => tokens.some(test)) : -1;
  return index < 0 ? undefined : index;
}

const weekdays = [
  'sunday domingo domenica aadivaram* adivaram* ravivar* itvaar* ఆదివార* रविवार* इतवार*', 'monday lunes lunedi somavaram* somvar* somvaar* సోమవార* सोमवार*',
  'tuesday martes martedi mangalavaram* mangalvar* మంగళవార* मंगलवार*', 'wednesday miercoles mercoledi budhavaram* budhvar* బుధవార* बुधवार*',
  'thursday jueves giovedi guruvaram* guruvar* గురువార* गुरुवार*', 'friday viernes venerdi sukravaram* shukravaram* shukravar* శుక్రవార* शुक्रवार*',
  'saturday sabado sabato sanivaram* shanivaram* shanivar* శనివార* शनिवार*',
].map(matcher);

export const addDays = (date: Date, days: number) => new Date(date.getFullYear(), date.getMonth(), date.getDate() + days);

/** The day a text names, such as "tomorrow" or "Friday". */
export function dateIn(text: string, now: Date): Date | undefined {
  const tokens = tokensOf(text);
  const weekday = weekdays.findIndex((test) => tokens.some(test));
  const daysAhead = weekday >= 0 ? (weekday - now.getDay() + 7) % 7 : tokens.some(is.tomorrow) ? 1 : tokens.some(is.today) ? 0 : undefined;
  return daysAhead === undefined ? undefined : addDays(now, daysAhead);
}

/** One customer's chat with a business. Nothing is booked, changed or bought without the customer's yes to that exact offer. */
export abstract class BusinessChat<Body, Quote extends BaseQuote> {
  readonly info: BusinessInfo;
  messages: Message<Body>[] = [];
  quotes: Quote[] = [];
  isWithPerson = false;
  /** The business's system is being asked. */
  isLooking = false;
  protected readonly now: () => Date;
  /** The customer's phone number, which finds their records. */
  readonly phone: string;
  check?: Check;
  passedChecks: string[] = [];
  private confirmedUntil = 0;
  private lockedUntil = 0;
  private failedTries = 0;
  private hasMetPerson = false;
  private timer?: ReturnType<typeof setTimeout>;
  private readonly changed: () => void;
  private readonly delay: number;
  /** With one, answers and records come from the business's own system. Without, this phone's sample rules answer. */
  private readonly desk?: Desk;
  private asked = 0;
  /** Tells My bookings about a booking made here. */
  protected readonly booked: (booking: MyBooking) => void;

  constructor(info: BusinessInfo, { changed, now = () => new Date(), delay = 1400, phone = '', desk, booked = () => {} }: ChatOptions) {
    this.booked = booked;
    this.desk = desk;
    this.phone = phone;
    this.info = info;
    this.changed = changed;
    this.now = now;
    this.delay = delay;
  }

  protected abstract answer(text: string, language: Language): void;
  /** Booking or order numbers on this customer's records. */
  /** What can be picked from a card, in order. */
  protected choices(_body: Body | CommonBody): (() => void)[] { return []; }
  /** Something the AI just offered to do. A plain yes does it. */
  protected offered?: () => void;
  protected abstract recordCodes(): string[];
  protected abstract isStillOffered(quote: Quote): boolean;
  /** Does what the customer approved. */
  protected abstract complete(quote: Quote, language: Language): void;

  get hasStarted() { return this.messages.some((message) => message.from === 'me'); }
  stop() { this.asked++; clearTimeout(this.timer); }

  protected add(from: Message<Body>['from'], body: Body | CommonBody) {
    this.messages = [...this.messages, { id: makeID(), at: this.now().getTime(), from, body }];
    this.changed();
  }
  protected say(text: string, language: Language, values?: Values, from: 'ai' | 'person' = 'ai') { this.add(from, { kind: 'text', text: translate(language, text, values) }); }
  protected offerContact(text: string, language: Language, values?: Values) {
    this.say(text, language, values);
    this.add('ai', { kind: 'contact' });
  }
  /** Changing or cancelling a booking happens in My bookings, where any fee shows before anything changes. */
  protected offerManage(language: Language) {
    this.say('You can change seats or food, or cancel, in My bookings. It shows any fee before anything changes.', language);
    this.add('ai', { kind: 'manage' });
  }
  protected newCode(start: string) { return start + makeID().replace(/[^a-z0-9]/gi, '').slice(-4).toUpperCase(); }

  /** Answers from the business's listed data, worked out on the customer's phone, so no AI is asked. */
  answerWithData(question: string, answer: string) {
    this.offered = undefined;
    this.add('me', { kind: 'text', text: question });
    this.add('ai', { kind: 'text', text: answer });
  }

  /** Runs `run`, which shows something private, once the customer has confirmed who they are. That lasts 30 minutes. */
  protected askPrivate(language: Language, run: () => void) {
    const now = this.now().getTime();
    if (now < this.confirmedUntil) return run();
    if (now < this.lockedUntil) return this.offerContact('Too many tries didn’t match. A person can help you.', language);
    this.askCheck(this.checkCode(), language, run);
  }

  /** `code` is empty when it was sent to the customer's phone. */
  private askCheck(code: string, language: Language, run: () => void) {
    this.check = { id: makeID(), code, expiresAt: this.now().getTime() + 10 * minute, run };
    this.say('That’s private, so first confirm it’s you.', language);
    this.add('ai', { kind: 'check', checkID: this.check.id });
  }

  /** A sample code. A real one must be made and checked on a server, and sent to the customer's phone. */
  private checkCode() { return String(Math.floor(100_000 + Math.random() * 900_000)); }

  /** Sends something to the desk. If it needs to know who the customer is, it runs again once they've confirmed. */
  protected async request(action: 'answer' | 'book' | 'more' | 'look', body: Record<string, unknown>, language: Language, then: (answer: DeskAnswer) => void): Promise<void> {
    const number = ++this.asked;
    const isLatest = () => number === this.asked;
    // A booking that went through is always shown, even if they've asked something else since.
    const isWanted = () => isLatest() || action === 'book';
    this.wait(true);
    try {
      const answer = await this.desk!(action, { ...body, phone: this.phone, language, today: dayOf(this.now()) });
      if (answer.needsCheck) {
        const { testCode = '' } = await this.desk!('code', { phone: this.phone });
        if (!isLatest()) return;
        this.wait(false);
        return this.askCheck(testCode, language, () => void this.request(action, body, language, then));
      }
      if (!isWanted()) return;
      if (isLatest()) this.wait(false);
      then(answer);
    } catch (error) {
      if (!isWanted()) return;
      if (isLatest()) this.wait(false);
      const code = codeOf(error);
      this.offerContact(code === 'locked' ? 'Too many tries didn’t match. A person can help you.'
        : code === 'limit' ? 'You’ve used your Huddle AI answers for now. A person at {business} can still help, and chats and calls are free.'
        : code === 'changed' ? 'The price or what’s left just changed, so nothing was booked. Ask again to see the latest.'
          : action === 'book' ? 'I couldn’t confirm that with {business}. Ask to see your bookings or orders before you try again.' : 'I can’t reach {business}’s system right now. Try again soon, or ask a person.', language, { business: this.info.name });
    }
  }

  protected askDesk(text: string, language: Language, body: Record<string, unknown> = {}) {
    // The question itself is sent apart from what came before it.
    const history = this.messages.slice(0, -1).flatMap(({ from, body: said }) => (from !== 'person' && (said as CommonBody).kind === 'text' ? [{ isMe: from === 'me', text: (said as { text: string }).text }] : [])).slice(-8);
    void this.request('answer', { ...body, question: text, history }, language, (answer) => this.showAnswer(answer, language));
  }

  protected showAnswer({ text, cards = [] }: DeskAnswer, language: Language) {
    if (text) this.add('ai', { kind: 'text', text });
    else this.say(cards.some((card) => card.kind !== 'person') ? 'Here’s what I found.' : 'I couldn’t find a sure answer. A person can help you.', language);
    for (const card of cards) {
      if (card.kind === 'person') this.add('ai', { kind: 'contact' });
      else this.showCard(card);
    }
  }
  protected abstract showCard(card: DeskCard): void;

  private async confirmWithDesk(check: Check, answer: string, language: Language): Promise<string | undefined> {
    try {
      await this.desk!('confirm', { phone: this.phone, answer });
      if (this.check === check) this.passCheck(check);
    } catch (error) {
      const code = codeOf(error);
      if (code === 'mismatch') return 'That didn’t match. Try again.';
      if (code === 'expired') return 'That code has expired. Get a new one.';
      if (code !== 'locked') return 'Something went wrong. Try again.';
      if (this.check === check) this.lockCheck(language);
    }
    return undefined;
  }

  sendNewCode() {
    const { check } = this;
    if (this.desk) void this.desk('code', { phone: this.phone }).then(({ testCode = '' }) => { if (check && this.check === check) this.setCheck({ ...check, code: testCode }); }, () => {});
    else if (this.check) this.setCheck({ ...this.check, code: this.checkCode(), expiresAt: this.now().getTime() + 10 * minute });
  }
  private setCheck(check: Check) { this.check = check; this.changed(); }
  private wait(isLooking: boolean) { this.isLooking = isLooking; this.changed(); }

  /** Checks a code or booking number. Returns what's wrong, if anything. */
  confirm(answer: string, language: Language): string | undefined | Promise<string | undefined> {
    const { check } = this;
    if (!check) return undefined;
    if (this.desk) return this.confirmWithDesk(check, answer, language);
    const given = answer.replace(/\s/g, '').toUpperCase();
    const now = this.now().getTime();
    if (given === check.code && now >= check.expiresAt) return 'That code has expired. Get a new one.';
    if (given !== check.code && !this.recordCodes().includes(given)) {
      this.failedTries += 1;
      if (this.failedTries < maxTries) return 'That didn’t match. Try again.';
      this.failedTries = 0;
      this.lockedUntil = now + 15 * minute;
      this.lockCheck(language);
      return undefined;
    }
    this.failedTries = 0;
    this.confirmedUntil = now + 30 * minute;
    this.passCheck(check);
    return undefined;
  }

  private lockCheck(language: Language) {
    this.check = undefined;
    this.offerContact('Too many tries didn’t match. A person can help you.', language);
  }

  private passCheck(check: Check) {
    this.passedChecks = [...this.passedChecks, check.id];
    this.check = undefined;
    this.changed();
    check.run();
  }

  ask(text: string, language: Language) {
    // Someone may type the code as a message. It's hidden, like a password.
    if (this.check && !this.isWithPerson && /^(?=\D*\d)[a-z0-9]{6}$/i.test(text.replace(/[\s.]/g, ''))) {
      this.add('me', { kind: 'text', text: '••••••' });
      const tell = (problem?: string) => { if (problem) this.say(problem, language); };
      const result = this.confirm(text.replace(/\./g, ''), language);
      if (result instanceof Promise) void result.then(tell);
      else tell(result);
      return;
    }
    const doNow = this.isWithPerson ? undefined : this.replyTo(text, language);
    this.offered = undefined;
    this.add('me', { kind: 'text', text });
    if (doNow) doNow();
    else if (this.isWithPerson && this.booking && isFinal(text)) this.finishBooking(language);
    else if (this.isWithPerson) this.letPersonReply(language);
    else this.answer(text, language);
  }

  /** A booking form the customer sent, waiting for them to say it's final. The business confirms it from its side. */
  booking?: { summary: string; confirm: () => void };
  /**
   * The customer sent a booking form: customer care gets it in this chat with every detail, and asks if anything should
   * change. Nothing is booked until the customer says it's final and the business confirms it from its own system.
   */
  handOffBooking(summary: string, confirm: () => void, language: Language) {
    clearTimeout(this.timer);
    this.isLooking = false;
    this.check = undefined;
    this.booking = { summary, confirm };
    this.add('me', { kind: 'text', text: summary });
    if (!this.isWithPerson) { this.isWithPerson = true; this.asked++; }
    this.timer = setTimeout(() => {
      this.hasMetPerson = true;
      this.say('Hi, I’m {name} from customer care. I have your booking request with all its details. Is there anything you’d like to change, or is this final?', language, { name: this.info.person }, 'person');
    }, this.delay);
  }
  private finishBooking(language: Language) {
    const booking = this.booking!;
    this.booking = undefined;
    clearTimeout(this.timer);
    this.timer = setTimeout(() => {
      booking.confirm();
      this.say('Thank you. I’ve confirmed it on our side. You’ll find it in My bookings, and you can message me here if anything changes. (Sample reply)', language, {}, 'person');
    }, this.delay);
  }

  /** What a short reply to the last answer does: a yes or no to the offer shown last, or a pick from the choices shown. */
  private replyTo(text: string, language: Language): (() => void) | undefined {
    const { offered } = this;
    if (offered && isYes(text)) return offered;
    const lastMine = this.messages.map(({ from }) => from).lastIndexOf('me');
    const shown = this.messages.slice(lastMine + 1).filter(({ from }) => from === 'ai').map(({ body }) => body as Body | CommonBody);
    const newest = shown[shown.length - 1] as CommonBody | undefined;
    // A yes counts only for the exact offer at the end of the chat.
    const quote = newest?.kind === 'quote' ? this.quotes.find(({ id }) => id === newest.quoteID) : undefined;
    if (quote && this.canApprove(quote)) {
      if (isYes(text)) return () => this.approve(quote.id, language);
      if (isNo(text)) return () => this.decline(quote.id, language);
    }
    const choice = choiceIn(text);
    return choice === undefined ? undefined : [...shown].reverse().map((body) => this.choices(body)).find((all) => all.length)?.[choice];
  }

  /** Shows an offer. This only asks; `approve` does it. */
  protected offer(quote: Quote) {
    this.quotes = [...this.quotes, quote];
    this.add('ai', { kind: 'quote', quoteID: quote.id });
  }

  /** Only the newest offer can be approved. */
  canApprove(quote: Quote): boolean { return this.canChange(quote); }
  /** The newest offer, still waiting for a yes, can be changed, such as its seat or food. */
  canChange(quote: Quote): boolean { return !quote.result && quote === this.quotes[this.quotes.length - 1] && this.isStillOffered(quote); }

  approve(id: string, language: Language) {
    const quote = this.quotes.find((item) => item.id === id);
    if (!quote || !this.canApprove(quote)) return;
    this.finish(quote, 'approved');
    this.complete(quote, language);
  }

  decline(id: string, language: Language) {
    const quote = this.quotes.find((item) => item.id === id);
    if (!quote || quote.result) return;
    this.finish(quote, 'declined');
    this.say('Okay, nothing was booked or changed.', language);
  }

  /** Changes the newest offer while it's still waiting for a yes. */
  protected updateQuote(id: string, changes: Partial<Quote>) {
    this.quotes = this.quotes.map((item) => (item.id === id && this.canChange(item) ? { ...item, ...changes } : item));
    this.changed();
  }

  private finish(quote: Quote, result: BaseQuote['result']) { this.quotes = this.quotes.map((item) => (item === quote ? { ...item, result } : item)); }

  talkToPerson(language: Language) {
    if (this.isWithPerson) return;
    this.isWithPerson = true;
    this.asked++;
    this.isLooking = false;
    this.check = undefined;
    this.say('You’re now chatting with customer care. AI won’t answer until you go back to it.', language);
    this.letPersonReply(language);
  }

  backToAI(language: Language) {
    clearTimeout(this.timer);
    this.isWithPerson = false;
    this.say('I’m back. What can I do for you?', language);
  }

  /** Stands in for a real person at the business. */
  private letPersonReply(language: Language) {
    clearTimeout(this.timer);
    this.timer = setTimeout(() => {
      const isFirst = !this.hasMetPerson;
      this.hasMetPerson = true;
      this.say(isFirst ? 'Hi, I’m {name} from customer care. I can see this chat, so you don’t need to repeat anything. How can I help?'
        : 'Thanks, I’m checking that now. (Sample reply)', language, { name: this.info.person }, 'person');
    }, this.delay);
  }
}

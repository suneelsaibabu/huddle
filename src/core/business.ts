// What every business page shares: a chat that its AI answers first, a person who can take over, and offers the customer must approve.
import { translate, type Language, type Values } from './language.ts';
import { makeID } from './room.ts';
import { matcher, tokensOf } from './understand.ts';

export const businessKinds = ['Airline', 'Hotel', 'Restaurant', 'Store', 'Clinic', 'Salon', 'Other'] as const;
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
export type CommonBody = { kind: 'text'; text: string } | { kind: 'contact' } | { kind: 'quote'; quoteID: string } | { kind: 'check'; checkID: string };
export type BaseQuote = { id: string; result?: 'approved' | 'declined' };
export type ChatOptions = { language: Language; changed: () => void; now?: () => Date; delay?: number; phone?: string };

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

  constructor(info: BusinessInfo, { changed, now = () => new Date(), delay = 1400, phone = '' }: ChatOptions) {
    this.phone = phone;
    this.info = info;
    this.changed = changed;
    this.now = now;
    this.delay = delay;
  }

  protected abstract answer(text: string, language: Language): void;
  /** Booking or order numbers on this customer's records. */
  protected abstract recordCodes(): string[];
  protected abstract isStillOffered(quote: Quote): boolean;
  /** Does what the customer approved. */
  protected abstract complete(quote: Quote, language: Language): void;

  get hasStarted() { return this.messages.some((message) => message.from === 'me'); }
  stop() { clearTimeout(this.timer); }

  protected add(from: Message<Body>['from'], body: Body | CommonBody) {
    this.messages = [...this.messages, { id: makeID(), at: this.now().getTime(), from, body }];
    this.changed();
  }
  protected say(text: string, language: Language, values?: Values, from: 'ai' | 'person' = 'ai') { this.add(from, { kind: 'text', text: translate(language, text, values) }); }
  protected offerContact(text: string, language: Language) {
    this.say(text, language);
    this.add('ai', { kind: 'contact' });
  }
  protected newCode(start: string) { return start + makeID().replace(/[^a-z0-9]/gi, '').slice(-4).toUpperCase(); }

  /** Runs `run`, which shows something private, once the customer has confirmed who they are. That lasts 30 minutes. */
  protected askPrivate(language: Language, run: () => void) {
    const now = this.now().getTime();
    if (now < this.confirmedUntil) return run();
    if (now < this.lockedUntil) return this.offerContact('Too many tries didn’t match. A person can help you.', language);
    this.check = { id: makeID(), code: this.checkCode(), expiresAt: now + 10 * minute, run };
    this.say('That’s private, so first confirm it’s you.', language);
    this.add('ai', { kind: 'check', checkID: this.check.id });
  }

  /** A sample code. A real one must be made and checked on a server, and sent to the customer's phone. */
  private checkCode() { return String(Math.floor(100_000 + Math.random() * 900_000)); }

  sendNewCode() {
    if (!this.check) return;
    this.check = { ...this.check, code: this.checkCode(), expiresAt: this.now().getTime() + 10 * minute };
    this.changed();
  }

  /** Checks a code or booking number. Returns what's wrong, if anything. */
  confirm(answer: string, language: Language): string | undefined {
    const { check } = this;
    if (!check) return undefined;
    const given = answer.replace(/\s/g, '').toUpperCase();
    const now = this.now().getTime();
    if (given === check.code && now >= check.expiresAt) return 'That code has expired. Get a new one.';
    if (given !== check.code && !this.recordCodes().includes(given)) {
      this.failedTries += 1;
      if (this.failedTries < maxTries) return 'That didn’t match. Try again.';
      this.failedTries = 0;
      this.lockedUntil = now + 15 * minute;
      this.check = undefined;
      this.offerContact('Too many tries didn’t match. A person can help you.', language);
      return undefined;
    }
    this.failedTries = 0;
    this.confirmedUntil = now + 30 * minute;
    this.passedChecks = [...this.passedChecks, check.id];
    this.check = undefined;
    check.run();
    return undefined;
  }

  ask(text: string, language: Language) {
    // Someone may type the code as a message. It's hidden, like a password.
    if (this.check && !this.isWithPerson && /^\s*(?=\S*\d)[a-z0-9]{6}\s*$/i.test(text)) {
      this.add('me', { kind: 'text', text: '••••••' });
      const problem = this.confirm(text, language);
      if (problem) this.say(problem, language);
      return;
    }
    this.add('me', { kind: 'text', text });
    if (this.isWithPerson) this.letPersonReply(language);
    else this.answer(text, language);
  }

  /** Shows an offer. This only asks; `approve` does it. */
  protected offer(quote: Quote) {
    this.quotes = [...this.quotes, quote];
    this.add('ai', { kind: 'quote', quoteID: quote.id });
  }

  /** Only the newest offer can be approved. */
  canApprove(quote: Quote): boolean { return !quote.result && quote === this.quotes[this.quotes.length - 1] && this.isStillOffered(quote); }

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

  private finish(quote: Quote, result: BaseQuote['result']) { this.quotes = this.quotes.map((item) => (item === quote ? { ...item, result } : item)); }

  talkToPerson(language: Language) {
    if (this.isWithPerson) return;
    this.isWithPerson = true;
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

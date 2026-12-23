// A spoken conversation: listen, think, speak, and listen again, until the person ends it.
// It never listens while it speaks, so it can't hear itself.
import { tokensOf, matcher } from './understand.ts';

export type Ears = (events: { heard: (text: string) => void; done: (problem?: string) => void }) => { stop: () => void; cancel: () => void };
export type Mouth = { /** Ends when it has been said, or was stopped. */ speak(text: string): Promise<void>; stop(): void };
/** Whoever is on screen: a business, a friend's chat with private AI, or Huddle AI. */
export type TalkPartner = { /** Ends once there's an answer. */ send(text: string): Promise<void>; /** What's new since the last time, in words to say. */ news(): string };

const byes = matcher('bye goodbye stop adios ciao chao వీడ్కోలు बाय');
const isBye = (text: string) => { const tokens = tokensOf(text); return tokens.length <= 3 && tokens.some(byes); };
/** Silences in a row before it stops listening, to spare the battery and what's said nearby. */
const maxSilences = 2;

export class Talk {
  state: 'listening' | 'thinking' | 'speaking' | 'paused' = 'paused';
  /** What the person is saying, or what was just answered. */
  heard = '';
  said = '';
  problem?: string;
  private isOver = false;
  private round = 0;
  private silences = 0;
  private ear?: ReturnType<Ears>;
  private readonly ears: Ears;
  private readonly mouth: Mouth;
  private readonly partner: TalkPartner;
  private readonly changed: () => void;
  private readonly ended: () => void;

  constructor(options: { ears: Ears; mouth: Mouth; partner: TalkPartner; changed: () => void; ended: () => void }) {
    this.ears = options.ears;
    this.mouth = options.mouth;
    this.partner = options.partner;
    this.changed = options.changed;
    this.ended = options.ended;
  }

  /** Says `greeting`, then listens. */
  start(greeting: string) { void this.speak(greeting); }

  end() {
    if (this.isOver) return;
    this.isOver = true;
    this.hush();
    this.ended();
  }

  /** Interrupts what's being said, finishes a sentence at once, or listens again after a pause. */
  tap() {
    if (this.state === 'speaking') { this.mouth.stop(); this.listen(); }
    else if (this.state === 'listening') this.ear?.stop();
    else if (this.state === 'paused') { this.silences = 0; this.listen(); }
  }

  /** Something may have changed on screen, such as a tap on a menu. Says it if the person isn't talking. */
  notice() {
    if (this.isOver || this.heard || (this.state !== 'listening' && this.state !== 'paused')) return;
    const news = this.partner.news();
    if (news) void this.speak(news);
  }

  private hush() {
    this.round++;
    this.ear?.cancel();
    this.ear = undefined;
    this.mouth.stop();
  }

  private listen() {
    if (this.isOver) return;
    const round = ++this.round;
    this.state = 'listening';
    this.heard = '';
    this.problem = undefined;
    this.ear = this.ears({
      heard: (text) => { if (round === this.round) { this.heard = text; this.changed(); } },
      done: (problem) => {
        if (round !== this.round) return;
        this.ear = undefined;
        if (this.heard.trim()) { this.silences = 0; return void this.answer(this.heard.trim()); }
        this.silences++;
        if (this.silences < maxSilences) return this.listen();
        this.state = 'paused';
        this.problem = problem;
        this.changed();
      },
    });
    this.changed();
  }

  private async answer(text: string) {
    if (isBye(text)) return this.end();
    const round = ++this.round;
    this.state = 'thinking';
    this.changed();
    await this.partner.send(text);
    if (round !== this.round || this.isOver) return;
    this.heard = '';
    await this.speak(this.partner.news());
  }

  private async speak(text: string) {
    this.hush();
    const round = this.round;
    if (text) {
      this.state = 'speaking';
      this.said = text;
      this.heard = '';
      this.changed();
      await this.mouth.speak(text);
    }
    if (round === this.round) this.listen();
  }
}

// A spoken conversation, like a phone call with AI: listen, think, speak, and listen again, until the person ends it.
// A short pause ends what the person says. Where the phone can hear over its own voice, talking interrupts the AI; otherwise a tap does.
import { tokensOf, matcher } from './understand.ts';

/** `quiet` means nothing was said. Any other problem, such as a missing microphone, is shown. */
export type HeardEnd = 'quiet';
export type EarEvents = { heard: (text: string) => void; done: (problem?: string, end?: HeardEnd) => void };
/** `overSpeech` asks for an ear that keeps listening while the phone speaks, with echo cancelling where the phone has it. */
export type Ears = (events: EarEvents, mode?: { overSpeech?: boolean }) => { stop: () => void; cancel: () => void };
export type Mouth = { /** Ends when it has been said, or was stopped. */ speak(text: string): Promise<void>; stop(): void };
/** Whoever is on screen: a business, a friend's chat with private AI, or Huddle AI. */
export type TalkPartner = { /** Ends once there's an answer. */ send(text: string): Promise<void>; /** What's new since the last time, in words to say. */ news(): string };

const byes = matcher('bye goodbye adios ciao chao వీడ్కోలు बाय');
const hushes = matcher('stop wait hold on pause shh quiet enough para espera basta aspetta ఆగు ఆపు रुको बस');
const isBye = (text: string) => { const tokens = tokensOf(text); return tokens.length <= 3 && tokens.some(byes); };
/** "Stop" or "wait" said over the AI only quiets it. */
const isHush = (text: string) => { const tokens = tokensOf(text); return !!tokens.length && tokens.length <= 2 && tokens.every(hushes); };

/** True when what the microphone heard is mostly the phone's own voice coming back. */
export function isEcho(heard: string, said: string): boolean {
  if (isHush(heard)) return false;
  const spoken = new Set(tokensOf(said).map(({ plain }) => plain));
  return tokensOf(heard).filter(({ plain }) => !spoken.has(plain)).length < 2;
}

export type TalkTiming = {
  /** How long a pause ends what the person is saying. */
  endPauseMs: number;
  /** How long it keeps listening with nobody talking before it pauses, to spare the battery and what's said nearby. */
  quietMs: number;
  now: () => number;
};
const usualTiming: TalkTiming = { endPauseMs: 1100, quietMs: 60_000, now: () => Date.now() };
/** Problems in a row, like a missing microphone, before it stops trying. */
const maxProblems = 2;

export class Talk {
  state: 'listening' | 'thinking' | 'speaking' | 'paused' = 'paused';
  /** What the person is saying, or what was just answered. */
  heard = '';
  said = '';
  problem?: string;
  /** Talking over the AI interrupts it. Otherwise a tap does. */
  readonly canInterruptByVoice: boolean;
  private isOver = false;
  private round = 0;
  private problems = 0;
  private lastHeardAt = 0;
  private endTimer?: ReturnType<typeof setTimeout>;
  private quietTimer?: ReturnType<typeof setTimeout>;
  private ear?: ReturnType<Ears>;
  private readonly ears: Ears;
  private readonly mouth: Mouth;
  private readonly partner: TalkPartner;
  private readonly changed: () => void;
  private readonly ended: () => void;
  private readonly timing: TalkTiming;

  constructor(options: { ears: Ears; mouth: Mouth; partner: TalkPartner; changed: () => void; ended: () => void; hearsOverSpeech?: boolean; timing?: Partial<TalkTiming> }) {
    this.ears = options.ears;
    this.mouth = options.mouth;
    this.partner = options.partner;
    this.changed = options.changed;
    this.ended = options.ended;
    this.canInterruptByVoice = !!options.hearsOverSpeech;
    this.timing = { ...usualTiming, ...options.timing };
  }

  /** Says `greeting`, then listens. */
  start(greeting: string) { this.lastHeardAt = this.timing.now(); void this.speak(greeting); }

  end() {
    if (this.isOver) return;
    this.isOver = true;
    this.hush();
    this.ended();
  }

  /** Interrupts what's being said, sends what was said at once, or listens again after a pause. */
  tap() {
    if (this.state === 'speaking') { this.hush(); this.listen(); }
    else if (this.state === 'listening') { if (this.heard.trim()) this.ear?.stop(); }
    else if (this.state === 'paused') { this.problems = 0; this.lastHeardAt = this.timing.now(); this.listen(); }
  }

  /** Typed words, for phones that can't listen. The answer is still spoken. */
  type(text: string) {
    if (this.isOver || !text.trim()) return;
    this.hush();
    void this.answer(text.trim());
  }

  /** Something may have changed on screen, such as a tap on a menu. Says it if the person isn't talking. */
  notice() {
    if (this.isOver || this.heard || (this.state !== 'listening' && this.state !== 'paused')) return;
    const news = this.partner.news();
    if (news) void this.speak(news);
  }

  private hush() {
    this.round++;
    clearTimeout(this.endTimer);
    clearTimeout(this.quietTimer);
    this.ear?.cancel();
    this.ear = undefined;
    this.mouth.stop();
  }

  /** Opens the microphone for this round. While the AI speaks, it only listens for the person talking over it. */
  private hear(round: number, overSpeech: boolean) {
    const startedAt = this.timing.now();
    this.ear = this.ears({
      heard: (text) => {
        if (round !== this.round || !text.trim()) return;
        if (this.state === 'speaking') {
          if (isEcho(text, this.said)) return;
          if (isHush(text)) { this.hush(); this.listen(); return; }
          // The person is talking over it: stop speaking and keep this ear, which already has their first words.
          this.state = 'listening';
          this.mouth.stop();
        }
        if (this.state !== 'listening') return;
        this.heard = text;
        this.lastHeardAt = this.timing.now();
        clearTimeout(this.endTimer);
        this.endTimer = setTimeout(() => { if (round === this.round && this.state === 'listening') this.ear?.stop(); }, this.timing.endPauseMs);
        this.changed();
      },
      done: (problem, end) => {
        if (round !== this.round) return;
        this.ear = undefined;
        clearTimeout(this.endTimer);
        // The ear that listened over the AI's voice ended early. The AI keeps talking, and listening starts again after it.
        if (this.state !== 'listening') return;
        if (this.heard.trim()) { this.problems = 0; return void this.answer(this.heard.trim()); }
        // A microphone that gives up at once, again and again, counts as a problem, so it never spins.
        const isProblem = (!!problem && end !== 'quiet') || this.timing.now() - startedAt < 300;
        this.problems = isProblem ? this.problems + 1 : 0;
        if (this.problems < maxProblems && this.timing.now() - this.lastHeardAt < this.timing.quietMs) return this.listen();
        this.state = 'paused';
        this.problem = isProblem ? problem : undefined;
        this.changed();
      },
    }, { overSpeech });
  }

  private listen() {
    if (this.isOver) return;
    const round = ++this.round;
    this.state = 'listening';
    this.heard = '';
    this.problem = undefined;
    this.hear(round, false);
    // An ear that listens through pauses never ends by itself when nobody talks.
    clearTimeout(this.quietTimer);
    const left = this.timing.quietMs - (this.timing.now() - this.lastHeardAt);
    this.quietTimer = setTimeout(() => {
      if (round !== this.round || this.state !== 'listening' || this.heard.trim()) return;
      this.hush();
      this.state = 'paused';
      this.changed();
    }, Math.max(left, 1000));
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
      if (this.canInterruptByVoice) this.hear(round, true);
      this.changed();
      await this.mouth.speak(text);
    }
    // Talking over it already turned this into listening, with its own ear.
    if (round !== this.round || this.state === 'listening' || this.isOver) return;
    this.ear?.cancel();
    this.ear = undefined;
    this.lastHeardAt = this.timing.now();
    this.listen();
  }
}

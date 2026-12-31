// Tells from the microphone's loudness when someone starts and stops talking, for phones that record but can't recognize speech.
// Levels are in decibels: 0 is the loudest, and a quiet room is around -50 to -60.

export type GateTiming = { /** A pause this long ends what was said. */ endPauseMs: number; /** Nobody talked for this long. */ giveUpMs: number; /** The longest that's kept. */ longestMs: number };
const usual: GateTiming = { endPauseMs: 1000, giveUpMs: 8000, longestMs: 45_000 };
/** How far above the room's own sound a voice is. */
const voiceAboveRoom = 14;
const quietestVoice = -50;
/** A cough or a door is shorter than this. */
const shortestWordMs = 150;
/** Without levels, a phone can only record a fixed stretch. */
const blindMs = 6000;

export type GateState = 'waiting' | 'talking' | 'done' | 'nothing';

export class SpeechGate {
  state: GateState = 'waiting';
  private readonly timing: GateTiming;
  private startedAt?: number;
  private room?: number;
  private loudSince?: number;
  private lastLoudAt = 0;
  private sawLevels = false;

  constructor(timing: Partial<GateTiming> = {}) { this.timing = { ...usual, ...timing }; }

  /** Feeds one reading. `level` is missing where the phone gives none. */
  feed(level: number | undefined, at: number): GateState {
    if (this.state === 'done' || this.state === 'nothing') return this.state;
    this.startedAt ??= at;
    const elapsed = at - this.startedAt;
    if (level === undefined || !Number.isFinite(level)) {
      if (!this.sawLevels && elapsed >= blindMs) this.state = 'done';
      return this.state;
    }
    this.sawLevels = true;
    // The room starts no louder than a quiet room, so someone already talking when recording starts is still heard.
    this.room ??= Math.min(level, quietestVoice + 5);
    const isLoud = level > Math.max(this.room + voiceAboveRoom, quietestVoice);
    // The room's own sound: the quietest it's been, drifting up slowly between words so a fan or traffic isn't taken for a voice.
    if (!isLoud) this.room = Math.min(level, this.room + 0.05 * (level - this.room));
    if (isLoud) { this.loudSince ??= at; this.lastLoudAt = at; } else this.loudSince = undefined;
    if (this.state === 'waiting' && this.loudSince !== undefined && at - this.loudSince >= shortestWordMs) this.state = 'talking';
    if (this.state === 'talking' && (at - this.lastLoudAt >= this.timing.endPauseMs || elapsed >= this.timing.longestMs)) this.state = 'done';
    if (this.state === 'waiting' && elapsed >= this.timing.giveUpMs) this.state = 'nothing';
    return this.state;
  }
}

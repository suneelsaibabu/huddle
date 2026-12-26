// Movie talk: one open chat room per movie language, where people talk about films under their own names.
// The rooms live on Huddle's server (server/talk.mjs); this is what the phone does with them.

export type TalkMessage = {
  /** Its place in the room, counting up. */ n: number;
  id: string; userId: string; name: string; text: string; sentAt: number;
  /** Reported by several people: kept in place with no words. */ isHidden?: boolean;
};
export type TalkBatch = { epoch: string; next: number; online: number; messages: TalkMessage[];
  /** This phone's writer id in the room, made by the server from its pass. */ you: string;
  /** How long the server keeps messages. */ keepHours: number };

/** The movie languages that each have a room, as in Reviews. */
export const talkLanguages = ['Telugu', 'Hindi', 'English', 'Tamil', 'Malayalam', 'Kannada', 'Korean', 'Spanish', 'Japanese'] as const;
/** A language's room on the server, such as movies-telugu. */
export const talkRoomOf = (language: string) => `movies-${language.toLowerCase().replace(/[^a-z]/g, '')}`;
export const mostTalkText = 500;

/** Adds newly heard messages to those shown, once each and in order, keeping the newest `keep`. */
export function withTalk(shown: TalkMessage[], heard: TalkMessage[], keep = 300): TalkMessage[] {
  if (!heard.length) return shown;
  const byId = new Map(shown.map((message) => [message.id, message]));
  for (const message of heard) byId.set(message.id, message);
  return [...byId.values()].sort((a, b) => a.n - b.n).slice(-keep);
}

/** What the person sees: without people they've hidden, and without messages they reported. */
export const visibleTalk = (messages: TalkMessage[], hiddenPeople: readonly string[], reported: readonly string[]) =>
  messages.filter((message) => !hiddenPeople.includes(message.userId) && !reported.includes(message.id));

/** Messages from the same person within 3 minutes sit together under one name. */
export const startsGroup = (messages: TalkMessage[], index: number) => {
  const before = messages[index - 1];
  const message = messages[index]!;
  return !before || before.userId !== message.userId || message.sentAt - before.sentAt > 3 * 60_000;
};

/** Each person's name keeps one color, so a busy room is easy to follow. */
const nameColors = ['#FF9F0A', '#64D2FF', '#30D158', '#FF6482', '#BF5AF2', '#FFD60A', '#5E5CE6', '#FF453A', '#66D4CF', '#AC8E68'];
export function colorOfName(userId: string) {
  let hash = 0;
  for (const letter of userId) hash = (hash * 31 + letter.charCodeAt(0)) | 0;
  return nameColors[Math.abs(hash) % nameColors.length]!;
}

/** Ready to send: trimmed, not empty, not too long. */
export const talkText = (text: string) => {
  const words = text.trim();
  return words && words.length <= mostTalkText ? words : undefined;
};

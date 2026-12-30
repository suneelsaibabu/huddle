// CineChat, in the Live tab: one open chat room per movie language, where people talk about films under their own
// names, and private chats that open once a chat request is accepted. They live on Huddle's server (server/talk.mjs);
// this is what the phone does with them.

export type TalkMessage = {
  /** Its place in the room, counting up. */ n: number;
  id: string; userId: string; name: string; text: string; sentAt: number;
  /** Reported by several people: kept in place with no words. */ isHidden?: boolean;
  /** Changes when a reaction is added, so the newer copy wins. */ rev?: number;
  /** The message it answers, quoted short. */ replyTo?: { id: string; name: string; text: string };
  /** How many added each emoji, and which ones this phone added. */ reactions?: Record<string, number>; mine?: string[];
  /** One of Huddle's stickers, or a GIF from GIPHY. */ sticker?: string; gif?: { url: string; width: number; height: number; title?: string };
  /** A photo, clip or voice note in a private chat, checked by AI before it was shown. Its bytes are fetched on their own; after 7 days it's gone. */
  media?: TalkMedia;
};
/** Someone in a room right now: only their profile name, and the room's id for them. */
export type TalkMedia = { id: string; kind: 'photo' | 'video' | 'voice'; width?: number; height?: number; seconds?: number; bars?: number[]; isGone?: boolean };
export type TalkPerson = { userId: string; name: string };
/** A person's chat requests and private chats, from /talk/inbox. */
export type TalkInbox = {
  epoch: string; you: string;
  incoming: { id: string; fromId: string; name: string; room: string; at: number }[];
  outgoing: { id: string; toId: string; name: string; room: string; status: 'waiting' | 'declined'; at: number }[];
  chats: { id: string; withId: string; name: string; room: string; at: number; endsAt?: number; /** A dating match's main photo. */ photo?: string; /** Where a dating match lives, as this person sees it. */ place?: import('./dating.ts').SeenPlace; last?: { text: string; sentAt: number; isMine: boolean; kind?: 'sticker' | 'gif' | TalkMedia['kind'] } }[];
};
/** The language of a room, such as Telugu for movies-telugu. */
export const languageOfRoom = (room: string) => talkLanguages.find((language) => talkRoomOf(language) === room) ?? 'English';
export type TalkBatch = { epoch: string; next: number; online: number; messages: TalkMessage[]; people?: TalkPerson[]; typing?: TalkPerson[];
  /** This phone's writer id in the room, made by the server from its pass. */ you: string;
  /** How long the server keeps messages. */ keepHours: number;
  /** A private chat: when it's deleted if no one writes. */ endsAt?: number;
  /** A room: the live on now, if any. */ live?: { topic: string; hostName: string; hostId: string; watching: number; startedAt: number; isHostAway?: boolean };
  /** This person broke the rules: they can read, but not write, until then. */ blockedUntil?: number };

/** The movie languages that each have a room, as in Reviews. */
export const talkLanguages = ['Telugu', 'Hindi', 'English', 'Tamil', 'Malayalam', 'Kannada', 'Korean', 'Spanish', 'Japanese'] as const;

/** The rooms of each country's own languages, by its two-letter code. A country not listed has English, which everyone has. */
const countryRooms: Record<string, string[]> = {
  IN: ['Telugu', 'Hindi', 'Tamil', 'Malayalam', 'Kannada'],
  // Countries with many people from India.
  AE: ['Hindi', 'Malayalam', 'Tamil', 'Telugu'], SA: ['Hindi', 'Malayalam'], QA: ['Malayalam', 'Hindi'], KW: ['Malayalam', 'Hindi'], OM: ['Malayalam', 'Hindi'],
  BH: ['Malayalam', 'Hindi'], NP: ['Hindi'], LK: ['Tamil'], SG: ['Tamil'], MY: ['Tamil'],
  PK: ['Hindi'],
  ES: ['Spanish'], MX: ['Spanish'], AR: ['Spanish'], CO: ['Spanish'], CL: ['Spanish'], PE: ['Spanish'],
  KR: ['Korean'],
  JP: ['Japanese'],
};

/** Countries to pick from on Live, by two-letter code, with their names as people type them. */
export const talkCountries: { id: string; name: string }[] = [
  ['IN', 'India'], ['US', 'United States'], ['GB', 'United Kingdom'], ['CA', 'Canada'], ['AU', 'Australia'], ['NZ', 'New Zealand'],
  ['IE', 'Ireland'], ['SG', 'Singapore'], ['MY', 'Malaysia'], ['AE', 'United Arab Emirates'], ['SA', 'Saudi Arabia'], ['QA', 'Qatar'],
  ['KW', 'Kuwait'], ['OM', 'Oman'], ['BH', 'Bahrain'], ['PK', 'Pakistan'], ['BD', 'Bangladesh'], ['LK', 'Sri Lanka'], ['NP', 'Nepal'],
  ['KR', 'South Korea'], ['JP', 'Japan'], ['ES', 'Spain'], ['MX', 'Mexico'], ['AR', 'Argentina'], ['CO', 'Colombia'], ['CL', 'Chile'],
  ['PE', 'Peru'], ['BR', 'Brazil'], ['IT', 'Italy'], ['FR', 'France'], ['DE', 'Germany'], ['NL', 'Netherlands'], ['PH', 'Philippines'],
  ['ID', 'Indonesia'], ['NG', 'Nigeria'], ['KE', 'Kenya'], ['ZA', 'South Africa'],
].map(([id, name]) => ({ id: id!, name: name! }));

/** The countries whose name or code begins a word with what was typed, such as "kor" for South Korea or "us". */
export function findCountries(typed: string) {
  const words = typed.trim().toLowerCase();
  if (!words) return talkCountries;
  return talkCountries.filter((country) => country.id.toLowerCase() === words || country.name.toLowerCase().split(/\s+/).some((word) => word.startsWith(words)) || country.name.toLowerCase().startsWith(words));
}

/** A country's flag, made from its two letters. */
export const flagOf = (id: string) => String.fromCodePoint(...[...id.toUpperCase()].map((letter) => 0x1f1a5 + letter.charCodeAt(0)));

/**
 * Which rooms show first and which wait behind More languages: the country's own languages, then English, the room for
 * everyone. Rooms of other countries wait behind More languages.
 */
export function roomsFor(country: string | undefined, picked: readonly string[] = []) {
  const all = talkLanguages as readonly string[];
  const wanted = [...picked, ...(countryRooms[country?.toUpperCase() ?? ''] ?? []), 'English'];
  const first = all.length ? [...new Set(wanted)].filter((language) => all.includes(language)) : [];
  return { first, more: all.filter((language) => !first.includes(language)) };
}
/** A language's room on the server, such as movies-telugu. */
export const talkRoomOf = (language: string) => `movies-${language.toLowerCase().replace(/[^a-z]/g, '')}`;
export const mostTalkText = 500;

/** Adds newly heard messages to those shown, once each and in order, keeping the newest `keep`. */
export function withTalk(shown: TalkMessage[], heard: TalkMessage[], keep = 300): TalkMessage[] {
  if (!heard.length) return shown;
  const byId = new Map(shown.map((message) => [message.id, message]));
  for (const message of heard) {
    const had = byId.get(message.id);
    if (!had || (message.rev ?? 0) >= (had.rev ?? 0)) byId.set(message.id, message);
  }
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

/** The reactions people can add, as on the server. */
export const talkReactions = ['❤️', '😂', '🔥', '👍', '😮', '😢'];

/** While someone types "@na" at the end, the name they're looking for: "na". */
export function mentionAt(draft: string): string | undefined {
  const match = draft.match(/(?:^|\s)@([\p{L}\p{N}_.]{0,20})$/u);
  return match ? match[1] : undefined;
}
/** The people a mention could be, by the start of any word in their name, at most 6, never the person writing. */
export function mentionChoices(people: TalkPerson[], query: string, me?: string): TalkPerson[] {
  const word = query.toLowerCase();
  const seen = new Set<string>();
  return people.filter((person) => {
    if (person.userId === me || seen.has(person.userId)) return false;
    seen.add(person.userId);
    return !word || person.name.toLowerCase().split(/\s+/).some((part) => part.startsWith(word));
  }).slice(0, 6);
}
/** Puts the chosen name in place of the "@na" being typed. */
export const withMention = (draft: string, name: string) => draft.replace(/@[\p{L}\p{N}_.]{0,20}$/u, `@${name.replace(/\s+/g, '_')} `);
/** Whether a message names this person with @, such as @Ravi or @Ravi_Kumar. */
export function mentions(text: string, name?: string): boolean {
  if (!name) return false;
  const tag = `@${name.replace(/\s+/g, '_')}`.toLowerCase();
  const first = `@${name.split(/\s+/)[0]}`.toLowerCase();
  const said = text.toLowerCase();
  return [tag, first].some((one) => new RegExp(`${one.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?![\\p{L}\\p{N}_])`, 'u').test(said));
}
/** The words split around @mentions, to show them in color. */
export const mentionParts = (text: string) => text.split(/(@[\p{L}\p{N}_.]{1,40})/u).filter(Boolean).map((part) => ({ text: part, isMention: part.startsWith('@') }));

/** "Ben is typing…", "Ben and Ana are typing…", "3 people are typing…" */
export function typingLine(typing: TalkPerson[]): { text: string; names: Record<string, string | number> } | undefined {
  if (!typing.length) return undefined;
  if (typing.length === 1) return { text: '{name} is typing…', names: { name: typing[0]!.name } };
  if (typing.length === 2) return { text: '{name} and {other} are typing…', names: { name: typing[0]!.name, other: typing[1]!.name } };
  return { text: '{count} people are typing…', names: { count: typing.length } };
}

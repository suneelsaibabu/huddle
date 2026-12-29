// A chat is an ordered list of events. Every phone replays the same list through `applyEvent`,
// so both friends always see the same chat.
// AI suggestions are never events until the person taps Share.
import { stickerOf, tidyGif } from './stickers.ts';
import { tidyPoll, vote, type Poll } from './polls.ts';
import { tidyEvent, type LiveEvent } from './events.ts';
import { tidyPlaceCard, type Place } from './places.ts';
import { applyChanges, docLimits, tidyContent, type DocChange, type DocContent, type SharedDoc } from './docs.ts';

export type RoomEvent =
  | { type: 'joined'; name: string }
  | { type: 'message'; text: string; /** Answers this message. */ replyTo?: string; /** Sent on from another chat. */ forwarded?: boolean }
  /** Read receipt: the person has seen every message sent up to this time. */
  | { type: 'read'; upTo: number }
  /** A voice note to the friend. Test version: the recording travels in the event itself, as base64 m4a. */
  | { type: 'voiceNote'; audio: string; seconds: number; bars: number[] }
  /** A photo to the friend, as base64 jpeg in the event, for the test server. */
  | { type: 'photo'; image: string; width: number; height: number }
  | { type: 'file'; fileID: string; name: string; size: number }
  /** One of Huddle's own stickers, or a GIF from GIPHY, as in WhatsApp. */
  | { type: 'sticker'; sticker: string }
  | { type: 'gif'; url: string; width: number; height: number; title?: string }
  /** The sender's location, once, or live for some minutes. */
  | { type: 'location'; latitude: number; longitude: number; label?: string; liveMinutes?: number }
  /** A live location moved, or its sender stopped sharing it. Only the sender's own message changes. */
  | { type: 'locationUpdate'; id: string; latitude: number; longitude: number }
  | { type: 'stopLocation'; id: string }
  | { type: 'openPoll'; poll: { id: string; question: string; options: string[]; closesAt: number } }
  | { type: 'vote'; pollID: string; option: number }
  /** The sender changes the words of their own message. Everyone sees it marked Edited. */
  | { type: 'editMessage'; messageID: string; text: string }
  | { type: 'sharedAnswer'; text: string; /** Asked with @AI in the chat: the answer is a card everyone in it sees, with the question. */ question?: string }
  | { type: 'sharePlace'; place: Place }
  | { type: 'shareEvent'; event: LiveEvent }
  /** Sends a doc or sheet into the chat, where everyone can open and edit it. */
  | { type: 'shareDoc'; docID: string; doc: DocContent; fileName?: string }
  /** Changes a shared doc, by hand or as AI suggested and the sender saved. */
  | { type: 'editDoc'; docID: string; changes: DocChange[]; summary?: string; byAI?: boolean };

export type Envelope = { id: string; sender: string; sentAt: number; event: RoomEvent };
export type Participant = { id: string; name: string };
export type MessageBody =
  | { kind: 'text' | 'notice'; text: string }
  | { kind: 'sharedAnswer'; text: string; question?: string }
  | { kind: 'poll'; pollID: string }
  | { kind: 'voice'; audio: string; seconds: number; bars: number[] }
  | { kind: 'photo'; image: string; width: number; height: number }
  | { kind: 'sticker'; sticker: string }
  | { kind: 'gif'; url: string; width: number; height: number; title?: string }
  /** Where the sender is. A live one moves with them until `liveUntil`, or until they stop it. */
  | { kind: 'location'; latitude: number; longitude: number; label?: string; liveUntil?: number; updatedAt?: number; stoppedAt?: number }
  | { kind: 'place'; place: Place }
  | { kind: 'event'; event: LiveEvent }
  | { kind: 'doc'; docID: string }
  /** Any document, kept on Huddle's server: the message carries its name, size and id. */
  | { kind: 'file'; fileID: string; name: string; size: number }
  /** A doc was changed. Edits one after another by the same person show as one line. */
  | { kind: 'docUpdate'; docID: string; edits: number; summary?: string; byAI?: boolean };
export type ChatMessage = { id: string; sender: string; sentAt: number; body: MessageBody; /** When the sender last changed its words. */ editedAt?: number;
  /** The message this one answers, shown quoted above it, as in WhatsApp. */ replyTo?: string; /** Sent on from another chat. */ forwarded?: boolean };

/** How long after sending a message its words can still be changed. */
export const editableMs = 24 * 3_600_000;

export type Room = { participants: Participant[]; messages: ChatMessage[]; applied: string[]; /** Docs and sheets shared in the chat, each at its newest version. */ docs?: SharedDoc[]; polls?: Poll[]; /** For each person, the time of the newest message they have seen. */ readUpTo?: Record<string, number>; /** And when they saw it. */ readAt?: Record<string, number> };

export const emptyRoom: Room = { participants: [], messages: [], applied: [], docs: [] };

/** A name cut to 10 letters, such as in Seen by, so a long one doesn't fill the line. */
export const shortName = (name: string, most = 10) => (name.length > most ? `${name.slice(0, most).trimEnd()}…` : name);

/** Whether someone other than the sender has seen this message. */
export const isSeen = (room: Room, message: { sender: string; sentAt: number }) =>
  Object.entries(room.readUpTo ?? {}).some(([person, upTo]) => person !== message.sender && upTo >= message.sentAt);

export const findDoc = (room: Room, id: string) => room.docs?.find((doc) => doc.id === id);

let counter = 0;
export const makeID = () =>
  `${Date.now().toString(36)}${(counter++).toString(36)}${Math.random().toString(36).slice(2, 10)}`.toUpperCase();

export const envelope = (sender: string, event: RoomEvent, sentAt = Date.now()): Envelope =>
  ({ id: makeID(), sender, sentAt, event });

// Voice notes and photos ride inside a chat event, so they stay small enough for one message to the server.
export const voiceNoteLimits = { seconds: 60, base64: 300_000, bars: 40 };
export const photoLimit = 380_000;
const isBase64 = (text: unknown): text is string => typeof text === 'string' && text.length > 0 && /^[A-Za-z0-9+/]+={0,2}$/.test(text.slice(-200));

export function tidyVoiceNote(note: { audio?: unknown; seconds?: unknown; bars?: unknown }): { audio: string; seconds: number; bars: number[] } | undefined {
  const seconds = Number(note.seconds);
  if (!isBase64(note.audio) || note.audio.length > voiceNoteLimits.base64 || !(seconds > 0) || seconds > voiceNoteLimits.seconds + 1) return undefined;
  const bars = (Array.isArray(note.bars) ? note.bars : []).slice(0, voiceNoteLimits.bars).map((bar) => Math.min(1, Math.max(0, Number(bar) || 0)));
  return { audio: note.audio, seconds: Math.round(seconds), bars };
}

export function tidyPhoto(photo: { image?: unknown; width?: unknown; height?: unknown }): { image: string; width: number; height: number } | undefined {
  const [width, height] = [Number(photo.width), Number(photo.height)];
  if (!isBase64(photo.image) || photo.image.length > photoLimit || !(width > 0 && height > 0)) return undefined;
  return { image: photo.image, width: Math.round(width), height: Math.round(height) };
}

/** "0:18". */
export const clockOf = (seconds: number) => `${Math.floor(seconds / 60)}:${String(Math.round(seconds % 60)).padStart(2, '0')}`;

/** How long a live location can be shared for, in minutes: 15 minutes, an hour or 8 hours, as in other chat apps. */
export const liveLengths = [15, 60, 480];
/** A real place on Earth, to about a meter. */
function spotOf(event: { latitude?: unknown; longitude?: unknown }) {
  const [latitude, longitude] = [Number(event.latitude), Number(event.longitude)];
  if (!Number.isFinite(latitude) || !Number.isFinite(longitude) || Math.abs(latitude) > 90 || Math.abs(longitude) > 180) return undefined;
  const round = (degrees: number) => Math.round(degrees * 100_000) / 100_000;
  return { latitude: round(latitude), longitude: round(longitude) };
}
/** Whether a live location is still moving. */
export const isLiveNow = (body: MessageBody, now: number) => body.kind === 'location' && !!body.liveUntil && !body.stoppedAt && now < body.liveUntil;

export function applyEvent(room: Room, { id, sender, sentAt, event }: Envelope): Room {
  if (room.applied.includes(id)) return room;
  const next: Room = { ...room, applied: [...room.applied, id] };

  if (event.type === 'joined') {
    if (room.participants.some((person) => person.id === sender)) {
      next.participants = room.participants.map((person) => (person.id === sender ? { ...person, name: event.name } : person));
    } else if (room.participants.length < 2) {
      next.participants = [...room.participants, { id: sender, name: event.name }];
    }
    return next;
  }
  if (!room.participants.some((person) => person.id === sender)) return next;
  if (event.type === 'read') {
    // Seen only moves forward, and never past the time the receipt was sent.
    const upTo = Math.min(Number(event.upTo), sentAt);
    if (Number.isFinite(upTo) && upTo > (room.readUpTo?.[sender] ?? 0)) { next.readUpTo = { ...room.readUpTo, [sender]: upTo }; next.readAt = { ...room.readAt, [sender]: sentAt }; }
    return next;
  }

  const post = (body: MessageBody) => { next.messages = [...next.messages, { id, sender, sentAt, body }]; };
  switch (event.type) {
    case 'sharePlace': {
      const place = tidyPlaceCard(event.place);
      if (place) post({ kind: 'place', place });
      break;
    }
    case 'shareEvent': {
      const shared = tidyEvent(event.event);
      if (shared) post({ kind: 'event', event: shared });
      break;
    }
    case 'message': {
      post({ kind: 'text', text: event.text });
      // A reply only to a message in this chat; a forward is marked so.
      const replyTo = typeof event.replyTo === 'string' && room.messages.some((message) => message.id === event.replyTo) ? event.replyTo : undefined;
      if (replyTo || event.forwarded === true) next.messages = next.messages.map((message) => (message.id === id ? { ...message, ...(replyTo && { replyTo }), ...(event.forwarded === true && { forwarded: true }) } : message));
      break;
    }
    case 'openPoll': {
      const poll = tidyPoll(event.poll ?? {}, sender, sentAt);
      if (!poll || room.polls?.some((item) => item.id === poll.id)) break;
      next.polls = [...(room.polls ?? []), poll];
      post({ kind: 'poll', pollID: poll.id });
      break;
    }
    case 'editMessage': {
      // Only the person who sent it, only words, and only within a day.
      const text = typeof event.text === 'string' ? event.text.trim() : '';
      if (!text) break;
      next.messages = next.messages.map((message) => (message.id === event.messageID && message.sender === sender && sentAt - message.sentAt < editableMs
        && (message.body.kind === 'text' || message.body.kind === 'sharedAnswer') && message.body.text !== text
        ? { ...message, body: { ...message.body, text }, editedAt: sentAt } : message));
      break;
    }
    case 'vote':
      next.polls = (room.polls ?? []).map((poll) => (poll.id === event.pollID ? vote(poll, sender, event.option, sentAt) : poll));
      break;
    case 'voiceNote': {
      const note = tidyVoiceNote(event);
      if (note) post({ kind: 'voice', ...note });
      break;
    }
    case 'location': {
      const at = spotOf(event);
      if (!at) break;
      const minutes = liveLengths.includes(Number(event.liveMinutes)) ? Number(event.liveMinutes) : undefined;
      const label = typeof event.label === 'string' && event.label.trim() ? event.label.trim().slice(0, 120) : undefined;
      post({ kind: 'location', ...at, ...(label && { label }), ...(minutes && { liveUntil: sentAt + minutes * 60_000, updatedAt: sentAt }) });
      break;
    }
    case 'locationUpdate':
    case 'stopLocation': {
      next.messages = next.messages.map((message) => {
        const body = message.body;
        // Only the person who shared it, and only while it's still live.
        if (message.id !== event.id || message.sender !== sender || body.kind !== 'location' || !body.liveUntil || body.stoppedAt || sentAt > body.liveUntil) return message;
        if (event.type === 'stopLocation') return { ...message, body: { ...body, stoppedAt: sentAt } };
        const at = spotOf(event);
        return at ? { ...message, body: { ...body, ...at, updatedAt: sentAt } } : message;
      });
      break;
    }
    case 'photo': {
      const photo = tidyPhoto(event);
      if (photo) post({ kind: 'photo', ...photo });
      break;
    }
    case 'file':
      if (typeof event.fileID === 'string' && /^[a-f0-9]{24}$/.test(event.fileID) && typeof event.name === 'string' && event.name.trim() && Number.isFinite(event.size) && event.size > 0)
        post({ kind: 'file', fileID: event.fileID, name: event.name.trim().slice(0, 120), size: Math.round(event.size) });
      break;
    case 'sticker':
      if (stickerOf(event.sticker)) post({ kind: 'sticker', sticker: event.sticker });
      break;
    case 'gif': {
      const gif = tidyGif(event);
      if (gif) post({ kind: 'gif', ...gif });
      break;
    }
    case 'sharedAnswer':
      post({ kind: 'sharedAnswer', text: event.text, ...(typeof event.question === 'string' && event.question.trim() && { question: event.question.trim().slice(0, 300) }) });
      break;
    case 'shareDoc': {
      const doc = tidyContent(event.doc ?? {});
      if (!doc || typeof event.docID !== 'string' || !event.docID || findDoc(room, event.docID)) break;
      const fileName = typeof event.fileName === 'string' ? event.fileName.slice(0, docLimits.title + 10) : undefined;
      next.docs = [...(room.docs ?? []), { ...doc, id: event.docID, sharedBy: sender, version: 1, updatedBy: sender, updatedAt: sentAt, ...(fileName && { fileName }) }];
      post({ kind: 'doc', docID: event.docID });
      break;
    }
    case 'editDoc': {
      const doc = findDoc(room, event.docID);
      if (!doc || !Array.isArray(event.changes) || event.changes.length > docLimits.changes) break;
      // Changes made over someone else's newer ones are skipped, so nobody's edit is lost.
      const rows = applyChanges(doc, event.changes);
      if (!rows) break;
      next.docs = (room.docs ?? []).map((item) => (item.id === doc.id ? { ...item, rows, version: item.version + 1, updatedBy: sender, updatedAt: sentAt } : item));
      const summary = typeof event.summary === 'string' ? event.summary.slice(0, 160) : undefined;
      const byAI = event.byAI === true;
      const last = room.messages[room.messages.length - 1];
      // Typing one cell after another shows as one line, not one each.
      if (!byAI && last?.sender === sender && last.body.kind === 'docUpdate' && last.body.docID === doc.id && !last.body.byAI) {
        next.messages = [...room.messages.slice(0, -1), { ...last, sentAt, body: { ...last.body, edits: last.body.edits + 1 } }];
      } else post({ kind: 'docUpdate', docID: doc.id, edits: 1, ...(summary && { summary }), ...(byAI && { byAI }) });
      break;
    }
  }
  return next;
}

/** Messages whose words have every word searched for, newest first. Voice notes count by their words once known. */
export function searchMessages(room: Room, query: string, voiceTexts: Record<string, { text?: string } | undefined> = {}): ChatMessage[] {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  if (!words.length) return [];
  return room.messages.filter((message) => {
    const text = message.body.kind === 'text' || message.body.kind === 'sharedAnswer' ? message.body.text : message.body.kind === 'voice' ? voiceTexts[message.id]?.text ?? '' : '';
    const lower = text.toLowerCase();
    return !!lower && words.every((word) => lower.includes(word));
  }).reverse();
}

/** Links shared in the chat's messages, newest first, each once. */
export function linksIn(room: Room): { url: string; messageID: string; sentAt: number }[] {
  const seen = new Set<string>();
  return room.messages.flatMap((message) => {
    const text = message.body.kind === 'text' || message.body.kind === 'sharedAnswer' ? message.body.text : '';
    return (text.match(/https?:\/\/[^\s<>)"']+/g) ?? []).map((url) => ({ url: url.replace(/[.,!?]+$/, ''), messageID: message.id, sentAt: message.sentAt }));
  }).reverse().filter((link) => !seen.has(link.url) && (seen.add(link.url), true));
}

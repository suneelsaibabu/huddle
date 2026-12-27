// Finds what was said in the person's own chats, by friend, day and words. It works on the phone, with what the phone has.
import { localeOf, translate, type Language } from './language.ts';
import { fold, matcher, tokensOf } from './understand.ts';
import { findDoc, type MessageBody, type Room } from './room.ts';

export type RecallChat = { id: string; name: string; me: string; messages: { sender: string; sentAt: number; text: string; /** For a doc or sheet, which one. */ docID?: string }[] };
export type RecallLine = { chat: string; isMe: boolean; at: number; text: string; chatID?: string; docID?: string };
export type Recall = { /** The messages themselves, as an answer. */ text: string; lines: RecallLine[] };

const talking = matcher('send sent sending shar* summar* summer* recap* gist doc docs document* file* sheet* photo* pic* picture* image* link* video* voice* location* message* msg* texted talk* discuss* said say says told mention* conversation* convers* chatted hablam* hablé dijo dijiste dijimos parlat* detto disse మాట్లాడ* అన్నా* చెప్పా* matlad* cheppa* बात* कहा बोला* baat kaha');
const asking = matcher('find show list get give summar* summer* recap* gist any all what when did remind remember which was que cuando cosa quando ఏమి ఏం ఎప్పుడు emi eppudu क्या कब kya kab');
const small = matcher('what when did do does remind remember me my i we us you the a an of on in at to with about that this day days year month week last ago and or our friend* chat* was were is had have it for from so ai yesterday today que cuando con el la de en cosa quando il di');
const ago = matcher('ago');
const yesterday = matcher('yesterday ayer ieri ninna నిన్న* कल kal');
const today = matcher('today hoy oggi ఈరోజు ivala आज aaj');
const last = matcher('last pasad* scors* గత पिछल* pichl*');
const [week, month, year] = ['week semana settimana వారం* హఫ్తా हफ़्ते हफ्ते', 'month mes mese నెల* महीन*', 'year año ano anno సంవత్సర* साल*'].map(matcher);
const languages = ['en-US', 'te-IN', 'hi-IN', 'es-ES', 'it-IT'];
const names = (options: Intl.DateTimeFormatOptions, dates: Date[]) => dates.map((date) => languages.map((locale) => fold(date.toLocaleDateString(locale, options))));
const months = names({ month: 'long' }, Array.from({ length: 12 }, (_, i) => new Date(2025, i, 15)));
const weekdays = names({ weekday: 'long' }, Array.from({ length: 7 }, (_, i) => new Date(2025, 5, 1 + i)));

type Range = { from: number; to: number };
const start = (date: Date, days = 0) => new Date(date.getFullYear(), date.getMonth(), date.getDate() + days).getTime();
const oneDay = (date: Date): Range => ({ from: start(date), to: start(date, 1) });

/** The past day, week, month or year a question names. */
export function pastIn(text: string, now: Date): Range | undefined {
  const tokens = tokensOf(text);
  const has = (test: ReturnType<typeof matcher>) => tokens.some(test);
  const plain = tokens.map((token) => token.plain);
  const numbers = plain.map((word) => Number(/^(\d+)(st|nd|rd|th)?$/.exec(word)?.[1] ?? NaN));
  const [, a, b, c] = /\b(\d{1,4})[-/](\d{1,2})(?:[-/](\d{1,4}))?\b/.exec(text) ?? [];
  if (a) {
    const [y, m, d] = a.length === 4 ? [Number(a), Number(b), Number(c)] : [c ? Number(c) % 2000 + 2000 : undefined, Number(a), Number(b)];
    if (m >= 1 && m <= 12 && d >= 1 && d <= 31) {
      const date = new Date(y ?? now.getFullYear(), m - 1, d);
      return oneDay(y || date <= now ? date : new Date(now.getFullYear() - 1, m - 1, d));
    }
  }
  const saidYear = numbers.find((value) => value >= 2000 && value < 2100) ?? (has(last) && has(year) ? now.getFullYear() - 1 : undefined);
  const inMonth = months.findIndex((all) => plain.some((word) => all.includes(word) || (word.length >= 3 && word !== 'may' && all[0].startsWith(word) && word.length <= 4)));
  if (inMonth >= 0) {
    const at = saidYear ?? (new Date(now.getFullYear(), inMonth, 1) <= now ? now.getFullYear() : now.getFullYear() - 1);
    const day = numbers.find((value) => value >= 1 && value <= 31);
    if (!day) return { from: new Date(at, inMonth, 1).getTime(), to: new Date(at, inMonth + 1, 1).getTime() };
    const date = new Date(at, inMonth, day);
    return oneDay(saidYear || date <= now ? date : new Date(at - 1, inMonth, day));
  }
  if (saidYear) return { from: new Date(saidYear, 0, 1).getTime(), to: new Date(saidYear + 1, 0, 1).getTime() };
  const count = numbers.find((value) => value >= 1);
  if (has(ago) && count) return oneDay(new Date(start(now, -count * (has(week) ? 7 : has(month) ? 30 : 1))));
  if (has(yesterday)) return oneDay(new Date(start(now, -1)));
  if (has(today)) return oneDay(now);
  const weekday = weekdays.findIndex((all) => plain.some((word) => all.includes(word)));
  if (weekday >= 0) return oneDay(new Date(start(now, -((now.getDay() - weekday + 7) % 7 || 7))));
  if (has(last) && has(week)) return { from: start(now, -now.getDay() - 7), to: start(now, -now.getDay()) };
  if (has(last) && has(month)) return { from: new Date(now.getFullYear(), now.getMonth() - 1, 1).getTime(), to: new Date(now.getFullYear(), now.getMonth(), 1).getTime() };
  return undefined;
}

const mostShown = 8;

/** Words that ask for one kind of message, and the mark its line starts with (see `lineOf`). */
const kinds: [ReturnType<typeof matcher>, string][] = [
  [matcher('doc docs document* file* sheet* spreadsheet* pdf*'), '📄'],
  [matcher('photo* pic* picture* image* imag*'), '📷'],
  [matcher('voice* audio* recording*'), '🎤'],
  [matcher('location* address* place* map*'), '📍'],
  [matcher('poll* vote*'), '📊'],
  [matcher('gif* sticker*'), '✨'],
];
const links = matcher('link* url* website* site*');
/** Words that only say "look in the chat", such as "check @Alex" or "summarize": they don't narrow what's found. */
const generic = matcher('check see look open show find summar* summer* recap* gist everything anything all whole full entire latest recent');
const sending = matcher('send sent sending shar* texted');
const iWord = matcher('i');
const meWord = matcher('me');

/** Answers "what did I talk about with Alex on December 11?". Nothing if the question isn't about a past chat. `openID` is the friend's chat it was asked in. */
export function recallIn(question: string, chats: RecallChat[], now: Date, language: Language, openID?: string, /** Tagged with @, so it's about that chat whatever the words. */ isTagged = false): Recall | undefined {
  // "@Alex" and "@Ravi_Kumar" count as the name.
  const tokens = tokensOf(question).map((token) => (token.plain.startsWith('@') ? { raw: token.raw.slice(1), plain: token.plain.slice(1).split('_')[0]! } : token)).filter((token) => token.plain);
  if (!isTagged && (!tokens.some(talking) || !tokens.some(asking))) return undefined;
  const named = chats.filter(({ name }) => tokens.some((token) => token.plain === fold(name).split(' ')[0]));
  const range = pastIn(question, now);
  if (!named.length && !range && !openID) return undefined;
  const from = named.length ? named : openID ? chats.filter((chat) => chat.id === openID) : chats;
  const all = from.flatMap(({ id, name, me, messages }) => messages.map(({ sender, sentAt, text, docID }): RecallLine => ({ chat: name, chatID: id, isMe: sender === me, at: sentAt, text, ...(docID && { docID }) }))).sort((x, y) => x.at - y.at);
  const dayLabel = (at: number) => new Date(at).toLocaleDateString(localeOf(language), { weekday: 'long', year: 'numeric', month: 'long', day: 'numeric' });
  const who = from.length === 1 ? from[0].name : translate(language, 'your friends');

  const timed = range ? all.filter(({ at }) => at >= range.from && at < range.to) : all;
  // "What did I send Alex" is about the person's own messages; "what did Alex send me", the friend's.
  const isSending = tokens.some(sending);
  const bySide = isSending && tokens.some(iWord) ? timed.filter((line) => line.isMe) : isSending && tokens.some(meWord) ? timed.filter((line) => !line.isMe) : timed;
  // "The doc I sent Alex" looks only at docs; "links", only at messages with a link.
  const marks = kinds.filter(([test]) => tokens.some(test)).map(([, mark]) => mark);
  const wantsLinks = tokens.some(links);
  const inRange = marks.length || wantsLinks
    ? bySide.filter(({ text }) => marks.some((mark) => text.startsWith(mark)) || (wantsLinks && /https?:\/\/|www\./i.test(text)))
    : bySide;
  const words = tokens.filter((token) => !small(token) && !talking(token) && !asking(token) && !kinds.some(([test]) => test(token)) && !links(token) && !generic(token) && token.plain.length > 3 && !/\d/.test(token.plain) && !from.some(({ name }) => fold(name).includes(token.plain))
    && ![...months, ...weekdays].some((forms) => forms.includes(token.plain) || forms[0].startsWith(token.plain))).map((token) => token.plain.replace(/s$/, ''));
  const about = words.length ? inRange.filter(({ text }) => words.some((word) => fold(text).includes(word))) : [];
  const lines = about.length ? about : range || !words.length ? inRange : [];
  if (!lines.length) {
    const nearest = range && [...all].sort((x, y) => Math.abs(x.at - range.from) - Math.abs(y.at - range.from))[0];
    return { lines: [], text: nearest ? translate(language, 'I found no messages with {who} then. The closest day you talked was {day}.', { who, day: dayLabel(nearest.at) }) : translate(language, 'I found nothing about that in your messages with {who}.', { who }) };
  }
  const shown = lines.slice(-mostShown);
  let day = '';
  const text = shown.map((line) => {
    const isNew = dayLabel(line.at) !== day;
    day = dayLabel(line.at);
    return `${isNew ? `${translate(language, 'With {who} on {day}:', { who: line.chat, day })}\n` : ''}• ${line.isMe ? translate(language, 'You') : line.chat}: ${line.text}`;
  }).join('\n');
  return { lines: lines.slice(-150), text };
}

/**
 * One message as a line of words to search and show: its words, or for anything else what it is and its name, with a mark
 * at the start (📄 a doc, 📷 a photo…) so a question about one kind finds only that kind. Doc changes and notices are left out.
 */
/** The friend a question tags with @, such as "@Alex" or "@Ravi_Kumar", by first name or full name. */
export function taggedIn<T extends { name: string }>(question: string, chats: T[]): T | undefined {
  const tags = [...question.matchAll(/@([\p{L}\p{N}_.]+)/gu)].map((match) => fold(match[1]!.replace(/_/g, ' ')));
  return chats.find(({ name }) => tags.some((tag) => fold(name) === tag || fold(name).split(' ')[0] === tag));
}

export function lineOf(body: MessageBody, room: Room): string | undefined {
  switch (body.kind) {
    case 'text': case 'sharedAnswer': return body.text;
    case 'doc': {
      const doc = findDoc(room, body.docID);
      if (!doc) return '📄 Doc';
      const start = doc.rows.flat().filter(Boolean).join(' ').replace(/\s+/g, ' ').slice(0, 160);
      return `📄 ${doc.kind === 'sheet' ? 'Sheet' : 'Doc'}: ${doc.title}${start ? ` — ${start}` : ''}`;
    }
    case 'photo': return '📷 Photo';
    case 'voice': return `🎤 Voice message (${Math.round(body.seconds)}s)`;
    case 'location': return `📍 Location${body.label ? `: ${body.label}` : ''}`;
    case 'place': return `📍 Place: ${body.place.name}`;
    case 'event': return `📍 Event: ${body.event.name}, ${body.event.venue}`;
    case 'poll': {
      const poll = room.polls?.find((one) => one.id === body.pollID);
      return `📊 Poll${poll ? `: ${poll.question}` : ''}`;
    }
    case 'gif': return `✨ GIF${body.title ? `: ${body.title}` : ''}`;
    case 'sticker': return '✨ Sticker';
    default: return undefined;
  }
}

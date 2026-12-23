// Finds what was said in the person's own chats, by friend, day and words. It works on the phone, with what the phone has.
import { localeOf, translate, type Language } from './language.ts';
import { fold, matcher, tokensOf } from './understand.ts';

export type RecallChat = { id: string; name: string; me: string; messages: { sender: string; sentAt: number; text: string }[] };
export type RecallLine = { chat: string; isMe: boolean; at: number; text: string };
export type Recall = { /** The messages themselves, as an answer. */ text: string; lines: RecallLine[] };

const talking = matcher('talk* discuss* said say says told mention* conversation* convers* chatted hablam* hablé dijo dijiste dijimos parlat* detto disse మాట్లాడ* అన్నా* చెప్పా* matlad* cheppa* बात* कहा बोला* baat kaha');
const asking = matcher('what when did remind remember which was que cuando cosa quando ఏమి ఏం ఎప్పుడు emi eppudu क्या कब kya kab');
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

/** Answers "what did I talk about with Alex on December 11?". Nothing if the question isn't about a past chat. `openID` is the friend's chat it was asked in. */
export function recallIn(question: string, chats: RecallChat[], now: Date, language: Language, openID?: string): Recall | undefined {
  const tokens = tokensOf(question);
  if (!tokens.some(talking) || !tokens.some(asking)) return undefined;
  const named = chats.filter(({ name }) => tokens.some((token) => token.plain === fold(name).split(' ')[0]));
  const range = pastIn(question, now);
  if (!named.length && !range && !openID) return undefined;
  const from = named.length ? named : openID ? chats.filter((chat) => chat.id === openID) : chats;
  const all = from.flatMap(({ name, me, messages }) => messages.map(({ sender, sentAt, text }) => ({ chat: name, isMe: sender === me, at: sentAt, text }))).sort((x, y) => x.at - y.at);
  const dayLabel = (at: number) => new Date(at).toLocaleDateString(localeOf(language), { weekday: 'long', year: 'numeric', month: 'long', day: 'numeric' });
  const who = from.length === 1 ? from[0].name : translate(language, 'your friends');

  const inRange = range ? all.filter(({ at }) => at >= range.from && at < range.to) : all;
  const words = tokens.filter((token) => !small(token) && !talking(token) && !asking(token) && token.plain.length > 3 && !/\d/.test(token.plain) && !from.some(({ name }) => fold(name).includes(token.plain))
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

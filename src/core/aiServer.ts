import type { Friend, Friends } from './friends.ts';
import type { CallRecord, CallState } from './calls.ts';
import type { Group, GroupKind, GroupMember, GroupMessage, GroupTrip, TripTag } from './groups.ts';
import type { PredictionBoard } from './predictions.ts';
import type { BillDraft, MySplits, PaidHow, Receipt, SplitAsk, SplitsView } from './splits.ts';
export type GroupChat = { group: Group; messages: GroupMessage[]; /** The server's name for this copy of the chat. */ version?: string };
import type { Referral } from './referral.ts';
import { countUse, type Feature } from './usage.ts';
import type { PlanKind, PlanReading } from './seatPlans.ts';
import type { ScheduleReading } from './showings.ts';
import type { ChatSeat, CustomerChat, FollowerPost, Update, Inbox, MyPageChat, PageMessage, PublicPage, SeatBookingTime, TeamStatus, BusinessStats, Who, WorkPlace } from './pages.ts';
type Invite = { code: string; until: number; days: number };
type Thread = { name: string; messages: PageMessage[]; agent?: string; isMine?: boolean; isClosed?: boolean; seats?: ChatSeat[] };
import type { ReviewItem } from './reviews.ts';
import type { WebItem } from './reviews.ts';
import { tidyLiveMovies, type LiveMovies } from './liveMovies.ts';
import type { RoughPlace } from '../roughLocation.ts';
import type { Language } from './language.ts';
// Huddle's own server, which asks Claude and finds places with Huddle's keys. It counts each phone's answers.
import type { AIUse, Period, SearchPack } from './aiLimit.ts';
import type { Ad, AdArea } from './ads.ts';
import { asksAbout, huddleAssistant, type Answer, type MoviesWanted, type Understander } from './assistant.ts';
import { answerFrom, type AskOutput } from './claudeTasks.ts';
import { dayOf, timesOf, type EventAsk, type LiveEvent } from './events.ts';
import type { Desk } from './business.ts';
import type { DocOutput } from './docAI.ts';
import { changesFrom, type DocContent, type DocEdit } from './docs.ts';
import type { News } from './news.ts';
import type { Place, PlaceAsk } from './places.ts';

type Settings = {
  url: string;
  token: { read(): Promise<string | null>; save(token: string): Promise<void> };
  /** The server's count, after anything that changes it. */
  counted(use: AIUse): void;
  /** Today's answers are used up. */
  /** The person's own answers or web searches ran out. Huddle's day's dollars running out is `paused` instead. */
  ranOut(): void;
  /** Huddle's own AI is paused (out of credit or the day's dollars) or working again. */
  paused?(isPaused: boolean): void;
  /** The person is talking out loud, so answers should be short enough to say. */
  isSpoken?(): boolean;
  /** The person's country, such as IN, so answers use its money (₹) and ways. */
  country?(): string | undefined;
};

/** What the person is told for each of the server's codes. */
const problems: Record<string, string> = {
  full: 'This group is full: it has 1,000 members.', removed: 'An admin removed you from this group.',
  'name-taken': 'A public group with this name is already on Huddle. Join it, or pick another name.', 'too-fast': 'You’re sending a lot. Wait a minute, then send again.',
  limit: "You've used your AI answers for now.",
  budget: 'Huddle AI has reached today’s limit. Upgrade to Huddle Plus for more, or try again tomorrow. Chats, calls and saved deals still work.',
  purchases: "Plans aren't on sale yet.",
  'events-failed': "Couldn't search for events. Try again in a few minutes.",
  searches: "That's enough event searches for today. Try again tomorrow.",
  translate: "Claude couldn't finish the translation. Try again.",
  languages: "That's enough new languages for today. Try again tomorrow.",
  news: "Couldn't get the news. Try again in a few minutes.",
  topics: "That's enough new topics for today. Try again tomorrow.",
  summary: "Couldn't sum this up. Try again.",
  summaries: "That's enough summaries for today. Try again tomorrow.",
  off: "Huddle AI isn't set up on the server yet.",
  'web-limit': "You've used your web searches for now. Get 20 or 50 more, or plain answers still work without searching.",
  payment: 'Paying for ads isn’t set up yet. Try again on Huddle’s test server.',
  'ad-checking': 'Huddle’s AI couldn’t check your card just now. Nothing was posted or charged. Try again in a few minutes.',
  checking: 'Huddle’s AI couldn’t check your page just now. Nothing was published. Try again in a few minutes.',
  gone: 'This business page isn’t on Huddle any more.',
  code: 'That code didn’t work. Check it with the business owner.',
  'too-many': 'Too many wrong codes today. Try again tomorrow.',
  'seats-gone': 'Someone just took one of those seats. Pick another seat.',
  'post-checking': 'Huddle’s AI couldn’t check your post just now. Nothing was sent. Try again in a few minutes.',
  'post-rejected': 'Huddle’s AI can’t send this post. Keep it honest and about your own business.',
  'post-day': 'You’ve already posted for that day. One post a day keeps followers happy: pick another day.',
  'post-week': 'That’s three posts this week already. Pick a day next week.',
  paused: 'Huddle AI is paused for a while. Chats, calls and saved items still work. Try again later.',
  'doc-size': 'This doc is too long for AI to change. Edit it by hand, or ask about a shorter one.',
  'hear-off': 'Speaking to type uses the phone’s own speech recognition, which Expo Go doesn’t include. It works in Huddle’s own app build. You can type instead.',
  hear: 'Couldn’t turn that into text. Try again, or type instead.',
  'hear-limit': 'That’s enough talking for today. You can type instead.',
};
const offline = "Couldn't reach Huddle AI. Check your connection and try again.";

export class ServerProblem extends Error {
  readonly code: string;
  constructor(code: string) { super(problems[code] ?? "Huddle AI couldn't answer that. Try again."); this.code = code; }
}

export class AIServer {
  private readonly settings: Settings;
  private joining?: Promise<string>;
  constructor(settings: Settings) { this.settings = settings; }

  private async send(path: string, method: string, body?: unknown, token?: string) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 75_000);
    try {
      const response = await fetch(`${this.settings.url.replace(/\/+$/, '')}/ai/${path}`, {
        method, signal: controller.signal, body: body === undefined ? undefined : JSON.stringify(body),
        headers: { 'content-type': 'application/json', ...(token && { authorization: `Bearer ${token}` }) },
      });
      return { status: response.status, body: await response.json() };
    } catch {
      throw new Error(offline);
    } finally {
      clearTimeout(timer);
    }
  }

  /** This phone's pass to the server. Asking twice at once still makes only one. */
  private pass(isNew = false): Promise<string> {
    if (!this.joining || isNew) {
      const joining = (async () => {
        const saved = isNew ? null : await this.settings.token.read();
        if (saved) return saved;
        const { status, body } = await this.send('accounts', 'POST', {});
        if (status !== 200) throw new ServerProblem(body.code);
        await this.settings.token.save(body.token);
        return body.token as string;
      })();
      this.joining = joining;
      joining.catch(() => { if (this.joining === joining) this.joining = undefined; });
    }
    return this.joining!;
  }

  /** `quiet` is for loading in the background: running out never pops up the plans there. */
  private async call(path: string, method: string, body?: unknown, quiet = false) {
    const used: Record<string, Feature> = { 'pages/book': 'seatBooking', 'pages/post': 'followerPost', 'pages': 'businessPage' };
    if (used[path]) countUse(used[path]);
    else if (path === 'pages/send') countUse((body as { kind?: string })?.kind === 'booking' ? 'booking' : 'businessChat');
    let answer = await this.send(path, method, body, await this.pass());
    // The server no longer knows this phone, so it starts again.
    if (answer.status === 401) answer = await this.send(path, method, body, await this.pass(true));
    if (answer.body.use) this.settings.counted(answer.body.use);
    // Paused for everyone: one banner says so; any answer that comes back clears it.
    if (path !== 'use') this.settings.paused?.(answer.body.code === 'paused' || answer.body.code === 'budget');
    if (answer.status !== 200) {
      // The person's own answers or web searches ran out: a note offers Huddle Plus or a pack. Huddle's own day's
      // dollars running out isn't theirs to fix, so that shows only the paused banner.
      if (!quiet && (answer.body.code === 'limit' || answer.body.code === 'web-limit')) this.settings.ranOut();
      throw new ServerProblem(answer.body.code);
    }
    return answer.body;
  }

  /** This phone's pass, for CineChat on the same server. `isNew` gets a fresh one when the server forgot it. */
  talkPass(isNew = false) { return this.pass(isNew); }
  refresh() { return this.call('use', 'GET'); }
  buy(purchase: Period | 'topUp' | 'end' | SearchPack, country?: string) { return this.call('plan', 'POST', { purchase, country }); }
  async places(ask: PlaceAsk, at: { latitude: number; longitude: number } | undefined, language: string, place?: RoughPlace): Promise<Place[]> {
    return (await this.call('places', 'POST', { ...ask, at, language, place })).places;
  }
  /** Real movies, theaters and showtimes near the person, from the web. */
  async liveMovies(question: string, day: string, place?: RoughPlace, near = ''): Promise<LiveMovies> {
    return tidyLiveMovies(await this.call('movies', 'POST', { movie: question, day, place, near }) as LiveMovies);
  }

  /** The newest real items in a review category, with photos. */
  /** Pictures for items that have none yet. No AI is used, so it costs nothing. */
  async reviewPictures(items: ReviewItem[]): Promise<Record<string, string>> {
    const asked = items.map(({ id, category, title, brand, releaseDate, language, director, star, wikipediaTitle, link, buyLink }) => ({ id, category, title, brand, releaseDate, language, director, star, wikipediaTitle, link, buyLink }));
    const found = await this.call('reviews/pictures', 'POST', { items: asked }, true) as { pictures?: Record<string, string> };
    return found.pictures && typeof found.pictures === 'object' ? found.pictures : {};
  }
  /** Counts what the person did with deals and products, with no name or number. Answers how many looked at each today, from 20. */
  /** The live ads for the person's country, saying only roughly where they are (a square of about 25 km) for reach counts. */
  async adsNear(body: { country: string; region?: string; lat?: number; lon?: number; likes: string[]; language: string }): Promise<Ad[]> {
    const found = await this.call('ads/near', 'POST', body, true) as { ads?: Ad[] };
    return Array.isArray(found.ads) ? found.ads : [];
  }
  /** Answers a question from a business's own public page, such as its menu: read once and kept for 6 hours. */
  async askPage(link: string, name: string, question: string, language: string): Promise<string> {
    return (await this.call('business/ask', 'POST', { link, name, question, language }) as { answer: string }).answer;
  }
  /** AI reads a photo of a floor plan into rows of seats. */
  /** A schedule read from a picture or PDF: each show's local times as "YYYY-MM-DDTHH:MM". Nothing is saved. */
  async readSchedule(picture: string, kind: PlanKind, plans: string[], today: string): Promise<ScheduleReading> { return this.call('schedule/read', 'POST', { picture, kind, plans, today }, true); }
  async readSeatPlan(picture: string, kind: PlanKind): Promise<PlanReading> { return this.call('seats/read', 'POST', { picture, kind }, true); }
  /** The business's own page on Huddle's server, published or updated; and its chats with customers. */
  async publishPage(body: Record<string, unknown>): Promise<{ page?: PublicPage; ask?: string }> { return this.call('pages', 'POST', body, true); }
  async myPage(key: string): Promise<PublicPage | undefined> { return (await this.call('pages/mine', 'POST', { key }, true) as { page?: PublicPage }).page; }
  async closePage(key: string, isClosed: boolean): Promise<PublicPage> { return (await this.call('pages/closed', 'POST', { key, isClosed }, true) as { page: PublicPage }).page; }
  async removePage(key: string) { await this.call('pages/remove', 'POST', { key }, true); }
  async inbox(who: Who): Promise<Inbox> { return this.call('pages/inbox', 'POST', who, true); }
  async thread(who: Who, chat: string): Promise<Thread> { return this.call('pages/thread', 'POST', { ...who, chat }, true); }
  async reply(who: Who, chat: string, text: string, kind?: 'confirmed'): Promise<Thread> { return this.call('pages/reply', 'POST', { ...who, chat, text, kind }, true); }
  async transfer(who: Who, chat: string, to: string): Promise<Inbox> { return this.call('pages/transfer', 'POST', { ...who, chat, to }, true); }
  async closeChat(who: Who, chat: string): Promise<Inbox> { return this.call('pages/close', 'POST', { ...who, chat }, true); }
  /** The team: the owner invites and allows; everyone sets whether they take chats. */
  async invite(key: string, days: 1 | 30 | 180): Promise<{ code: string; until: number; invites: Invite[] }> { return this.call('pages/invite', 'POST', { key, days }, true); }
  async stopInvite(key: string, code: string): Promise<Invite[]> { return (await this.call('pages/invite', 'POST', { key, stop: code }, true) as { invites: Invite[] }).invites; }
  async invites(key: string): Promise<Invite[]> { return (await this.call('pages/invites', 'POST', { key }, true) as { invites: Invite[] }).invites; }
  async member(key: string, code: string, change: { allow?: boolean; role?: 'manager' | 'agent'; remove?: boolean }): Promise<Inbox> { return this.call('pages/member', 'POST', { key, code, ...change }, true); }
  async setStatus(who: Who, change: { status?: TeamStatus; most?: number; name?: string }): Promise<Inbox> { return this.call('pages/status', 'POST', { ...who, ...change }, true); }
  async join(code: string, name: string): Promise<{ business: string; page: string; isWaiting: boolean; isOwner?: boolean }> { return this.call('pages/join', 'POST', { code, name }, true); }
  async work(): Promise<WorkPlace[]> { return (await this.call('pages/work', 'POST', {}, true) as { places: WorkPlace[] }).places; }
  /** Pages people can find, and a customer's chat with one. */
  async searchPages(body: { query: string; lat?: number; lon?: number }): Promise<PublicPage[]> { return (await this.call('pages/search', 'POST', body, true) as { pages: PublicPage[] }).pages; }
  async page(id: string): Promise<PublicPage> { return (await this.call('pages/get', 'POST', { id }, true) as { page: PublicPage }).page; }
  async followPage(id: string, on: boolean): Promise<PublicPage> { return (await this.call('pages/follow', 'POST', { id, on }, true) as { page: PublicPage }).page; }
  async writeTo(id: string, name: string, text: string, kind?: 'booking'): Promise<CustomerChat> { return this.call('pages/send', 'POST', { id, name, text, kind }, true); }
  async myPageChats(): Promise<MyPageChat[]> { return (await this.call('pages/chats', 'POST', {}, true) as { chats: MyPageChat[] }).chats; }
  /** Seats for one time of a showing: those gone to others, and this customer's own. */
  async pageSeats(id: string, time: string): Promise<{ taken: string[]; mine: string[] }> { return this.call('pages/seats', 'POST', { id, time }, true); }
  /** Asks for seats; they're held while the business confirms in the chat. */
  async bookSeats(body: { id: string; time: string; seats?: string[]; tickets?: number; name: string; when: string }): Promise<CustomerChat & { held?: string[]; tickets?: number }> { return this.call('pages/book', 'POST', body, true); }
  async releaseSeats(who: Who, chat: string): Promise<Thread> { return this.call('pages/release', 'POST', { ...who, chat }, true); }
  async pageStats(who: Who, days: 7 | 30): Promise<BusinessStats> { return this.call('pages/stats', 'POST', { ...who, days }, true); }
  async seatBookings(who: Who): Promise<SeatBookingTime[]> { return (await this.call('pages/seatbook', 'POST', who, true) as { times: SeatBookingTime[] }).times; }
  /** Posts to followers: now, or at a time ahead. AI checks each first. */
  async postToFollowers(who: Who, post: { text: string; picture?: string; at?: number }): Promise<FollowerPost[]> { return (await this.call('pages/post', 'POST', { ...who, ...post }, true) as { posts: FollowerPost[] }).posts; }
  async followerPosts(who: Who): Promise<FollowerPost[]> { return (await this.call('pages/posts', 'POST', who, true) as { posts: FollowerPost[] }).posts; }
  async cancelPost(who: Who, post: string): Promise<FollowerPost[]> { return (await this.call('pages/unpost', 'POST', { ...who, post }, true) as { posts: FollowerPost[] }).posts; }
  /** Posts from businesses this phone follows. */
  async updates(): Promise<Update[]> { return (await this.call('pages/updates', 'GET', undefined, true) as { updates: Update[] }).updates; }
  async chatWith(id: string): Promise<CustomerChat> { return this.call('pages/chat', 'POST', { id }, true); }
  // Community groups: see server/groups.mjs.
  /** Your own small picture, which the people you chat with see; null removes it. */
  async setMyPhoto(picture: string | null, full?: string): Promise<{ ok: true }> { return this.call('me/photo', 'POST', { picture, full }, true); }
  /** The friend's picture, sharp, from your one-to-one chat with them. */
  /** An error from this phone, with no personal details, so it can be fixed. */
  async reportCrash(note: unknown) { return this.call('crash', 'POST', note, true); }
  async fullPhoto(id: string): Promise<string> { return (await this.call('groups/full-photo', 'POST', { id }, true) as { picture: string }).picture; }
  async myGroups(): Promise<Group[]> { return (await this.call('groups/mine', 'GET', undefined, true) as { groups: Group[] }).groups; }
  async findGroups(query: string, kind?: GroupKind): Promise<Group[]> { return (await this.call('groups/find', 'POST', { query, kind }, true) as { groups: Group[] }).groups; }
  async createGroup(body: { name: string; kind: GroupKind; about: string; city?: string; isPublic: boolean; picture?: string; myName: string }): Promise<Group> { return (await this.call('groups/create', 'POST', body, true) as { group: Group }).group; }
  async getGroup(body: { id?: string; invite?: string }): Promise<Group> { return (await this.call('groups/get', 'POST', body, true) as { group: Group }).group; }
  async joinGroup(body: { id?: string; invite?: string; myName: string }): Promise<GroupChat> { return this.call('groups/join', 'POST', body, true); }
  async leaveGroup(id: string) { await this.call('groups/leave', 'POST', { id }, true); }
  /** The chat, or `undefined` when it hasn't changed since the copy named `known`. */
  async groupMessages(id: string, myName: string, known?: string): Promise<GroupChat | undefined> {
    const answer = await this.call('groups/messages', 'POST', { id, myName, ...(known && { known }) }, true) as GroupChat & { same?: boolean };
    return answer.same ? undefined : answer;
  }
  async sendToGroup(body: { id: string; text: string; picture?: string; file?: { name: string; data: string }; replyTo?: string; gif?: { url: string; width: number; height: number }; voice?: { audio: string; seconds: number; bars: number[] }; isForwarded?: boolean }): Promise<GroupChat> { return this.call('groups/send', 'POST', body, true); }
  /** Messages I've set to send later in a chat, which only I see until they send. */
  async scheduledIn(id: string): Promise<{ scheduled: { id: string; text: string; at: number; kind?: 'message' | 'reminder'; tellMe?: boolean }[] }> { return this.call('groups/scheduled', 'POST', { id }, true); }
  async schedule(body: { id: string; text: string; at: number; kind?: 'message' | 'reminder'; tellMe?: boolean }): Promise<{ scheduled: { id: string; text: string; at: number; kind?: 'message' | 'reminder'; tellMe?: boolean }[] }> { return this.call('groups/schedule', 'POST', body, true); }
  async reschedule(body: { id: string; scheduled: string; text?: string; at?: number; kind?: 'message' | 'reminder'; tellMe?: boolean }): Promise<{ scheduled: { id: string; text: string; at: number; kind?: 'message' | 'reminder'; tellMe?: boolean }[] }> { return this.call('groups/reschedule', 'POST', body, true); }
  async unschedule(body: { id: string; scheduled: string }): Promise<{ scheduled: { id: string; text: string; at: number; kind?: 'message' | 'reminder'; tellMe?: boolean }[] }> { return this.call('groups/unschedule', 'POST', body, true); }
  /** What someone said, read by AI into the message to send and when. */
  async readScheduleWords(body: { text: string; to: string; offset: number }): Promise<{ message: string; isReminder?: boolean; day?: string; time?: string; at?: number }> { return this.call('groups/schedule/read', 'POST', body, true); }
  /** Edit or unsend my message, react to any (the same emoji again takes it back), or hide one just for me. */
  async changeGroupMessage(body: { id: string; message: string; action: 'edit' | 'unsend' | 'react' | 'hide'; text?: string; emoji?: string }): Promise<GroupChat> { return this.call('groups/change', 'POST', body, true); }
  /** Huddle AI in a chat, for me alone: a day's summary (today unless I pick one), a question, or a reply to send. */
  async askChat(body: { id: string; kind: 'summary' | 'ask' | 'reply' | 'write'; question?: string; day?: string; offset: number; language: string; history?: { asked: string; answer: string }[] }): Promise<{ text: string; day?: string; count: number }> { return this.call('groups/ask', 'POST', { ...body, country: this.settings.country?.() }, true); }
  async groupPrivacy(body: { hidesSeen?: boolean; hidesReads?: boolean }): Promise<{ ok: true }> { return this.call('groups/privacy', 'POST', body, true); }
  /** Documents in private chats, kept on Huddle's server. */
  async putFile(name: string, data: string): Promise<{ fileID: string; name: string; size: number }> { return (await this.call('files/put', 'POST', { name, data }, true) as { file: { fileID: string; name: string; size: number } }).file; }
  async getFile(fileID: string): Promise<{ name: string; data: string }> { return this.call('files/get', 'POST', { fileID }, true); }
  async groupFile(id: string, message: string): Promise<{ name: string; data: string }> { return this.call('groups/file', 'POST', { id, message }, true); }
  async groupMembers(id: string): Promise<GroupMember[]> { return (await this.call('groups/members', 'POST', { id }, true) as { members: GroupMember[] }).members; }
  async editGroup(body: { id: string; name?: string; about?: string; city?: string; isPublic?: boolean; picture?: string | null }): Promise<Group> { return (await this.call('groups/edit', 'POST', body, true) as { group: Group }).group; }
  async groupAdmin(body: { id: string; action: 'remove' | 'admin' | 'unadmin' | 'delete'; member?: string; message?: string }): Promise<GroupChat> { return this.call('groups/admin', 'POST', body, true); }
  async groupChoose(body: { id: string; isMuted?: boolean; block?: string; unblock?: string }): Promise<GroupChat> { return this.call('groups/choose', 'POST', body, true); }
  async reportGroupMessage(id: string, message: string): Promise<{ isHidden: boolean }> { return this.call('groups/report', 'POST', { id, message }, true); }
  async groupTrips(id: string): Promise<GroupTrip[]> { return (await this.call('groups/trips', 'POST', { id }, true) as { trips: GroupTrip[] }).trips; }
  async postGroupTrip(body: { id: string; day: string; from: string; to: string; flight?: string; text: string; tag: TripTag }): Promise<GroupTrip[]> { return (await this.call('groups/trip', 'POST', body, true) as { trips: GroupTrip[] }).trips; }
  // The Prediction game in a group: see server/groups.mjs.
  async predictions(id: string): Promise<PredictionBoard> { return this.call('groups/predictions', 'POST', { id }, true); }
  async askPrediction(body: { id: string; question: string; options: string[]; closesAt: number }): Promise<PredictionBoard> { return this.call('groups/predict', 'POST', body, true); }
  async guessPrediction(id: string, question: string, option: number): Promise<PredictionBoard> { return this.call('groups/guess', 'POST', { id, question, option }, true); }
  async answerPrediction(id: string, question: string, option: number): Promise<PredictionBoard> { return this.call('groups/answer', 'POST', { id, question, option }, true); }
  async removePrediction(id: string, question: string): Promise<PredictionBoard> { return this.call('groups/unpredict', 'POST', { id, question }, true); }
  // Splits: bills shared in a chat. See server/splits.mjs.
  async splits(id: string, currency?: string): Promise<SplitsView> { return this.call('splits/view', 'POST', { id, currency }, true); }
  async addSplit(id: string, expense: BillDraft): Promise<SplitsView> { return this.call('splits/add', 'POST', { id, expense }, true); }
  async editSplit(id: string, expense: string, changes: BillDraft): Promise<SplitsView> { return this.call('splits/edit', 'POST', { id, expense, changes }, true); }
  async removeSplit(id: string, expense: string): Promise<SplitsView> { return this.call('splits/remove', 'POST', { id, expense }, true); }
  async restoreSplit(id: string, expense: string): Promise<SplitsView> { return this.call('splits/restore', 'POST', { id, expense }, true); }
  async settleSplit(body: { id: string; from: string; to: string; amount: number; how: PaidHow; day?: string }): Promise<SplitsView> { return this.call('splits/settle', 'POST', body, true); }
  async rejectPayment(id: string, payment: string): Promise<SplitsView> { return this.call('splits/reject', 'POST', { id, payment }, true); }
  async unpayPayment(id: string, payment: string): Promise<SplitsView> { return this.call('splits/unpay', 'POST', { id, payment }, true); }
  async remindSplit(id: string, person: string): Promise<SplitsView> { return this.call('splits/remind', 'POST', { id, person }, true); }
  async splitSettings(id: string, settings: { currency?: string; simplify?: boolean }): Promise<SplitsView> { return this.call('splits/settings', 'POST', { id, ...settings }, true); }
  async mySplits(): Promise<MySplits> { return this.call('splits/mine', 'POST', {}, true); }
  async askSplits(body: { id: string; text: string; draft?: BillDraft; offset: number; language: string }): Promise<SplitAsk> { return this.call('splits/ask', 'POST', body, true); }
  async readReceipt(picture: string): Promise<Receipt> { return this.call('splits/receipt', 'POST', { picture }, true); }
  async partyRounds(id: string): Promise<import('../screens/PartyGames.tsx').Rounds> { return this.call('groups/rounds', 'POST', { id }, true); }
  async startRound(body: Record<string, unknown> & { id: string }): Promise<import('../screens/PartyGames.tsx').Rounds> { return this.call('groups/round', 'POST', body, true); }
  async playRound(body: Record<string, unknown> & { id: string; round: string }): Promise<import('../screens/PartyGames.tsx').Rounds> { return this.call('groups/play', 'POST', body, true); }
  async removeRound(id: string, round: string): Promise<import('../screens/PartyGames.tsx').Rounds> { return this.call('groups/unround', 'POST', { id, round }, true); }
  async setGroupGames(id: string, isOff: boolean): Promise<PredictionBoard> { return this.call('groups/games', 'POST', { id, isOff }, true); }
  async removeGroupTrip(id: string, trip: string): Promise<GroupTrip[]> { return (await this.call('groups/untrip', 'POST', { id, trip }, true) as { trips: GroupTrip[] }).trips; }
  /** Deletes this person's account and everything the server keeps about them. */
  async deleteAccount(): Promise<{ ok: true }> { return this.call('account/delete', 'POST', {}, true); }
  /** Texts a sign-in code; without Twilio keys the server answers a test code to show instead. */
  async sendPhoneCode(phone: string): Promise<{ testCode?: string; isReal: boolean }> { return this.call('phone/send', 'POST', { phone }, true); }
  async checkPhoneCode(phone: string, code: string): Promise<{ ok: true; friends: Friends }> { return this.call('phone/check', 'POST', { phone, code }, true); }
  async contactsOnHuddle(hashes: string[]): Promise<(Friend & { hash: string })[]> { return (await this.call('friends/contacts', 'POST', { hashes }, true) as { people: (Friend & { hash: string })[] }).people; }
  async setFindable(findable: boolean): Promise<Friends> { return this.call('friends/findable', 'POST', { findable }, true); }
  async friends(): Promise<Friends> { return this.call('friends', 'GET', undefined, true); }
  async setUsername(username: string, name: string): Promise<Friends> { return this.call('friends/name', 'POST', { username, name }, true); }
  async findPeople(query: string): Promise<Friend[]> { return (await this.call('friends/find', 'POST', { query }, true) as { people: Friend[] }).people; }
  async addFriend(to: { username?: string; link?: string }): Promise<Friends> { return this.call('friends/add', 'POST', to, true); }
  async answerFriend(username: string, accept: boolean): Promise<Friends> { return this.call('friends/answer', 'POST', { username, accept }, true); }
  async removeFriend(username: string): Promise<Friends> { return this.call('friends/remove', 'POST', { username }, true); }
  async blockPerson(username: string): Promise<Friends> { return this.call('friends/block', 'POST', { username }, true); }
  /** Message yourself: your own chat, made the first time it's opened. */
  async selfChat(): Promise<GroupChat> { return this.call('groups/self', 'POST', {}, true); }
  async friendChat(username: string): Promise<GroupChat> { return this.call('friends/chat', 'POST', { username }, true); }
  async friendGroup(name: string, usernames: string[], picture?: string): Promise<Group> { return (await this.call('friends/group', 'POST', { name, usernames, ...(picture && { picture }) }, true) as { group: Group }).group; }
  /** Calls between friends: ring by username, or the other person in a chat between two. */
  async startCall(to: { username?: string; chat?: string; group?: string }, isVideo: boolean): Promise<{ id: string; state: CallState; isBusy?: boolean }> { return (await this.call('calls/start', 'POST', { ...to, isVideo }, true) as { call: { id: string; state: CallState; isBusy?: boolean } }).call; }
  /** Keeps this phone's push address on the server, so messages and calls notify it. */
  async pushOn(token: string, hidesPreviews: boolean, language: string) { await this.call('push/token', 'POST', { token, hidesPreviews, language }, true); }
  /** This phone stops getting notifications, as on signing out. */
  /** Why this phone couldn't get notifications, for the server's log: no number or name, just the reason. */
  async pushProblem(why: string) { await this.call('push/problem', 'POST', { why }, true); }
  /** This iPhone's VoIP address, so a friend's call rings with iPhone's own call screen. */
  async voipOn(token: string) { await this.call('push/voip', 'POST', { token }, true); }
  async pushOff(token: string) { await this.call('push/off', 'POST', { token }, true); }
  async ringingCalls(): Promise<CallRecord[]> { return (await this.call('calls/ringing', 'GET', undefined, true) as { calls: CallRecord[] }).calls; }
  async callState(id: string): Promise<CallRecord> { const answer = await this.call('calls/state', 'POST', { call: id }, true) as { call: CallRecord; media?: CallRecord['media'] }; return { ...answer.call, ...(answer.media && { media: answer.media }) }; }
  async answerCall(id: string): Promise<CallRecord> { const answer = await this.call('calls/answer', 'POST', { call: id }, true) as { call: CallRecord; media?: CallRecord['media'] }; return { ...answer.call, ...(answer.media && { media: answer.media }) }; }
  async declineCall(id: string): Promise<CallRecord> { return (await this.call('calls/decline', 'POST', { call: id }, true) as { call: CallRecord }).call; }
  async endCall(id: string): Promise<CallRecord> { return (await this.call('calls/end', 'POST', { call: id }, true) as { call: CallRecord }).call; }
  async callHistory(): Promise<CallRecord[]> { return (await this.call('calls', 'GET', undefined, true) as { calls: CallRecord[] }).calls; }
  async directChat(id: string, member: string): Promise<GroupChat> { return this.call('groups/direct', 'POST', { id, member }, true); }
  async referral(): Promise<Referral> { return (await this.call('referral', 'GET', undefined, true) as { referral: Referral }).referral; }
  async useReferral(code: string): Promise<{ referral: Referral } | { problem: string }> {
    try { return await this.call('referral/use', 'POST', { code }, true) as { referral: Referral }; }
    catch (error) { return { problem: (error as { code?: string }).code ?? 'request' }; }
  }
  async createAd(body: Record<string, unknown>): Promise<Ad> { return (await this.call('ads', 'POST', body, true) as { ad: Ad }).ad; }
  async myServerAds(): Promise<Ad[]> { const found = await this.call('ads/mine', 'GET', undefined, true) as { ads?: Ad[] }; return found.ads ?? []; }
  async adReach(body: { area: AdArea; interest?: string; language?: string }): Promise<{ people?: number; few?: boolean }> { return this.call('ads/reach', 'POST', body, true); }
  async adEvents(events: { ad: string; kind: 'view' | 'tap' | 'follow' | 'hide'; city?: string }[]) { await this.call('ads/events', 'POST', { events }, true); }
  async stopAd(id: string) { await this.call('ads/remove', 'POST', { id }, true); }
  /** Anonymous feature counts for Huddle's owner: see core/usage.ts. */
  async usage(body: { events: Record<string, number>; since: string; isNew?: boolean }) { await this.call('usage', 'POST', body, true); }
  async dealStats(events: DealEvent[], country: string, near?: { city?: string; region?: string }): Promise<Record<string, number>> {
    const found = await this.call('reviews/stats', 'POST', { events, country, ...(near && { near }) }, true) as { looking?: Record<string, number> };
    return found.looking && typeof found.looking === 'object' ? found.looking : {};
  }
  /** A vote in a Reviews poll, sent once and final. Answers everyone's totals for the options shown, by title. */
  async pollVote(body: PollAsk & { option: string; place?: { city?: string; region?: string; country?: string }; counts: boolean }): Promise<PollTotals> {
    return totalsOf(await this.call('reviews/vote', 'POST', body, true));
  }
  /** Everyone's totals in a Reviews poll, and this person's vote if they voted. */
  async pollTotals(body: PollAsk): Promise<PollTotals> { return totalsOf(await this.call('reviews/poll', 'POST', body, true)); }
  /** How many people looked at these items today, for those with at least 20. */
  async dealsLooking(items: DealEvent[], country: string): Promise<Record<string, number>> {
    const found = await this.call('reviews/looking', 'POST', { items, country }, true) as { looking?: Record<string, number> };
    return found.looking && typeof found.looking === 'object' ? found.looking : {};
  }
  /** A product typed in Reviews search, spelled right, with its price at up to 6 stores, cheapest first, and similar ones. */
  async productSearch(query: string, place?: RoughPlace, isListed = false): Promise<ProductFound> {
    return this.call('reviews/product', 'POST', { query, place, ...(isListed && { isListed }) }, isListed) as Promise<ProductFound>;
  }
  async reviewItems(category: string, place?: RoughPlace, brand?: string, languages?: string[], country?: string): Promise<WebItem[]> {
    const found = await this.call('reviews/items', 'POST', { category, place, brand, languages, country }, true) as { items?: WebItem[] };
    return Array.isArray(found.items) ? found.items : [];
  }

  async events(ask: EventAsk, at: { latitude: number; longitude: number } | undefined, place?: RoughPlace, quiet = false): Promise<LiveEvent[]> {
    return (await this.call('events', 'POST', { what: ask.what, near: ask.near, ...timesOf(ask), at, place }, quiet)).events;
  }

  /** The app's screens in one more language. The first person to pick it waits a minute or two. */
  async words(language: string): Promise<Record<string, string>> {
    for (let tries = 0; tries < 8; tries++) {
      const { isReady, words } = await this.call('words', 'POST', { language });
      if (isReady) return words;
    }
    throw new ServerProblem('translate');
  }

  /** AI's suggested changes to a doc, checked against the version the person is looking at. Nothing is saved here. */
  async editDoc(content: DocContent, ask: string, language: string): Promise<DocEdit> {
    const { output } = await this.call('doc', 'POST', { kind: content.kind, title: content.title, rows: content.rows, ask, language }) as { output: DocOutput };
    return { summary: String(output.summary ?? '').slice(0, 160), changes: changesFrom(content, output.changes ?? []) };
  }

  /** What was said in a recording, for phones without their own speech recognizer. */
  /** This person's booking records, kept on Huddle's server. */
  async loadBookings(): Promise<unknown[]> { return (await this.call('bookings', 'GET')).bookings ?? []; }
  async keepBookings(bookings: unknown[]): Promise<void> { await this.call('bookings', 'POST', { bookings }); }
  /** With no language, any language is detected, such as a friend's voice message in Telugu. */
  async hear(audio: string, format: string, language?: Language): Promise<string> { return (await this.call('hear', 'POST', { audio, format, ...(language && { language }) })).text ?? ''; }

  /** Answers a question about past chats from only the messages found for it. */
  async recall(question: string, lines: { chat: string; isMe: boolean; day: string; text: string }[], language: Language): Promise<string> { return (await this.call('recall', 'POST', { question, lines, language })).text; }

  /** The person's own Huddle AI asking a business's system. Each question counts as one of their answers; the business never pays for them. */
  readonly deskFor = (business: string): Desk => (action, body) => this.call(`business/${business}/${action}`, 'POST', body);

  /** `where` is the city and state for a few stories near the person, nothing finer. */
  async news(topic: string, language: string, country?: string, focus?: string, where?: NewsWhere): Promise<News> { return (await this.call('news', 'POST', { topic, language, country, ...(focus && { focus }), ...where })).card; }
  /** One article in a few points, in the person's language. `isUnreadable` when its site doesn't give the page to apps. */
  async newsSummary(url: string, language: string, topic: string): Promise<{ points: string[]; isUnreadable?: boolean }> { return this.call('news/summary', 'POST', { url, language, topic }); }
  /** A card's stories as one short read, each line with the story it's from. */
  async newsDigest(topic: string, language: string, country?: string, focus?: string, where?: NewsWhere): Promise<{ lines: { text: string; source: string; url: string }[] }> {
    return this.call('news/digest', 'POST', { topic, language, country, ...(focus && { focus }), ...where });
  }

  /** Simple requests are handled on the phone, for free. Only the rest goes to Claude. */
  readonly assistant: Understander = {
    ask: async (question, history, language): Promise<Answer | MoviesWanted> => {
      // AI reads every question and says what the person wants; the app only gives that its shape, such as a list of
      // movies or places. So "a review of Kalki" gets reviews, not showtimes, and "king movie near me" gets showtimes, not hotels.
      try {
        const { output } = await this.call('ask', 'POST', { question, history, language, today: dayOf(new Date()), spoken: !!this.settings.isSpoken?.(), country: this.settings.country?.() }) as { output: AskOutput };
        return answerFrom(output, question, language);
      } catch (error) {
        // With no answer from the server, the phone's own word rules still help with plain requests.
        const simple = await huddleAssistant.ask(question, history, language);
        if (simple.kind !== 'text' && !asksAbout(question)) return simple;
        throw error;
      }
    },
    replies: (history) => huddleAssistant.replies(history),
  };
}

/** The city and state a news card's few local stories are from. */
export type NewsWhere = { city?: string; region?: string };

/** One thing done with a deal or product in Reviews: shown, opened, tapped to buy or shared. Only what the item is, never who. */
export type PollAsk = { poll: { id: string; category: string; question: string; about?: string }; shown: string[] };
export type PollTotals = { counts: Record<string, number>; mine?: string };
const totalsOf = (found: unknown): PollTotals => {
  const { counts, mine, error } = (found ?? {}) as { counts?: unknown; mine?: unknown; error?: unknown };
  if (typeof error === 'string') throw new ServerProblem('poll');
  return { counts: counts && typeof counts === 'object' ? counts as Record<string, number> : {}, ...(typeof mine === 'string' && { mine }) };
};
export type DealEvent = { kind?: 'seen' | 'opened' | 'buy' | 'shared'; id: string; item: { category: string; title: string; brand?: string; store?: string } };

/** A store's price for a product: the store, the price now, the usual price if on sale, and its page. */
export type Offer = { store: string; price: string; wasPrice?: string; link: string };
/** One of the products found for a brand or a kind of thing, with one store's price. */
export type ProductChoice = { title: string; brand?: string; category: 'Beauty' | 'Footwear' | 'Phones' | 'Tech' | 'Cars' | 'Products'; about?: string; store: string; price: string; wasPrice?: string; link: string; image?: string };
export type ProductFound = { isProduct: false; /** For a brand or a kind of thing, such as "cologne": the products to pick from. */ choices?: ProductChoice[] } | {
  isProduct: true; title: string; brand?: string; category: 'Beauty' | 'Footwear' | 'Phones' | 'Tech' | 'Cars' | 'Products'; about?: string; image?: string;
  /** Cheapest first. */ offers: Offer[]; similar: { title: string; brand?: string; store?: string; price?: string; link: string }[];
};

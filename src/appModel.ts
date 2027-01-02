import { addUse, countUse, setUsageCounter, usageDay, type Feature } from './core/usage.ts';
import { AppState } from 'react-native';
import { androidCalls, phoneCalls } from '../modules/huddle-calls/index.ts';
import type { TalkInbox } from './core/movieTalk.ts';
import type { LiveMovies } from './core/liveMovies.ts';
import { buyLinkOf, cleanUpEveryMs, missingPictures, withoutUncheckedPictures, withoutUnreleasedBuys, likedChipsIn, noLikes, type ReviewLikes, needsSummary, pollTitles, refreshSlot, reviewCategories, summaryAsk, summaryFrom, type ReviewCategory, type ReviewData, type ReviewItem, type ReviewPoll } from './core/reviews.ts';
import { LocalReviewSource, withoutSamples, type ReviewSource } from './core/reviewSource.ts';
import { dayKey, roomsFor, roomsLeft, type RoomCounts } from './core/hotels.ts';
import { dateIn, dateLimits, dueToday, tidyDate, wishAsk, type PendingWish, type SavedDate } from './core/savedDates.ts';
import { referralProblem, tidyCode, type Referral } from './core/referral.ts';
import { hearsOverSpeech, listen } from './voice';
import { onNotificationTap, pushAddress, setBadge, setUpNotifications, type PushData } from './push';
import { mouthFor } from './speak.ts';
import { lineOf, recallIn, taggedIn } from './core/recall.ts';
import { missedSince } from './core/calls.ts';
import type { ChatLink } from './core/aiChat.ts';
import { readable, spokenAnswer, spokenBody } from './core/spoken.ts';
import { Talk, type EarEvents } from './core/talk.ts';
import { ShopChat, shopBooking } from './core/shops.ts';
import { AirlineChat, flightBooking } from './core/airline.ts';
import { Bookings, bookingAskIn, isProposal, type InboxEntry, type MyBooking } from './core/bookings.ts';
import { useSyncExternalStore } from 'react';
import type { Region } from './core/countries.ts';
import { AIChat, fitStatus, polishAsk, rewriteAsk, statusAsk } from './core/aiChat.ts';
import { pageBody, type MyPageChat, type PublicPage, type Who, type WorkPlace } from './core/pages.ts';
import { huddleAssistant, localAnswer, withFinders, type Answer } from './core/assistant.ts';
import { answersLeft, count, countryOf, countsFor, pricesIn, searchPacks, topUpAnswers, usageToday, type AIUse, type CountryPrices, type Period, type SearchPack } from './core/aiLimit.ts';
import { businessChats, businessFor, type AnyBusinessChat, type BusinessAccount } from './core/directory.ts';
import { answerFromListings, applyLive, asksAbout, listingText, milesBetween, sampleListings, sampleLiveSource, samplePoint, withLocation, type Listing, type ListingReply, type Point } from './core/listing.ts';
import { adsFor, endOf, interestsOf, isInArea, isRunning, sampleAds, sampleVideoAds, usualAdChoices, videoAdsFor, type Ad, type AdAction, type AdRun, type AdArea, type AdChoices, type AdHours, type Audience, type Here, seenOnce } from './core/ads.ts';
import { groupRequestIn, groupSearchIn, tidyGroupName } from './core/groupName.ts';
import type { Group } from './core/groups.ts';
import { muteLengths, type ChatCommand, type MuteLength } from './core/chatCommands.ts';
import { addLanguage, defaultLanguage, hasLanguage, isBuiltIn, localeOf, nameOf, nativeNameOf, showLanguage, t, translate, type Language } from './core/language.ts';
import { languageRequestIn } from './core/languageRequest.ts';
import { commandIn, isSameName, languageOf } from './core/understand.ts';
import { demoFriends, demoHistory } from './core/demoFriend.ts';
import { hasTestData } from './testData.ts';
import { defaultTopics, placeLabel, type News, type NewsPlace, type Topic } from './core/news.ts';
import { makeID } from './core/room.ts';
import type { DocContent } from './core/docs.ts';
import { ChatSession } from './core/session.ts';
import { liveTransport, localTransport } from './core/transport.ts';
import { deleteVideo, keepVideo, wasKept } from './adVideos.ts';
import { exactLocation, roughLocation, roughPlace, watchLocation } from './roughLocation.ts';
import { showDayIn } from './core/catalog.ts';
import { sampleEvents, type EventAsk, type LiveEvent } from './core/events.ts';
import { samplePlaces, type Place, type PlaceAsk } from './core/places.ts';
import { AIServer, ServerProblem, type DealEvent, type NewsWhere, type ProductFound } from './core/aiServer.ts';
import { forgetClaudeKey, load, save, serverPassStore, serverURL, wipeAll } from './storage.ts';
import { deletePhoto, photoURI } from './postMedia.ts';
import { showMyPhoto } from './ui/myPhoto.ts';
import { deleteMedia, type Media } from './postMedia.ts';
import { tidySong, toggleSavedSong, type Song } from './core/music.ts';
import type { PostWords } from './core/postWords.ts';

export type Tab = 'chats' | 'live' | 'status' | 'calls' | 'ai' | 'you';
/** `country` is where the person said they're from. It sets the prices they see. */
export type Profile = { id: string; name: string; phone: string; country?: string; /** The country picked when signing up, which sets Huddle's prices for good, even after moving the setting or travelling. */ priceCountry?: string; /** The person's own picture, a file in the app's folder. */ photo?: string };
export type LiveRoom = { server: string; code: string };
/** A deal, release or review shared to Status: what it is, its photo, and the price or the stars given. */
export type PostCard = { itemId: string; title: string; category: string; image?: string; price?: string; wasPrice?: string; store?: string; stars?: number; review?: string; rating?: number };
export type Post = { id: string; text: string; at: number; source?: string; /** A photo or video, kept in the app's folder. */ media?: Media; /** The article a posted story came from. */ url?: string; card?: PostCard; /** A song on it, as in Instagram: its preview plays while friends watch. */ song?: Song; /** Words put on a photo or video, each where it was dragged. */ words?: PostWords[]; /** A text status's font, from statusFonts. */ font?: string; /** A text status's background, from statusBackgrounds. */ background?: string; /** Where a text status's words were dragged, as shares of its frame. */ textAt?: { x: number; y: number } };
/** Kept on this phone. The friend isn't told. `mutedUntil: null` means always. */
type ChatChoices = { mutedUntil?: number | null; isArchived?: boolean };
type AIChoices = { /** Missing until the person chooses. */ readsChats?: boolean; privateIdeas: boolean; /** Counts, with no name, what's shown, opened and bought in Reviews. On unless turned off. */ helpsReviews?: boolean; /** Counts, with no name, which parts of Huddle are used. On unless turned off. */ helpsHuddle?: boolean };

const isGroupAsk = (text: string) => /\b(groups?|grupos?|grupp[oi]|community|communities|comunidad|comunità)\b/i.test(text) || /గ్రూప్|ग्रुप|समूह/.test(text);

type SavedPlace = { home: string; dropoff?: string; region?: Region };

/** How long a status update stays up. */
export const statusMs = 24 * 3_600_000;
export const isLivePost = (post: Pick<Post, 'at'>, now: number) => now - post.at < statusMs;

/** How many businesses one person can run from one phone. */
export const mostBusinesses = 10;

/** A page in Groups. */
export type GroupPage = { name: 'find'; kind?: import('./core/groups.ts').GroupKind; search?: string } | { name: 'create'; name_?: string } | { name: 'join' } | { name: 'new-chat' } | { name: 'add-friend' } | { name: 'name-group'; usernames: string[] } | { name: 'chat'; id: string } | { name: 'info'; id: string } | { name: 'trips'; id: string } | { name: 'trip'; id: string } | { name: 'games'; id: string } | { name: 'predict'; id: string } | { name: 'splits'; id: string; draft?: import('./core/splits.ts').BillDraft; history?: boolean } | { name: 'my-splits' } | { name: 'party'; id: string; kind: import('./core/partyGames.ts').PartyKind };

class AppModel {
  isLoaded = false;
  profile?: Profile;
  liveRoom?: LiveRoom;
  sessions: ChatSession[] = [];
  tab: Tab = 'chats';
  openChatID?: string;
  /** What AI is doing while the person waits, such as "Finding showtimes near you…". */
  aiStep?: string;
  showsSettings = false;
  showsPlans = false;
  /** Huddle's own AI is paused for everyone: out of credit, or the day's dollars are spent. A banner says so. */
  aiPaused = false;
  /** The person's own AI answers or searches ran out: a note at the top, which opens the plans when tapped. */
  aiOutNote = false;
  private savedUse?: AIUse;
  /** Keeps message text off the chat list. */
  hidesPreviews = false;
  /** This person's invite code, how their invites are doing, and their Huddle credit, from Huddle's server. */
  referral?: Referral;
  /** A friend's code from an invite link, shown in the Invite sheet to use with one tap. */
  pendingInvite?: string;
  async loadReferral() {
    if (!this.aiServer || !this.profile) return;
    try { this.referral = await this.aiServer.referral(); this.changed(); } catch { /* shown as loading */ }
  }
  /** Uses a friend's invite code. Returns why it can't be used, if it can't. */
  async useInviteCode(typed: string): Promise<string | undefined> {
    if (!this.aiServer) return 'Invite codes need Huddle’s server.';
    const answer = await this.aiServer.useReferral(tidyCode(typed));
    if ('problem' in answer) return referralProblem(answer.problem);
    this.referral = answer.referral;
    this.changed();
    return undefined;
  }
  /** Faint drawings behind messages, as in other chat apps. On unless the person turns them off. */
  chatDoodles = true;
  /** Friends' messages and voice messages in another language show in this person's language by themselves. */
  translatesChats = false;
  /** Which side the person's own messages sit on: the right, as in WhatsApp, unless they switch it. */
  myMessagesLeft = false;
  /** CineChat chat requests and private chats, as the server last said; the Live tab shows them and counts new requests. */
  liveInbox?: TalkInbox;
  setLiveInbox(inbox: TalkInbox | undefined) { this.liveInbox = inbox; this.changed(); }
  /** Fixes the spelling and grammar of words typed outside a chat, such as in CineChat. Nothing is sent. */
  async polishText(text: string): Promise<string | undefined> {
    const answer = await this.sessionSettings.assistant().ask(polishAsk(text), [], this.language);
    this.sessionSettings.answered?.(answer);
    const fixed = answer.kind === 'text' ? answer.text.trim().replace(/^<message>\s*|\s*<\/message>$/g, '') : '';
    return fixed || undefined;
  }
  /** AI's fixed or changed version of a chat message, or nothing if it couldn't. With no `how`, it fixes spelling and grammar. */
  async rewriteText(text: string, how?: string): Promise<string | undefined> {
    const answer = await this.sessionSettings.assistant().ask(how?.trim() ? rewriteAsk(text, how.trim()) : polishAsk(text), [], this.language);
    this.sessionSettings.answered?.(answer);
    const fixed = answer.kind === 'text' ? answer.text.trim().replace(/^<message>\s*|\s*<\/message>$/g, '') : '';
    return fixed || undefined;
  }
  /** Asks AI about a chat, privately: only this person sees the answer. `lines` are the chat's latest messages. */
  async askAboutChat(question: string, lines: { isMe: boolean; name: string; text: string }[]): Promise<string> {
    const history = lines.slice(-60).map((line) => ({ isMe: line.isMe, text: line.isMe ? line.text : `${line.name}: ${line.text}` }));
    const answer = await this.sessionSettings.assistant().ask(question, history, this.language);
    this.sessionSettings.answered?.(answer);
    return answer.kind === 'text' ? answer.text.trim() : t('AI couldn’t answer that here. Try asking another way.');
  }
  /** Writes or changes a business's text with AI, such as an ad or its About. Nothing is saved or sent until it's used. */
  async writeText(kind: import('./core/writeAsk.ts').WriteKind, how: string, typed: string, business: { name?: string; kind?: string }): Promise<string | undefined> {
    const { writeAsk, writtenFrom } = await import('./core/writeAsk.ts');
    const answer = await this.sessionSettings.assistant().ask(writeAsk(kind, how, typed, business, nameOf(this.language)), [], this.language);
    this.sessionSettings.answered?.(answer);
    return answer.kind === 'text' ? writtenFrom(kind, answer.text) : undefined;
  }
  /** Writes a status with AI: changes what was typed the way asked, or writes one from an idea. Nothing is posted. */
  async writeStatus(how: string, typed: string): Promise<string | undefined> {
    const answer = await this.sessionSettings.assistant().ask(statusAsk(how, typed, nameOf(this.language)), [], this.language);
    this.sessionSettings.answered?.(answer);
    const written = answer.kind === 'text' ? answer.text.trim().replace(/^<status>\s*|\s*<\/status>$/g, '').replace(/^["“]|["”]$/g, '').trim() : '';
    return written ? fitStatus(written) : undefined;
  }
  /** Writes or changes a dating bio with AI, from what the person gave. Nothing is saved until they save the profile. */
  async writeBio(ask: import('./core/datingBio.ts').BioAsk): Promise<string | undefined> {
    const { bioAsk, bioFrom } = await import('./core/datingBio.ts');
    const answer = await this.sessionSettings.assistant().ask(bioAsk(ask, nameOf(this.language)), [], this.language);
    this.sessionSettings.answered?.(answer);
    return answer.kind === 'text' ? bioFrom(answer.text) : undefined;
  }
  /** A live's title from AI: a new one for the topic, or a better version of what was typed. */
  async writeLiveTitle(topic: string | undefined, draft: string): Promise<string | undefined> {
    const { liveTitleAsk, liveTitleFrom } = await import('./core/liveTitle.ts');
    const answer = await this.sessionSettings.assistant().ask(liveTitleAsk(topic, draft, nameOf(this.language)), [], this.language);
    this.sessionSettings.answered?.(answer);
    return answer.kind === 'text' ? liveTitleFrom(answer.text) : undefined;
  }
  /** The host's "why this matters to me" line on a charity live, from AI. */
  async writeCharityWhy(charity: import('./core/charity.ts').Charity, draft: string): Promise<string | undefined> {
    const { charityWhyAsk, charityWhyLength } = await import('./core/charity.ts');
    const { fitStatus } = await import('./core/aiChat.ts');
    const { offApp } = await import('./core/dating.ts');
    const answer = await this.sessionSettings.assistant().ask(charityWhyAsk(charity, draft, nameOf(this.language)), [], this.language);
    this.sessionSettings.answered?.(answer);
    if (answer.kind !== 'text') return undefined;
    const text = fitStatus(answer.text.trim().replace(/^<line>\s*|\s*<\/line>$/g, '').replace(/^["“]|["”]$/g, '').trim(), charityWhyLength);
    return text && !offApp.test(text) ? text : undefined;
  }
  /** CineChat: people the person hid, and messages they reported, so neither shows again on this phone. */
  talkHidden: string[] = [];
  talkReported: string[] = [];
  /** Agreed to CineChat's rules, once. */
  talkAgreed = false;
  /** After the server deleted this person's CineChat data: what this phone kept about it goes too. */
  forgetTalk() {
    this.talkHidden = []; this.talkReported = []; this.talkAgreed = false; this.liveInbox = undefined;
    save('talkHidden', []); save('talkReported', []); save('talkAgreed', false);
    this.changed();
  }
  agreeToTalk() { this.talkAgreed = true; save('talkAgreed', true); this.changed(); }
  hideTalker(userId: string) { this.talkHidden = [...new Set([...this.talkHidden, userId])].slice(-500); save('talkHidden', this.talkHidden); this.changed(); }
  reportTalk(messageId: string) { this.talkReported = [...new Set([...this.talkReported, messageId])].slice(-500); save('talkReported', this.talkReported); this.changed(); }
  /** The language the person speaks to type in, such as 'te' or 'ta-IN'. Until chosen, Huddle's own language. */
  speechLanguage?: string;
  setSpeechLanguage(language: string) { this.speechLanguage = language; save('speechLanguage', language); this.changed(); }
  /** For phones without a recognizer: Huddle's server writes out the recording, in the language chosen to speak in. */
  get speechTranscribe() { return this.aiServer ? (audio: string, format: string) => this.aiServer!.hear(audio, format, this.speechLanguage ?? this.language) : undefined; }
  setMyMessagesLeft(isLeft: boolean) { this.myMessagesLeft = isLeft; save('myMessagesLeft.v2', isLeft); this.changed(); }
  /** A call with a friend, or with a business, which has only a name. */
  call?: { session?: ChatSession; name: string; isVideo: boolean; /** A real call with a friend, through Huddle's server. */ friend?: { callID: string; isOutgoing: boolean; username?: string; isGroup?: boolean } };
  /** A friend's call ringing on this phone now. */
  incomingCall?: import('./core/calls.ts').CallRecord;
  /** Real calls with friends, newest first, kept on the phone too. */
  callHistory: import('./core/calls.ts').CallRecord[] = [];
  /** Calls removed from the list on this phone, people starred, and when Calls was last opened. */
  callChoices: { hidden: string[]; starred: string[]; seenAt: number } = { hidden: [], starred: [], seenAt: 0 };
  /** The business that's open, and whether its page is over the chat. */
  businessID?: string;
  showsBusinessPage = false;
  findsBusinesses = false;
  businesses: AnyBusinessChat[] = [];
  /** My bookings: what this person booked, with seats, food and extras, to change or cancel. */
  showsBookings = false;
  /** The booking open in My bookings. */
  bookingCode?: string;
  showsGroups = false;
  /** The Reviews screen, and the item open on it. */
  showsReviews = false;
  reviewItemID?: string;
  /** The page open over the Live tab: CineChat, Star Live, Live Connect, or signing up to go live on one. */
  livePage?: 'cinechat' | 'golive' | 'stars' | 'star' | 'following' | 'me' | 'connect' | 'apply-connect' | 'apply-star' | 'call' | 'plans' | 'dating' | 'date' | 'host-plan';
  /** The tab open on Live's first page. Reels first: everyone's lives. */
  liveTab: 'stars' | 'reels' | 'connect' = 'reels';
  /** What the live screen is doing: connecting in a topic, online as a provider or star, or watching a live. */
  liveCall?: import('./screens/LiveCall.tsx').LiveCallStart;
  /** The star page open now, and the page it was opened from. */
  liveStar?: { id: string; name: string; from?: 'stars' | 'following' | 'me' };
  /** Movie and event languages the person cares about: their app language and every language chip they pick, plus English. */
  pickedLanguages: string[] = [];
  /** The movie languages the person chose themselves, if they did. Then only these show as chips and in searches. */
  movieLanguages?: string[];
  setMovieLanguages(names: string[]) {
    this.movieLanguages = names.length ? names : undefined;
    void save('movieLanguages', this.movieLanguages ?? null);
    this.changed();
  }
  get tasteLanguages(): string[] {
    if (this.movieLanguages?.length) return this.movieLanguages;
    const fromApp = ({ te: ['Telugu'], hi: ['Hindi'], es: ['Spanish'], it: ['Italian'] } as Record<string, string[]>)[this.language] ?? [];
    return [...new Set([...fromApp, ...this.pickedLanguages, 'English'])];
  }
  /** A movie language chip was picked, so it's one of theirs from now on. */
  pickLanguage(name: string) {
    if (this.pickedLanguages.includes(name)) return;
    this.pickedLanguages = [...this.pickedLanguages, name].slice(-4);
    void save('pickedLanguages', this.pickedLanguages);
  }
  /** Whether the AI tab shows its shortcuts. Unset until the person opens or closes them. */
  showsAIShortcuts?: boolean;
  /** What the person picked for Reviews' For you tab. */
  reviewLikes: ReviewLikes = noLikes;
  /** Whether Reviews shows For you rather than one category, kept when going back. */
  showsForYou = false;
  setShowsForYou(shows: boolean) { this.showsForYou = shows; this.changed(); }
  setReviewLikes(likes: ReviewLikes) { this.reviewLikes = likes; void save('reviewLikes', likes); this.changed(); void this.loadForYou(); }
  /** Fresh items for each liked category and chip, one after another. Each loads at most once per its window, like any category. */
  async loadForYou() {
    for (const category of this.reviewLikes.categories) {
      const chips = likedChipsIn(this.reviewLikes, category);
      if (!chips.length) await this.loadReviewItems(category);
      for (const chip of chips) await this.loadReviewItems(category, chip);
    }
  }
  setShowsAIShortcuts(shows: boolean) { this.showsAIShortcuts = shows; void save('showsAIShortcuts', shows); this.changed(); }
  /** The chip open in the Reviews list, such as Telugu or Sephora. */
  reviewChip?: string;
  showChip(chip?: string) { this.reviewChip = chip; }
  /** The category Reviews opens on. */
  reviewCategory: ReviewCategory = 'Movies';
  reviews: ReviewData = { items: [], reviews: [], replies: [], polls: [] };
  /** Sample reviews on this phone. A real backend implements the same ReviewSource. */
  private reviewSource: ReviewSource = new LocalReviewSource(this.reviews);
  /** Where Community groups opens: a new group with this name, a search, or one group. */
  groupStart?: { create?: string; search?: string; openID?: string };
  /** The person's groups and private trip chats, from Huddle's server, newest message first. */
  myGroups: Group[] = [];
  /** Your username, friends and friend requests, from Huddle's server. */
  friends?: import('./core/friends.ts').Friends;
  /** The pages open in Groups, last on top, so swiping back goes one page back. */
  groupPages: GroupPage[] = [];
  /** Where people this person books for live, kept only on this phone. */
  savedPlaces: Record<string, SavedPlace> = {};
  /** The person's own business on Huddle. */
  businessAccount?: BusinessAccount;
  /** The person's other businesses, when they run more than one. The open one is `businessAccount`. */
  otherBusinesses: BusinessAccount[] = [];
  showsBusinessAccount = false;
  connectsBusinessData = false;
  createsAd = false;
  /** What the person's own business put on Status. */
  private myAds: Ad[] = [];
  /** Businesses whose posts show in the row on top of Status. */
  follows: string[] = [];
  /** What Status shows first, such as the Huddle spot after posting a video there. */
  statusStart?: string;
  /** Just posted on Status: where the post shows, said once on the Status page. */
  adPosted?: 'followers' | 'paid';
  adChoices: AdChoices = usualAdChoices;
  chatChoices: Record<string, ChatChoices> = {};
  showsArchived = false;
  language: Language = 'en';
  /** Whether the person picked the language themselves. Until they do, it follows their phone and their country. */
  private isLanguagePicked = false;
  /** Shown after the language changes, with a way back. */
  languageNote?: { text: string; previous?: Language };
  /** What's open over the page, from the bar on top. */
  sheet?: 'language' | 'ai';
  /** The language Claude is translating the app into now. */
  translating?: Language;
  /** What AI just did with a chat. */
  note?: string;
  posts: Post[] = [];
  /** Bookings whose post idea was already answered. */
  handledIdeas: string[] = [];
  topics: Topic[] = defaultTopics;
  ai: AIChoices = { privateIdeas: true };

  private version = 0;
  private listeners = new Set<() => void>();
  subscribe = (listener: () => void) => { this.listeners.add(listener); return () => { this.listeners.delete(listener); }; };
  getVersion = () => this.version;
  private changed = () => { this.version++; this.listeners.forEach((listener) => listener()); };

  /** Changes what's on screen: `app.set({ tab: 'you' })`. */
  /** Which screens opening counts as using a feature. */
  private countOpened(values: Record<string, unknown>) {
    const tabs: Partial<Record<Tab, Feature>> = { live: 'live', status: 'status', calls: 'calls', ai: 'askAI' };
    if (values.tab && values.tab !== this.tab && tabs[values.tab as Tab]) countUse(tabs[values.tab as Tab]!);
    const opened: [string, Feature][] = [['openChatID', 'chats'], ['findsBusinesses', 'businesses'], ['pageChatID', 'businessChat'], ['showsGroups', 'groups'], ['livePage', 'liveWatch'], ['liveCall', 'liveConnect'], ['liveStar', 'starLive']];
    for (const [key, feature] of opened) if (values[key] && values[key] !== (this as unknown as Record<string, unknown>)[key]) countUse(feature);
  }

  /** Where Coins was opened from, so Back goes there: a live page, a call, or the Live tab itself. */
  plansFrom?: { livePage?: AppModel['livePage']; liveCall?: AppModel['liveCall'] };
  set(values: Partial<Pick<AppModel, 'tab' | 'openChatID' | 'showsSettings' | 'showsPlans' | 'sheet' | 'languageNote' | 'businessID' | 'showsBusinessPage' | 'findsBusinesses' | 'showsGroups' | 'groupStart' | 'groupPages' | 'showsBusinessAccount' | 'connectsBusinessData' | 'createsAd' | 'statusStart' | 'adPosted' | 'openPageID' | 'pageChatID' | 'showsWork' | 'inboxWho' | 'showsInbox' | 'call' | 'showsArchived' | 'note' | 'talkInBar' | 'showsBookings' | 'bookingCode' | 'livePage' | 'liveTab' | 'liveCall' | 'liveStar' | 'aiPaused' | 'aiOutNote' | 'pendingInvite'>>) {
    this.countOpened(values);
    // Back goes to the live being watched, or the page it came from; a one-to-one call that ended isn't rung again.
    if (values.livePage === 'plans' && this.livePage !== 'plans') this.plansFrom = this.liveCall?.kind === 'watch' ? { livePage: 'call', liveCall: this.liveCall } : { livePage: this.livePage === 'call' ? 'connect' : this.livePage };
    Object.assign(this, values);
    this.changed();
  }

  async start() {
    const [profile, liveRoom, ai, posts, topics, chatChoices, language, hidesPreviews, aiUse, businessAccount, myGroups, myAds, follows, adChoices, savedPlaces] = await Promise.all([
      load<Profile>('profile'), load<LiveRoom>('liveRoom'), load<AIChoices>('ai'),
      load<Post[]>('posts'), load<Topic[]>('topics'), load<Record<string, ChatChoices>>('chatChoices'), load<Language>('language'), load<boolean>('hidesPreviews'), load<AIUse>('aiUse'), load<BusinessAccount>('businessAccount'), load<Group[]>('myGroups'), load<Ad[]>('myAds'), load<string[]>('follows'), load<AdChoices>('adChoices'), load<Record<string, SavedPlace>>('savedPlaces'),
    ]);
    const [myBookings, bookingInbox, newsPlace, newsCache] = await Promise.all([load<MyBooking[]>('myBookings'), load<InboxEntry[]>('bookingInbox'), load<NewsPlace>('newsPlace'), load<Record<string, News>>('newsCache')]);
    // A city typed in an older version is dropped: news follows where the phone really is.
    this.newsPlace = newsPlace?.isPicked ? undefined : newsPlace;
    // The news saved last time shows straight away; it counts as old, so the latest is fetched quietly behind it.
    for (const [key, news] of Object.entries(newsCache ?? {})) if (news?.stories?.length) this.news.set(key, { news, loadedAt: 0 });
    this.bookings.restore(myBookings ?? [], bookingInbox ?? []);
    this.ai = { ...this.ai, ...ai };
    this.usageSince = (await load<string>('usageSince')) ?? '';
    if (!this.usageSince) { this.usageSince = usageDay(); this.usageIsNew = true; save('usageSince', this.usageSince); }
    setUsageCounter((feature) => this.countFeature(feature));
    void this.loadReferral();
    // Opening Huddle counts as using it today, even before anything is tapped.
    if (this.aiServer && this.helpsHuddle) this.usageTimer ??= setTimeout(() => this.sendUsage(), 5_000);
    this.posts = posts ?? [];
    this.dropOldPosts();
    this.topics = topics ?? defaultTopics;
    this.chatChoices = chatChoices ?? {};
    const added = language && !isBuiltIn(language) ? await load<Record<string, string>>(`words.${language}`) : undefined;
    if (language && added) addLanguage(language, added);
    this.isLanguagePicked = !!language && hasLanguage(language);
    this.language = this.isLanguagePicked ? language! : defaultLanguage(profile?.country ?? countryOf(profile?.phone)?.id);
    showLanguage(this.language);
    this.hidesPreviews = hidesPreviews ?? false;
    this.chatDoodles = (await load<boolean>('chatDoodles')) ?? true;
    this.translatesChats = (await load<boolean>('translatesChats')) ?? false;
    this.myMessagesLeft = (await load<boolean>('myMessagesLeft.v2')) ?? false;
    this.speechLanguage = (await load<string>('speechLanguage')) ?? undefined;
    this.talkHidden = (await load<string[]>('talkHidden')) ?? [];
    this.savedSongs = ((await load<unknown[]>('savedSongs')) ?? []).flatMap((one) => { const song = tidySong(one); return song ? [song] : []; });
    this.talkReported = (await load<string[]>('talkReported')) ?? [];
    this.talkAgreed = (await load<boolean>('talkAgreed')) ?? false;
    this.savedDates = (await load<SavedDate[]>('savedDates')) ?? [];
    this.pendingWishes = (await load<PendingWish[]>('pendingWishes')) ?? [];
    this.pollVotesWaiting = ((await load<{ pollId: string; title: string }[]>('pollVotesWaiting')) ?? []).filter((one) => typeof one?.pollId === 'string' && typeof one?.title === 'string');
    const keptReviews = await load<ReviewData>('reviews');
    // Waits after nothing was found are kept; older versions also saved waits after the AI limit, which are dropped here.
    this.pickedLanguages = (await load<string[]>('pickedLanguages')) ?? [];
    this.showsAIShortcuts = (await load<boolean>('showsAIShortcuts')) ?? undefined;
    this.reviewLikes = (await load<ReviewLikes>('reviewLikes')) ?? noLikes;
    this.movieLanguages = (await load<string[] | null>('movieLanguages')) ?? undefined;
    this.reviewLookups = Object.fromEntries(Object.entries((await load<Record<string, number>>('reviewLookups.v3')) ?? {}).filter(([, at]) => at > 0));
    const keptEvents = await load<{ at: number; events: LiveEvent[] }>('nearbyEvents');
    // Events that already happened aren't shown.
    if (keptEvents) { this.nearbyEventsAt = keptEvents.at; this.nearbyEvents = keptEvents.events.filter((event) => event.day >= new Date().toISOString().slice(0, 10)); }
    // Once: pictures saved before they were checked are dropped. The picture refresh finds checked ones within minutes.
    const isChecked = await load<boolean>('reviewPictures.checked');
    const kept = withoutUnreleasedBuys(isChecked ? withoutSamples(keptReviews) : withoutUncheckedPictures(withoutSamples(keptReviews)), Date.now());
    this.reviewSource = new LocalReviewSource(kept, (data) => save('reviews', data));
    if (!isChecked) { void save('reviews', kept); void save('reviewPictures.checked', true); }
    this.reviews = await this.reviewSource.load();
    this.savedUse = aiUse;
    this.businessAccount = businessAccount;
    this.otherBusinesses = (await load<BusinessAccount[]>('otherBusinesses')) ?? [];
    this.myGroups = myGroups ?? [];
    void this.loadGroups();
    void this.loadFriends();
    void this.loadCalls();
    this.listenForCalls();
    void this.startPush();
    this.savedPlaces = savedPlaces ?? {};
    // Saved call list and choices, read on their own so the long list above stays as it is.
    void Promise.all([load<import('./core/calls.ts').CallRecord[]>('callHistory'), load<Partial<AppModel['callChoices']>>('callChoices')]).then(([history, choices]) => {
      if (history && !this.callHistory.length) this.callHistory = history;
      if (choices) this.callChoices = { hidden: [], starred: [], seenAt: 0, ...choices };
      void load<Record<string, string>>('contactNames').then((names) => { if (names) { this.contactNames = { ...names, ...this.contactNames }; this.changed(); } });
      this.changed();
    });
    void load<Record<string, string>>('storePicks').then((picks) => { if (picks) this.storePicks = picks; });
    void load<{ day: string; counts: Record<string, number> }>('adShows').then((shows) => { if (shows?.day === new Date().toDateString()) this.adShows = shows; });
    this.myAds = (myAds ?? []).filter((ad) => !ad.video || wasKept(ad.video));
    this.follows = follows ?? [];
    this.adChoices = { ...usualAdChoices, ...adChoices };
    void forgetClaudeKey();
    this.liveRoom = liveRoom;
    if (profile) this.begin(profile);
    if (profile) void this.aiServer?.refresh().catch(() => {}).finally(() => void import('./profileSync.ts').then((sync) => sync.syncPublicProfile()));
    this.isLoaded = true;
    this.changed();
  }

  /** The prices this person sees: their own country's, and no other. */
  /** Huddle's own prices: only ever the person's home country, the one they signed up in. In the finished app, their App Store or Google Play country. */
  get prices(): CountryPrices { return pricesIn(this.profile?.priceCountry ?? this.profile?.country, this.profile?.phone); }

  /** Where the person is from, for their language. Prices stay with the country they signed up in, so nobody can pick a cheaper one. */
  setCountry(country: string) {
    if (!this.profile) return;
    this.profile = { ...this.profile, priceCountry: this.profile.priceCountry ?? this.profile.country ?? this.prices.id, country };
    save('profile', this.profile);
    this.followCountry(country);
    this.changed();
  }

  /** Sets or removes the person's profile picture. The old file is deleted. */
  setProfilePhoto(photo?: string) {
    if (!this.profile) return;
    if (this.profile.photo && this.profile.photo !== photo) deletePhoto(this.profile.photo);
    const { photo: _old, ...rest } = this.profile;
    this.profile = { ...rest, ...(photo && { photo }) };
    save('profile', this.profile);
    showMyPhoto(photo && photoURI(photo));
    this.changed();
    void import('./profileSync.ts').then((sync) => sync.syncPublicProfile());
  }
  /** Changes the name people see, everywhere: Chats, CineChat, Live and Dating. */
  setProfileName(name: string) {
    const clean = name.replace(/\s+/g, ' ').trim().slice(0, 40);
    if (!this.profile || clean.length < 2 || clean === this.profile.name) return;
    this.profile = { ...this.profile, name: clean };
    save('profile', this.profile);
    this.changed();
    void import('./profileSync.ts').then((sync) => sync.syncPublicProfile());
  }

  signIn(name: string, phone: string, country?: string) {
    const profile = { id: makeID(), name, phone, ...(country && { country }) };
    save('profile', profile);
    this.followCountry(country ?? countryOf(phone)?.id);
    this.begin(profile);
    // A new sign-in asks for location (nearby places, showtimes, Reviews for their area), then notifications:
    // start() only asked someone already signed in. One question at a time.
    void roughPlace().finally(() => void this.startPush());
    this.changed();
  }

  /**
   * Deletes the account: first on Huddle's server (friends, groups, chats, files, calls, business pages, ads, CineChat
   * and Live), then everything on this phone, back to sign-in. Answers what went wrong; nothing is deleted then.
   */
  async deleteAccount(): Promise<string | undefined> {
    if (!this.aiServer) return 'Connect to the internet to delete your account.';
    try { await this.aiServer.deleteAccount(); } catch { return 'Couldn’t reach Huddle’s server, so nothing was deleted. Try again.'; }
    await this.signOut();
    await wipeAll();
    await forgetClaudeKey();
    return undefined;
  }

  async signOut() {
    if (this.pushToken) void this.aiServer?.pushOff(this.pushToken).catch(() => {});
    this.pushToken = undefined;
    this.endTalk();
    this.sessions.forEach((session) => session.stop());
    this.sessions = [];
    this.profile = this.liveRoom = this.openChatID = this.note = this.languageNote = this.businessID = this.businessAccount = undefined;
    this.otherBusinesses = [];
    this.savedPlaces = {};
    this.aiChat.stop();
    this.aiChat = this.newAIChat();
    this.businesses.forEach((chat) => chat.stop());
    this.bookings.restore([], []);
    this.showsBookings = false;
    this.bookingCode = undefined;
    this.keepAds([]);
    this.follows = [];
    this.adChoices = usualAdChoices;
    this.newsPlace = undefined;
    this.myGroups = [];
    this.friends = undefined;
    this.callHistory = [];
    this.contactNames = {};
    this.hasMatchedContacts = false;
    this.incomingCall = undefined;
    this.groupPages = [];
    this.groupStart = undefined;
    this.showsReviews = false;
    this.reviewItemID = undefined;
    this.createsAd = this.showsGroups = this.showsBusinessPage = this.findsBusinesses = this.showsBusinessAccount = this.connectsBusinessData = false;
    this.chatChoices = {};
    this.showsArchived = this.showsSettings = this.hidesPreviews = false;
    this.posts = [];
    this.handledIdeas = [];
    this.topics = defaultTopics;
    this.tab = 'chats';
    this.ai = { privateIdeas: true };
    ['profile', 'liveRoom', 'ai', 'posts', 'topics', 'chatChoices', 'hidesPreviews', 'businessAccount', 'otherBusinesses', 'myGroups', 'myAds', 'follows', 'adChoices', 'savedPlaces', 'callHistory', 'callChoices', 'contactNames', 'myBookings', 'bookingInbox', 'referral', 'savedDates', 'pendingWishes', 'newsPlace', 'newsCache', 'pollVotesWaiting'].forEach((key) => save(key, undefined));
    this.changed();
  }

  get openSession() { return this.sessions.find((session) => session.id === this.openChatID); }

  openChat(session: ChatSession) {
    this.set({ tab: 'chats', openChatID: session.id, call: this.call?.friend ? this.call : undefined, note: undefined });
  }

  /** Returns what's wrong with the address or code, or nothing when the room was joined. */
  joinRoom(server: string, code: string): string | undefined {
    const room = { server: server.trim(), code: code.trim().toLowerCase() };
    if (!/^https?:\/\/[^\s/]+\/?$/.test(room.server)) return 'Enter a server address such as http://192.168.1.20:8787.';
    if (!/^[a-z0-9-]{4,40}$/.test(room.code)) return 'Use 4 or more letters, numbers or dashes for the room code.';
    this.leaveRoom();
    this.liveRoom = room;
    save('liveRoom', room);
    this.addLiveSession();
    const session = this.sessions.find((item) => !item.isDemo);
    if (session) this.openChat(session);
    return undefined;
  }

  leaveRoom() {
    this.sessions.filter((session) => !session.isDemo).forEach((session) => session.stop());
    this.keepChoices('live', undefined);
    this.sessions = this.sessions.filter((session) => session.isDemo);
    this.liveRoom = undefined;
    save('liveRoom', undefined);
    this.changed();
  }

  // Mute and archive

  isArchived(id: string) { return !!this.chatChoices[id]?.isArchived; }
  isMuted(id: string) {
    const until = this.chatChoices[id]?.mutedUntil;
    return until === null || (until !== undefined && until > Date.now());
  }

  /** Mutes the chat, or unmutes it when no length is given. */
  mute(id: string, length?: MuteLength) {
    const mutedUntil = length && (length === 'always' ? null : Date.now() + muteLengths[length]);
    this.keepChoices(id, { ...this.chatChoices[id], mutedUntil });
  }

  archive(id: string, isArchived = true) { this.keepChoices(id, { ...this.chatChoices[id], isArchived }); }

  private keepChoices(id: string, choices?: ChatChoices) {
    this.chatChoices = { ...this.chatChoices };
    if (choices) this.chatChoices[id] = choices;
    else delete this.chatChoices[id];
    save('chatChoices', this.chatChoices);
    this.changed();
  }

  setTranslatesChats(translatesChats: boolean) { this.translatesChats = translatesChats; save('translatesChats', translatesChats); this.changed(); }
  setChatDoodles(chatDoodles: boolean) {
    this.chatDoodles = chatDoodles;
    save('chatDoodles', chatDoodles);
    this.changed();
  }
  setHidesPreviews(hidesPreviews: boolean) {
    this.hidesPreviews = hidesPreviews;
    save('hidesPreviews', hidesPreviews);
    this.sendPushAddress();
    this.changed();
  }

  /** Changes the app's language and offers a way back. */
  setLanguage(language: Language) {
    const previous = this.language;
    this.sheet = undefined;
    this.applyLanguage(language);
    if (language !== previous) this.showLanguageNote({ text: t('The app is now in {language}.', { language: nativeNameOf(language) }), previous });
  }

  private showLanguageNote(languageNote: { text: string; previous?: Language }) {
    this.set({ languageNote });
    setTimeout(() => { if (this.languageNote === languageNote) this.set({ languageNote: undefined }); }, 10_000);
  }

  undoLanguage() {
    if (this.languageNote?.previous) this.applyLanguage(this.languageNote.previous);
    this.set({ languageNote: undefined });
  }

  /** Does what a request such as "switch to Telugu" asks. Returns false if the text isn't one. */
  private runLanguageRequest(text: string): boolean {
    const request = languageRequestIn(text);
    if (!request) return false;
    const { language } = request;
    if (!language) this.set({ sheet: 'language' });
    else if (isBuiltIn(language)) this.setLanguage(language);
    else {
      this.set({ sheet: undefined });
      void this.useMoreLanguage(language).then((problem) => { if (problem) this.showLanguageNote({ text: t(problem) }); });
    }
    return true;
  }

  /** A page covers the tabs. */
  get isOverTabs() {
    return !!this.call || this.showsSettings || this.createsAd || this.connectsBusinessData || this.showsBusinessAccount || !!this.openBusiness || this.showsGroups || this.findsBusinesses;
  }

  /** Opens the AI tab, or a box over a page that would otherwise be lost. */
  openAI() { this.set(this.profile && !this.isOverTabs ? { tab: 'ai', note: undefined } : { sheet: 'ai' }); }

  /** A question from the AI tab, or from the bar on top of any page. Returns what to tell the person if it can't be asked here. */
  askAnywhere(text: string): string | undefined {
    countUse('askAI');
    if (this.runLanguageRequest(text)) return undefined;
    if (!this.profile) return 'I can change the language now. Sign in to ask me more.';
    if (this.call) return "You're on a call. I can change the language now. Ask me the rest after the call.";
    const chats: Partial<AppModel> = { sheet: undefined, tab: 'chats', showsSettings: false, showsPlans: false, businessID: undefined, showsBusinessPage: false, findsBusinesses: false, showsBusinessAccount: false, connectsBusinessData: false, createsAd: false, showsGroups: false, showsBookings: false };
    if (bookingAskIn(text, this.bookings.all, new Date())) {
      this.set({ ...chats, tab: 'ai', note: undefined });
      this.answerBookingAsk(text);
      return undefined;
    }
    const newGroup = groupRequestIn(text);
    if (newGroup !== undefined || isGroupAsk(text)) {
      this.set({ ...chats, groupPages: [newGroup === undefined ? { name: 'find', search: groupSearchIn(text) } : { name: 'create', name_: newGroup }], showsGroups: true });
      return undefined;
    }
    // "What did Alex say about the hotel?" is about the chat, not for a hotel.
    const named = this.sessions.map(({ id, friendName: name, me }) => ({ id, name, me, messages: [] }));
    // Tagging a friend, such as "check @Alex", is always about that chat, never a command.
    const isRecall = !!taggedIn(text, named) || !!recallIn(text, named, new Date(), this.language);
    const business = isRecall ? undefined : businessFor(text);
    if (business) { this.set({ ...chats, businessID: business }); this.askBusiness(text); return undefined; }
    // Set first, because running out of answers opens the plans over the tab.
    this.set({ ...chats, tab: 'ai', note: undefined });
    const command = isRecall ? undefined : commandIn(text, this.language);
    if (command) this.aiChat.note(text, this.answerChatCommand(command, languageOf(text, this.language)));
    else void this.aiChat.ask(text);
    return undefined;
  }

  /** Does what the AI tab was asked about a chat, and returns what to say there. Archived chats are shown in the Chats tab, with the same words. */
  private answerChatCommand(command: ChatCommand, language: Language): string {
    this.showsArchived = false;
    this.doChatCommand(command, undefined, language);
    const note = this.note ?? '';
    this.set(this.showsArchived ? { tab: 'chats' } : { note: undefined });
    return note;
  }

  savePlace(name: string, place: SavedPlace) {
    this.savedPlaces = { ...this.savedPlaces, [name]: { ...this.savedPlaces[name], ...place } };
    save('savedPlaces', this.savedPlaces);
    this.changed();
  }

  /** The person's groups, from Huddle's server. Kept on the phone too, so the list shows at once next time. */
  async loadGroups() {
    if (!this.aiServer || !this.profile) return;
    try {
      const fresh = (await this.aiServer.myGroups()).map((group) => this.namedGroup(group));
      // Unchanged: nothing is saved or redrawn, so refreshing often doesn't slow Huddle.
      if (JSON.stringify(fresh) === JSON.stringify(this.myGroups)) return;
      this.myGroups = fresh; save('myGroups', this.myGroups); this.changed();
    } catch { /* the saved list stays */ }
  }
  /** A chat with a friend shows the name saved in your contacts. */
  namedGroup<G extends { name: string; withUsername?: string }>(group: G): G { return group.withUsername ? { ...group, name: this.nameFor(group.withUsername, group.name) } : group;
  }
  async loadCalls() {
    if (!this.aiServer || !this.profile) return;
    try {
      const fresh = await this.aiServer.callHistory();
      if (JSON.stringify(fresh) === JSON.stringify(this.callHistory)) return;
      this.callHistory = fresh; save('callHistory', this.callHistory); this.changed();
    } catch { /* the saved list stays */ }
  }
  get shownCalls() { return this.callHistory.filter((call) => !this.callChoices.hidden.includes(call.id)).map((call) => ({ ...call, with: { ...call.with, name: this.nameFor(call.with.username, call.with.name) } })); }
  /** When a missed-call alert was tapped: Calls opens on its Missed list. */
  missedOpenedAt?: number;
  get missedCalls() { return missedSince(this.shownCalls, this.callChoices.seenAt); }
  setCallChoices(next: Partial<AppModel['callChoices']>) { this.callChoices = { ...this.callChoices, ...next }; save('callChoices', this.callChoices); this.changed(); }
  // Notifications

  /** This phone's push address, once notifications are allowed. */
  pushToken?: string;
  /** Notifications are off for Huddle on this phone: calls can't ring while Huddle is closed. */
  notificationsOff = false;
  private isPushSetUp = false;
  /** Asks to allow notifications once signed in, gives the server this phone's address, and opens what a tapped one is about. */
  async startPush() {
    if (!this.aiServer || !this.profile) return;
    if (!this.isPushSetUp) {
      this.isPushSetUp = true;
      setUpNotifications((data) => data.kind === 'chat' && this.showsGroups && this.groupPages.some((page) => page.name === 'chat' && page.id === data.group));
      onNotificationTap((data) => this.openNotification(data));
    }
    // Calls first: iPhone's call ringing (PushKit) needs no notification permission, so it never waits on that question.
    this.setUpPhoneCalls();
    this.pushToken = await pushAddress((why) => { if (why === 'said no' || why === 'turned off') this.notificationsOff = true; this.changed(); void this.aiServer?.pushProblem(why).catch(() => {}); });
    if (this.pushToken && this.notificationsOff) { this.notificationsOff = false; this.changed(); }
    this.sendPushAddress();
    // Android: Decline on a call notification tells this server, without opening Huddle.
    if (serverURL) { try { androidCalls?.setServer(serverURL); } catch { /* an older build */ } }
  }
  /** On iPhone: a friend's call rings with iPhone's own call screen and ringtone, even when Huddle is closed or locked. */
  private isPhoneCallsSetUp = false;
  private setUpPhoneCalls() {
    if (!phoneCalls || this.isPhoneCallsSetUp) return;
    this.isPhoneCallsSetUp = true;
    const problem = (why: string) => void this.aiServer?.pushProblem(why).catch(() => {});
    let isSent = false;
    const sendToken = (token?: string | null) => {
      if (!token) return;
      isSent = true;
      void this.aiServer?.voipOn(token).catch((error) => problem(`call address not sent: ${(error as { code?: string }).code ?? String(error).slice(0, 80)}`));
    };
    // No call address from iPhone after a while: the server log says so, so a phone that can't ring is found.
    setTimeout(() => { if (!isSent && !phoneCalls?.token()) problem('no call address from iPhone yet'); }, 20_000);
    phoneCalls.addListener('token', ({ token }) => sendToken(token));
    phoneCalls.addListener('answer', ({ callID }) => void this.answerFromPhone(callID));
    phoneCalls.addListener('end', ({ callID }) => {
      if (this.call?.friend?.callID === callID) { void this.aiServer?.endCall(callID).catch(() => {}); this.set({ call: undefined }); void this.loadCalls(); }
      else if (callID) { if (this.incomingCall?.id === callID) { this.incomingCall = undefined; this.changed(); } void this.aiServer?.declineCall(callID).catch(() => {}).finally(() => void this.loadCalls()); }
    });
    phoneCalls.addListener('cancelled', ({ callID }) => { if (this.incomingCall?.id === callID) { this.incomingCall = undefined; this.changed(); } void this.loadCalls(); });
    phoneCalls.start();
    AppState.addEventListener('change', (now) => { if (now === 'active') this.retryPhoneAnswer(); });
    sendToken(phoneCalls.token());
  }
  /** Answered on iPhone's call screen, maybe before Huddle had finished opening: waits for it, then joins. */
  private answeringOnPhone?: string;
  private async answerFromPhone(callID: string) {
    this.answeringOnPhone = callID;
    for (let tries = 0; tries < 40 && (!this.aiServer || !this.profile); tries += 1) await new Promise((done) => setTimeout(done, 500));
    if (!this.aiServer) return;
    // Huddle may have just woken in the background, with the network not ready yet: it keeps trying, and tries again
    // when Huddle comes to the front, instead of leaving iPhone's call on with no sound.
    for (let tries = 0; tries < 8 && this.answeringOnPhone === callID; tries += 1) {
      try {
        const call = await this.aiServer.callState(callID);
        if (['answered', 'missed', 'declined'].includes(call.state)) { this.answeringOnPhone = undefined; phoneCalls?.end(callID); void this.loadCalls(); return; }
        await this.aiServer.answerCall(callID);
        this.answeringOnPhone = undefined;
        this.incomingCall = undefined;
        this.set({ call: { name: call.with.name, isVideo: call.isVideo, friend: { callID, isOutgoing: false, username: call.with.username, isGroup: call.isGroup } } });
        return;
      } catch { await new Promise((done) => setTimeout(done, 1500)); }
    }
  }
  /** Back to Huddle with iPhone's call answered but not joined yet: join it now. */
  retryPhoneAnswer() { if (this.answeringOnPhone && !this.call) void this.answerFromPhone(this.answeringOnPhone); }
  async answerFromNotification(callID?: string) {
    for (let tries = 0; tries < 20 && (!this.aiServer || !this.profile); tries += 1) await new Promise((done) => setTimeout(done, 500));
    if (!this.aiServer || this.call) return;
    try {
      const ringing = (await this.aiServer.ringingCalls()).find((one) => !callID || one.id === callID);
      // Already over: the calls list shows it as missed.
      if (!ringing) { void this.checkRinging(); void this.loadCalls(); this.missedOpenedAt = Date.now(); this.closeGroups(); this.set({ tab: 'calls' }); return; }
      this.incomingCall = ringing;
      await this.answerIncoming();
    } catch { void this.checkRinging(); }
  }
  private sendPushAddress() { if (this.pushToken) void this.aiServer?.pushOn(this.pushToken, this.hidesPreviews, this.language).catch((error) => void this.aiServer?.pushProblem(`address not sent: ${(error as { code?: string }).code ?? String(error).slice(0, 80)}`).catch(() => {})); }
  /** Opens the chat, call or page a tapped notification is about. */
  openNotification(data: PushData) {
    // Whatever was open on top closes first, so the chat or the calls list the alert is about is what shows.
    this.showsSettings = false; this.showsPlans = false; this.sheet = undefined; this.livePage = undefined; this.pageChatID = undefined; this.findsBusinesses = false; this.openChatID = undefined;
    // A missed call opens Calls on the Missed list.
    if (data.kind === 'missed-call') { this.missedOpenedAt = Date.now(); this.closeGroups(); this.set({ tab: 'calls' }); void this.loadCalls(); return; }
    if (data.kind === 'splits' && data.group) { this.set({ tab: 'chats' }); this.groupPages = []; this.openGroupPage({ name: 'splits', id: data.group }); return; }
    if (data.kind === 'chat' && data.group) { this.set({ tab: 'chats' }); this.groupPages = []; this.openGroupPage({ name: 'chat', id: data.group }); void this.loadGroups(); }
    // Tapping a call's notification answers it, as on WhatsApp, instead of opening Huddle to answer a second time.
    else if (data.kind === 'call') void this.answerFromNotification(data.call);
    else if (data.kind === 'business' && data.page) this.set({ tab: 'chats', pageChatID: data.page });
    else this.set({ tab: 'chats' });
  }
  /** Checks for a friend's call every few seconds while Huddle is open; a call notification checks at once. */
  private ringTimer?: ReturnType<typeof setInterval>;
  listenForCalls() {
    if (this.ringTimer) return;
    this.ringTimer = setInterval(() => { if (this.friends?.friends.length) void this.checkRinging(); }, 3000);
  }
  async checkRinging() {
    if (!this.aiServer || this.call) return;
    try {
      const ringing = (await this.aiServer.ringingCalls())[0];
      // This iPhone rings with iPhone's own call screen and ringtone (CallKit): no second, in-app ring as well.
      if (ringing && phoneCalls?.token()) { if (this.incomingCall) { this.incomingCall = undefined; this.changed(); } return; }
      if (ringing?.id !== this.incomingCall?.id) {
        if (!ringing && this.incomingCall) void this.loadCalls();
        this.incomingCall = ringing; this.changed();
      }
    } catch { /* tried again in 3 seconds */ }
  }
  /** Rings a friend, by username or from your chat with them. */
  async callFriend(to: { username?: string; chat?: string }, name: string, isVideo: boolean): Promise<string | undefined> {
    if (!this.aiServer) return 'Calls need Huddle’s server.';
    try {
      const call = await this.aiServer.startCall(to, isVideo);
      this.set({ call: { name, isVideo, friend: { callID: call.id, isOutgoing: true, username: to.username } } });
      return undefined;
    } catch (error) {
      return (error as { code?: string }).code === 'not-friends' ? 'You can call only your friends.' : 'Couldn’t start the call. Try again.';
    }
  }
  /** Starts a group call, or joins the one already on in that group. Everyone in the group rings. */
  async callGroup(group: string, name: string, isVideo: boolean): Promise<string | undefined> {
    if (!this.aiServer) return 'Calls need Huddle’s server.';
    try {
      const call = await this.aiServer.startCall({ group }, isVideo);
      this.set({ call: { name, isVideo, friend: { callID: call.id, isOutgoing: true, isGroup: true } } });
      return undefined;
    } catch (error) {
      return (error as { code?: string }).code === 'full' ? 'This call is full: 8 people at most.' : 'Couldn’t start the call. Try again.';
    }
  }
  async answerIncoming(fromPhone = false) {
    const ringing = this.incomingCall;
    if (!ringing || !this.aiServer) return;
    this.incomingCall = undefined;
    try {
      await this.aiServer.answerCall(ringing.id);
      // Answered in Huddle: iPhone's call screen goes. Answered there, it stays as the call's place in iPhone until hang-up.
      if (!fromPhone) phoneCalls?.end(ringing.id);
      this.set({ call: { name: ringing.with.name, isVideo: ringing.isVideo, friend: { callID: ringing.id, isOutgoing: false, username: ringing.with.username, isGroup: ringing.isGroup } } });
    } catch { this.changed(); void this.loadCalls(); }
  }
  async declineIncoming() {
    const ringing = this.incomingCall;
    this.incomingCall = undefined;
    this.changed();
    if (ringing) phoneCalls?.end(ringing.id);
    if (ringing) await this.aiServer?.declineCall(ringing.id).catch(() => {});
    void this.loadCalls();
  }
  async loadFriends() {
    if (!this.aiServer || !this.profile) return;
    try {
      const before = JSON.stringify(this.friends);
      this.friends = await this.aiServer.friends();
      // Friends who haven't saved your number see the name on your profile.
      if (!this.friends.name && this.profile.name && this.friends.username) this.friends = await this.aiServer.setUsername(this.friends.username, this.profile.name);
      if (JSON.stringify(this.friends) !== before) this.changed();
      if (this.friends.hasPhone && !this.hasMatchedContacts) { this.hasMatchedContacts = true; void this.matchContacts(false); }
    } catch { /* tried again when Chats opens */ }
  }
  /** Names from your contacts, by each person's hidden handle, kept on this phone only. */
  contactNames: Record<string, string> = {};
  private hasMatchedContacts = false;
  /** Friends show with the name saved in your contacts, as on WhatsApp; otherwise the name they chose. */
  nameFor(username: string | undefined, fallback: string) { return (username && this.contactNames[username]) || fallback; }
  /** Checks which contacts are on Huddle. Without `asks`, only if contacts were allowed before: never a surprise question. */
  async matchContacts(asks = true) {
    if (!this.aiServer) return 'Contacts need Huddle’s server.';
    const { readContacts } = await import('./contacts.ts');
    const read = await readContacts(/^\+\d+/.exec(this.profile?.phone ?? '')?.[0] ?? '+1', asks);
    if (read === 'denied') return read;
    const found = await this.aiServer.contactsOnHuddle(read.map((one) => one.hash));
    const byHash = new Map(read.map((one) => [one.hash, one.name]));
    this.contactNames = Object.fromEntries(found.map((one) => [one.username, byHash.get(one.hash) ?? one.name]));
    save('contactNames', this.contactNames);
    this.changed();
    return { contacts: read, found };
  }
  setFriends(friends: import('./core/friends.ts').Friends) { this.friends = friends; this.changed(); }
  get groupUnread() { return this.myGroups.filter((group) => !group.isMuted).reduce((sum, group) => sum + (group.unread ?? 0), 0); }
  /** Opens Groups at a page, on top of what's open. */
  /** Opens Message yourself, making it on the server the first time. Says what went wrong, if anything. */
  async openSelfChat(): Promise<string | undefined> {
    if (!this.aiServer) return 'Message yourself needs Huddle\u2019s server.';
    try {
      const chat = await this.aiServer.selfChat();
      if (!this.myGroups.some((group) => group.id === chat.group.id)) { this.myGroups = [chat.group, ...this.myGroups]; this.changed(); }
      this.openGroupPage({ name: 'chat', id: chat.group.id });
      return undefined;
    } catch { return 'Couldn\u2019t open Message yourself. Try again.'; }
  }
  get selfChat() { return this.myGroups.find((group) => group.isSelf); }
  /** A friend's own picture, from your chat with them, ready for an Avatar. */
  photoOf(username?: string) {
    const photo = username ? this.myGroups.find((group) => group.isDirect && group.withUsername === username)?.photo : undefined;
    return photo ? `data:image/jpeg;base64,${photo}` : undefined;
  }
  /** A friend's picture, sharp, for opening it full size; the small one if the sharp one can't be had. */
  async fullPhotoOf(username?: string) {
    const chat = username ? this.myGroups.find((group) => group.isDirect && group.withUsername === username) : undefined;
    if (!chat || !this.aiServer) return undefined;
    try { return `data:image/jpeg;base64,${await this.aiServer.fullPhoto(chat.id)}`; } catch { return undefined; }
  }
  openGroupPage(page: GroupPage) { this.groupPages = [...this.groupPages, page]; this.showsGroups = true; this.changed(); }
  /** One page back in Groups; past the first it closes Groups. */
  groupBack() {
    this.groupPages = this.groupPages.slice(0, -1);
    if (!this.groupPages.length) { this.showsGroups = false; this.groupStart = undefined; void this.loadGroups(); }
    this.changed();
  }
  closeGroups() { this.groupPages = []; this.showsGroups = false; this.groupStart = undefined; void this.loadGroups(); this.changed(); }

  get openBusiness() { return this.businesses.find((chat) => chat.info.id === this.businessID); }

  /**
   * A message to the open business. Hours, deals and where its locations are come straight from its listed data on this phone, for free.
   * Everything else is the customer's own Huddle AI asking the business's system, and counts toward the customer's answers, not the business's plan.
   */
  askBusiness(text: string) {
    const chat = this.openBusiness;
    if (!chat || (!chat.isWithPerson && this.runLanguageRequest(text))) return;
    const language = languageOf(text, this.language);
    const wants = asksAbout(text);
    const listed = this.listings.find((item) => item.chatID === chat.info.id);
    // Once they've picked a location to order from, its hours and deals are the ones that count.
    const picked = chat instanceof ShopChat && chat.place ? listed?.locations.filter((location) => location.id === chat.place!.id) : undefined;
    const listing = listed && picked?.length ? { ...listed, locations: picked } : listed;
    const reply = listing && !chat.isWithPerson && !wants.allergy && (wants.deal || wants.hours || (wants.where && !wants.menu))
      ? answerFromListings(`${listing.name} ${text}`, [listing], this.listingOptions()) : undefined;
    if (reply && !reply.handoff) chat.answerWithData(text, listingText(reply, language));
    else chat.ask(text, language);
  }

  /** Where nearby search measures from: the phone, when it's near the sample businesses, or else a sample spot in Austin. */
  here?: Point;
  hereIsSample = true;
  private async findHere(): Promise<Point> {
    const at = await roughLocation();
    const isNear = !!at && (!hasTestData || sampleListings().some((listing) => listing.locations.some((location) => location.at && milesBetween(at, location.at) < 50)));
    this.here = isNear ? at : samplePoint;
    this.hereIsSample = !isNear;
    this.changed();
    return this.here;
  }
  /** Looks up where the phone is, once. */
  locate() { if (!this.here) void this.findHere(); }

  private sampleData = hasTestData ? sampleListings() : [];
  /** Every business's listed data on this phone: the samples, and this person's own business once it has data. */
  get listings(): Listing[] {
    const account = this.businessAccount;
    // A location this person owns under a brand shows on that brand's page, with their changes.
    const owned = account?.owns;
    const samples = owned ? this.sampleData.map((listing) => (listing.id === owned.brandID ? withLocation(listing, owned.location) : listing)) : this.sampleData;
    const mine = account?.listing;
    return !account?.owns && (mine?.items.length || mine?.locations.length) ? [...samples, { ...mine, isMine: true }] : samples;
  }
  private listingOptions() {
    const locale = localeOf(this.language);
    return { here: this.here ?? samplePoint, now: new Date(), clock: (hour: number) => new Date(2026, 0, 1, Math.floor(hour), Math.round((hour % 1) * 60)).toLocaleTimeString(locale, { hour: 'numeric', minute: '2-digit' }) };
  }
  /** An answer from businesses' listed data, worked out on this phone. It doesn't use up AI answers. */
  listingReply(question: string): ListingReply | undefined { return answerFromListings(question, this.listings, this.listingOptions()); }

  /** Reads the business's live link again. The test version reads a sample, not a real system. */
  async syncListing(): Promise<string | undefined> {
    const account = this.businessAccount;
    const listing = account?.listing;
    if (!account || !listing?.link) return 'Add your system’s link first.';
    if (!hasTestData) return 'Linking your own system isn’t ready yet. Add your data by hand or upload a sheet for now.';
    try {
      const update = await sampleLiveSource()(listing.link, listing);
      this.setBusinessAccount({ ...account, listing: applyLive(listing, update, Date.now()) });
      return undefined;
    } catch (error) {
      return error instanceof Error ? error.message : 'Couldn’t reach your system. Try again.';
    }
  }

  /** Keeps the business account: a test purchase, its data choices, or its end. */
  setBusinessAccount(account?: BusinessAccount) {
    const endedKey = account ? undefined : this.pageKey;
    // Ending one business opens the next one this person runs, if any.
    const next = account ?? this.otherBusinesses[0];
    if (!account && next) this.otherBusinesses = this.otherBusinesses.slice(1);
    this.businessAccount = next;
    save('businessAccount', next);
    save('otherBusinesses', this.otherBusinesses);
    if (!account) {
      this.keepAds([]);
      // Ending the plan takes the page off Huddle, with its chats.
      if (this.serverPage && this.aiServer && endedKey !== undefined) void this.aiServer.removePage(endedKey).catch(() => {});
      this.serverPage = undefined;
      void this.loadMyPage();
    }
    this.changed();
  }

  /** Starts signing up another business. The open one is kept, to switch back to. */
  addBusiness() {
    if (!this.businessAccount || this.otherBusinesses.length + 1 >= mostBusinesses) return;
    this.otherBusinesses = [this.businessAccount, ...this.otherBusinesses];
    this.businessAccount = undefined;
    save('businessAccount', undefined);
    save('otherBusinesses', this.otherBusinesses);
    this.serverPage = undefined;
    void this.loadMyPage();
    this.changed();
  }

  /** Opens another of this person's businesses. A sign-up that wasn't finished is dropped. */
  switchBusiness(index: number) {
    const chosen = this.otherBusinesses[index];
    if (!chosen) return;
    this.otherBusinesses = [...this.otherBusinesses.filter((_, i) => i !== index), ...(this.businessAccount ? [this.businessAccount] : [])];
    this.businessAccount = chosen;
    save('businessAccount', chosen);
    save('otherBusinesses', this.otherBusinesses);
    this.serverPage = undefined;
    void this.loadMyPage();
    this.changed();
  }

  /** Until the person picks a language, the app's language follows their country. */
  private followCountry(country?: string) {
    if (this.isLanguagePicked) return;
    this.language = defaultLanguage(country);
    showLanguage(this.language);
  }

  private applyLanguage(language: Language) {
    this.isLanguagePicked = true;
    this.language = language;
    showLanguage(language);
    save('language', language);
    this.changed();
  }

  /** Switches to a language outside the built-in ones, translating the app the first time. Returns what went wrong, if anything. */
  async useMoreLanguage(language: Language): Promise<string | undefined> {
    if (this.translating) return undefined;
    if (!hasLanguage(language)) {
      const saved = await load<Record<string, string>>(`words.${language}`);
      if (saved) addLanguage(language, saved);
      else if (!this.aiServer) return 'More languages need Huddle’s server. This version runs without it.';
      else {
        this.translating = language;
        this.changed();
        try {
          const translations = await this.aiServer.words(language);
          addLanguage(language, translations);
          save(`words.${language}`, translations);
        } catch (error) {
          return error instanceof Error ? error.message : 'Something went wrong. Try again.';
        } finally {
          this.translating = undefined;
          this.changed();
        }
      }
    }
    this.setLanguage(language);
    return undefined;
  }

  /**
   * Changes the language, or does what a request such as "unarchive Maya" asks, in any of the app's languages. Returns false if the text isn't one.
   * Asked inside a chat with a friend (`currentID`), it never opens a business's chat, Groups or any other page: AI's answer stays in that chat.
   */
  runChatCommand(text: string, currentID?: string): boolean {
    if (this.runLanguageRequest(text)) return true;
    const command = commandIn(text, this.language);
    if (command) this.doChatCommand(command, currentID, languageOf(text, this.language));
    return !!command;
  }

  doChatCommand(command: ChatCommand, currentID: string | undefined, language: Language) {
    // From inside a chat the person stays on it: the request is done and said, but the screen never changes.
    const staysHere = currentID !== undefined;
    const say = (note: string, screen: { openChatID?: undefined; showsArchived?: boolean } = {}, who = '') =>
      this.set({ note: translate(language, note, { who }), ...(staysHere ? {} : screen) });
    if (command.action === 'help') {
      return say('Hold a chat, or tap the dots beside it, to mute or archive it. Archived chats are in the Archived row at the top of Chats. You can also just ask me.');
    }

    const { action, name } = command;
    const chat = name ? this.sessions.find((session) => session.friend && isSameName(session.friendName, name))
      : action === 'find' ? undefined : this.sessions.find((session) => session.id === currentID);
    const archive = { openChatID: undefined, showsArchived: true };
    if (!chat) {
      if (name) return say('I couldn\'t find a chat with “{who}”.', {}, name);
      if (action === 'find' || action === 'unarchive') {
        return this.sessions.some((session) => this.isArchived(session.id)) ? say('Here are your archived chats.', archive) : say('You have no archived chats.');
      }
      return say('Which chat? Add the name, like “mute Alex”.');
    }
    const who = chat.friendName;
    const list = currentID === chat.id ? {} : { openChatID: undefined, showsArchived: false };
    switch (action) {
      case 'mute':
        this.mute(chat.id, command.length);
        return say(command.length === 'always' ? 'Muted {who} until you unmute it.' : `Muted {who} for ${command.length}.`, {}, who);
      case 'unmute':
        this.mute(chat.id);
        return say('{who} is unmuted.', {}, who);
      case 'archive':
        this.archive(chat.id);
        return say('{who} is now in Archived. To get it back, ask me to “unarchive {who}”.', { openChatID: undefined, showsArchived: false }, who);
      case 'unarchive':
        this.archive(chat.id, false);
        return say('{who} is back in Chats.', list, who);
      case 'share_location':
        // The chat opens with the choice of sharing once or live; nothing is sent until the person picks.
        // From another friend's chat, it only says where to do it, and doesn't leave this one.
        if (staysHere && chat.id !== currentID) return say('Open your chat with {who} to share your location there.', {}, who);
        if (!staysHere) this.set({ tab: 'chats', openChatID: chat.id, showsArchived: false, call: this.call?.friend ? this.call : undefined });
        chat.showLocation();
        return say('Choose how to share your location with {who}.', {}, who);
      case 'find':
        return this.isArchived(chat.id) ? say('{who} is here, in Archived. Say “unarchive {who}” to move it back.', archive, who) : say('{who} is in your Chats list.', list, who);
    }
  }

  // Businesses on Status

  follow(id: string, follows: boolean) {
    const ad = follows && this.realAds.find((one) => one.businessID === id);
    if (ad) this.adEvent(ad, 'follow');
    this.follows = [...this.follows.filter((item) => item !== id), ...(follows ? [id] : [])];
    save('follows', this.follows);
    this.changed();
  }

  /** The business's own page on Huddle's server, once published; customers find it in the Businesses tab. */
  serverPage?: PublicPage;
  /** One phone may run a few businesses: each page is kept apart by its name. */
  get pageKey() { return this.businessAccount?.name.trim().toLowerCase() ?? ''; }
  async loadMyPage() {
    if (!this.aiServer || !this.businessAccount || this.businessAccount.owns) return;
    try { this.serverPage = await this.aiServer.myPage(this.pageKey); this.changed(); } catch { /* shown as not published */ }
  }
  /**
   * Publishes the page, after the business said its details are right. AI checks it: if something looks odd, the
   * business is asked first and this returns what looked odd; `confirmed` publishes anyway, unless it isn't allowed.
   */
  async publishPage(confirmed = false): Promise<{ ask?: string; page?: PublicPage }> {
    const listing = this.businessAccount?.listing;
    if (!this.aiServer || !listing) throw new Error('Publishing needs Huddle’s server.');
    const { logoForUpload } = await import('./pictureFiles.ts');
    const logo = listing.logo?.uri ? await logoForUpload(listing.logo.uri) : undefined;
    const answer = await this.aiServer.publishPage({ ...pageBody(listing, this.pageKey, logo), isCorrect: true, confirmed });
    if (answer.page) { this.serverPage = answer.page; this.changed(); }
    return answer;
  }
  async closePage(isClosed: boolean) {
    if (!this.aiServer || !this.serverPage) return;
    this.serverPage = await this.aiServer.closePage(this.pageKey, isClosed);
    this.changed();
  }

  /** This person's chats with real businesses, for the Chats list. */
  pageChats: MyPageChat[] = [];
  async loadPageChats() {
    if (!this.aiServer) return;
    try { this.pageChats = await this.aiServer.myPageChats(); this.changed(); } catch { /* the list keeps what it had */ }
  }
  /** Pages customers found, and the one open. */
  foundPages: PublicPage[] = [];
  /** A found business's page, open. */
  openPageID?: string;
  /** A customer's chat with a found business, by its page. */
  pageChatID?: string;
  /** The business's chats with its customers. */
  showsInbox = false;
  /** Whose customer chats are open: the owner's own business, or one this person works for. */
  inboxWho?: Who;
  get ownerWho(): Who { return { key: this.pageKey }; }
  /** Businesses this person works for. */
  showsWork = false;
  work: WorkPlace[] = [];
  async loadWork() {
    if (!this.aiServer) return;
    try { this.work = await this.aiServer.work(); this.changed(); } catch { /* keeps what it had */ }
  }
  async searchPages(query: string) {
    if (!this.aiServer) return;
    const here = this.adPlace;
    this.foundPages = await this.aiServer.searchPages({ query, ...(here?.lat !== undefined && here.lon !== undefined && { lat: here.lat, lon: here.lon }) });
    this.changed();
  }

  /** The store each brand's chat is connected to, so it opens there next time. */
  storePicks: Record<string, string> = {};
  pickStore(chatID: string, placeID: string) {
    if (this.storePicks[chatID] === placeID) return;
    this.storePicks = { ...this.storePicks, [chatID]: placeID };
    save('storePicks', this.storePicks);
  }
  /** A question about a business's own page, such as its menu, answered by AI from that page. */
  askPage(link: string, name: string, question: string) {
    if (!this.aiServer) return Promise.reject(new Error('Asking needs Huddle’s server.'));
    return this.aiServer.askPage(link, name, question, this.language);
  }
  /** Hides a business's ads, and counts it for a real business's totals. */
  hideAdsOf(ad: Ad) {
    this.adEvent(ad, 'hide');
    this.chooseAds({ hidden: [...this.adChoices.hidden, ad.businessID] });
  }
  chooseAds(values: Partial<AdChoices>) {
    this.adChoices = { ...this.adChoices, ...values };
    save('adChoices', this.adChoices);
    this.changed();
  }

  /** Never uses chats. */
  get likes() { return interestsOf([...this.topics.filter((topic) => topic.isOn).map((topic) => topic.name), ...this.posts.map((item) => item.text)], this.adChoices); }
  private get adAudience(): Audience { return { likes: this.likes, country: this.prices.id, language: this.language, choices: this.adChoices, now: Date.now(), here: this.adPlace, shows: this.adShows.counts }; }
  /** Real businesses' ads first. The samples show only while no real business advertises where the person is. */
  get sponsored() {
    const real = this.realAds.filter((ad) => isInArea(ad.area, this.adPlace));
    return adsFor([...this.runningAds, ...this.realAds, ...(real.length || !hasTestData ? [] : sampleAds)], { ...this.adAudience, follows: this.follows });
  }
  /** Live ads from Huddle's server, for the person's country. Where they show is worked out here, on the phone. */
  realAds: Ad[] = [];
  /** The business's own ads on Huddle's server, with their totals. */
  serverAds: Ad[] = [];
  /** Roughly where the phone is, for picking ads. It stays on the phone; the server is told only a square of about 25 km. */
  adPlace?: Here;
  private adsLoadedAt = 0;
  /** How many app openings today showed each ad, so one ad shows at most twice a day. */
  private adShows: { day: string; counts: Record<string, number> } = { day: '', counts: {} };
  private shownThisOpening = new Set<string>();
  async loadAds(isForced = false) {
    if (!this.aiServer || (!isForced && Date.now() - this.adsLoadedAt < 30 * 60_000)) return;
    this.adsLoadedAt = Date.now();
    const [at, place] = await Promise.all([roughLocation(), roughPlace()]);
    this.adPlace = { country: place?.country?.toUpperCase() ?? this.prices.id, region: place?.region, city: place?.city, ...(at && { lat: at.latitude, lon: at.longitude }) };
    const square = (degrees: number) => (Math.floor(degrees / 0.25) + 0.5) * 0.25;
    try {
      this.realAds = (await this.aiServer.adsNear({ country: this.adPlace.country!, region: this.adPlace.region, ...(at && { lat: square(at.latitude), lon: square(at.longitude) }), likes: this.likes, language: this.language }))
        .map((ad) => ({ ...ad, country: ad.area?.country }));
      if (this.businessAccount) this.serverAds = await this.aiServer.myServerAds();
      this.changed();
    } catch { /* the samples stay */ }
  }
  /** Counts a real ad being seen, tapped, followed or hidden, for its business's totals. Only the city goes with it. */
  adEvent(ad: Ad, kind: 'view' | 'tap' | 'follow' | 'hide') {
    if (!ad.isReal || ad.isMine || !this.aiServer) return;
    if (kind === 'view') {
      const day = new Date().toDateString();
      if (this.adShows.day !== day) this.adShows = { day, counts: {} };
      if (this.shownThisOpening.has(ad.id)) return;
      this.shownThisOpening.add(ad.id);
      this.adShows.counts[ad.id] = (this.adShows.counts[ad.id] ?? 0) + 1;
      save('adShows', this.adShows);
    }
    this.adEvents.push({ ad: ad.id, kind, ...(this.adPlace?.city && { city: this.adPlace.city }) });
    this.adTimer ??= setTimeout(() => {
      this.adTimer = undefined;
      const events = this.adEvents.splice(0);
      if (events.length) void this.aiServer?.adEvents(events).catch(() => {});
    }, kind === 'view' ? 15_000 : 1000);
  }
  private adEvents: { ad: string; kind: 'view' | 'tap' | 'follow' | 'hide'; city?: string }[] = [];
  private adTimer?: ReturnType<typeof setTimeout>;
  /** A real ad's button was tapped: counted, and the link it opens (the website, or a call) is given back. */
  tapAd(ad: Ad & { action: AdAction }) {
    this.adEvent(ad, 'tap');
    return ad.action.kind === 'call' ? `tel:${ad.action.value}` : ad.action.value;
  }
  /** About how many people a day an area has on Huddle, liking an interest: only from 100, rounded. */
  adReach(area: AdArea, interest?: string, language?: string) { return this.aiServer?.adReach({ area, interest, language }) ?? Promise.resolve({ few: true }); }
  /** A paid ad for Huddle's server: AI checks it, the business's website is checked, and it's paid (a test purchase for now). */
  async placeAd(ad: { title: string; text: string; interest: string; picture?: string; area: AdArea; hours?: AdHours; action?: AdAction; website?: string; language?: string; run: AdRun['id']; startsAt?: number; price: string }): Promise<Ad> {
    if (!this.aiServer || !this.businessAccount) throw new Error('Placing ads needs Huddle’s server.');
    const placed = await this.aiServer.createAd({ ...ad, useCredit: true, name: this.businessAccount.name, testPurchase: true, ...(this.serverPage?.status === 'live' && { pageID: this.serverPage.id }) });
    countUse('promotion');
    void this.loadReferral();
    this.serverAds = [placed, ...this.serverAds];
    void this.loadAds(true);
    this.changed();
    return placed;
  }
  async stopAd(id: string) {
    await this.aiServer?.stopAd(id);
    this.serverAds = this.serverAds.flatMap((ad) => (ad.id !== id ? [ad] : ad.status === 'rejected' || (ad.startsAt ?? 0) > Date.now() ? [] : [{ ...ad, status: 'stopped' as const }]));
    this.realAds = this.realAds.filter((ad) => ad.id !== id);
    this.changed();
  }
  get videoAds() { return videoAdsFor([...this.runningAds, ...(hasTestData ? sampleVideoAds : [])], this.adAudience); }
  get runningAds() { return this.myAds.filter((ad) => isRunning(ad, Date.now())); }
  adsBy(businessID: string) { return (hasTestData ? sampleAds : []).filter((ad) => ad.businessID === businessID); }

  /** A free post for followers, or a paid ad after the person's yes. A real ad needs a payment, a check and a server to reach others. */
  async postAd({ days, ...ad }: Pick<Ad, 'title' | 'text' | 'interest' | 'isPaid' | 'video' | 'picture' | 'country' | 'language' | 'views'> & { days: number }) {
    if (!this.businessAccount) return;
    const id = makeID();
    const video = ad.video && await keepVideo(ad.video, id);
    this.keepAds([{ ...ad, video, id, businessID: 'mine', name: this.businessAccount.name, isMine: true, endsAt: endOf(days, Date.now()) }, ...this.runningAds]);
    // Status opens with the new card first under Business cards, and a note saying who sees it.
    this.set({ createsAd: false, showsBusinessAccount: false, tab: 'status', statusStart: undefined, adPosted: ad.isPaid ? 'paid' : 'followers' });
  }
  /** Counts a view of this business's own ad, so it stops once the views paid for are used. */
  sawAd(id: string) { if (this.myAds.some((ad) => ad.id === id && ad.views !== undefined)) this.keepAds(this.myAds.map((ad) => (ad.id === id ? seenOnce(ad) : ad))); }
  removeAd(id: string) { this.keepAds(this.myAds.filter((ad) => ad.id !== id)); }
  private keepAds(ads: Ad[]) {
    for (const { id, video } of this.myAds) if (video && !ads.some((ad) => ad.id === id)) deleteVideo(video);
    this.myAds = ads;
    save('myAds', ads);
    this.changed();
  }

  /** Opens the business's chat and asks what the ad's button says. */
  askFromAd(ad: Ad) {
    this.set({ businessID: ad.businessID });
    if (ad.ask) this.askBusiness(t(ad.ask));
  }

  // Status

  post(text: string, source?: string, media?: Media, url?: string, font?: string, background?: string, song?: Song, words?: PostWords[], textAt?: { x: number; y: number }) { this.keepPosts([{ id: makeID(), text, source, at: Date.now(), ...(media && { media }), ...(url && { url }), ...(font && font !== 'clean' && { font }), ...(background && !media && { background }), ...(song && { song }), ...(media && words?.length && { words }), ...(textAt && !media && text && { textAt }) }, ...this.posts]); }
  /** Whether Huddle's server has songs (Apple Music), and whether they can go on photos, videos and words or only on their own. */
  music = { on: false, onPosts: false };
  private hasAskedMusic = false;
  /** Songs saved from friends' statuses or the song list, newest first. Kept on this phone. */
  savedSongs: Song[] = [];
  isSongSaved = (id: string) => this.savedSongs.some((one) => one.id === id);
  /** Saves the song, or unsaves it if it's saved. Says whether it's saved now. */
  toggleSaveSong(song: Song) {
    this.savedSongs = toggleSavedSong(this.savedSongs, song);
    save('savedSongs', this.savedSongs);
    this.changed();
    return this.isSongSaved(song.id);
  }
  async loadMusic() {
    if (this.hasAskedMusic || !serverURL) return;
    this.hasAskedMusic = true;
    try {
      const answer = await (await fetch(`${serverURL.replace(/\/+$/, '')}/music/on`)).json() as { on?: boolean; onPosts?: boolean };
      this.music = { on: answer.on === true, onPosts: answer.on === true && answer.onPosts === true };
      this.changed();
    } catch { this.hasAskedMusic = false; }
  }
  /** Shares a Reviews item to Status, with your own stars and words if you reviewed it. */
  postReviewItem(itemId: string) {
    const item = this.reviews.items.find((one) => one.id === itemId);
    if (!item) return;
    const mine = this.profile && this.reviews.reviews.filter((review) => review.itemId === itemId && review.userId === this.profile!.id).sort((a, b) => b.createdAt - a.createdAt)[0];
    const card: PostCard = { itemId, title: item.title, category: item.category, ...(item.image && { image: item.image }), ...(item.price && { price: item.price }),
      ...(item.wasPrice && { wasPrice: item.wasPrice }), ...(item.store && { store: item.store }), ...(item.ratingCount && { rating: item.avgRating }),
      ...(mine && { stars: mine.stars, review: mine.text.slice(0, 200) }) };
    const text = item.price ? t('Deal: {item}', { item: item.title }) : mine ? t('My review: {item}', { item: item.title }) : item.title;
    this.keepPosts([{ id: makeID(), text, source: t('From Reviews'), at: Date.now(), card, ...(item.price && { url: buyLinkOf(item) }) }, ...this.posts]);
  }
  deletePost(id: string) {
    const media = this.posts.find((item) => item.id === id)?.media;
    if (media) deleteMedia(media);
    this.keepPosts(this.posts.filter((item) => item.id !== id));
  }
  /** Status updates last 24 hours, as in other chat apps. Older ones, and their photos and videos, are deleted. */
  dropOldPosts(now = Date.now()) {
    const old = this.posts.filter((item) => !isLivePost(item, now));
    if (!old.length) return;
    old.forEach((item) => { if (item.media) deleteMedia(item.media); });
    this.keepPosts(this.posts.filter((item) => isLivePost(item, now)));
  }
  private keepPosts(posts: Post[]) {
    this.posts = posts;
    save('posts', posts);
    this.changed();
  }

  handleIdea(reference: string) {
    this.handledIdeas = [...this.handledIdeas, reference];
    this.changed();
  }

  setTopics(topics: Topic[]) {
    this.topics = topics;
    save('topics', topics);
    this.changed();
  }

  // AI

  // The use stays after signing out, so signing in again doesn't reset the limits.
  get aiUse(): AIUse { return usageToday(this.savedUse, new Date()); }
  private keepUse(values: Partial<AIUse>) {
    this.savedUse = { ...this.aiUse, ...values };
    save('aiUse', this.savedUse);
    this.changed();
  }

  /** A test purchase. The finished app must use Apple's and Google's in-app purchases here and never charge without the person's yes. */
  async buy(purchase: Period | 'topUp' | 'end' | SearchPack): Promise<string | undefined> {
    if (this.aiServer) return this.aiServer.buy(purchase, this.prices.id).then(() => undefined, (error: Error) => error.message);
    this.keepUse(purchase === 'topUp' ? { extra: this.aiUse.extra + topUpAnswers } : purchase in searchPacks ? { searchExtra: (this.aiUse.searchExtra ?? 0) + searchPacks[purchase as SearchPack] }
      : purchase === 'end' ? { plus: undefined } : { plus: purchase as Period, country: this.prices.id });
    return undefined;
  }

  /** Huddle's own server, when the app was built with one. */
  readonly aiServer = serverURL ? new AIServer({
    url: serverURL, token: serverPassStore, counted: (use) => this.keepUse(use), ranOut: () => this.set({ aiOutNote: true }), paused: (isPaused) => { if (this.aiPaused !== isPaused) this.set({ aiPaused: isPaused }); }, isSpoken: () => !!this.talk, country: () => this.profile?.country ?? countryOf(this.profile?.phone)?.id ?? this.prices.id,
  }) : undefined;

  /** Turns a recording into text on Huddle's server, for Expo Go, which has no speech recognizer. */
  readonly transcribe = this.aiServer ? (audio: string, format: string) => this.aiServer!.hear(audio, format, this.language) : undefined;

  /** Messages from friends leave the phone for Huddle's Claude only after the person turns this on. */
  get readsChats() { return this.ai.readsChats ?? !this.aiServer; }

  /** Real news for each Status topic, by topic and language. */
  private news = new Map<string, { news?: News; problem?: string; loadedAt: number }>();
  private newsKey(topic: string, focus = '') { return `${topic.trim().toLowerCase()}|${this.language}|${focus.trim().toLowerCase()}|${(placeLabel(this.newsPlace) ?? '').toLowerCase()}|${this.newsCountry}`; }
  /** A Status card's news, or with `focus` the news on one of its filters, such as Fitness on Health. */
  newsOn(topic: string, focus = '') {
    const exact = this.news.get(this.newsKey(topic, focus));
    if (exact?.news || exact?.problem) return exact;
    // Nothing yet for this exact card (a new city or language): the same topic's saved news, until the new one comes.
    const start = `${topic.trim().toLowerCase()}|`;
    const end = `|${focus.trim().toLowerCase()}|`;
    for (const [key, one] of this.news) if (one.news?.stories.length && key.startsWith(start) && key.includes(end)) return { ...one, problem: undefined };
    return exact;
  }
  /** The news last shown on each card, kept on the phone, newest 30 cards. */
  private keepNewsCache() {
    const kept = [...this.news].filter(([, one]) => one.news?.stories.length).sort(([, a], [, b]) => b.news!.at - a.news!.at).slice(0, 30);
    save('newsCache', Object.fromEntries(kept.map(([key, one]) => [key, one.news!])));
  }

  /**
   * Where the few local stories on each card are from: the city the phone is in, found once, or a city the person
   * typed. Only the city and state ever leave the phone. The country's news is from this place's country.
   */
  newsPlace?: NewsPlace;
  isFindingNewsPlace = false;
  newsPlaceProblem?: string;
  get newsCountry() { return this.newsPlace?.country ?? this.prices.id; }
  private findingNewsPlace?: Promise<void>;
  /** Looked for once each time the app opens, so news waits for it only the first time. */
  private hasLookedForNewsPlace = false;
  findNewsPlace() {
    this.findingNewsPlace ??= this.lookForNewsPlace().finally(() => { this.findingNewsPlace = undefined; });
    return this.findingNewsPlace;
  }
  private async lookForNewsPlace() {
    this.hasLookedForNewsPlace = true;
    this.isFindingNewsPlace = true;
    this.newsPlaceProblem = undefined;
    this.changed();
    const found = await roughPlace();
    this.isFindingNewsPlace = false;
    if (found) this.keepNewsPlace({ city: found.city, region: found.region, country: found.country });
    else { this.newsPlaceProblem = 'Allow location for Huddle in your phone’s Settings, so news can include your city.'; this.changed(); }
  }
  private keepNewsPlace(place: NewsPlace) {
    this.newsPlace = place;
    this.newsPlaceProblem = undefined;
    save('newsPlace', place);
    this.changed();
  }
  private get newsWhere(): NewsWhere { return this.newsPlace ? { city: this.newsPlace.city, region: this.newsPlace.region } : {}; }

  async loadNews(topic: string, isRetry = false, focus = '') {
    // The first time, the phone finds its city first, so the card has its few local stories. Without it, the country's and the world's.
    // Each time the app opens it checks the city again by itself; it waits only when there's none yet.
    if (!this.hasLookedForNewsPlace) { const finding = this.findNewsPlace(); if (!this.newsPlace) await finding; }
    const key = this.newsKey(topic, focus);
    const had = this.news.get(key);
    if (!this.aiServer || (had && !isRetry && Date.now() - had.loadedAt < 30 * 60_000)) return;
    this.news.set(key, { news: had?.news, loadedAt: Date.now() });
    this.changed();
    const loaded = await this.aiServer.news(topic, this.language, this.newsCountry, focus || undefined, this.newsWhere).then((news) => ({ news }), (error: Error) => ({ news: had?.news, problem: error.message }));
    this.news.set(key, { ...loaded, loadedAt: Date.now() });
    if (!('problem' in loaded)) this.keepNewsCache();
    this.changed();
  }
  /** One story in a few points, or a card's news as one short read, in the person's language. */
  summarizeStory(url: string, topic: string) {
    if (!this.aiServer) return Promise.reject(new Error('Summaries need Huddle’s server.'));
    return this.aiServer.newsSummary(url, this.language, topic);
  }
  summarizeNews(topic: string, focus = '') {
    if (!this.aiServer) return Promise.reject(new Error('Summaries need Huddle’s server.'));
    return this.aiServer.newsDigest(topic, this.language, this.newsCountry, focus || undefined, this.newsWhere);
  }

  private async findPlaces(ask: PlaceAsk, language: Language): Promise<Place[] | undefined> {
    if (!this.aiServer) { if (hasTestData) return samplePlaces(ask); throw new Error('Finding places needs Huddle’s server. Check your connection and try again.'); }
    const at = ask.near ? undefined : await roughLocation();
    if (!ask.near && !at) throw new Error('Name the area too, such as “dentist in Irving”, or allow location in your phone settings.');
    // The city goes too, so places can be found on the web when Huddle has no Google key.
    const place = ask.near ? undefined : await roughPlace();
    try {
      return await this.aiServer.places(ask, at, language, place);
    } catch (error) {
      // No made-up places: without the server's places search, it says so.
      if (error instanceof ServerProblem && error.code === 'places') throw new Error('Finding real places isn’t set up on Huddle’s server yet.');
      if (error instanceof ServerProblem && error.code === 'places-limit') return undefined;
      throw error;
    }
  }

  /** Real movies near the phone, or in the city named. Nothing without Huddle's server, so the phone shows its samples. */
  private async findMovies(question: string): Promise<LiveMovies | undefined> {
    if (!this.aiServer) return undefined;
    const place = await roughPlace();
    const near = question.match(/\b(?:in|near|at)\s+([A-Z][\w .'-]+?)(?:\s+(?:today|tonight|tomorrow|this|on|for)\b|[?.!]|$)/)?.[1] ?? '';
    if (!place && !near) throw new Error('Name the city too, such as “movies in Plano tonight”, or allow location in your phone settings.');
    return this.aiServer.liveMovies(question, showDayIn(question), place, near);
  }

  /** Real events near the person in the next 7 days, for the Status page. Looked up twice a day at most. */
  nearbyEvents: LiveEvent[] = [];
  private nearbyEventsAt = 0;
  private findsNearbyEvents = false;
  async loadNearbyEvents() {
    const now = Date.now();
    if (!this.aiServer || this.findsNearbyEvents || now - this.nearbyEventsAt < 12 * 3_600_000) return;
    this.findsNearbyEvents = true;
    try {
      const at = await roughLocation();
      if (!at) return;
      const day = (ahead: number) => new Date(now + ahead * 86_400_000).toISOString().slice(0, 10);
      const tastes = this.tasteLanguages.filter((name) => name !== 'English');
      const indian = tastes.some((name) => ['Telugu', 'Hindi', 'Tamil', 'Malayalam', 'Kannada'].includes(name));
      const what = `concerts, games, comedy and shows${tastes.length ? `, including ${tastes.join(' and ')}${indian ? ' and other Indian' : ''} events such as concerts, comedy and festivals` : ''}`;
      const found = await this.aiServer.events({ what, near: '', from: day(0), to: day(7) }, at, await roughPlace(), true);
      this.nearbyEvents = found.filter((event) => !event.isSample).slice(0, 6);
      this.nearbyEventsAt = Date.now();
      void save('nearbyEvents', { at: this.nearbyEventsAt, events: this.nearbyEvents });
      this.changed();
    } catch {
      // Tried, so it waits an hour before trying again.
      this.nearbyEventsAt = Date.now() - 11 * 3_600_000;
    } finally { this.findsNearbyEvents = false; }
  }

  private async findEvents(ask: EventAsk): Promise<LiveEvent[]> {
    if (!this.aiServer) { if (hasTestData) return sampleEvents(ask); throw new Error('Finding events needs Huddle’s server. Check your connection and try again.'); }
    const at = ask.near ? undefined : await roughLocation();
    if (!ask.near && !at) throw new Error('Name the city too, such as “concerts in Dallas”, or allow location in your phone settings.');
    const place = ask.near ? undefined : await roughPlace();
    try {
      return await this.aiServer.events(ask, at, place);
    } catch (error) {
      if (error instanceof ServerProblem && error.code === 'events') throw new Error('Finding real events isn’t set up on Huddle’s server yet.');
      throw error;
    }
  }

  choose(values: Partial<AIChoices>) {
    this.ai = { ...this.ai, ...values };
    save('ai', this.ai);
    this.changed();
  }

  private sessionSettings = (() => {
    const app = this;
    return {
      assistant: () => withFinders(app.aiServer?.assistant ?? huddleAssistant, {
        places: (ask, language) => app.findPlaces(ask, language), events: (ask) => app.findEvents(ask), movies: (question) => app.findMovies(question), isLive: !!app.aiServer,
        warm: () => { if (app.aiServer) void roughPlace(); },
        step: (label) => { if (app.aiStep !== label) { app.aiStep = label; app.changed(); } },
        listings: async (question) => {
          if (!app.listingReply(question)) return undefined;
          if (!app.here) await app.findHere();
          return app.listingReply(question);
        },
      }),
      // A friend's voice message may be in any language, so none is assumed.
      get isLive() { return !!app.aiServer; },
      locate: () => exactLocation(),
      watchLocation: (moved: (spot: { latitude: number; longitude: number }) => void) => watchLocation(moved),
      get transcribe() { return app.aiServer ? (audio: string, format: string) => app.aiServer!.hear(audio, format) : undefined; },
      canAsk: (question: string) => {
        // Rides, food, movies, businesses' listed data and other simple requests don't use up answers. Huddle's server keeps its own count of the rest.
        const canAsk = !!app.aiServer || answersLeft(app.aiUse) > 0 || localAnswer(question, languageOf(question, app.language)).kind !== 'text' || !!app.listingReply(question);
        if (!canAsk) app.set({ showsPlans: true });
        return canAsk;
      },
      answered: (answer: Answer) => { if (!app.aiServer && answer.kind === 'text') app.keepUse(count(app.aiUse, countsFor(app.aiUse))); },
      runChatCommand: (text: string, chatID: string) => app.runChatCommand(text, chatID),
      doChatCommand: (command: ChatCommand, chatID: string, language: Language) => app.doChatCommand(command, chatID, language),
      recall: (question: string, language: Language, chatID?: string) => app.recall(question, language, chatID),
      get editDoc() { return app.aiServer ? (content: DocContent, ask: string, language: Language) => app.aiServer!.editDoc(content, ask, language) : undefined; },
      get language() { return app.language; },
      get readsChats() { return app.readsChats; },
      get privateIdeas() { return app.ai.privateIdeas; },
    };
  })();

  /** Every friend's chat as lines to search: words, and what each doc, photo or place is. */
  private recallChats() {
    return this.sessions.filter((session) => session.friend).map(({ id, friendName: name, me, room }) => ({
      id, name, me, messages: room.messages.flatMap(({ sender, sentAt, body }) => {
        const text = lineOf(body, room);
        return text ? [{ sender, sentAt, text, ...(body.kind === 'doc' && { docID: body.docID }) }] : [];
      }),
    }));
  }

  /** What a question about the chats finds. A friend tagged with @, such as "@Alex what doc did I send", narrows it to that chat. */
  private found(question: string, language: Language, chatID?: string) {
    const chats = this.recallChats();
    const tagged = taggedIn(question, chats);
    return recallIn(question, chats, new Date(), language, chatID ?? tagged?.id, !!tagged);
  }

  /** Answers "what did I talk about with Alex on December 11?" from the chats on this phone. */
  private recall(question: string, language: Language, chatID?: string): Promise<string> | undefined {
    const found = this.found(question, language, chatID);
    if (!found) return undefined;
    const server = this.aiServer;
    // Friends' messages go to Claude only if the person turned that on. Without it, the messages found are the answer.
    if (!server || !this.readsChats || !found.lines.length || answersLeft(this.aiUse) < 1) return Promise.resolve(found.text);
    return server.recall(question, found.lines.map(({ at, chatID: _chat, docID: _doc, ...line }) => ({ ...line, day: new Date(at).toDateString() })), language).catch(() => found.text);
  }

  /** Buttons under that answer: each doc it found, to open in its chat, and the chat itself when it's about one friend. */
  recallLinks(question: string, language: Language): ChatLink[] {
    const found = this.found(question, language);
    if (!found?.lines.length) return [];
    const docs = [...new Map(found.lines.filter((line) => line.docID).map((line) => [line.docID!, line])).values()].slice(-3);
    const chats = [...new Set(found.lines.map((line) => line.chatID).filter(Boolean))] as string[];
    return [
      ...docs.map((line) => ({ chatID: line.chatID!, docID: line.docID, label: line.text.replace(/^📄\s*/, '').split(' — ')[0]! })),
      ...(chats.length === 1 ? [{ chatID: chats[0]!, label: `Open chat with ${found.lines[0]!.chat}` }] : []),
    ];
  }

  /** Opens a friend's chat from an AI answer, and the doc in it if one was named. */
  openFromAnswer(link: ChatLink) {
    const session = this.sessions.find((one) => one.id === link.chatID);
    if (!session) return;
    this.openChat(session);
    if (link.docID) session.showDoc(link.docID);
  }

  /** The spoken conversation going on, if any. It follows the person from page to page. */
  talk?: Talk;
  /** The AI tab shows the conversation whole, like a call. Other pages show it in a bar above their cards. */
  get showsTalkView() {
    // A card asked for while talking, like a food order to fill in, needs the chat on screen.
    const { turns } = this.aiChat;
    const answer = turns.length > this.turnsBeforeTalk ? turns[turns.length - 1].answer : undefined;
    return !!this.talk && !this.talkInBar && this.tab === 'ai' && !this.isOverTabs && !this.showsPlans && (!answer || answer.kind === 'text');
  }
  /** The person chose to see the chat while they talk. */
  talkInBar = false;
  private turnsBeforeTalk = 0;
  showTalk(isWhole: boolean) { this.set({ talkInBar: !isWhole }); }
  startTalk() {
    if (this.talk || !this.profile) return;
    this.talkInBar = false;
    this.turnsBeforeTalk = this.aiChat.turns.length;
    if (this.openSession) this.openSession.setAsking(true);
    const spoken = new Map(this.businesses.map((chat) => [chat.info.id, chat.messages.length]));
    let turnID = this.aiChat.turns[this.aiChat.turns.length - 1]?.id;
    let panel = this.openSession?.panel;
    let note = this.languageNote;
    const news = (): string => {
      const words: string[] = [];
      if (this.languageNote !== note) { note = this.languageNote; if (note) words.push(note.text); }
      const business = this.openBusiness;
      const session = this.openSession;
      if (business) {
        const from = spoken.get(business.info.id) ?? 0;
        if (business.isLooking) return '';
        spoken.set(business.info.id, business.messages.length);
        words.push(...business.messages.slice(from).filter((message) => message.from !== 'me').map((message) => spokenBody(business, message.body, this.language)));
      } else if (session) {
        if (session.panel !== panel && !session.panel.isThinking) {
          panel = session.panel;
          const { answer, problem, question, places, events } = panel;
          if (question) words.push(answer ?? (problem ? t(problem) : spokenAnswer(places ? { kind: 'places', ask: { what: '', near: '' }, places } : events ? { kind: 'events', ask: { what: '', near: '' }, events } : { kind: 'text', text: '' }, this.language)));
        }
      } else {
        const turn = this.aiChat.turns[this.aiChat.turns.length - 1];
        if (turn && turn.id !== turnID && (turn.answer || turn.problem)) { turnID = turn.id; words.push(turn.answer ? spokenAnswer(turn.answer, this.language) : t(turn.problem!)); }
      }
      return readable(words.filter(Boolean).map((word) => (/[.!?।:]$/.test(word.trim()) ? word : `${word}.`)).join(' '));
    };
    const send = async (text: string) => {
      const [business, session] = [this.openBusiness, this.openSession];
      if (business) this.askBusiness(text);
      else if (session) { session.setAsking(true); session.setDraft(text); await session.submitDraft(); }
      else { const problem = this.askAnywhere(text); if (problem) this.set({ note: problem }); }
      await this.settled();
      if (this.showsPlans) this.endTalk();
    };
    const end = () => { this.talk = undefined; this.changed(); };
    // The language can change in the middle of the conversation.
    // It listens through pauses and decides itself when the person is done, so it can answer as soon as they stop.
    const ears = (events: EarEvents, mode?: { overSpeech?: boolean }) => listen(this.language, events, this.sampleWords, { continuous: true, overSpeech: mode?.overSpeech, transcribe: this.transcribe });
    this.talk = new Talk({ ears, mouth: mouthFor(() => this.language), partner: { send, news }, changed: this.changed, ended: end, hearsOverSpeech: hearsOverSpeech() });
    const { talk } = this;
    this.unwatchTalk = this.subscribe(() => { if (this.talk === talk) setTimeout(() => talk.notice(), 0); });
    talk.start(t('I’m listening. What can I do for you?'));
  }
  private unwatchTalk?: () => void;
  endTalk() { this.unwatchTalk?.(); this.unwatchTalk = undefined; this.talk?.end(); }

  /** What the web preview "hears", since it has no microphone: a whole order, from question to pickup. */
  private get sampleWords(): string | undefined {
    const chat = this.openBusiness;
    if (chat instanceof ShopChat && chat.shop.pickup) {
      const last = chat.messages[chat.messages.length - 1]?.body;
      if (last?.kind === 'places') return t('the nearest one');
      if (last?.kind === 'quote' || (last?.kind === 'text' && last.text.endsWith('?') && !chat.orders.length && chat.messages.length > 2)) return t('yes');
      return chat.orders.length ? (last?.kind === 'order' && chat.messages.some(({ from, body }) => from === 'me' && body.kind === 'text' && body.text === t('My orders')) ? t('bye') : t('My orders')) : t('Do you have grilled chicken?');
    }
    if (chat) return t(chat.info.quickAsks[Math.min(chat.info.quickAsks.length - 1, 2)]);
    if (this.openSession) return t('What did we talk about yesterday?');
    return this.aiChat.turns.length ? t('order at the drive-through') : t('What did Alex say yesterday?');
  }

  /** Ends once whatever is on screen has answered. */
  private async settled() {
    const isDone = () => {
      const { openBusiness: business, openSession: session } = this;
      if (business) return !business.isLooking && business.messages[business.messages.length - 1]?.from !== 'me';
      if (session) return !session.panel.isThinking;
      const turn = this.aiChat.turns[this.aiChat.turns.length - 1];
      return !turn || !!turn.answer || !!turn.problem;
    };
    for (let i = 0; i < 900 && !isDone(); i++) await new Promise((done) => setTimeout(done, 100));
  }

  private newAIChat() {
    const app = this;
    return new AIChat({
      assistant: () => app.sessionSettings.assistant(),
      canAsk: (question) => app.sessionSettings.canAsk(question),
      recall: (question, language) => app.sessionSettings.recall(question, language),
      recallLinks: (question, language) => app.recallLinks(question, language),
      answered: (answer) => app.sessionSettings.answered(answer),
      doChatCommand: (command, language) => app.answerChatCommand(command, language),
      get language() { return app.language; },
    }, this.changed);
  }
  /** The person's own chat with AI. */
  aiChat = this.newAIChat();

  readonly bookings: Bookings = new Bookings({
    changed: () => { save('myBookings', this.bookings.list); save('bookingInbox', this.bookings.inbox); this.syncBookings(); this.changed(); },
    customer: () => this.profile?.name ?? 'You',
  });

  /** Opens My bookings, at one booking if given. */
  openBookings(code?: string) { this.set({ showsBookings: true, bookingCode: code, businessID: undefined, showsBusinessPage: false, sheet: undefined }); }

  /** "Cancel Friday's tickets" or "move me to an aisle seat": AI shows exactly what changes and any fee, and waits for a tap. */
  private answerBookingAsk(text: string): boolean {
    const ask = bookingAskIn(text, this.bookings.all, new Date());
    if (!ask) return false;
    const made = this.bookings.proposeFromAsk(ask);
    this.aiChat.show(text, isProposal(made) ? { kind: 'booking', proposalID: made.id } : { kind: 'booking', text: made.text, values: made.values, showsList: ask.kind === 'list' });
    return true;
  }

  private begin(profile: Profile) {
    this.profile = profile;
    showMyPhoto(profile.photo && photoURI(profile.photo));
    this.businesses = !hasTestData ? [] : businessChats({ language: this.language, changed: this.changed, phone: profile.phone, booked: (booking) => this.bookings.add(booking) }, this.aiServer?.deskFor);
    // The sample businesses' own bookings for this customer show in My bookings too.
    const now = Date.now();
    for (const chat of this.businesses) {
      if (chat instanceof AirlineChat) chat.bookings.forEach((booking) => this.bookings.keep(flightBooking(booking, now)));
      else if (chat.shop.when) chat.orders.forEach((order) => this.bookings.keep(shopBooking(chat.shop, order, now)));
    }
    this.sessions = (hasTestData ? demoFriends : []).map((friend) => new ChatSession({
      id: friend.chatID, me: profile.id, myName: profile.name, isDemo: true, settings: this.sessionSettings, changed: this.changed,
      transport: localTransport(demoHistory(profile.id, profile.name, Date.now(), friend)),
    }));
    this.addLiveSession();
    void this.restoreBookings();
    // Wishes for saved dates: now, and every minute while Huddle is open.
    void this.checkWishes();
    clearInterval(this.wishTimer);
    // Every minute, so a wish goes out right after 12:00 AM where its person lives.
    this.wishTimer = setInterval(() => void this.checkWishes(), 60_000);
    // The reviews cleanup runs on a schedule, never when a screen opens: now, then every few hours.
    void this.cleanUpReviews();
    clearInterval(this.reviewTimer);
    this.reviewTimer = setInterval(() => void this.cleanUpReviews(), cleanUpEveryMs);
    // Fresh releases and deals on a schedule while Huddle is open: each category loads again once its window passes.
    clearInterval(this.reviewRefresh);
    this.reviewRefresh = setInterval(() => { void this.loadAllReviewItems('Deals'); }, 30 * 60_000);
    // Every 2 minutes, items still without a picture are looked up again, a few at a time. It uses no AI, so it costs nothing.
    clearInterval(this.pictureRefresh);
    this.pictureRefresh = setInterval(() => void this.findMissingPictures(), 2 * 60_000);
    setTimeout(() => void this.findMissingPictures(), 20_000);
  }
  private reviewTimer?: ReturnType<typeof setInterval>;
  private reviewRefresh?: ReturnType<typeof setInterval>;
  private pictureRefresh?: ReturnType<typeof setInterval>;
  /** When each item was last looked up for a picture, so the next look-up takes others. */
  private pictureTriedAt: Record<string, number> = {};
  private isFindingPictures = false;
  async findMissingPictures() {
    if (this.isFindingPictures) return;
    const missing = missingPictures(this.reviews, 8, { first: this.showsReviews ? this.reviewCategory : undefined, open: this.reviewItemID, triedAt: this.pictureTriedAt });
    if (!this.aiServer || !missing.length) return;
    const at = Date.now();
    for (const item of missing) this.pictureTriedAt[item.id] = at;
    this.isFindingPictures = true;
    try {
      const found = await this.aiServer.reviewPictures(missing);
      if (Object.keys(found).length) this.keepReviews(await this.reviewSource.addPictures(found));
    } catch { /* Tried again in 2 minutes. */ } finally { this.isFindingPictures = false; }
  }
  async cleanUpReviews(now = Date.now()) { this.keepReviews(await this.reviewSource.cleanUp(now)); }
  private keepReviews(data: ReviewData) { if (data !== this.reviews) { this.reviews = data; this.changed(); } }

  /** People the person chats with, whose reviews come first. */
  get reviewFriends(): Set<string> { return new Set(this.sessions.flatMap((session) => (session.friend ? [session.friend.id] : []))); }
  /** Every category starts loading when Reviews opens, one after another, so each tab has real items when it's tapped. */
  async loadAllReviewItems(first: ReviewCategory) {
    for (const category of [first, ...reviewCategories.filter((name) => name !== first)]) await this.loadReviewItems(category);
  }
  leaveReviews() { this.showsReviews = false; this.reviewItemID = undefined; this.changed(); }
  /** How many people looked at an item today, by its id: only real counts of 20 or more, from Huddle's server. */
  looking: Record<string, number> = {};
  private dealEvents: DealEvent[] = [];
  private dealSeen = new Set<string>();
  private dealTimer?: ReturnType<typeof setTimeout>;
  get helpsReviews() { return this.ai.helpsReviews !== false; }
  get helpsHuddle() { return this.ai.helpsHuddle !== false; }
  private usageSince = '';
  private usageIsNew = false;
  private usageWaiting: Partial<Record<Feature, number>> = {};
  private usageTimer?: ReturnType<typeof setTimeout>;
  /** One more use of a feature. Sent with others once a minute: just counts, with no name, text or place. */
  countFeature(feature: Feature) {
    if (!this.aiServer || !this.helpsHuddle || !this.profile) return;
    addUse(this.usageWaiting, feature);
    this.usageTimer ??= setTimeout(() => this.sendUsage(), 60_000);
  }
  private sendUsage() {
    clearTimeout(this.usageTimer);
    this.usageTimer = undefined;
    const events = this.usageWaiting;
    this.usageWaiting = {};
    if (!this.aiServer || !this.helpsHuddle) return;
    const isNew = this.usageIsNew && this.usageSince === usageDay();
    const country = this.profile?.country ?? countryOf(this.profile?.phone)?.id;
    void this.aiServer.usage({ events: events as Record<string, number>, since: this.usageSince, ...(isNew && { isNew }), ...(country && { country }) }).then(() => { if (isNew) this.usageIsNew = false; }, () => {});
  }
  /**
   * Counts what the person did with a deal or product: shown (once a day on this phone), opened, tapped to buy or
   * shared. Sent together every 15 seconds, with no name or number. Nothing when Help improve Reviews is off.
   */
  countDeal(item: ReviewItem, kind: NonNullable<DealEvent['kind']>) {
    if (kind === 'opened') countUse('dealOpen');
    if (!this.aiServer || !this.helpsReviews || item.isSample) return;
    if (kind === 'seen') {
      const key = `${new Date().toDateString()}|${item.id}`;
      if (this.dealSeen.has(key)) return;
      this.dealSeen.add(key);
    }
    this.dealEvents.push({ kind, id: item.id, item: dealOf(item) });
    if (this.dealEvents.length >= 40) this.sendDeals();
    else this.dealTimer ??= setTimeout(() => this.sendDeals(), 15_000);
  }
  private sendDeals() {
    clearTimeout(this.dealTimer);
    this.dealTimer = undefined;
    const events = this.dealEvents.splice(0);
    if (!events.length || !this.aiServer) return;
    const server = this.aiServer;
    // The city and state go with the counts, for totals by place. Nothing finer leaves the phone.
    void roughPlace().catch(() => undefined).then((near) => server.dealStats(events, this.prices.id, near && { city: near.city, region: near.region }))
      .then((looking) => this.keepLooking(looking), () => {});
  }
  /** Asks how many people looked at these today, for search results and an item's page. */
  loadLooking(items: ReviewItem[]) {
    const real = items.filter((item) => !item.isSample).slice(0, 60);
    if (!this.aiServer || !real.length) return;
    void this.aiServer.dealsLooking(real.map((item) => ({ id: item.id, item: dealOf(item) })), this.prices.id).then((looking) => this.keepLooking(looking), () => {});
  }
  private keepLooking(looking: Record<string, number>) {
    if (!Object.keys(looking).length) return;
    this.looking = { ...this.looking, ...looking };
    this.changed();
  }

  openReviews(itemID?: string, category?: ReviewCategory) { if (!this.showsReviews) countUse('reviews'); this.showsReviews = true; this.reviewItemID = itemID; this.reviewCategory = category ?? 'Movies'; this.changed(); void this.findMissingPictures(); }
  closeReviews() { if (this.reviewItemID) this.reviewItemID = undefined; else this.showsReviews = false; this.changed(); }
  /** Whether the person booked or bought it through Huddle. */
  bookedThroughHuddle(item: ReviewItem) {
    const title = item.title.toLowerCase();
    return this.bookings.list.some((booking) => booking.title.toLowerCase() === title || booking.businessName.toLowerCase() === title);
  }
  async writeReview(item: ReviewItem, stars: number, text: string) {
    const me = this.profile;
    if (!me) return;
    this.keepReviews(await this.reviewSource.addReview({ id: makeID(), itemId: item.id, userId: me.id, userName: me.name, stars, text, verified: this.bookedThroughHuddle(item), createdAt: Date.now() }));
    void this.summarizeReviews(item.id);
  }
  async replyToReview(reviewId: string, text: string) {
    const me = this.profile;
    if (me) this.keepReviews(await this.reviewSource.addReply({ id: makeID(), reviewId, userId: me.id, userName: me.name, text, createdAt: Date.now() }));
  }
  /** When each category was last looked up, kept on the phone so opening the app again doesn't search again. */
  private reviewLookups: Record<string, number> = {};
  /** After the server's day of spending runs out, nothing more loads until this time. */
  private reviewsPausedUntil = 0;
  /** Today's AI spending ran out, so nothing new loads for now. */
  get reviewsArePaused() { return Date.now() < this.reviewsPausedUntil; }
  /** Real items for a category, found on the web once a day. Without a server, the samples stay. */
  async loadReviewItems(category: ReviewCategory, brand?: string, again = false) {
    const name = `${category}:${brand ?? ''}`;
    const now = Date.now();
    const last = this.reviewLookups[name];
    // Each category is searched once per its window (deals every 6 hours, the rest every 12 or 24); "Search again" skips the wait, but not a spent day.
    if (again) this.reviewsPausedUntil = 0;
    if (!this.aiServer || this.loadingReviews.has(name) || now < this.reviewsPausedUntil) return;
    if (!again && last !== undefined && (last < 0 ? now < -last : refreshSlot(category, last) === refreshSlot(category, now))) return;
    this.loadingReviews.add(name);
    this.changed();
    try {
      const found = await this.aiServer.reviewItems(category, await roughPlace(), brand, this.tasteLanguages, this.profile?.country);
      if (found.length) {
        this.keepReviews(await this.reviewSource.addWebItems(category, found, Date.now(), category === 'Movies' ? brand : undefined, brand));
        this.reviewLookups[name] = Date.now();
      // Found nothing: try again in an hour, not on every visit.
      } else this.reviewLookups[name] = -(Date.now() + 3_600_000);
      void save('reviewLookups.v3', this.reviewLookups);
    } catch (problem) {
      // Today's AI spending ran out: wait an hour, quietly.
      if (problem instanceof ServerProblem && (problem.code === 'budget' || problem.code === 'limit')) { this.reviewsPausedUntil = Date.now() + 10 * 60_000; }
    } finally { this.loadingReviews.delete(name); this.changed(); }
  }
  /** Products searched for in Reviews, by what was typed: the product found with its best prices, or why not. */
  private products = new Map<string, { found?: ProductFound & { itemID?: string; itemIDs?: string[] }; problem?: string; isLoading?: boolean }>();
  productFor(query: string) { return this.products.get(query.trim().toLowerCase()); }
  /**
   * Looks a typed product up on the web, once per search: its exact name, its price at stores in the person's country,
   * cheapest first. The product is added to Reviews too, so it can be opened, rated and counted like any other.
   */
  async searchProduct(query: string, listed?: ReviewItem) {
    const key = query.trim().toLowerCase();
    if (!this.aiServer || key.length < 3 || this.products.has(key)) return;
    this.products.set(key, { isLoading: true });
    this.changed();
    try {
      const found: ProductFound & { itemID?: string; itemIDs?: string[] } = await this.aiServer.productSearch(query.trim(), await roughPlace(), !!listed);
      // Opened from Reviews: it's already there, so only its prices are kept.
      if (found.isProduct && listed) found.itemID = listed.id;
      // A brand or a kind of thing: each product goes into Reviews, where opening it compares its prices.
      else if (!found.isProduct && found.choices?.length) {
        const day = new Date().toISOString().slice(0, 10);
        for (const category of new Set(found.choices.map((one) => one.category))) {
          this.keepReviews(await this.reviewSource.addWebItems(category, found.choices.filter((one) => one.category === category).map((one) => ({
            title: one.title, brand: one.brand, about: one.about, image: one.image, releaseDate: day, price: one.price, wasPrice: one.wasPrice, store: one.store, buyLink: one.link, link: one.link,
          })), Date.now()));
        }
        found.itemIDs = found.choices.map((one) => this.reviews.items.find((item) => item.category === one.category && item.title.toLowerCase() === one.title.toLowerCase())?.id).filter((id): id is string => !!id);
      }
      else if (found.isProduct) {
        const best = found.offers[0]!;
        this.keepReviews(await this.reviewSource.addWebItems(found.category, [{ title: found.title, brand: found.brand, about: found.about, image: found.image, releaseDate: new Date().toISOString().slice(0, 10),
          price: best.price, wasPrice: best.wasPrice, store: best.store, buyLink: best.link, link: best.link }], Date.now()));
        found.itemID = this.reviews.items.find((item) => item.category === found.category && item.title.toLowerCase() === found.title.toLowerCase())?.id;
      }
      this.products.set(key, { found });
    } catch (error) {
      this.products.set(key, { problem: error instanceof Error ? error.message : 'Couldn’t search right now. Try again.' });
      // A problem can be tried again later.
      setTimeout(() => { if (this.products.get(key)?.problem) this.products.delete(key); }, 60_000);
    }
    this.changed();
  }
  /** Whether real items for a category or brand are still being looked up. */
  isLoadingReviews(category: ReviewCategory, brand?: string) { return this.loadingReviews.has(`${category}:${brand ?? ''}`); }
  private loadingReviews = new Set<string>();
  async suggestGift(title: string, link?: string, about?: string) {
    const me = this.profile;
    if (me) this.keepReviews(await this.reviewSource.suggestGift({ title, link, about, by: me.id, byName: me.name }, Date.now()));
  }
  async markHelpful(reviewId: string) { if (this.profile) this.keepReviews(await this.reviewSource.toggleHelpful(reviewId, this.profile.id)); }
  /**
   * A vote in a Reviews poll: final, kept on this phone, and sent to Huddle's server so everyone's totals show. The city
   * and state go with it only when Help improve Reviews is on. Sent again later if the phone was offline.
   */
  async voteReviewPoll(pollId: string, option: number) {
    const poll = this.reviews.polls.find((one) => one.id === pollId);
    if (!this.profile || !poll || poll.voters[this.profile.id] !== undefined) return;
    this.keepReviews(await this.reviewSource.vote(pollId, this.profile.id, option));
    const title = pollTitles(poll, this.reviews.items)[option];
    if (!title || poll.isSample) return;
    this.keepPollVotes([...this.pollVotesWaiting.filter((one) => one.pollId !== pollId), { pollId, title }]);
    void this.sendPollVotes();
  }
  /** Votes not yet on the server, such as from a phone that was offline. */
  pollVotesWaiting: { pollId: string; title: string }[] = [];
  private keepPollVotes(votes: { pollId: string; title: string }[]) { this.pollVotesWaiting = votes.slice(-50); save('pollVotesWaiting', this.pollVotesWaiting); }
  private isSendingVotes = false;
  private async sendPollVotes() {
    if (!this.aiServer || this.isSendingVotes || !this.pollVotesWaiting.length) return;
    this.isSendingVotes = true;
    try {
      const near = this.helpsReviews ? await roughPlace().catch(() => undefined) : undefined;
      for (const waiting of [...this.pollVotesWaiting]) {
        const poll = this.reviews.polls.find((one) => one.id === waiting.pollId);
        try {
          if (poll) {
            const found = await this.aiServer.pollVote({ ...this.pollAsk(poll), option: waiting.title, counts: this.helpsReviews,
              ...(near && { place: { city: near.city, region: near.region, country: near.country ?? this.prices.id } }) });
            this.keepReviews(await this.reviewSource.setEveryone(poll.id, found.counts, this.profile?.id, found.mine));
          }
          this.keepPollVotes(this.pollVotesWaiting.filter((one) => one !== waiting));
        } catch (problem) {
          // A wrong vote is dropped; no connection keeps it for next time.
          if (problem instanceof ServerProblem && problem.code === 'poll') this.keepPollVotes(this.pollVotesWaiting.filter((one) => one !== waiting));
          else break;
        }
      }
    } finally { this.isSendingVotes = false; }
  }
  private pollAsk(poll: ReviewPoll) {
    const about = poll.aboutItem ? this.reviews.items.find((item) => item.id === poll.aboutItem)?.title : undefined;
    return { poll: { id: poll.id, category: poll.category, question: poll.question, ...(about && { about }) }, shown: pollTitles(poll, this.reviews.items) };
  }
  private pollAskedAt = new Map<string, number>();
  /** Everyone's totals for a poll on screen, asked at most once a minute. Votes still waiting are sent first. */
  async loadPollTotals(pollId: string) {
    const poll = this.reviews.polls.find((one) => one.id === pollId);
    if (!this.aiServer || !poll || poll.isSample || Date.now() - (this.pollAskedAt.get(pollId) ?? 0) < 60_000) return;
    this.pollAskedAt.set(pollId, Date.now());
    if (this.pollVotesWaiting.length) await this.sendPollVotes();
    try {
      const found = await this.aiServer.pollTotals(this.pollAsk(poll));
      this.keepReviews(await this.reviewSource.setEveryone(pollId, found.counts, this.profile?.id, found.mine));
    } catch { /* The phone's own count shows until the server answers. */ }
  }
  private summarizing = new Set<string>();
  /** AI's three lines on what people liked and disliked, made again when new reviews arrive. */
  async summarizeReviews(itemID: string) {
    const item = this.reviews.items.find((entry) => entry.id === itemID);
    if (!item || !needsSummary(item) || this.summarizing.has(itemID)) return;
    const reviews = this.reviews.reviews.filter((review) => review.itemId === itemID);
    if (!reviews.length) return;
    this.summarizing.add(itemID);
    try {
      const answer = await this.sessionSettings.assistant().ask(summaryAsk(item, reviews), [], this.language);
      const summary = answer.kind === 'text' ? summaryFrom(answer.text) : undefined;
      if (summary) this.keepReviews(await this.reviewSource.setSummary(itemID, summary));
    } catch { /* The last summary stays until the next try. */ } finally { this.summarizing.delete(itemID); }
  }
  private wishTimer?: ReturnType<typeof setInterval>;

  /** Asks a small hotel for a room, once one is free that day. Its owner confirms; the sample hotels say yes after a moment. */
  /** `waits`: customer care confirms it in the chat, rather than the hotel's owner after a moment. */
  requestRoom(rooms: RoomCounts, booking: MyBooking, waits = false): string | undefined {
    const day = dayKey(booking.startsAt);
    const taken = this.bookings.list.filter((item) => item.businessID === booking.businessID && item.status !== 'cancelled' && dayKey(item.startsAt) === day)
      .reduce((sum, item) => sum + roomsFor(item.people), 0);
    if (roomsLeft(rooms, day, taken) < roomsFor(booking.people)) return 'No rooms left that day. Try another day.';
    const cents = booking.paidCents;
    this.bookings.add({ ...booking, isRequest: true, paidCents: 0, history: [{ text: 'Asked the hotel', at: Date.now() }] });
    if (booking.businessID !== 'mine' && !waits) setTimeout(() => this.bookings.confirmRequest(booking.code, cents), 6000);
    return undefined;
  }

  /** Sends booking records to Huddle's server a moment after a change, so they're kept if the phone is lost. */
  private bookingSync?: ReturnType<typeof setTimeout>;
  private syncBookings() {
    if (!this.aiServer) return;
    clearTimeout(this.bookingSync);
    this.bookingSync = setTimeout(() => void this.aiServer?.keepBookings(this.bookings.list).catch(() => {}), 2000);
  }
  /** On a new phone, My bookings comes back from the server. */
  private async restoreBookings() {
    if (!this.aiServer || this.bookings.list.length) return;
    try {
      const found = (await this.aiServer.loadBookings()) as MyBooking[];
      for (const booking of found) if (booking && typeof booking.code === 'string') this.bookings.keep(booking);
    } catch { /* Try again next time the app opens. */ }
  }

  savedDates: SavedDate[] = [];
  pendingWishes: PendingWish[] = [];
  saveDate(date: Omit<SavedDate, 'doneYear'>): string | undefined {
    const tidy = tidyDate(date);
    if ('problem' in tidy) return tidy.problem;
    const others = this.savedDates.filter((item) => item.id !== tidy.id);
    if (others.length >= dateLimits.dates) return 'That’s the most dates for now.';
    this.keepDates([...others, tidy]);
    void this.checkWishes();
    return undefined;
  }
  removeDate(id: string) {
    this.keepDates(this.savedDates.filter((item) => item.id !== id));
    this.keepWishes(this.pendingWishes.filter((wish) => wish.dateID !== id));
  }
  /** Writes today's wishes. Each is sent by itself, or kept for a yes when the person asked for that. */
  async checkWishes() {
    const now = new Date();
    for (const date of dueToday(this.savedDates, now)) {
      const session = this.sessions.find((item) => item.id === date.chatID);
      if (!session) continue;
      // Marked first, so a slow answer can't write it twice.
      this.keepDates(this.savedDates.map((item) => (item.id === date.id ? { ...item, doneYear: dateIn(now, date.timeZone).year } : item)));
      try {
        const answer = await this.sessionSettings.assistant().ask(wishAsk(date, nameOf(this.language), this.profile?.name ?? ''), [], this.language);
        const text = answer.kind === 'text' ? answer.text.trim() : '';
        if (!text) throw new Error('no wish');
        if (date.askFirst) this.keepWishes([...this.pendingWishes, { dateID: date.id, chatID: date.chatID, text, year: dateIn(now, date.timeZone).year }]);
        else await session.perform({ type: 'message', text });
      } catch {
        // Try again on the next check.
        this.keepDates(this.savedDates.map((item) => (item.id === date.id ? { ...item, doneYear: undefined } : item)));
      }
    }
  }
  async sendWish(wish: PendingWish, text: string) {
    const session = this.sessions.find((item) => item.id === wish.chatID);
    if (!session || !text.trim()) return;
    if (await session.perform({ type: 'message', text: text.trim() })) this.keepWishes(this.pendingWishes.filter((item) => item !== wish));
  }
  dropWish(wish: PendingWish) { this.keepWishes(this.pendingWishes.filter((item) => item !== wish)); }
  private keepDates(dates: SavedDate[]) { this.savedDates = dates; save('savedDates', dates); this.changed(); }
  private keepWishes(wishes: PendingWish[]) { this.pendingWishes = wishes; save('pendingWishes', wishes); this.changed(); }

  private addLiveSession() {
    if (!this.profile || !this.liveRoom) return;
    const { id, name } = this.profile;
    this.sessions = [new ChatSession({
      id: 'live', me: id, myName: name, isDemo: false, settings: this.sessionSettings, changed: this.changed,
      transport: liveTransport(this.liveRoom.server, this.liveRoom.code, id),
    }), ...this.sessions];
  }
}

export const app = new AppModel();

/** Redraws the component whenever anything in the app changes. */
export function useApp() {
  useSyncExternalStore(app.subscribe, app.getVersion, app.getVersion);
  return app;
}

/** What a deal or product is, the same on every phone: never who looked. */
const dealOf = (item: ReviewItem) => ({ category: item.category, title: item.title, ...(item.brand && { brand: item.brand }), ...(item.store && { store: item.store }) });

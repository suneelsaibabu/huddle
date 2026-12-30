// Real businesses on Huddle's server: found in the Businesses tab, their page, a customer's chat with one, and the
// business's own inbox of customer chats. Chats refresh every few seconds while open.
import { useEffect, useRef, useState, type ComponentRef } from 'react';
import { Image, Pressable, ScrollView, TextInput, View } from 'react-native';
import { Modal } from '../ui/Modal.tsx';
import { SafeAreaProvider, useSafeAreaInsets } from 'react-native-safe-area-context';
import { app } from '../appModel.ts';
import { answerLines, type Answers } from '../core/bookingForm.ts';
import { localeOf, t } from '../core/language.ts';
import type { ChatSeat, CustomerChat, FollowerPost, Inbox as InboxData, PageMessage, PublicPage, SeatBookingTime, TeamMember, TeamRole, TeamStatus, Who } from '../core/pages.ts';
import { dollars } from '../core/bookings.ts';
import { seatKindNames, seatsOf, totalOf, type SeatPlan } from '../core/seatPlans.ts';
import { dayTimes, nextDays, upcomingTimes, type ShowTime, type Showing } from '../core/showings.ts';
import { pickAdPhoto } from '../pictureFiles.ts';
import { WheelDropdown } from '../ui/WheelDropdown.tsx';
import { DeckTabs, PlanGrid } from './PlanPicker.tsx';
import { seatLook } from './BookingParts.tsx';
import { Icon } from '../ui/icons.tsx';
import { Avatar, Button, KeyboardScreen, Metal, PlainButton, RoundButton, T, Title, styles, dismissMode } from '../ui/kit.tsx';
import { color } from '../ui/theme.ts';
import { AIWave } from '../ui/AIWave.tsx';
import { BookingFormSheet } from './BookingFormSheet.tsx';
import { Line, PageLinkButtons, RequestForm, Section, requestKinds, type RequestKind } from './Business.tsx';

const refreshMs = 4000;
/** The Chats list checks for business replies less often than an open chat. */
const listRefreshMs = 15_000;
const Logo = ({ page, size }: { page: Pick<PublicPage, 'name' | 'logo'>; size: number }) => (page.logo
  ? <Image source={{ uri: `data:image/jpeg;base64,${page.logo}` }} accessibilityLabel={t('{business} logo', { business: page.name })} style={{ width: size, height: size, borderRadius: size * 0.25, backgroundColor: color.field }} />
  : <Avatar name={page.name} size={size} />);
/**
 * The name, with a blue tick only when Huddle checked the business is real (its website names it). A business not
 * checked yet gets a New tag instead, so the tick means something.
 */
export function RealName({ name, checked, size }: { name: string; checked?: boolean; size: number }) {
  return (
    <View style={[styles.row, { gap: 6, flexShrink: 1 }]}>
      <T bold size={size} numberOfLines={1} style={{ flexShrink: 1 }}>{name}</T>
      {checked ? <View accessibilityLabel={t('Verified business')} style={[styles.center, { width: 16, height: 16, borderRadius: 8, backgroundColor: color.accent }]}><Icon name="check" size={11} color={color.white} /></View>
        : <T size={11} tone={color.soft} style={{ borderWidth: 1, borderColor: color.lineStrong, borderRadius: 10, paddingHorizontal: 7 }}>{t('New')}</T>}
    </View>
  );
}
/** ✓ when its website names it; else it's new on Huddle, which is fine for a small business with no website. */
const Badge = ({ page }: { page: PublicPage }) => (
  <View style={[styles.row, { gap: 4 }]}>
    {page.checked && <Icon name="check" size={12} color={color.bright} />}
    <T size={12} tone={color.muted}>{t(page.checked ? 'Checked by its website' : 'New on Huddle')}</T>
  </View>
);
const timeOf = (at: number) => new Date(at).toLocaleTimeString(localeOf(app.language), { hour: 'numeric', minute: '2-digit' });

/** The person's own business, at the top of their business chats: its customers' chats open from here. */
export function MyBusinessRow() {
  const page = app.serverPage;
  const [unread, setUnread] = useState(0);
  useRefresh(async () => {
    if (page?.status !== 'live') return;
    try { setUnread((await app.aiServer!.inbox(app.ownerWho)).chats.reduce((sum, chat) => sum + chat.unread, 0)); } catch { /* tries again */ }
  }, [page?.status], listRefreshMs);
  useEffect(() => { if (!page) void app.loadMyPage(); }, [page]);
  if (!page || page.status !== 'live' || app.businessAccount?.owns) return null;
  return (
    <Pressable role="button" onPress={() => app.set({ showsInbox: true })}
      style={({ pressed }) => [styles.row, styles.divider, { gap: 12, paddingVertical: 10, opacity: pressed ? 0.7 : 1 }]}>
      <Logo page={page} size={52} />
      <View style={{ flex: 1, gap: 2 }}>
        <T bold size={16} numberOfLines={1}>{page.name}</T>
        <T size={14} tone={color.muted} numberOfLines={1}>{t(unread ? 'Your business · {count} new from customers' : 'Your business · Customer chats', { count: unread })}</T>
      </View>
      {unread > 0 && <View style={[styles.center, { minWidth: 20, height: 20, paddingHorizontal: 5, borderRadius: 10, backgroundColor: color.accent }]}><T bold size={11}>{unread}</T></View>}
    </Pressable>
  );
}

/** This person's chats with real businesses, in the Chats list. Kept fresh while the list shows. */
export function PageChatRows({ query = '', onlyUnread = false }: { query?: string; onlyUnread?: boolean }) {
  useRefresh(() => app.loadPageChats(), [], listRefreshMs);
  const chats = app.pageChats.filter((chat) => (!query || chat.name.toLowerCase().includes(query)) && (!onlyUnread || chat.unread > 0));
  return chats.map((chat) => (
    <Pressable key={chat.id} role="button" onPress={() => app.set({ pageChatID: chat.id })}
      style={({ pressed }) => [styles.row, styles.divider, { gap: 12, paddingVertical: 10, opacity: pressed ? 0.7 : 1 }]}>
      <Logo page={chat} size={52} />
      <View style={{ flex: 1, gap: 2 }}>
        <View style={styles.row}>
          <View style={{ flex: 1 }}><RealName name={chat.name} checked={chat.checked} size={16} /></View>
          <T size={12} tone={chat.unread ? color.accent : color.faint}>{timeOf(chat.at)}</T>
        </View>
        <View style={styles.row}>
          <T size={14} tone={color.muted} numberOfLines={1} style={{ flex: 1 }}>{chat.lastFrom === 'customer' ? `${t('You')}: ` : ''}{chat.last}</T>
          {chat.unread > 0 && <View style={[styles.center, { minWidth: 20, height: 20, paddingHorizontal: 5, borderRadius: 10, backgroundColor: color.accent }]}><T bold size={11}>{chat.unread}</T></View>}
        </View>
      </View>
    </Pressable>
  ));
}

/** Real businesses for the search in the Businesses tab: by name or kind, or near you when nothing is typed. */
export function FoundBusinesses({ search }: { search: string }) {
  const [isLooking, setLooking] = useState(false);
  useEffect(() => {
    if (!app.aiServer) return;
    const timer = setTimeout(() => {
      setLooking(true);
      void app.searchPages(search).catch(() => {}).finally(() => setLooking(false));
    }, 500);
    return () => clearTimeout(timer);
  }, [search]);
  const pages = app.foundPages.filter((page) => !page.isMine);
  if (!app.aiServer || (!pages.length && !isLooking)) return null;
  return (
    <>
      <T bold size={13} tone={color.muted}>{t(search.trim() ? 'On Huddle' : 'On Huddle near you')}</T>
      <View style={[styles.box, { paddingVertical: 4 }]}>
        {isLooking && !pages.length && <View style={{ paddingVertical: 16 }}><AIWave size={5} /></View>}
        {pages.map((page) => (
          <Pressable key={page.id} role="button" onPress={() => app.set({ pageChatID: page.id })} style={[styles.row, { gap: 12, paddingHorizontal: 14, paddingVertical: 10 }]}>
            <Logo page={page} size={44} />
            <View style={{ flex: 1, gap: 2 }}>
              <RealName name={page.name} checked={!!page.checked} size={16} />
              <T size={13} tone={color.muted} numberOfLines={1}>{[t(page.kind), page.km !== undefined && t('{km} km', { km: page.km }), page.about].filter(Boolean).join(' · ')}</T>
              <Badge page={page} />
            </View>
            <Icon name="next" size={16} color={color.faint} />
          </Pressable>
        ))}
      </View>
    </>
  );
}

/**
 * A real business's page, laid out like other business pages: tapping it in the Businesses cards opens this, and
 * Chat opens its chat. Its own owner sees it as customers do.
 */
export function RealPage() {
  const insets = useSafeAreaInsets();
  const id = app.openPageID!;
  const [page, setPage] = useState<PublicPage | undefined>(() => app.foundPages.find((one) => one.id === id) ?? (app.serverPage?.id === id ? app.serverPage : undefined));
  const [problem, setProblem] = useState<string>();
  const [isBooking, setBooking] = useState(false);
  useEffect(() => { void app.aiServer?.page(id).then(setPage).catch((error: Error) => setProblem(error.message)); }, [id]);
  const follow = () => { if (page) void app.aiServer!.followPage(page.id, !page.isFollowing).then(setPage).catch(() => {}); };
  return (
    <ScrollView keyboardDismissMode={dismissMode} contentContainerStyle={{ padding: 20, paddingTop: 8, paddingBottom: insets.bottom + 24, gap: 14 }}>
      <RoundButton icon="back" label="Back" onPress={() => app.set({ openPageID: undefined })} />
      {!page ? (problem ? <T tone={color.dangerText}>{t(problem)}</T> : <AIWave size={6} />) : (
        <>
          <View style={[styles.center, { gap: 10 }]}>
            <Logo page={page} size={84} />
            <RealName name={page.name} checked={!!page.checked} size={20} />
            <T size={14} tone={color.muted} style={{ textAlign: 'center' }}>{[t(page.kind), page.about].filter(Boolean).join(' · ')}</T>
          </View>
          <View style={[styles.row, { gap: 10 }]}>
            <Button label="Chat" icon="chats" onPress={() => app.set({ pageChatID: page.id })} style={{ flex: 1 }} />
            {(page.bookingForm || !!page.showings?.length) && <Button label="Book" icon="ticket" finish="graphite" onPress={() => (page.showings?.length ? setBooking(true) : app.set({ pageChatID: page.id }))} style={{ flex: 1 }} />}
          </View>
          <PageLinkButtons links={page.links} />
          {!!page.offer && (
            <View style={[styles.box, styles.row, { gap: 8, padding: 14 }]}>
              <Icon name="sparkle" size={16} color={color.bright} />
              <T bold size={14} style={{ flex: 1 }}>{t('{percent}% off for Huddle users', { percent: page.offer.percent })}{page.offer.note ? ` · ${page.offer.note}` : ''}</T>
            </View>
          )}
          {/* Your own page looks just as customers see it: the Follow button is there, but you can't follow yourself. */}
          {page.isMine ? (
            <Button label="Follow" finish="graphite" disabled onPress={() => {}} />
          ) : (
            <>
              <View style={styles.row}><Button label={page.isFollowing ? 'Following' : 'Follow'} icon={page.isFollowing ? 'check' : undefined} finish="graphite" onPress={follow} style={{ flex: 1 }} /></View>
              <T size={13} tone={color.muted}>{t('Follow to see their posts on your Status.')}</T>
            </>
          )}
          {!!page.locations.length && (
            <Section title={t(page.locations.length === 1 ? 'Location' : 'Locations')}>
              {page.locations.map((place) => (
                <View key={place.id} style={{ gap: 4 }}>
                  <View style={[styles.row, { gap: 8 }]}><Icon name="pin" size={16} color={color.soft} /><T bold size={15} style={{ flex: 1 }}>{place.name}</T></View>
                  <T size={13} tone={color.muted}>{[t(place.hours), place.address].filter(Boolean).join(' · ')}</T>
                </View>
              ))}
            </Section>
          )}
          {!!page.history && <Section title={t('About')}><T size={14} tone={color.soft}>{page.history}</T></Section>}
          <Section title={t('Customer care')}>
            <Line icon="person" text={t('Its people answer in the chat, usually during opening hours.')} />
            <Line icon="status" text={t(page.checked ? 'Checked: its website names this business.' : 'New on Huddle: not checked by a website yet.')} />
          </Section>
          {page.isMine && <T size={12} tone={color.faint}>{t('This is your business, as customers see it.')}</T>}
          {isBooking && <SeatBooking page={page} close={() => setBooking(false)} sent={() => { setBooking(false); app.set({ pageChatID: page.id }); }} />}
        </>
      )}
    </ScrollView>
  );
}

/** Messages in a chat with a business, either side, in the same bubbles as other business chats. */
function Bubbles({ messages, mine, other }: { messages: PageMessage[]; mine: PageMessage['from']; other: string }) {
  return messages.map((message) => {
    const isMine = message.from === mine;
    return (
      <View key={message.id} style={{
        alignSelf: isMine ? 'flex-end' : 'flex-start', maxWidth: '84%', paddingHorizontal: 12, paddingVertical: 8, borderRadius: 16, borderWidth: 1, gap: 4, overflow: 'hidden',
        borderBottomRightRadius: isMine ? 4 : 16, borderBottomLeftRadius: isMine ? 16 : 4,
        borderColor: message.kind === 'confirmed' ? '#30D158' : isMine ? color.mineLine : color.theirsLine, backgroundColor: isMine ? color.mine : color.theirs,
      }}>
        <Metal finish={isMine ? 'bubble' : 'theirs'} />
        {!isMine && <T bold size={11} tone={color.muted} style={{ letterSpacing: 0.4 }}>{(mine === 'customer' && message.by ? `${message.by} · ${other}` : other).toUpperCase()}</T>}
        {isMine && mine === 'business' && !!message.by && <T bold size={11} tone={color.soft} style={{ letterSpacing: 0.4 }}>{message.by.toUpperCase()}</T>}
        {message.kind === 'booking' && <T bold size={12} tone={color.soft}>{t('Booking request')}</T>}
        {message.kind === 'confirmed' && <T bold size={12} tone="#30D158">{t('Confirmed')}</T>}
        <T size={16}>{message.text}</T>
        <T size={11} tone={isMine ? color.soft : color.faint} style={{ alignSelf: 'flex-end' }}>{timeOf(message.at)}</T>
      </View>
    );
  });
}

/** The header of a chat with a real business, the same as other business chats. Tapping the name shows its details. */
function ChatTop({ page, name, line, onBack, onInfo }: { page?: Pick<PublicPage, 'name' | 'logo' | 'checked'>; name: string; line: string; onBack: () => void; onInfo?: () => void }) {
  const insets = useSafeAreaInsets();
  return (
    <View style={{ paddingTop: insets.top + 4, paddingLeft: 4, paddingRight: 12, paddingBottom: 8, gap: 6, backgroundColor: color.black, borderBottomWidth: 1, borderColor: '#1F2024', flexDirection: 'row', alignItems: 'center' }}>
      <PlainButton icon="back" label="Back to chats" onPress={onBack} />
      <Pressable role="button" disabled={!onInfo} accessibilityLabel={`${name}. ${t('Business info')}`} onPress={onInfo} style={[styles.row, { flex: 1, minWidth: 0, minHeight: 48 }]}>
        {page ? <Logo page={page} size={36} /> : <Avatar name={name} size={36} />}
        <View style={{ flex: 1, minWidth: 0 }}>
          {page ? <RealName name={name} checked={!!page.checked} size={15} /> : <T bold size={15} numberOfLines={1}>{name}</T>}
          <T size={12} tone={color.muted} numberOfLines={1}>{line}</T>
        </View>
      </Pressable>
    </View>
  );
}

/** The message box at the bottom of a chat, the same as other business chats. */
function Composer({ send, placeholder }: { send: (text: string) => Promise<void>; placeholder: string }) {
  const [text, setText] = useState('');
  const [isSending, setSending] = useState(false);
  const go = async () => {
    if (!text.trim() || isSending) return;
    setSending(true);
    try { await send(text.trim()); setText(''); } finally { setSending(false); }
  };
  return (
    <View style={{ flexDirection: 'row', alignItems: 'flex-end', gap: 8, paddingHorizontal: 12 }}>
      <TextInput accessibilityLabel={t('Message')} placeholder={placeholder} placeholderTextColor={color.faint} value={text} onChangeText={setText}
        onSubmitEditing={() => void go()} submitBehavior="submit" returnKeyType="send" keyboardAppearance="dark"
        style={{ flex: 1, minWidth: 0, height: 44, borderRadius: 22, borderWidth: 1, borderColor: color.fieldLine, backgroundColor: color.panel, paddingHorizontal: 16, fontSize: 15, color: color.white }} />
      <RoundButton icon="send" label="Send" finish="silver" disabled={!text.trim() || isSending} onPress={() => void go()} />
    </View>
  );
}

/** Keeps a chat current while it's open. */
function useRefresh(load: () => Promise<void>, deps: unknown[], every = refreshMs) {
  const latest = useRef(load);
  useEffect(() => { latest.current = load; });
  useEffect(() => {
    void latest.current();
    const timer = setInterval(() => void latest.current(), every);
    return () => clearInterval(timer);
  }, [...deps, every]); // eslint-disable-line react-hooks/exhaustive-deps
}


/**
 * A chat with a real business: its details on top, then messages with its people. Requests, orders and bookings go
 * to them. Its own business sees the chat as customers do; their messages arrive in Customer chats.
 */
export function RealChat() {
  const insets = useSafeAreaInsets();
  const id = app.pageChatID!;
  const [page, setPage] = useState<PublicPage | undefined>(() => app.foundPages.find((one) => one.id === id) ?? (app.serverPage?.id === id ? app.serverPage : undefined));
  const [messages, setMessages] = useState<PageMessage[]>([]);
  const [line, setLine] = useState<number>();
  const [request, setRequest] = useState<RequestKind>();
  const [isBooking, setBooking] = useState(false);
  const [problem, setProblem] = useState<string>();
  const scroll = useRef<ComponentRef<typeof ScrollView>>(null);
  useEffect(() => { void app.aiServer?.page(id).then(setPage).catch((error: Error) => setProblem(error.message)); }, [id]);
  const isMine = !!page?.isMine;
  const show = (found: CustomerChat) => { setMessages(found.messages); setLine(found.line); };
  useRefresh(async () => { try { show(await app.aiServer!.chatWith(id)); } catch { /* tries again */ } }, [id, isMine]);
  const send = async (text: string, kind?: 'booking') => {
    setProblem(undefined);
    try { show(await app.aiServer!.writeTo(id, app.profile?.name ?? '', text, kind)); } catch (error) { setProblem(error instanceof Error ? error.message : 'Couldn’t send. Try again.'); }
  };
  const follow = () => { if (page) void app.aiServer!.followPage(page.id, !page.isFollowing).then(setPage).catch(() => {}); };
  const book = (answers: Answers) => {
    if (!page?.bookingForm) return undefined;
    const day = new Date(Date.now() + answers.day * 86_400_000).toLocaleDateString(localeOf(app.language), { weekday: 'short', month: 'short', day: 'numeric' });
    // Its people check it, ask if anything should change, and confirm it here.
    void send([t('Booking request'), day, ...answerLines(page.bookingForm, answers)].join('\n'), 'booking');
    setBooking(false);
    return undefined;
  };
  const name = page?.name ?? '';
  const pill = { alignSelf: 'center', textAlign: 'center', borderWidth: 1, borderColor: color.line, borderRadius: 999, paddingHorizontal: 10, paddingVertical: 3 } as const;
  return (
    <KeyboardScreen style={{ backgroundColor: color.black }}>
      <ChatTop page={page} name={name} line={t(isMine ? 'Your business · try it as a customer' : 'Its people answer here')}
        onBack={() => { app.set({ pageChatID: undefined }); void app.loadPageChats(); }} onInfo={() => app.set(app.openPageID === id ? { pageChatID: undefined } : { openPageID: id, pageChatID: undefined })} />
      <ScrollView ref={scroll} style={{ flex: 1 }} onContentSizeChange={() => scroll.current?.scrollToEnd({ animated: true })} keyboardDismissMode={dismissMode} keyboardShouldPersistTaps="handled"
        contentContainerStyle={{ padding: 14, gap: 8, flexGrow: 1, justifyContent: 'flex-end' }}>
        {!page ? (problem ? <T tone={color.dangerText}>{t(problem)}</T> : <AIWave size={6} />) : (
          <>
            {/* Tapping the name shows what the business published, as in other business chats. */}
            <T size={11} tone={color.faint} style={pill}>{t(page.checked ? 'On Huddle · checked by its website' : 'New on Huddle · not checked by a website yet')}</T>
            {!messages.length && <T size={14} tone={color.muted} style={{ textAlign: 'center', paddingVertical: 12 }}>{isMine
              ? t('Write here to try it. Your message arrives in Customer chats, marked as a test, where you answer as the owner.')
              : t('Write to {name}. Its people reply here, usually during opening hours.', { name })}</T>}
          </>
        )}
        <Bubbles messages={messages} mine="customer" other={name} />
        {!!line && <T size={13} tone={color.muted} style={{ alignSelf: 'center', textAlign: 'center' }}>{t(line === 1 ? 'You’re next in line. Someone from {name} will be with you soon.' : 'You’re number {line} in line. Someone from {name} will be with you soon.', { line, name })}</T>}
        {!!problem && !!page && <T size={13} tone={color.dangerText}>{t(problem)}</T>}
      </ScrollView>
      <View style={{ paddingTop: 10, paddingBottom: insets.bottom + 12, gap: 10, backgroundColor: color.black, borderTopWidth: 1, borderColor: '#1F2024' }}>
        {page ? (
          <>
            {request && <RequestForm kind={request} hasStore={false} businessName={name} close={() => setRequest(undefined)} send={(text) => { setRequest(undefined); void send(text); }} />}
            {isBooking && !!page.showings?.length && <SeatBooking page={page} close={() => setBooking(false)} sent={() => { setBooking(false); void app.aiServer!.chatWith(id).then(show).catch(() => {}); }} />}
            {isBooking && !page.showings?.length && page.bookingForm && <BookingFormSheet form={page.bookingForm} businessName={name} asks close={() => setBooking(false)} book={book} />}
            <ScrollView horizontal style={{ flexGrow: 0 }} showsHorizontalScrollIndicator={false} keyboardShouldPersistTaps="handled" contentContainerStyle={{ gap: 6, paddingHorizontal: 12 }}>
              {(page.bookingForm || !!page.showings?.length) && <Chip text={t('Book')} onPress={() => setBooking(true)} />}
              {requestKinds.map((kind) => <Chip key={kind} text={t(kind)} onPress={() => setRequest(kind)} />)}
              {isMine ? null : <Chip text={t(page.isFollowing ? 'Following' : 'Follow')} onPress={follow} />}
            </ScrollView>
            <Composer send={(text) => send(text)} placeholder={t('Ask {who}', { who: name })} />
          </>
        ) : null}
      </View>
    </KeyboardScreen>
  );
}

const Chip = ({ text, onPress }: { text: string; onPress: () => void }) => (
  <Pressable role="button" onPress={onPress} style={[styles.chip, { minHeight: 40 }]}><T size={13}>{text}</T></Pressable>
);

const statusWords: Record<TeamStatus, string> = { available: 'Available', busy: 'Busy', away: 'Away' };
const roleWords: Record<TeamRole, string> = { owner: 'Owner', manager: 'Manager', agent: 'Agent' };
const minutesText = (ms: number) => (ms < 60_000 ? t('just now') : t('{count} min', { count: Math.floor(ms / 60_000) }));

/**
 * A business's customer chats, for its owner or someone on its team. Each person says whether they take chats; new
 * customers go to whoever is free. The owner and managers see every chat and who has it; an agent sees their own.
 */
export function Inbox() {
  const insets = useSafeAreaInsets();
  const who = app.inboxWho ?? app.ownerWho;
  const [inbox, setInbox] = useState<InboxData>();
  const [open, setOpen] = useState<string>();
  const [showsSeats, setShowsSeats] = useState(false);
  const [showsPosts, setShowsPosts] = useState(false);
  const [problem, setProblem] = useState<string>();
  useRefresh(async () => { try { setInbox(await app.aiServer!.inbox(who)); } catch { /* tries again */ } }, [JSON.stringify(who)]);
  const me = inbox?.team.find((one) => one.isMe);
  const setStatus = async (status: TeamStatus) => {
    try { setInbox(await app.aiServer!.setStatus(who, { status })); } catch (error) { setProblem(error instanceof Error ? error.message : 'Try again.'); }
  };
  if (showsSeats && !open) return <SeatBookings who={who} close={() => setShowsSeats(false)} openChat={setOpen} />;
  if (showsPosts && !open) return <PostToFollowers who={who} close={() => setShowsPosts(false)} />;
  if (open && inbox) return <InboxThread who={who} chat={open} team={inbox.team} business={inbox.business} close={() => setOpen(undefined)} />;
  const isLead = inbox?.role !== 'agent';
  return (
    <ScrollView contentContainerStyle={{ padding: 20, paddingTop: 8, paddingBottom: insets.bottom + 24, gap: 14 }}>
      <View style={[styles.row, { gap: 12 }]}>
        <RoundButton icon="back" label="Back" onPress={() => app.set({ showsInbox: false, inboxWho: undefined })} />
        <View style={{ flex: 1 }}>
          <Title size={22}>{t('Customer chats')}</Title>
          {!!inbox && <T size={13} tone={color.muted}>{inbox.business} · {t(roleWords[inbox.role])}</T>}
        </View>
      </View>
      {!inbox ? <AIWave size={6} /> : (
        <>
          {/* Whether new customers come to this person. */}
          {me && (
            <View style={{ gap: 6 }}>
              <T size={13} tone={color.muted}>{t('You take new chats when Available, up to {count} at once. Away hands yours to others.', { count: me.most })}</T>
              <View style={[styles.row, { gap: 6 }]}>
                {(['available', 'busy', 'away'] as const).map((status) => (
                  <Pressable key={status} role="button" aria-selected={me.status === status} onPress={() => void setStatus(status)}
                    style={[styles.chip, { minHeight: 40, flex: 1, justifyContent: 'center' }, me.status === status && { backgroundColor: status === 'available' ? '#1F6F3A' : color.white }]}>
                    <T bold size={13} tone={me.status === status && status !== 'available' ? color.ink : color.white} style={{ textAlign: 'center' }}>{t(statusWords[status])}</T>
                  </Pressable>
                ))}
              </View>
            </View>
          )}
          {isLead && <Button label="Post to followers" icon="status" onPress={() => setShowsPosts(true)} />}
          {inbox.hasSeats && <Button label="Seat bookings" icon="ticket" finish="graphite" onPress={() => setShowsSeats(true)} />}
          {isLead && <TeamNow team={inbox.team} />}
          {!!problem && <T size={13} tone={color.dangerText}>{t(problem)}</T>}
          {!inbox.chats.length ? <T tone={color.muted}>{t('No chats yet. Customers write to you from your page.')}</T> : (
            <View style={[styles.box, { paddingVertical: 4 }]}>
              {inbox.chats.map((chat) => (
                <Pressable key={chat.id} role="button" onPress={() => setOpen(chat.id)} style={[styles.row, { gap: 12, paddingHorizontal: 14, paddingVertical: 10, opacity: chat.isClosed ? 0.55 : 1 }]}>
                  <Avatar name={chat.name} size={40} />
                  <View style={{ flex: 1, gap: 2 }}>
                    <T bold size={15}>{chat.name}</T>
                    <T size={13} tone={color.muted} numberOfLines={1}>{chat.last}</T>
                    <T size={12} tone={chat.line ? '#FF9F0A' : color.faint}>{chat.isClosed ? t('Closed')
                      : chat.line ? t('Waiting {time} · number {line} in line', { time: minutesText(chat.waitingMs ?? 0), line: chat.line })
                        : chat.isMine ? t('With you') : t('With {name}', { name: chat.agent ?? '' })}</T>
                  </View>
                  <View style={{ alignItems: 'flex-end', gap: 4 }}>
                    <T size={11} tone={color.faint}>{timeOf(chat.at)}</T>
                    {chat.unread > 0 && <View style={[styles.center, { minWidth: 20, height: 20, paddingHorizontal: 5, borderRadius: 10, backgroundColor: color.accent }]}><T bold size={11}>{chat.unread}</T></View>}
                  </View>
                </Pressable>
              ))}
            </View>
          )}
        </>
      )}
    </ScrollView>
  );
}

/** One customer's chat, answered by the business. Bookings are confirmed here; a chat can go to a teammate or be closed. */
function InboxThread({ who, chat, team, business, close }: { who: Who; chat: string; team: TeamMember[]; business: string; close: () => void }) {
  const insets = useSafeAreaInsets();
  const [thread, setThread] = useState<{ name: string; messages: PageMessage[]; agent?: string; isMine?: boolean; isClosed?: boolean; seats?: ChatSeat[] }>({ name: '', messages: [] });
  const [isPassing, setPassing] = useState(false);
  const scroll = useRef<ComponentRef<typeof ScrollView>>(null);
  useRefresh(async () => { try { setThread(await app.aiServer!.thread(who, chat)); } catch { /* tries again */ } }, [chat]);
  const reply = async (text: string, kind?: 'confirmed') => setThread(await app.aiServer!.reply(who, chat, text, kind));
  const pass = async (to: string) => { setPassing(false); await app.aiServer!.transfer(who, chat, to).catch(() => {}); close(); };
  const end = async () => { await app.aiServer!.closeChat(who, chat).catch(() => {}); close(); };
  const hasBooking = thread.messages.some((message) => message.kind === 'booking');
  const held = thread.seats?.filter((seat) => seat.status === 'held') ?? [];
  const booked = thread.seats?.filter((seat) => seat.status === 'booked') ?? [];
  const others = team.filter((one) => !one.isMe && !one.isWaiting);
  const line = thread.isClosed ? t('Closed') : thread.isMine ? t('With you') : thread.agent ? t('With {name}', { name: thread.agent }) : t('Waiting: answering takes it');
  return (
    <KeyboardScreen style={{ backgroundColor: color.black }}>
      <ChatTop name={thread.name} line={`${line} · ${business}`} onBack={close} />
      <ScrollView ref={scroll} style={{ flex: 1 }} onContentSizeChange={() => scroll.current?.scrollToEnd({ animated: true })} keyboardDismissMode={dismissMode} keyboardShouldPersistTaps="handled"
        contentContainerStyle={{ padding: 14, gap: 8, flexGrow: 1, justifyContent: 'flex-end' }}>
        <Bubbles messages={thread.messages} mine="business" other={thread.name} />
        {!!(held.length || booked.length) && (
          <T size={12} tone={held.length ? '#FF9F0A' : '#30D158'} style={{ alignSelf: 'center', textAlign: 'center' }}>{[
            held.length ? t('Held for 30 minutes: {seats}. Confirm booking books them.', { seats: held.map(seatWords).join(', ') }) : '',
            booked.length ? t('Booked: {seats}', { seats: booked.map(seatWords).join(', ') }) : '',
          ].filter(Boolean).join(' · ')}</T>
        )}
      </ScrollView>
      <View style={{ paddingTop: 10, paddingBottom: insets.bottom + 12, gap: 10, backgroundColor: color.black, borderTopWidth: 1, borderColor: '#1F2024' }}>
        {isPassing && (
          <View style={[styles.box, { marginHorizontal: 12, padding: 12, gap: 6 }]}>
            <T bold size={14}>{t('Pass this chat to')}</T>
            {others.map((one) => <Chip key={one.code} text={`${one.name} · ${t(statusWords[one.status])}`} onPress={() => void pass(one.code)} />)}
            <Chip text={t('Whoever is free next')} onPress={() => void pass('team')} />
          </View>
        )}
        <ScrollView horizontal style={{ flexGrow: 0 }} showsHorizontalScrollIndicator={false} keyboardShouldPersistTaps="handled" contentContainerStyle={{ gap: 6, paddingHorizontal: 12 }}>
          {hasBooking && <Chip text={t('Ask if it’s final')} onPress={() => void reply(t('I have your booking request. Is there anything you’d like to change, or is this final?'))} />}
          {hasBooking && <Chip text={t('Confirm booking')} onPress={() => void reply(t('Your booking is confirmed. See you then!'), 'confirmed')} />}
          {held.length > 0 && <Chip text={t('Let the seats go')} onPress={() => void app.aiServer!.releaseSeats(who, chat).then(setThread).catch(() => {})} />}
          {others.length > 0 && <Chip text={t('Pass to a teammate')} onPress={() => setPassing(!isPassing)} />}
          {!thread.isClosed && <Chip text={t('Close chat')} onPress={() => void end()} />}
        </ScrollView>
        <Composer send={(text) => reply(text)} placeholder={t('Reply to {who}', { who: thread.name })} />
      </View>
    </KeyboardScreen>
  );
}

/** Businesses this person works for: joining one with the owner's code, and opening its customer chats. */
export function Work() {
  const insets = useSafeAreaInsets();
  const [code, setCode] = useState('');
  const [name, setName] = useState(app.profile?.name ?? '');
  const [problem, setProblem] = useState<string>();
  const [note, setNote] = useState<string>();
  useRefresh(() => app.loadWork(), [], listRefreshMs);
  const join = async () => {
    setProblem(undefined);
    try {
      const joined = await app.aiServer!.join(code.trim(), name.trim());
      setCode('');
      // The owner's own code: they're on the team already, so their chats open.
      if (joined.isOwner) { app.set({ showsWork: false, showsInbox: true, inboxWho: undefined }); return; }
      setNote(t('Asked to join {business}. You can start once its owner allows you.', { business: joined.business }));
      void app.loadWork();
    } catch (error) { setProblem(error instanceof Error ? error.message : 'Try again.'); }
  };
  return (
    <KeyboardScreen>
      <ScrollView keyboardDismissMode={dismissMode} keyboardShouldPersistTaps="handled" contentContainerStyle={{ padding: 20, paddingTop: 8, paddingBottom: insets.bottom + 24, gap: 14 }}>
        <View style={[styles.row, { gap: 12 }]}>
          <RoundButton icon="back" label="Back" onPress={() => app.set({ showsWork: false })} />
          <View style={{ flex: 1 }}><Title size={22}>{t('Work for a business')}</Title></View>
        </View>
        {app.work.map((place) => (
          <Pressable key={place.page} role="button" disabled={place.isWaiting} onPress={() => app.set({ showsInbox: true, inboxWho: { page: place.page } })}
            style={[styles.box, styles.row, { gap: 12, padding: 14 }]}>
            <Logo page={{ name: place.business, logo: place.logo }} size={44} />
            <View style={{ flex: 1, gap: 2 }}>
              <T bold size={16}>{place.business}</T>
              <T size={13} tone={place.isWaiting ? '#FF9F0A' : color.muted}>{place.isWaiting ? t('Waiting for the owner to allow you') : `${t(roleWords[place.role])} · ${t(statusWords[place.status])} · ${place.name}`}</T>
            </View>
            {!place.isWaiting && <Icon name="next" size={16} color={color.faint} />}
          </Pressable>
        ))}
        <View style={[styles.box, { padding: 14, gap: 10 }]}>
          <T bold size={16}>{t('Join a business')}</T>
          <T size={13} tone={color.muted}>{t('Ask the owner for a code. They make it in Huddle for Business → Team.')}</T>
          <TextInput value={code} onChangeText={(text) => setCode(text.replace(/\D/g, '').slice(0, 8))} keyboardType="number-pad" placeholder={t('Code from the owner')} placeholderTextColor={color.faint}
            accessibilityLabel={t('Code from the owner')} keyboardAppearance="dark" style={styles.field} />
          <TextInput value={name} onChangeText={setName} maxLength={30} placeholder={t('Your name for customers, like Priya')} placeholderTextColor={color.faint}
            accessibilityLabel={t('Your name for customers')} keyboardAppearance="dark" style={styles.field} />
          <T size={12} tone={color.faint}>{t('Customers see only this name. The business sees it too, and nothing else about your account.')}</T>
          <Button label="Ask to join" disabled={code.length < 6 || !name.trim()} onPress={() => void join()} />
          {!!note && <T size={13} tone="#30D158">{note}</T>}
          {!!problem && <T size={13} tone={color.dangerText}>{t(problem)}</T>}
        </View>
      </ScrollView>
    </KeyboardScreen>
  );
}

const waitText = (ms: number) => (ms < 60_000 ? t('under a minute') : t('{count} min', { count: Math.round(ms / 60_000) }));

/** For the owner and managers: who is working now, and how many customers each answered today. */
export function TeamNow({ team }: { team: TeamMember[] }) {
  const members = team.filter((one) => !one.isWaiting);
  const order = { available: 0, busy: 1, away: 2 } as const;
  return (
    <View style={[styles.box, { padding: 14, gap: 10 }]}>
      <T bold size={15}>{t('Who’s working today')}</T>
      {[...members].sort((a, b) => order[a.status] - order[b.status]).map((one) => (
        <View key={one.code} style={[styles.row, { gap: 10, alignItems: 'flex-start' }]}>
          <View style={{ width: 9, height: 9, borderRadius: 5, marginTop: 6, backgroundColor: one.status === 'available' ? '#30D158' : one.status === 'busy' ? '#FF9F0A' : color.faint }} />
          <View style={{ flex: 1, gap: 2 }}>
            <T bold size={14}>{one.isMe ? t('{name} (you)', { name: one.name }) : one.name}</T>
            <T size={12} tone={color.muted}>{[t(statusWords[one.status]), t('{count} open now', { count: one.open })].join(' · ')}</T>
          </View>
          <View style={{ alignItems: 'flex-end', gap: 2 }}>
            <T bold size={14}>{t('{count} customers', { count: one.today?.chats ?? 0 })}</T>
            <T size={12} tone={color.muted}>{one.today?.waitMs !== undefined ? t('Answers in {time}', { time: waitText(one.today.waitMs) }) : t('{count} replies', { count: one.today?.replies ?? 0 })}</T>
          </View>
        </View>
      ))}
      <T size={12} tone={color.faint}>{t('Customers answered today, and how long they waited for a first answer. Only you and your managers see this.')}</T>
    </View>
  );
}

const showDay = (at: number) => new Date(at).toLocaleDateString(localeOf(app.language), { weekday: 'short', month: 'short', day: 'numeric' });
const showClock = (at: number) => new Date(at).toLocaleTimeString(localeOf(app.language), { hour: 'numeric', minute: '2-digit' });

/**
 * Booking seats with a cinema, bus company or venue: pick the movie, trip or event and its time, then seats on that
 * screen, bus or hall. The request goes to the business's chat, where its people confirm it; seats are held meanwhile.
 */
export function SeatBooking({ page, close, sent }: { page: PublicPage; close: () => void; sent: () => void }) {
  return (
    <Modal visible animationType="slide" presentationStyle="fullScreen" onRequestClose={close} statusBarTranslucent>
      <SafeAreaProvider><SeatBookingSteps page={page} close={close} sent={sent} /></SafeAreaProvider>
    </Modal>
  );
}

function SeatBookingSteps({ page, close, sent }: { page: PublicPage; close: () => void; sent: () => void }) {
  const insets = useSafeAreaInsets();
  const [now] = useState(() => Date.now());
  const [picked, setPicked] = useState<{ show: Showing; time: ShowTime }>();
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const plans = page.seatPlans ?? [];
  const kind = page.kind === 'Bus company' ? 'bus' : page.kind === 'Event venue' ? 'hall' : 'cinema';
  const matches = (value: string | undefined, wanted: string) => !wanted.trim() || (value ?? '').toLowerCase().includes(wanted.trim().toLowerCase());
  const shows = (page.showings ?? []).filter((show) => upcomingTimes(show, now).length && matches(show.from, from) && matches(show.to, to));
  const plan = picked && plans.find((one) => one.id === picked.show.plan);
  if (picked && plan) return <SeatStep page={page} plan={plan} show={picked.show} time={picked.time} back={() => setPicked(undefined)} sent={sent} />;
  if (picked) return <TicketStep page={page} show={picked.show} time={picked.time} back={() => setPicked(undefined)} sent={sent} />;
  return (
    <View style={{ flex: 1, backgroundColor: color.black, paddingTop: insets.top + 6 }}>
      <View style={[styles.row, { gap: 10, paddingHorizontal: 12, paddingBottom: 10, borderBottomWidth: 1, borderColor: '#1F2024' }]}>
        <RoundButton icon="close" label="Close" onPress={close} />
        <View style={{ flex: 1 }}>
          <T bold size={17}>{t(kind === 'bus' ? 'Book a trip' : kind === 'hall' ? 'Book an event' : 'Book a movie')}</T>
          <T size={12} tone={color.muted}>{page.name}</T>
        </View>
      </View>
      <ScrollView keyboardDismissMode={dismissMode} keyboardShouldPersistTaps="handled" contentContainerStyle={{ padding: 16, gap: 12, paddingBottom: insets.bottom + 24 }}>
        {kind === 'bus' && (
          <View style={styles.row}>
            <TextInput value={from} onChangeText={setFrom} placeholder={t('From')} placeholderTextColor={color.faint} accessibilityLabel={t('From')} keyboardAppearance="dark" style={[styles.field, { flex: 1 }]} />
            <TextInput value={to} onChangeText={setTo} placeholder={t('To')} placeholderTextColor={color.faint} accessibilityLabel={t('To')} keyboardAppearance="dark" style={[styles.field, { flex: 1 }]} />
          </View>
        )}
        {shows.map((show) => (
          <View key={show.id} style={[styles.box, { padding: 14, gap: 10 }]}>
            <View>
              <T bold size={17}>{show.title}</T>
              {!!(show.from && show.to) || !!plans.find((one) => one.id === show.plan) ? <T size={13} tone={color.muted}>{[show.from && show.to ? `${show.from} → ${show.to}` : '', plans.find((one) => one.id === show.plan)?.name].filter(Boolean).join(' · ')}</T> : null}
            </View>
            {/* Times grouped by day. */}
            {[...new Set(upcomingTimes(show, now).map((time) => showDay(time.at)))].map((dayName) => (
              <View key={dayName} style={{ gap: 6 }}>
                <T size={12} tone={color.soft}>{dayName}</T>
                <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
                  {upcomingTimes(show, now).filter((time) => showDay(time.at) === dayName).map((time) => (
                    <Pressable key={time.id} role="button" onPress={() => setPicked({ show, time })} style={[styles.chip, { minHeight: 40 }]}>
                      <T bold size={14}>{showClock(time.at)}</T>
                    </Pressable>
                  ))}
                </View>
              </View>
            ))}
          </View>
        ))}
        {!shows.length && <T tone={color.muted} style={{ textAlign: 'center', paddingVertical: 24 }}>{t(kind === 'bus' ? 'No trips match. Try other places, or ask in the chat.' : 'Nothing to book right now. Ask in the chat.')}</T>}
      </ScrollView>
    </View>
  );
}

function SeatStep({ page, plan, show, time, back, sent }: { page: PublicPage; plan: SeatPlan; show: Showing; time: ShowTime; back: () => void; sent: () => void }) {
  const insets = useSafeAreaInsets();
  const [deck, setDeck] = useState(0);
  const [taken, setTaken] = useState<string[]>([]);
  const [picked, setPicked] = useState<string[]>([]);
  const [problem, setProblem] = useState<string>();
  const [isSending, setSending] = useState(false);
  useRefresh(async () => {
    try {
      const found = await app.aiServer!.pageSeats(page.id, time.id);
      setTaken(found.taken);
      setPicked((mine) => mine.filter((seat) => !found.taken.includes(seat)));
    } catch { /* tries again */ }
  }, [time.id], listRefreshMs);
  const kinds = [...new Set(seatsOf(plan).map((seat) => seat.kind))];
  const lookOf = (seat: string) => (picked.includes(seat) ? seatLook.picked : taken.includes(seat) ? seatLook.taken : seatLook.free);
  const tap = (_row: number, _column: number, seat?: string) => {
    if (!seat || taken.includes(seat)) return;
    setProblem(undefined);
    setPicked((mine) => (mine.includes(seat) ? mine.filter((one) => one !== seat) : [...mine, seat].slice(-10)));
  };
  const when = `${showDay(time.at)} · ${showClock(time.at)}`;
  const send = async () => {
    setSending(true);
    try {
      await app.aiServer!.bookSeats({ id: page.id, time: time.id, seats: picked, name: app.profile?.name ?? '', when });
      sent();
    } catch (error) {
      setProblem(error instanceof Error ? error.message : 'Try again.');
      void app.aiServer!.pageSeats(page.id, time.id).then((found) => setTaken(found.taken)).catch(() => {});
    } finally { setSending(false); }
  };
  const cents = totalOf(plan, picked);
  return (
    <View style={{ flex: 1, backgroundColor: color.black, paddingTop: insets.top + 6, paddingBottom: insets.bottom + 12 }}>
      <View style={[styles.row, { gap: 10, paddingHorizontal: 12, paddingBottom: 10, borderBottomWidth: 1, borderColor: '#1F2024' }]}>
        <RoundButton icon="back" label="Back" onPress={back} />
        <View style={{ flex: 1, minWidth: 0 }}>
          <T bold size={16} numberOfLines={1}>{show.title}{show.from && show.to ? ` · ${show.from} → ${show.to}` : ''}</T>
          <T size={12} tone={color.muted} numberOfLines={1}>{when} · {plan.name}</T>
        </View>
      </View>
      <View style={{ paddingTop: 12 }}><DeckTabs plan={plan} deck={deck} setDeck={setDeck} /></View>
      <ScrollView style={{ flex: 1 }} contentContainerStyle={{ flexGrow: 1, justifyContent: 'center', paddingVertical: 16 }} maximumZoomScale={3} minimumZoomScale={1} pinchGestureEnabled>
        <ScrollView horizontal contentContainerStyle={{ flexGrow: 1, justifyContent: 'center', paddingHorizontal: 16 }} showsHorizontalScrollIndicator={false}>
          <PlanGrid plan={plan} deck={deck} size={28} lookOf={lookOf} onTap={tap} />
        </ScrollView>
      </ScrollView>
      <View style={{ paddingHorizontal: 14, gap: 8 }}>
        <T size={12} tone={color.muted} style={{ textAlign: 'center' }}>{kinds.map((one) => `${t(seatKindNames[one])}: ${plan.prices[one] !== undefined ? dollars(plan.prices[one]!) : '—'}`).join(' · ')}</T>
        <T bold size={15} style={{ textAlign: 'center' }}>{picked.length ? t('{seats} · {total}', { seats: picked.join(', '), total: dollars(cents) }) : t('Tap seats to pick them')}</T>
        {!!problem && <T size={13} tone={color.dangerText} style={{ textAlign: 'center' }}>{t(problem)}</T>}
        <Button label="Send booking request" disabled={!picked.length || isSending} onPress={() => void send()} />
        <T size={12} tone={color.faint} style={{ textAlign: 'center' }}>{t('{business} confirms it in your chat. Your seats are held for 30 minutes meanwhile. You pay the business directly for now.', { business: page.name })}</T>
      </View>
    </View>
  );
}

/** For the business: each upcoming time with the seats people booked or asked for, who they are, and their chat. */
export function SeatBookings({ who, close, openChat }: { who: Who; close: () => void; openChat: (chat: string) => void }) {
  const insets = useSafeAreaInsets();
  const [times, setTimes] = useState<SeatBookingTime[]>();
  const [problem, setProblem] = useState<string>();
  useRefresh(async () => { try { setTimes(await app.aiServer!.seatBookings(who)); } catch (error) { setProblem(error instanceof Error ? error.message : 'Try again.'); } }, [JSON.stringify(who)], listRefreshMs);
  return (
    <ScrollView contentContainerStyle={{ padding: 20, paddingTop: 8, paddingBottom: insets.bottom + 24, gap: 14 }}>
      <View style={[styles.row, { gap: 12 }]}>
        <RoundButton icon="back" label="Back" onPress={close} />
        <View style={{ flex: 1 }}><Title size={22}>{t('Seat bookings')}</Title></View>
      </View>
      {!times ? (problem ? <T tone={color.dangerText}>{t(problem)}</T> : <AIWave size={6} />) : !times.length ? <T tone={color.muted}>{t('Nothing booked yet. Add movies, trips or events in Bookings and locations, then publish your page.')}</T> : times.map((one) => {
        const count = (seats: typeof one.seats) => seats.reduce((sum, seat) => sum + (seat.tickets ?? 1), 0);
        const booked = count(one.seats.filter((seat) => seat.status === 'booked'));
        const held = count(one.seats) - booked;
        const people = [...new Map(one.seats.map((seat) => [seat.chat, seat])).values()];
        return (
          <View key={one.time} style={[styles.box, { padding: 14, gap: 8 }]}>
            <T bold size={16}>{one.show}{one.from && one.to ? ` · ${one.from} → ${one.to}` : ''}</T>
            <T size={13} tone={color.muted}>{showDay(one.at)} · {showClock(one.at)}</T>
            <T size={13} tone={color.soft}>{one.seatsInAll ? t('{booked} booked · {held} waiting for you · {free} free', { booked, held, free: Math.max(0, one.seatsInAll - booked - held) }) : t('{booked} tickets booked · {held} waiting for you', { booked, held })}</T>
            {people.map((person) => {
              const theirs = one.seats.filter((seat) => seat.chat === person.chat);
              const isHeld = theirs.some((seat) => seat.status === 'held');
              return (
                <Pressable key={person.chat} role="button" onPress={() => openChat(person.chat)} style={[styles.row, { gap: 10, minHeight: 48 }]}>
                  <Avatar name={person.name} size={34} />
                  <View style={{ flex: 1 }}>
                    <T bold size={14}>{person.name}</T>
                    <T size={12} tone={isHeld ? '#FF9F0A' : color.muted}>{theirs.map(seatWords).join(', ')} · {t(isHeld ? 'Waiting for you to confirm' : 'Booked')}</T>
                  </View>
                  <T size={13} tone={color.accent}>{t('Open chat')}</T>
                </Pressable>
              );
            })}
          </View>
        );
      })}
    </ScrollView>
  );
}

/** A seat like "G7", or a number of tickets when the show has no seat map. */
const seatWords = (seat: { seat?: string; tickets?: number }) => (seat.tickets ? t(seat.tickets === 1 ? '1 ticket' : '{count} tickets', { count: seat.tickets }) : seat.seat ?? '');

/** A show without a seat map: the customer asks for a number of tickets, and the business confirms in the chat. */
function TicketStep({ page, show, time, back, sent }: { page: PublicPage; show: Showing; time: ShowTime; back: () => void; sent: () => void }) {
  const insets = useSafeAreaInsets();
  const [tickets, setTickets] = useState(2);
  const [problem, setProblem] = useState<string>();
  const [isSending, setSending] = useState(false);
  const when = `${showDay(time.at)} · ${showClock(time.at)}`;
  const send = async () => {
    setSending(true);
    try {
      await app.aiServer!.bookSeats({ id: page.id, time: time.id, tickets, name: app.profile?.name ?? '', when });
      sent();
    } catch (error) { setProblem(error instanceof Error ? error.message : 'Try again.'); } finally { setSending(false); }
  };
  return (
    <View style={{ flex: 1, backgroundColor: color.black, paddingTop: insets.top + 6, paddingBottom: insets.bottom + 12 }}>
      <View style={[styles.row, { gap: 10, paddingHorizontal: 12, paddingBottom: 10, borderBottomWidth: 1, borderColor: '#1F2024' }]}>
        <RoundButton icon="back" label="Back" onPress={back} />
        <View style={{ flex: 1, minWidth: 0 }}>
          <T bold size={16} numberOfLines={1}>{show.title}{show.from && show.to ? ` · ${show.from} → ${show.to}` : ''}</T>
          <T size={12} tone={color.muted} numberOfLines={1}>{when}</T>
        </View>
      </View>
      <View style={{ flex: 1, justifyContent: 'center', alignItems: 'center', gap: 18 }}>
        <T bold size={17}>{t('How many tickets?')}</T>
        <View style={[styles.row, { gap: 24 }]}>
          <RoundButton icon="minus" label="Fewer tickets" disabled={tickets <= 1} onPress={() => setTickets(tickets - 1)} />
          <T bold size={40} aria-live="polite">{tickets}</T>
          <RoundButton icon="plus" label="More tickets" disabled={tickets >= 10} onPress={() => setTickets(tickets + 1)} />
        </View>
      </View>
      <View style={{ paddingHorizontal: 14, gap: 8 }}>
        {!!problem && <T size={13} tone={color.dangerText} style={{ textAlign: 'center' }}>{t(problem)}</T>}
        <Button label="Send booking request" disabled={isSending} onPress={() => void send()} />
        <T size={12} tone={color.faint} style={{ textAlign: 'center' }}>{t('{business} confirms it in your chat. You pay the business directly for now.', { business: page.name })}</T>
      </View>
    </View>
  );
}

/**
 * The owner or a manager posts to followers, free: words and a photo if they like, now or at a day and time ahead.
 * Followers see it in Updates and in their chat with the business. At most one a day and three a week.
 */
function PostToFollowers({ who, close }: { who: Who; close: () => void }) {
  const insets = useSafeAreaInsets();
  const [opened] = useState(() => Date.now());
  const [text, setText] = useState('');
  const [picture, setPicture] = useState<string>();
  const [day, setDay] = useState<number>();
  const [minutes, setMinutes] = useState(18 * 60);
  const [posts, setPosts] = useState<FollowerPost[]>();
  const [problem, setProblem] = useState<string>();
  const [isSending, setSending] = useState(false);
  const [sent, setSent] = useState<string>();
  useEffect(() => { void app.aiServer?.followerPosts(who).then(setPosts).catch(() => setPosts([])); }, [who]);
  const at = day === undefined ? undefined : day + minutes * 60_000;
  const isPast = at !== undefined && at <= opened;
  const send = async () => {
    setSending(true); setProblem(undefined); setSent(undefined);
    try {
      setPosts(await app.aiServer!.postToFollowers(who, { text: text.trim(), ...(picture && { picture }), ...(at && { at }) }));
      setSent(at ? t('Scheduled for {when}.', { when: `${showDay(at)} ${showClock(at)}` }) : t('Sent to your followers.'));
      setText(''); setPicture(undefined); setDay(undefined);
    } catch (error) { setProblem(error instanceof Error ? error.message : 'Try again.'); } finally { setSending(false); }
  };
  return (
    <ScrollView keyboardDismissMode={dismissMode} keyboardShouldPersistTaps="handled" contentContainerStyle={{ padding: 20, paddingTop: 8, paddingBottom: insets.bottom + 24, gap: 14 }}>
      <View style={[styles.row, { gap: 12 }]}>
        <RoundButton icon="back" label="Back" onPress={close} />
        <View style={{ flex: 1 }}><Title size={22}>{t('Post to followers')}</Title></View>
      </View>
      <T size={14} tone={color.soft}>{t('Free. Followers see it in Updates and in their chat with you. Up to one post a day and three a week.')}</T>
      <TextInput value={text} onChangeText={setText} placeholder={t('Such as Free popcorn with every ticket tonight')} placeholderTextColor={color.faint} multiline maxLength={300}
        accessibilityLabel={t('Your post')} keyboardAppearance="dark" style={[styles.field, { minHeight: 96, paddingTop: 14, textAlignVertical: 'top' }]} />
      <View style={[styles.row, { gap: 12 }]}>
        {picture && <Image source={{ uri: `data:image/jpeg;base64,${picture}` }} accessibilityLabel={t('Your photo')} style={{ width: 64, height: 64, borderRadius: 14 }} />}
        <Button small label={picture ? 'Change photo' : 'Add a photo (optional)'} icon="image" finish="graphite" style={{ flex: 1 }}
          onPress={() => void pickAdPhoto().then((picked) => { if (picked && 'image' in picked) setPicture(picked.image); else if (picked) setProblem(picked.problem); })} />
        {picture && <PlainButton label="Remove" onPress={() => setPicture(undefined)} />}
      </View>
      <T bold size={15}>{t('When it goes out')}</T>
      <View style={[styles.row, { gap: 6 }]}>
        {(['Now', 'Pick a day and time'] as const).map((one) => {
          const isOn = (one === 'Now') === (day === undefined);
          return (
            <Pressable key={one} role="button" aria-selected={isOn} style={[styles.chip, { minHeight: 40 }, isOn && { backgroundColor: color.white }]}
              onPress={() => { if (one === 'Now') setDay(undefined); else { const [today] = nextDays(opened); setDay(today); setMinutes(dayTimes.find((m) => today! + m * 60_000 > opened) ?? dayTimes[0]!); } }}>
              <T bold size={13} tone={isOn ? color.ink : color.white}>{t(one)}</T>
            </Pressable>
          );
        })}
      </View>
      {day !== undefined && (
        <View style={styles.row}>
          <WheelDropdown label="Day" options={nextDays(opened).map((one) => ({ key: one, label: showDay(one) }))} chosen={day} onChoose={setDay} style={{ flex: 1.3 }} />
          <WheelDropdown label="Time" options={dayTimes.map((one) => ({ key: one, label: showClock(day + one * 60_000) }))} chosen={minutes} onChoose={setMinutes} style={{ flex: 1 }} />
        </View>
      )}
      {isPast && <T size={13} tone="#FF9F0A">{t('That time has passed. Pick a later time.')}</T>}
      {isSending ? <View style={[styles.row, { gap: 8 }]}><AIWave size={5} /><T size={13} tone={color.muted}>{t('Checking your post…')}</T></View>
        : <Button label={at ? 'Schedule post' : 'Post now'} disabled={!text.trim() || isPast} onPress={() => void send()} />}
      {!!problem && <T size={13} tone={color.dangerText}>{t(problem)}</T>}
      {!!sent && <T size={13} tone="#30D158">{sent}</T>}
      <T size={12} tone={color.muted}>{t('Huddle’s AI checks each post first. Keep it honest and about your business.')}</T>
      {!!posts?.length && <T bold size={15}>{t('Your posts')}</T>}
      {posts?.map((post) => (
        <View key={post.id} style={[styles.box, { padding: 14, gap: 6 }]}>
          <View style={[styles.row, { gap: 8 }]}>
            <T bold size={12} tone={post.isScheduled ? color.accent : '#30D158'} style={{ flex: 1 }}>{post.isScheduled ? t('Scheduled · {when}', { when: `${showDay(post.at)} ${showClock(post.at)}` }) : t('Sent · {when}', { when: `${showDay(post.at)} ${showClock(post.at)}` })}</T>
            {!post.isScheduled && <T size={12} tone={color.muted}>{post.seen === 'under 20' ? t('Seen by under 20') : post.seen ? t('Seen by {count}', { count: post.seen }) : t('Not seen yet')}</T>}
          </View>
          {post.picture && <Image source={{ uri: `data:image/jpeg;base64,${post.picture}` }} accessibilityLabel={t('Post photo')} style={{ width: '100%', aspectRatio: 1.6, borderRadius: 12 }} />}
          <T size={14}>{post.text}</T>
          {post.isScheduled && <Button small label="Cancel this post" finish="graphite" onPress={() => void app.aiServer!.cancelPost(who, post.id).then(setPosts).catch(() => {})} />}
        </View>
      ))}
    </ScrollView>
  );
}

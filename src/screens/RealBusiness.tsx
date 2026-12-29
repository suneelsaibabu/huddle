// Real businesses on Huddle's server: found in the Businesses tab, their page, a customer's chat with one, and the
// business's own inbox of customer chats. Chats refresh every few seconds while open.
import { useEffect, useRef, useState, type ComponentRef } from 'react';
import { Image, Pressable, ScrollView, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { app } from '../appModel.ts';
import { answerLines, type Answers } from '../core/bookingForm.ts';
import { localeOf, t } from '../core/language.ts';
import type { InboxChat, PageMessage, PublicPage } from '../core/pages.ts';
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
    try { setUnread((await app.aiServer!.inbox(app.pageKey)).reduce((sum, chat) => sum + chat.unread, 0)); } catch { /* tries again */ }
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
            {page.bookingForm && <Button label="Book" icon="ticket" finish="graphite" onPress={() => app.set({ pageChatID: page.id })} style={{ flex: 1 }} />}
          </View>
          <PageLinkButtons links={page.links} />
          {!!page.offer && (
            <View style={[styles.box, styles.row, { gap: 8, padding: 14 }]}>
              <Icon name="sparkle" size={16} color={color.bright} />
              <T bold size={14} style={{ flex: 1 }}>{t('{percent}% off for Huddle users', { percent: page.offer.percent })}{page.offer.note ? ` · ${page.offer.note}` : ''}</T>
            </View>
          )}
          {page.isMine ? (
            <Button label="Customer chats" icon="chats" finish="graphite" onPress={() => app.set({ openPageID: undefined, showsInbox: true })} />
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
        {!isMine && <T bold size={11} tone={color.muted} style={{ letterSpacing: 0.4 }}>{other.toUpperCase()}</T>}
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
  const [request, setRequest] = useState<RequestKind>();
  const [isBooking, setBooking] = useState(false);
  const [problem, setProblem] = useState<string>();
  const scroll = useRef<ComponentRef<typeof ScrollView>>(null);
  useEffect(() => { void app.aiServer?.page(id).then(setPage).catch((error: Error) => setProblem(error.message)); }, [id]);
  const isMine = !!page?.isMine;
  useRefresh(async () => { try { setMessages(await app.aiServer!.chatWith(id)); } catch { /* tries again */ } }, [id, isMine]);
  const send = async (text: string, kind?: 'booking') => {
    setProblem(undefined);
    try { setMessages(await app.aiServer!.writeTo(id, app.profile?.name ?? '', text, kind)); } catch (error) { setProblem(error instanceof Error ? error.message : 'Couldn’t send. Try again.'); }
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
        {!!problem && !!page && <T size={13} tone={color.dangerText}>{t(problem)}</T>}
      </ScrollView>
      <View style={{ paddingTop: 10, paddingBottom: insets.bottom + 12, gap: 10, backgroundColor: color.black, borderTopWidth: 1, borderColor: '#1F2024' }}>
        {page ? (
          <>
            {request && <RequestForm kind={request} hasStore={false} businessName={name} close={() => setRequest(undefined)} send={(text) => { setRequest(undefined); void send(text); }} />}
            {isBooking && page.bookingForm && <BookingFormSheet form={page.bookingForm} businessName={name} asks close={() => setBooking(false)} book={book} />}
            <ScrollView horizontal style={{ flexGrow: 0 }} showsHorizontalScrollIndicator={false} keyboardShouldPersistTaps="handled" contentContainerStyle={{ gap: 6, paddingHorizontal: 12 }}>
              {page.bookingForm && <Chip text={t('Book')} onPress={() => setBooking(true)} />}
              {requestKinds.map((kind) => <Chip key={kind} text={t(kind)} onPress={() => setRequest(kind)} />)}
              {isMine ? <Chip text={t('Customer chats')} onPress={() => app.set({ pageChatID: undefined, showsInbox: true })} /> : <Chip text={t(page.isFollowing ? 'Following' : 'Follow')} onPress={follow} />}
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

/** The business's chats with its customers, newest first. */
export function Inbox() {
  const insets = useSafeAreaInsets();
  const [chats, setChats] = useState<InboxChat[]>();
  const [open, setOpen] = useState<string>();
  useRefresh(async () => { try { setChats(await app.aiServer!.inbox(app.pageKey)); } catch { /* tries again */ } }, []);
  if (open) return <InboxThread chat={open} close={() => setOpen(undefined)} />;
  return (
    <ScrollView contentContainerStyle={{ padding: 20, paddingTop: 8, paddingBottom: insets.bottom + 24, gap: 14 }}>
      <View style={[styles.row, { gap: 12 }]}>
        <RoundButton icon="back" label="Back" onPress={() => app.set({ showsInbox: false })} />
        <View style={{ flex: 1 }}><Title size={22}>{t('Customer chats')}</Title></View>
      </View>
      {!chats ? <AIWave size={6} /> : !chats.length ? <T tone={color.muted}>{t('No chats yet. Customers write to you from your page.')}</T> : (
        <View style={[styles.box, { paddingVertical: 4 }]}>
          {chats.map((chat) => (
            <Pressable key={chat.id} role="button" onPress={() => setOpen(chat.id)} style={[styles.row, { gap: 12, paddingHorizontal: 14, paddingVertical: 10 }]}>
              <Avatar name={chat.name} size={40} />
              <View style={{ flex: 1 }}>
                <T bold size={15}>{chat.name}</T>
                <T size={13} tone={color.muted} numberOfLines={1}>{chat.last}</T>
              </View>
              <View style={{ alignItems: 'flex-end', gap: 4 }}>
                <T size={11} tone={color.faint}>{timeOf(chat.at)}</T>
                {chat.unread > 0 && <View style={[styles.center, { minWidth: 20, height: 20, paddingHorizontal: 5, borderRadius: 10, backgroundColor: color.accent }]}><T bold size={11}>{chat.unread}</T></View>}
              </View>
            </Pressable>
          ))}
        </View>
      )}
    </ScrollView>
  );
}

/** One customer's chat, answered by the business. A booking request is confirmed here, once the customer says it's final. */
function InboxThread({ chat, close }: { chat: string; close: () => void }) {
  const insets = useSafeAreaInsets();
  const [name, setName] = useState('');
  const [messages, setMessages] = useState<PageMessage[]>([]);
  const scroll = useRef<ComponentRef<typeof ScrollView>>(null);
  useRefresh(async () => { try { const found = await app.aiServer!.thread(app.pageKey, chat); setName(found.name); setMessages(found.messages); } catch { /* tries again */ } }, [chat]);
  const reply = async (text: string, kind?: 'confirmed') => { const found = await app.aiServer!.reply(app.pageKey, chat, text, kind); setMessages(found.messages); };
  const hasBooking = messages.some((message) => message.kind === 'booking');
  return (
    <KeyboardScreen style={{ backgroundColor: color.black }}>
      <ChatTop name={name} line={t('Customer · {business}', { business: app.serverPage?.name ?? '' })} onBack={close} />
      <ScrollView ref={scroll} style={{ flex: 1 }} onContentSizeChange={() => scroll.current?.scrollToEnd({ animated: true })} keyboardDismissMode={dismissMode} keyboardShouldPersistTaps="handled"
        contentContainerStyle={{ padding: 14, gap: 8, flexGrow: 1, justifyContent: 'flex-end' }}>
        <Bubbles messages={messages} mine="business" other={name} />
      </ScrollView>
      <View style={{ paddingTop: 10, paddingBottom: insets.bottom + 12, gap: 10, backgroundColor: color.black, borderTopWidth: 1, borderColor: '#1F2024' }}>
        {hasBooking && (
          <ScrollView horizontal style={{ flexGrow: 0 }} showsHorizontalScrollIndicator={false} keyboardShouldPersistTaps="handled" contentContainerStyle={{ gap: 6, paddingHorizontal: 12 }}>
            <Chip text={t('Ask if it’s final')} onPress={() => void reply(t('I have your booking request. Is there anything you’d like to change, or is this final?'))} />
            <Chip text={t('Confirm booking')} onPress={() => void reply(t('Your booking is confirmed. See you then!'), 'confirmed')} />
          </ScrollView>
        )}
        <Composer send={(text) => reply(text)} placeholder={t('Reply to {who}', { who: name })} />
      </View>
    </KeyboardScreen>
  );
}

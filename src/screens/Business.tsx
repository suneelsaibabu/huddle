import { useEffect, useRef, useState, type ComponentRef, type ReactNode } from 'react';
import { Linking, Pressable, ScrollView, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { booksFlightsInApp } from '../core/aiLimit.ts';
import { app } from '../appModel.ts';
import { AirlineChat, flightPartnerLink, home, quoteCents, seatKeyOf, type AirlineBody, type Booking, type Flight, type Refund } from '../core/airline.ts';
import { dollars as cents, extrasCents, layouts, menus, rulesFor, seatExtraCents } from '../core/bookings.ts';
import { sampleLogos } from '../core/pictures.ts';
import { SeatPicker, SeatPreview } from './SeatPicker.tsx';
import { logoFor } from '../core/pictures.ts';
import { Picture } from '../ui/Picture.tsx';
import { ExtrasPicker, RulesBox } from './BookingParts.tsx';
import type { BusinessInfo, CommonBody, Message as ChatMessage } from '../core/business.ts';
import { FollowButton } from './Ads.tsx';
import type { AnyBusinessChat } from '../core/directory.ts';
import { ShopChat, extrasMenu, type BasketLine, type Delivery, type Item, type Order, type Pay, type ShopBody } from '../core/shops.ts';
import { timeLabel } from '../core/catalog.ts';
import { localeOf, t } from '../core/language.ts';
import { Icon, type IconName } from '../ui/icons.tsx';
import { Button, Field, Metal, PlainButton, RoundButton, T, Title, styles, KeyboardScreen, dismissMode } from '../ui/kit.tsx';
import { color } from '../ui/theme.ts';
import { AIWave } from '../ui/AIWave.tsx';
import { AIField } from '../ui/AIWrite.tsx';
import { BookingFormSheet } from './BookingFormSheet.tsx';
import { bookingCodeOf, bookingFrom, formFor } from '../core/bookingForm.ts';
import { usualRules } from '../core/bookings.ts';
import { dealsAt, itemsAt, locationsByDistance, openState, samplePoint, type Listing, type ListingMatch, type OpenState } from '../core/listing.ts';
import { linkKinds, linkWords, type PageLinks } from '../core/pageLinks.ts';

const call = (info: Pick<BusinessInfo, 'name'>) => app.set({ call: { name: info.name, isVideo: false } });
const dollars = (amount: number) => `$${Math.abs(amount)}`;
/** The business's own logo: what it uploaded, or a sample's drawn one. */
const logoOf = (info: Pick<BusinessInfo, 'id'>) => logoFor(info.id, app.listings.find((listing) => listing.chatID === info.id)?.logo);
export const BusinessLogo = ({ info, size }: { info: Pick<BusinessInfo, 'id' | 'name'>; size: number }) => <Picture picture={logoOf(info)} size={size} label={t('{business} logo', { business: info.name })} />;

const dateLabel = (at: number) => new Date(at).toLocaleDateString(localeOf(app.language), { weekday: 'short', month: 'short', day: 'numeric' });

/** The business in the chat list. */
export function BusinessRow({ chat, about }: { chat: AnyBusinessChat; about?: string }) {
  const { info } = chat;
  const last = chat.messages[chat.messages.length - 1];
  const preview = app.hidesPreviews ? t('Message hidden') : last.body.kind === 'text' ? last.body.text : t(info.kind);
  return (
    <Pressable role="button" onPress={() => app.set({ businessID: info.id })} style={({ pressed }) => [styles.row, styles.divider, { gap: 12, paddingVertical: 10, opacity: pressed ? 0.7 : 1 }]}>
      <BusinessLogo info={info} size={52} />
      <View style={{ flex: 1, gap: 2 }}>
        <NameLine info={info} size={16} />
        <T size={14} tone={color.muted} numberOfLines={1}>{about ?? preview}</T>
      </View>
    </Pressable>
  );
}

function NameLine({ info, size }: { info: BusinessInfo; size: number }) {
  return (
    <View style={[styles.row, { gap: 6 }]}>
      <T bold size={size} numberOfLines={1} style={{ flexShrink: 1 }}>{info.name}</T>
      <View accessibilityLabel={t('Verified business')} style={[styles.center, { width: 16, height: 16, borderRadius: 8, backgroundColor: color.bright }]}><Icon name="check" size={11} color={color.ink} /></View>
      <T size={11} tone={color.soft} style={{ borderWidth: 1, borderColor: color.lineStrong, borderRadius: 10, paddingHorizontal: 7 }}>{t('Sample')}</T>
    </View>
  );
}

/** What a business shows its customers. */
export function BusinessPage({ chat }: { chat: AnyBusinessChat }) {
  const { info } = chat;
  const insets = useSafeAreaInsets();
  return (
    <ScrollView keyboardDismissMode={dismissMode} contentContainerStyle={{ padding: 20, paddingTop: 8, paddingBottom: insets.bottom + 24, gap: 14 }}>
      <RoundButton icon="back" label="Back" onPress={() => app.set({ showsBusinessPage: false })} />
      <View style={[styles.center, { gap: 10 }]}>
        <BusinessLogo info={info} size={84} />
        <NameLine info={info} size={20} />
        <T size={14} tone={color.muted} style={{ textAlign: 'center' }}>{t(info.kind)} · {t(info.about, info.aboutValues)}</T>
      </View>
      <View style={[styles.row, { gap: 10 }]}>
        <Button label="Chat" icon="chats" onPress={() => app.set({ showsBusinessPage: false })} style={{ flex: 1 }} />
        <Button label="Call" icon="phone" finish="graphite" onPress={() => call(info)} style={{ flex: 1 }} />
      </View>
      <PageLinkButtons links={app.listings.find((item) => item.chatID === info.id)?.links} />
      <OfferBadge chatID={info.id} />
      <BookButton chatID={info.id} name={info.name} />
      <View style={styles.row}><FollowButton id={info.id} name={info.name} /></View>
      <T size={13} tone={color.muted}>{t('Follow to see their posts on your Status.')}</T>
      <PageUpdates chatID={info.id} />
      <Locations chat={chat} />
      <Section title="What AI can help with">
        {info.canHelp.map((item) => <Line key={item} icon="sparkle" text={t(item)} />)}
        <T size={13} tone={color.muted}>{t('Your own Huddle AI answers only from this business’s own information, and always asks before booking or paying. Hours, deals and locations don’t use up your answers.')}</T>
        <Line icon="lock" text={t('You confirm it’s you before AI shows your bookings, orders or refunds.')} />
      </Section>
      <Section title="Customer care">
        <Line icon="status" text={t('AI: any time')} />
        <Line icon="person" text={info.hours[1] === 24 ? t('People: any time') : t('People: every day, {from} to {to}', { from: hour(info.hours[0]), to: hour(info.hours[1]) })} />
        <Button small label="Chat with a person" finish="graphite" onPress={() => { chat.talkToPerson(app.language); app.set({ showsBusinessPage: false }); }} />
      </Section>
      <T size={12} tone={color.faint}>{t('This business is made up. Its prices, bookings, orders and staff are samples, and nothing is really booked or charged.')}</T>
    </ScrollView>
  );
}

const hour = (value: number) => new Date(2026, 0, 1, Math.floor(value), Math.round((value % 1) * 60)).toLocaleTimeString(localeOf(app.language), { hour: 'numeric', minute: '2-digit' });
const openText = (open: OpenState) => (open.always ? t('Open 24 hours') : open.isOpen ? t('Open until {time}', { time: hour(open.until!) }) : t('Closed, opens at {time}', { time: hour(open.opensAt!) }));

/** Opens a business's chat, at the location picked when it takes orders by location. */
export function chatAt(chatID: string, locationID?: string) {
  app.set({ businessID: chatID, showsBusinessPage: false, findsBusinesses: false });
  const chat = app.openBusiness;
  if (locationID && chat instanceof ShopChat && chat.shop.places?.some((place) => place.id === locationID)) chat.choosePlace(locationID, app.language);
}

/** One location of a business: how far, whether it's open, and its deals, with its chat and a call. */
export function LocationCard({ match, showsName = true, isNearest }: { match: ListingMatch; showsName?: boolean; isNearest?: boolean }) {
  const { location, miles, open, deals, items } = match;
  const title = [showsName ? match.name : '', location.name].filter(Boolean).join(' · ');
  const listing = app.listings.find((item) => item.id === match.listingID);
  return (
    <View style={{ gap: 4, paddingVertical: 6 }}>
      <View style={[styles.row, { gap: 6 }]}>
        {showsName ? <Picture picture={logoFor(listing?.chatID ?? match.listingID, listing?.logo, location.logo)} size={28} label={t('{business} logo', { business: match.name })} /> : <Icon name="pin" size={16} color={color.soft} />}
        <T bold size={15} style={{ flex: 1 }}>{title}{isNearest ? ` · ${t('Nearest')}` : ''}</T>
        {miles !== undefined && <T size={13} tone={color.soft}>{t('{miles} mi', { miles })}</T>}
      </View>
      <T size={13} tone={open.isOpen ? color.soft : color.dangerText}>{openText(open)} · {location.address}</T>
      {location.takesBookings && <T size={13} tone={color.soft}>{t('Takes bookings')}</T>}
      {deals.map((deal) => <Line key={deal.id} icon="sparkle" text={deal.title} />)}
      {!!items.length && <T size={13} tone={color.muted}>{items.map((item) => `${item.name} $${item.price}`).join(' · ')}</T>}
      {match.isMine ? <T size={12} tone={color.faint}>{t('Your business. Only you see it until Huddle checks it’s yours.')}</T> : (
        <View style={[styles.row, { gap: 8, marginTop: 4 }]}>
          {!!match.chatID && <Button small label="Chat" icon="chats" onPress={() => chatAt(match.chatID!, location.id)} style={{ flex: 1 }} />}
          <Button small label="Call" icon="phone" finish="graphite" onPress={() => call(match)} style={{ flex: 1 }} />
        </View>
      )}
    </View>
  );
}

/** New items, offers and news the business sent its followers, oldest first, as messages from the business. */
function BrandNewsCards({ chatID }: { chatID: string }) {
  const listing = app.listings.find((item) => item.chatID === chatID);
  const news = [...(listing?.news ?? [])].reverse();
  return news.map((item) => (
    <View key={item.id} style={{ alignSelf: 'flex-start', maxWidth: '84%', padding: 12, gap: 4, borderRadius: 16, borderBottomLeftRadius: 4, borderWidth: 1, borderColor: color.edge, backgroundColor: color.card }}>
      <T bold size={12} tone={color.bright}>{t(item.kind)}</T>
      <T size={15}>{item.text}</T>
      <T size={11} tone={color.faint} style={{ alignSelf: 'flex-end' }}>{new Date(item.at).toLocaleString(localeOf(app.language), { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })}</T>
    </View>
  ));
}

/** Books with the business using its own form: how many people, then its questions. Or its own site, when it uses one. */
function BookButton({ chatID, name }: { chatID: string; name: string }) {
  const [isOpen, setOpen] = useState(false);
  const chat = app.businesses.find((one) => one.info.id === chatID);
  // Airlines, buses, cinemas and venues without listed data still take a booking form, which goes to customer care.
  const listing = app.listings.find((item) => item.chatID === chatID)
    ?? (chat && ['Airline', 'Bus company', 'Cinema', 'Event venue'].includes(chat.info.kind)
      ? { id: chatID, kind: chat.info.kind, bookingForm: formFor(chat.info.kind), huddleOffer: undefined, rooms: undefined, bookingRules: undefined, logo: undefined, isClosed: false } : undefined);
  const form = listing?.bookingForm;
  if (!listing || !form || listing.isClosed) return null;
  return (
    <>
      <Button label={form.siteOnly ? 'Book on their site' : 'Book'} icon="ticket" onPress={() => setOpen(true)} />
      {isOpen && <BookingFormSheet form={form} businessName={name} offer={listing.huddleOffer} asks={!!listing.rooms} close={() => setOpen(false)} book={(answers) => {
        const booking = bookingFrom(form, answers, { id: chatID, name, kind: listing.kind, rules: listing.bookingRules ?? usualRules, picture: listing.logo, offer: listing.huddleOffer }, new Date(), bookingCodeOf());
        // A small hotel that runs its rooms here: check a room is free that day first.
        const problem = listing.rooms ? app.requestRoom(listing.rooms, booking, true) : undefined;
        if (problem) return problem;
        if (!listing.rooms) app.bookings.add({ ...booking, isRequest: true, paidCents: 0, history: [{ text: 'Sent to customer care', at: Date.now() }] });
        // Huddle is only the channel: customer care gets every detail in the chat, asks if anything should change, and
        // confirms it from the business's own side once the customer says it's final.
        setOpen(false);
        app.set({ businessID: chatID, showsBusinessPage: false, findsBusinesses: false });
        app.openBusiness?.handOffBooking(summaryOf(booking), () => app.bookings.confirmRequest(booking.code, booking.paidCents), app.language);
        return undefined;
      }} />}
    </>
  );
}

/** What customer care reads in the chat: the booking request, with everything the customer filled in. */
function summaryOf(booking: ReturnType<typeof bookingFrom>) {
  const when = new Date(booking.startsAt).toLocaleString(localeOf(app.language), { weekday: 'short', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });
  return [t('Booking request {code}', { code: booking.code }), `${t(booking.title, booking.titleValues)} · ${when}`, booking.detail].filter(Boolean).join('\n');
}

/** The business's updates on its page, newest first: new items, offers and news. Only to read. */
/** The business's own discount for Huddle users. */
function OfferBadge({ chatID }: { chatID: string }) {
  const offer = app.listings.find((item) => item.chatID === chatID)?.huddleOffer;
  if (!offer) return null;
  return (
    <View style={[styles.box, styles.row, { padding: 12, gap: 10, borderColor: color.bright }]}>
      <Icon name="sparkle" size={18} />
      <View style={{ flex: 1 }}>
        <T bold size={15}>{t('{percent}% off for Huddle users', { percent: offer.percent })}</T>
        {!!offer.note && <T size={13} tone={color.muted}>{offer.note}</T>}
      </View>
    </View>
  );
}

function PageUpdates({ chatID }: { chatID: string }) {
  const listing = app.listings.find((item) => item.chatID === chatID);
  if (!listing?.news?.length) return null;
  return (
    <Section title="Updates">
      {listing.news.map((item) => (
        <View key={item.id} style={[styles.divider, { gap: 2, paddingBottom: 8 }]}>
          <T bold size={12} tone={color.bright}>{`${t(item.kind)} · ${new Date(item.at).toLocaleDateString(localeOf(app.language), { month: 'short', day: 'numeric' })}`}</T>
          <T size={14} tone={color.soft}>{item.text}</T>
        </View>
      ))}
    </Section>
  );
}

/** Every location of the business, nearest first, from its listed data. */
function Locations({ chat }: { chat: AnyBusinessChat }) {
  const listing = app.listings.find((item) => item.chatID === chat.info.id);
  useEffect(() => { app.locate(); }, []);
  if (!listing?.locations.length) return null;
  const now = new Date();
  const places = locationsByDistance(listing, app.here ?? samplePoint);
  return (
    <Section title={places.length > 1 ? 'Locations' : 'Location'}>
      {places.map(({ location, miles }, i) => (
        <LocationCard key={location.id} showsName={false} isNearest={places.length > 1 && i === 0}
          match={{ listingID: listing.id, name: listing.name, location, miles, open: openState(location, now), deals: dealsAt(listing, location, now.getTime()), items: i === 0 ? itemsAt(listing, location).slice(0, 3) : [], chatID: listing.chatID }} />
      ))}
      {app.hereIsSample && <T size={12} tone={color.faint}>{t('Distances from a sample spot in Austin, since these businesses are made up.')}</T>}
    </Section>
  );
}

export const Section = ({ title, children }: { title: string; children: ReactNode }) => (
  <View style={[styles.box, { gap: 10, padding: 14 }]}><T bold size={15}>{t(title)}</T>{children}</View>
);
export const Line = ({ icon, text }: { icon: IconName; text: string }) => (
  <View style={styles.row}><Icon name={icon} size={16} color={color.soft} /><T size={14} tone={color.soft} style={{ flex: 1 }}>{text}</T></View>
);

export function BusinessChat({ chat }: { chat: AnyBusinessChat }) {
  const { info } = chat;
  const insets = useSafeAreaInsets();
  const scroll = useRef<ComponentRef<typeof ScrollView>>(null);
  const [text, setText] = useState('');
  const send = (question: string) => { if (question.trim()) { setText(''); app.askBusiness(question.trim()); } };
  useEffect(() => { scroll.current?.scrollToEnd({ animated: true }); }, [chat.messages.length]);
  const [request, setRequest] = useState<RequestKind>();
  // A brand's chat opens at the store picked last time, and remembers a new pick.
  const store = chat instanceof ShopChat ? chat.place : undefined;
  useEffect(() => { if (chat instanceof ShopChat && app.storePicks[info.id]) chat.usePlace(app.storePicks[info.id]!); }, [chat, info.id]);
  useEffect(() => { if (store) app.pickStore(info.id, store.id); }, [store, info.id]);

  return (
    <KeyboardScreen style={{ backgroundColor: color.black }}>
      <View style={{ paddingTop: insets.top + 4, paddingLeft: 4, paddingRight: 12, paddingBottom: 8, gap: 6, backgroundColor: color.black, borderBottomWidth: 1, borderColor: '#1F2024', flexDirection: 'row', alignItems: 'center' }}>
        <PlainButton icon="back" label="Back to chats" onPress={() => app.set({ businessID: undefined })} />
        <Pressable role="button" accessibilityLabel={`${info.name}. ${t('Business info')}`} onPress={() => app.set({ showsBusinessPage: true })} style={[styles.row, { flex: 1, minWidth: 0, minHeight: 48 }]}>
          <BusinessLogo info={info} size={36} />
          <View style={{ flex: 1, minWidth: 0 }}>
            <NameLine info={info} size={15} />
            <T size={12} tone={color.muted} numberOfLines={1}>{chat.isWithPerson ? `${info.person} · ${t('Customer care')}` : chat instanceof ShopChat && chat.place ? t('Pick up at {place}', { place: chat.place.name }) : t('Huddle AI answering · a person can join')}</T>
          </View>
        </Pressable>
        <RoundButton icon="phone" label="Call customer care" size={40} onPress={() => call(info)} />
      </View>

      <ScrollView keyboardDismissMode={dismissMode} ref={scroll} style={{ flex: 1 }} contentContainerStyle={{ padding: 14, gap: 8, flexGrow: 1, justifyContent: 'flex-end' }} keyboardShouldPersistTaps="handled"
        onContentSizeChange={() => scroll.current?.scrollToEnd({ animated: true })}>
        <T size={11} tone={color.faint} style={{ alignSelf: 'center', textAlign: 'center', borderWidth: 1, borderColor: color.line, borderRadius: 999, paddingHorizontal: 10, paddingVertical: 3 }}>{t('Sample chat · {business} is made up, so its prices are too', { business: info.name })}</T>
        {store && (
          <View style={[styles.box, { padding: 12, gap: 8, alignSelf: 'stretch' }]}>
            <View style={[styles.row, { gap: 8 }]}>
              <Icon name="check" size={16} color="#30D158" />
              <T bold size={14} style={{ flex: 1 }}>{t('You’re connected to {brand} · {store}', { brand: info.name, store: store.name })}</T>
            </View>
            <T size={12} tone={color.muted}>{t('Chats and calls go to this store. Complaints can go to the brand’s head office.')}</T>
            <View style={styles.row}>
              <Button small label="Change store" finish="graphite" onPress={() => (chat as ShopChat).changePlace(app.language)} style={{ flex: 1 }} />
              <Button small label="Contact head office" finish="graphite" onPress={() => setRequest('Complaint')} style={{ flex: 1 }} />
            </View>
          </View>
        )}
        <BrandNewsCards chatID={info.id} />
        {chat.messages.map((message) => <Message key={message.id} message={message} chat={chat} />)}
        {chat.isLooking && <T aria-live="polite" size={13} tone={color.muted}>{t('Checking with {name}…', { name: info.name })}</T>}
      </ScrollView>

      <View style={{ paddingTop: 10, paddingBottom: insets.bottom + 12, gap: 10, backgroundColor: color.black, borderTopWidth: 1, borderColor: '#1F2024' }}>
        {request && <RequestForm kind={request} hasStore={!!store} businessName={info.name} close={() => setRequest(undefined)} send={(message) => { setRequest(undefined); app.askBusiness(message); }} />}
        <ScrollView horizontal style={{ flexGrow: 0 }} showsHorizontalScrollIndicator={false} keyboardShouldPersistTaps="handled" contentContainerStyle={{ gap: 6, paddingHorizontal: 12 }}>
          {requestKinds.map((kind) => <Chip key={kind} text={t(kind)} onPress={() => setRequest(kind)} />)}
          {chat.isWithPerson
            ? <Chip text={t('Back to AI')} onPress={() => chat.backToAI(app.language)} />
            : [...(chat instanceof ShopChat && chat.place ? [<Chip key="place" text={t('Change location')} onPress={() => chat.changePlace(app.language)} />] : []), ...info.quickAsks.map((ask) => <Chip key={ask} text={t(ask)} onPress={() => send(t(ask))} />)]}
        </ScrollView>
        <View style={{ flexDirection: 'row', alignItems: 'flex-end', gap: 8, paddingHorizontal: 12 }}>
          <TextInput accessibilityLabel={t('Message')} placeholder={chat.isWithPerson ? t('Message {who}', { who: info.person }) : t('Ask {who}', { who: info.name })} placeholderTextColor={color.faint}
            value={text} onChangeText={setText} onSubmitEditing={() => send(text)} submitBehavior="submit" returnKeyType="send" keyboardAppearance="dark"
            style={{ flex: 1, minWidth: 0, height: 44, borderRadius: 22, borderWidth: 1, borderColor: color.fieldLine, backgroundColor: color.panel, paddingHorizontal: 16, fontSize: 15, color: color.white }} />
          {text.trim() || app.talk ? <RoundButton icon="send" label="Send" finish="silver" disabled={!text.trim()} onPress={() => send(text)} />
            : <RoundButton icon="mic" label="Talk out loud" hint={t('Hold to speak')} finish="silver" onPress={() => app.startTalk()} />}
        </View>
      </View>
    </KeyboardScreen>
  );
}

/** What a customer can ask a business for in its chat. Each starts with a short form, so the business has what it needs. */
export const requestKinds = ['Order', 'Return or exchange', 'Complaint', 'Question'] as const;
export type RequestKind = (typeof requestKinds)[number];
const requestAsks: Record<RequestKind, { number?: string; details: string }> = {
  Order: { details: 'What would you like, and when?' },
  'Return or exchange': { number: 'Order or receipt number', details: 'What’s wrong, and would you like a refund or an exchange?' },
  Complaint: { number: 'Order or booking number (optional)', details: 'What happened?' },
  Question: { details: 'Your question' },
};
export function RequestForm({ kind, hasStore, businessName, close, send }: { kind: RequestKind; hasStore: boolean; businessName: string; close: () => void; send: (message: string) => void }) {
  const [number, setNumber] = useState('');
  const [details, setDetails] = useState('');
  const [toHead, setToHead] = useState(false);
  const ask = requestAsks[kind];
  const message = () => [
    kind === 'Complaint' && hasStore && toHead ? t('Complaint for the head office') : t(kind),
    number.trim() && `${t(ask.number!.replace(' (optional)', ''))}: ${number.trim()}`,
    details.trim(),
  ].filter(Boolean).join('\n');
  return (
    <View style={[styles.box, { marginHorizontal: 12, padding: 12, gap: 8 }]}>
      <View style={styles.row}>
        <T bold size={15} style={{ flex: 1 }}>{t(kind)}</T>
        <PlainButton icon="close" label="Close" onPress={close} />
      </View>
      {kind === 'Complaint' && hasStore && (
        <View style={[styles.row, { gap: 8 }]}>
          <Chip text={(toHead ? '' : '✓ ') + t('This store')} onPress={() => setToHead(false)} />
          <Chip text={(toHead ? '✓ ' : '') + t('Head office')} onPress={() => setToHead(true)} />
        </View>
      )}
      {!!ask.number && <Field label={ask.number} value={number} onChangeText={setNumber} maxLength={30} autoCapitalize="characters" />}
      <AIField label={ask.details} value={details} onChangeText={setDetails} maxLength={400} multiline write={{ kind: 'request', business: { name: businessName } }} />
      <Button small label="Send" disabled={!details.trim() || (kind === 'Return or exchange' && !number.trim())} onPress={() => send(message())} />
    </View>
  );
}

/** A business's own pages, such as its menu or flights, opened on its site so the prices are today's. */
export function PageLinkButtons({ links }: { links?: PageLinks }) {
  const shown = linkKinds.filter((kind) => links?.[kind]);
  if (!shown.length && !links?.website) return null;
  return (
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
      {shown.map((kind) => <Button key={kind} small label={t(linkWords[kind].button)} icon="globe" finish="graphite" onPress={() => void Linking.openURL(links![kind]!)} style={{ flexGrow: 1 }} />)}
      {!!links?.website && <Button small label="Website" icon="globe" finish="graphite" onPress={() => void Linking.openURL(links.website!)} style={{ flexGrow: 1 }} />}
    </View>
  );
}

/** Ask about a business's own page, such as "do they have vegan pizza?": AI answers only from that page. */
export function AskPage({ listing }: { listing: Pick<Listing, 'name' | 'kind' | 'links'> }) {
  const link = listing.links && linkKinds.map((kind) => listing.links![kind]).find(Boolean);
  const [question, setQuestion] = useState('');
  const [answer, setAnswer] = useState<string>();
  const [isAsking, setAsking] = useState(false);
  if (!link || !app.aiServer) return null;
  const ask = async () => {
    setAsking(true);
    setAnswer(undefined);
    try {
      setAnswer(await app.askPage(link, listing.name, question.trim()) || t('Couldn’t read their page right now. Ask them in chat.'));
    } catch (error) {
      setAnswer(error instanceof Error ? error.message : t('Couldn’t ask right now. Try again.'));
    }
    setAsking(false);
  };
  return (
    <View style={{ gap: 8 }}>
      <Field label="Ask about their page, such as “Do they have vegan options?”" value={question} onChangeText={setQuestion} maxLength={300} onSubmitEditing={() => void ask()} />
      <Button small label="Ask" icon="sparkle" finish="graphite" disabled={!question.trim() || isAsking} onPress={() => void ask()} />
      {isAsking && <AIWave size={5} />}
      {!!answer && <T size={14} tone={color.soft} aria-live="polite">{answer}</T>}
    </View>
  );
}

const Chip = ({ text, onPress }: { text: string; onPress: () => void }) => (
  <Pressable role="button" onPress={onPress} style={[styles.chip, { minHeight: 40 }]}><T size={13}>{text}</T></Pressable>
);

type AnyBody = AirlineBody | ShopBody | CommonBody;

function Message({ message, chat }: { message: ChatMessage<AnyBody>; chat: AnyBusinessChat }) {
  const { from, body, at } = message;
  const isMine = from === 'me';
  const isCard = body.kind !== 'text';
  // Choices and the total stand on their own, as in the 3D sample, not inside a bubble.
  const isBare = chat instanceof AirlineChat && (body.kind === 'flights' || body.kind === 'quote');
  if (isBare) return <View style={{ alignSelf: 'stretch' }}><Body body={body} chat={chat} /></View>;
  return (
    <View style={{
      alignSelf: isMine ? 'flex-end' : 'flex-start', maxWidth: isCard ? '94%' : '84%', width: isCard ? 340 : undefined, paddingHorizontal: 12, paddingVertical: 8, borderRadius: 16, borderWidth: 1,
      borderBottomRightRadius: isMine ? 4 : 16, borderBottomLeftRadius: isMine ? 16 : 4, borderColor: isMine ? color.mineLine : color.theirsLine, backgroundColor: isMine ? color.mine : color.theirs, gap: 4, overflow: 'hidden',
    }}>
      <Metal finish={isMine ? 'bubble' : 'theirs'} />
      {!isMine && !isCard && (
        <View style={[styles.row, { gap: 4 }]}>
          {from === 'person' && <Icon name="person" size={11} color={color.muted} />}
          <T bold size={11} tone={color.muted} style={{ letterSpacing: 0.4 }}>{from === 'ai' ? t('{business} AI', { business: chat.info.name }).toUpperCase() : chat.info.person}</T>
        </View>
      )}
      <Body body={body} chat={chat} />
      {!isCard && <T size={11} tone={isMine ? color.soft : color.faint} style={{ alignSelf: 'flex-end' }}>{timeLabel(at)}</T>}
    </View>
  );
}

function Body({ body, chat }: { body: AnyBody; chat: AnyBusinessChat }) {
  if (body.kind === 'text') return <T>{body.text}</T>;
  if (body.kind === 'contact') {
    return (
      <View style={{ gap: 8, paddingVertical: 4 }}>
        <Button small label="Chat with a person" icon="person" onPress={() => chat.talkToPerson(app.language)} />
        <Button small label="Call customer care" icon="phone" finish="graphite" onPress={() => call(chat.info)} />
      </View>
    );
  }
  if (body.kind === 'check') return <CheckCard chat={chat} id={body.checkID} />;
  if (body.kind === 'manage') return <Button small label="Open My bookings" icon="ticket" onPress={() => app.openBookings()} />;
  if (chat instanceof AirlineChat) {
    switch (body.kind) {
      case 'refund': return <RefundCard refund={body.refund} />;
      case 'booking': return <BookingCard chat={chat} booking={body.booking} />;
      case 'flights': return <FlightsCard chat={chat} flights={body.flights} changing={body.changing} />;
      case 'quote': return <FlightQuoteCard chat={chat} id={body.quoteID} />;
    }
  } else {
    switch (body.kind) {
      case 'places': return <PlacesCard chat={chat} />;
      case 'items': return <ItemsCard chat={chat} items={body.items} />;
      case 'order': return <OrderCard chat={chat} order={body.order} />;
      case 'delivery': return <DeliveryCard delivery={body.delivery} />;
      case 'quote': return <ItemQuoteCard chat={chat} id={body.quoteID} />;
    }
  }
  return null;
}

/** Confirms who the customer is before AI shows their records. */
function CheckCard({ chat, id }: { chat: AnyBusinessChat; id: string }) {
  const [answer, setAnswer] = useState('');
  const [problem, setProblem] = useState<string>();
  const { check } = chat;
  if (check?.id !== id) return <T size={14} tone={color.soft}>{t(chat.passedChecks.includes(id) ? 'You confirmed it’s you.' : 'This check has ended.')}</T>;
  const confirm = async () => {
    setAnswer('');
    setProblem(await chat.confirm(answer, app.language));
  };
  return (
    <View style={{ gap: 10, paddingVertical: 4 }}>
      <View style={styles.row}><Icon name="lock" size={16} color={color.soft} /><T bold size={15}>{t('Confirm it’s you')}</T></View>
      <T size={13} tone={color.muted}>{t('Enter the code for your phone ending in {digits}, or your booking or order number.', { digits: chat.phone.slice(-2) })}</T>
      <Field label="Code or booking number" value={answer} onChangeText={setAnswer} onSubmitEditing={() => void confirm()} autoCapitalize="characters" autoCorrect={false} autoComplete="one-time-code" maxLength={12} />
      {!!problem && <T aria-live="polite" size={13} tone={color.dangerText}>{t(problem)}</T>}
      {!!check.code && <T size={12} tone={color.muted}>{t('Test version: no text was sent. Your code is {code}.', { code: check.code })}</T>}
      <View style={styles.row}>
        <Button small label="Confirm" disabled={!answer.trim()} onPress={() => void confirm()} style={{ flex: 1 }} />
        <Button small label="New code" finish="graphite" onPress={() => { chat.sendNewCode(); setProblem(undefined); }} />
      </View>
    </View>
  );
}

type Step = { name: string; when: string; isDone: boolean };

function Steps({ steps }: { steps: Step[] }) {
  return steps.map(({ name, when, isDone }) => (
    <View key={name} style={styles.row}>
      <View accessibilityLabel={t(isDone ? 'Done' : 'Not yet done')} style={[styles.center, { width: 20, height: 20, borderRadius: 10, borderWidth: 1.5, borderColor: isDone ? color.bright : color.lineStrong, backgroundColor: isDone ? color.bright : 'transparent' }]}>
        {isDone && <Icon name="check" size={13} color={color.ink} />}
      </View>
      <T bold={isDone} size={14} tone={isDone ? color.white : color.soft} style={{ flex: 1 }}>{name}</T>
      <T size={12} tone={color.muted}>{when}</T>
    </View>
  ));
}

function RefundCard({ refund: { amount, route, sentAt, expectedAt } }: { refund: Refund }) {
  return (
    <View style={{ gap: 10, paddingVertical: 4 }}>
      <View style={[styles.row, { justifyContent: 'space-between' }]}><Title size={18}>{t('Refund')}</Title><T bold size={18}>{dollars(amount)}</T></View>
      <T size={13} tone={color.muted}>{route}</T>
      <Steps steps={[
        { name: t('Approved'), when: dateLabel(sentAt), isDone: true },
        { name: t('Sent to your card'), when: dateLabel(sentAt), isDone: true },
        { name: t('In your account'), when: t('By {date}', { date: dateLabel(expectedAt) }), isDone: false },
      ]} />
    </View>
  );
}

function DeliveryCard({ delivery: { code, item, packedAt, shippedAt, expectedAt } }: { delivery: Delivery }) {
  return (
    <View style={{ gap: 10, paddingVertical: 4 }}>
      <T bold size={13} tone={color.muted}>{t('Order {code}', { code })}</T>
      <T bold size={15}>{t(item.name)}</T>
      <Steps steps={[
        { name: t('Packed'), when: dateLabel(packedAt), isDone: true },
        { name: t('Shipped'), when: dateLabel(shippedAt), isDone: true },
        { name: t('Delivered'), when: t('By {date}', { date: dateLabel(expectedAt) }), isDone: false },
      ]} />
    </View>
  );
}

function FlightLines({ flight }: { flight: Flight }) {
  return (
    <View style={{ flex: 1, gap: 2 }}>
      <T bold size={15}>{dateLabel(flight.departsAt)}, {timeLabel(flight.departsAt)}</T>
      <T size={12} tone={color.muted}>{home} → {flight.to} · {flight.number} · {flight.duration}</T>
      {flight.minutesLate !== undefined && (
        <T bold size={12} tone={flight.minutesLate ? color.dangerText : color.soft}>{[flight.minutesLate ? t('{count} min late', { count: flight.minutesLate }) : t('On time'), flight.gate && t('Gate {gate}', { gate: flight.gate })].filter(Boolean).join(' · ')}</T>
      )}
    </View>
  );
}

function BookingCard({ chat, booking }: { chat: AirlineChat; booking: Booking }) {
  const isCurrent = chat.isCurrent(booking);
  return (
    <View style={{ gap: 10, paddingVertical: 4 }}>
      <T bold size={13} tone={color.muted}>{t('Booking {code}', { code: booking.code })}</T>
      <View style={styles.row}><FlightLines flight={booking.flight} /><T bold size={15}>{dollars(booking.flight.price)}</T></View>
      {!!booking.seats?.length && <T size={13} tone={color.soft}>{t('Seat {seats}', { seats: booking.seats.join(', ') })}</T>}
      <ExtrasPicker menu={menus.airline} lines={booking.extras ?? []} title="Extras" />
      {isCurrent ? (
        <>
          <Button small label="Change this flight" finish="graphite" onPress={() => chat.offerChange(booking, app.language)} />
          <Button small label="Seat, meal or cancel" icon="ticket" finish="graphite" onPress={() => app.openBookings(booking.code)} />
        </>
      ) : <T size={12} tone={color.muted}>{t('This booking has changed since.')}</T>}
    </View>
  );
}

const minutesOf = (duration: string) => { const [, h = '0', m = '0'] = duration.match(/(?:(\d+)h)?\s*(?:(\d+)m)?/) ?? []; return Number(h) * 60 + Number(m); };

function FlightsCard({ chat, flights, changing }: { chat: AirlineChat; flights: Flight[]; changing?: Booking }) {
  const isOpen = !changing || chat.isCurrent(changing);
  const cheapest = Math.min(...flights.map((flight) => flight.price));
  const picked = chat.quotes.at(-1);
  return (
    <View role="radiogroup" accessibilityLabel={t('Flights')} style={{ gap: 6 }}>
      {flights.map((flight, i) => {
        const difference = flight.price - (changing?.flight.price ?? 0);
        const price = !changing ? dollars(flight.price) : difference > 0 ? `+${dollars(difference)}` : difference < 0 ? `−${dollars(difference)}` : t('Same price');
        const arrives = flight.departsAt + minutesOf(flight.duration) * 60_000;
        const tag = flight.price === cheapest ? t('Cheapest') : i === 0 ? t('Earliest') : '';
        const isPicked = !!picked && !picked.result && picked.flight.number === flight.number && picked.flight.departsAt === flight.departsAt;
        return (
          <Pressable key={flight.number + flight.departsAt} role="radio" aria-checked={isPicked} disabled={!isOpen} onPress={() => chat.pick(flight, changing)}
            accessibilityLabel={`${flight.number}, ${dateLabel(flight.departsAt)}, ${timeLabel(flight.departsAt)} to ${timeLabel(arrives)}, ${price}${tag ? `, ${tag}` : ''}`}
            style={({ pressed }) => [styles.row, { gap: 10, paddingHorizontal: 12, paddingVertical: 9, borderRadius: 14, borderWidth: isPicked ? 1.5 : 1, borderColor: isPicked ? color.bright : color.fieldLine, backgroundColor: isPicked ? '#1E1F23' : color.field, opacity: pressed || !isOpen ? 0.6 : 1 }]}>
            <View style={{ flex: 1, gap: 2 }}>
              <T bold size={15}>{timeLabel(flight.departsAt)} → {timeLabel(arrives)}</T>
              <T size={12} tone={color.muted}>{[flight.number, t('Nonstop'), flight.duration, dateLabel(flight.departsAt)].join(' · ')}</T>
              {flight.minutesLate !== undefined && <T bold size={12} tone={flight.minutesLate ? color.dangerText : color.soft}>{flight.minutesLate ? t('{count} min late', { count: flight.minutesLate }) : t('On time')}</T>}
            </View>
            <View style={{ alignItems: 'flex-end', gap: 2 }}>
              <Title size={17}>{price}</Title>
              {!!tag && <T size={11} tone={color.faint}>{tag}</T>}
            </View>
          </Pressable>
        );
      })}
      <T size={12} tone={color.muted}>{t('Prices for 1 traveler, taxes included.')}</T>
    </View>
  );
}

function OptionRow({ label, price, isOpen = true, onPress, children }: { label: string; price: string; isOpen?: boolean; onPress: () => void; children: ReactNode }) {
  return (
    <Pressable role="button" disabled={!isOpen} onPress={onPress} accessibilityLabel={label}
      style={({ pressed }) => [styles.row, { minHeight: 56, paddingHorizontal: 12, paddingVertical: 8, borderRadius: 12, borderWidth: 1, borderColor: color.fieldLine, backgroundColor: color.field, opacity: pressed || !isOpen ? 0.6 : 1 }]}>
      {children}
      <T bold size={15}>{price}</T>
    </Pressable>
  );
}

function FlightQuoteCard({ chat, id }: { chat: AirlineChat; id: string }) {
  const quote = chat.quotes.find((item) => item.id === id)!;
  const { flight, changing } = quote;
  const amount = quoteCents(quote);
  const isOpen = chat.canChange(quote);
  const [isSeatMapOpen, setSeatMapOpen] = useState(false);
  const legroom = seatExtraCents(layouts.plane, quote.seats);
  const route = `${home} → ${flight.to}`;
  const pay = !changing ? t('Book for {total}', { total: cents(amount) })
    : amount > 0 ? t('Change for {total} more', { total: cents(amount) }) : amount < 0 ? t('Change and get {total} back', { total: cents(amount) }) : t('Change at no extra cost');
  const sure = !changing ? t('Pay {total} to {business} for this ticket? Nothing is charged until you confirm.', { total: cents(amount), business: chat.info.name })
    : amount > 0 ? t('Pay {total} more to {business} for this change? Nothing is charged until you confirm.', { total: cents(amount), business: chat.info.name })
      : t('Change to this flight? Nothing changes until you confirm.');
  return (
    <TotalCard label={t('{business} AI · your total', { business: chat.info.name }).toUpperCase()}>
      <T bold size={14}>{flight.number} · {route} · {dateLabel(flight.departsAt)}, {timeLabel(flight.departsAt)}</T>
      {changing && <T size={12} tone={color.muted}>{t('Now: {flight}, {day}', { flight: changing.flight.number, day: `${dateLabel(changing.flight.departsAt)}, ${timeLabel(changing.flight.departsAt)}` })}</T>}
      {isOpen && (
        <>
          <SeatPreview layout={layouts.plane} seatKey={seatKeyOf(flight)} picked={quote.seats} onOpen={() => setSeatMapOpen(true)}
            label={quote.seats.length ? t('Seat {seats}', { seats: quote.seats.join(', ') }) : t('Pick your seat')} />
          {isSeatMapOpen && (
            <SeatPicker layout={layouts.plane} seatKey={seatKeyOf(flight)} picked={quote.seats} onTap={(seat) => chat.pickSeat(id, seat)} count={1}
              title={`${flight.number} · ${route}`} subtitle={`${dateLabel(flight.departsAt)}, ${timeLabel(flight.departsAt)}`} picture={sampleLogos.airline} close={() => setSeatMapOpen(false)}
              footer={<T size={12} tone={color.muted}>{t('Total {total}', { total: cents(amount) })}</T>} />
          )}
          <ExtrasPicker menu={menus.airline} lines={quote.extras} change={(extra, by) => chat.changeExtra(id, extra, by)} />
        </>
      )}
      <PriceLine name={changing ? t('Fare difference, 1 traveler') : t('Fare, 1 traveler')} amount={cents(quote.amount * 100)} />
      {!!quote.seats.length && <PriceLine name={t('Seat {seats}', { seats: quote.seats.join(', ') })} amount={legroom ? cents(legroom) : t('Free')} />}
      {quote.extras.map((line) => {
        const extra = menus.airline.find((item) => item.id === line.id)!;
        return <PriceLine key={line.id} name={`${line.count} × ${t(extra.name)}`} amount={cents(extra.cents * line.count)} />;
      })}
      <PriceLine name={t('Taxes and fees')} amount={t('Included')} />
      <PriceLine name={t('Total')} amount={quote.seats.length ? cents(amount) : '—'} isTotal />
      {isOpen && <RulesBox rules={rulesFor('airline')} business={chat.info.name} />}
      {/* Booking a new flight in Huddle is for Plus. Everyone else books the same fare on the partner's site. Changes to a flight booked here always work. */}
      {!changing && isOpen && !booksFlightsInApp(app.aiUse) ? (
        <View style={{ gap: 8 }}>
          <Button small label="Book on the airline's site" icon="globe" onPress={() => void Linking.openURL(flightPartnerLink(flight))} />
          <T size={12} tone={color.muted}>{t('Booked and paid on the airline’s own site.')}</T>
        </View>
      ) : (
      <TwoStep result={quote.result} canApprove={chat.canApprove(quote)} isOpen={isOpen} first={pay} sure={sure} confirmLabel={amount > 0 ? 'Confirm and pay' : 'Confirm'}
        needs={!quote.seats.length ? t('Pick a seat to book.') : undefined} approve={() => chat.approve(id, app.language)} decline={() => chat.decline(id, app.language)} />
      )}
    </TotalCard>
  );
}

/** The 3D sample's total card: the business's AI, every line of the price, and the total. */
function TotalCard({ label, children }: { label: string; children: ReactNode }) {
  return (
    <View style={{ gap: 7, padding: 12, borderRadius: 14, borderWidth: 1, borderColor: color.soft, backgroundColor: '#111214' }}>
      <T bold size={11} tone={color.muted} style={{ letterSpacing: 0.4 }}>{label}</T>
      {children}
    </View>
  );
}

function PriceLine({ name, amount, isTotal }: { name: string; amount: string; isTotal?: boolean }) {
  return (
    <View style={[styles.row, { justifyContent: 'space-between' }, isTotal && { borderTopWidth: 1, borderColor: color.line, paddingTop: 7 }]}>
      <T bold={isTotal} size={isTotal ? 15 : 13} tone={isTotal ? color.white : color.soft} style={{ flexShrink: 1 }}>{name}</T>
      <T bold={isTotal} size={isTotal ? 15 : 13} tone={isTotal ? color.white : color.soft}>{amount}</T>
    </View>
  );
}

/** "Book for $X", then "Pay $X … Nothing is charged until you confirm." Two taps, and nothing happens before the second. */
function TwoStep({ result, canApprove, isOpen, first, sure, confirmLabel, needs, approve, decline }: {
  result?: 'approved' | 'declined'; canApprove: boolean; isOpen: boolean; first: string; sure: string; confirmLabel: string; needs?: string; approve: () => void; decline: () => void;
}) {
  const [isSure, setSure] = useState(false);
  if (result) {
    return result === 'approved'
      ? <View role="status" style={[styles.row, { gap: 6 }]}><Icon name="check" size={14} /><T bold size={13}>{t('Booked (sample). Your booking is in this chat and in My bookings.')}</T></View>
      : <T role="status" size={13} tone={color.muted}>{t('Okay, nothing booked. Ask again anytime.')}</T>;
  }
  if (!isOpen) return <T size={13} tone={color.soft}>{t('This offer has been replaced.')}</T>;
  if (needs) return <T size={13} tone={color.soft}>{needs}</T>;
  return isSure ? (
    <View style={{ gap: 8 }}>
      <T size={13} tone={color.soft}>{sure}</T>
      <T size={12} tone={color.muted}>{t('Test only: no money moves.')}</T>
      <View style={styles.row}>
        <Button small label="Back" finish="graphite" onPress={() => setSure(false)} style={{ flex: 1 }} />
        <Button small label={confirmLabel} disabled={!canApprove} onPress={approve} style={{ flex: 1.4 }} />
      </View>
    </View>
  ) : (
    <View style={styles.row}>
      <Button small label="Not now" finish="graphite" onPress={decline} style={{ flex: 1 }} />
      <Button small label={first} disabled={!canApprove} onPress={() => setSure(true)} style={{ flex: 1.4 }} />
    </View>
  );
}

function Approval({ question, label, result, canApprove, approve, decline }: { question: string; label: string; result?: 'approved' | 'declined'; canApprove: boolean; approve: () => void; decline: () => void }) {
  return (
    <>
      <T bold size={14}>{question}</T>
      {result ? <T size={13} tone={color.soft}>{t(result === 'approved' ? 'You approved this.' : 'You said not now.')}</T>
        : canApprove ? (
          <>
            <T size={12} tone={color.muted}>{t('Test only: no money moves.')}</T>
            <View style={styles.row}>
              <Button small label={label} onPress={approve} style={{ flex: 1 }} />
              <Button small label="Not yet" finish="graphite" onPress={decline} />
            </View>
          </>
        ) : <T size={13} tone={color.soft}>{t('This offer has been replaced.')}</T>}
    </>
  );
}

// Hotels, restaurants and stores

const priceOf = (item: Item) => (item.price ? dollars(item.price) : t('Free'));
const detailOf = (item: Item, when: 'day' | 'time' | undefined) =>
  [item.detail && t(item.detail, item.values), item.at && when && (when === 'day' ? dateLabel(item.at) : `${dateLabel(item.at)}, ${timeLabel(item.at)}`)].filter(Boolean).join(' · ');

function ItemLines({ item, when }: { item: Item; when?: 'day' | 'time' }) {
  return (
    <View style={{ flex: 1, gap: 2 }}>
      <T bold size={15}>{t(item.name, item.values)}</T>
      <T size={12} tone={color.muted}>{detailOf(item, when)}</T>
    </View>
  );
}

/** A restaurant's locations, nearest first. */
function PlacesCard({ chat }: { chat: ShopChat }) {
  return (
    <View style={{ gap: 8, paddingVertical: 4 }}>
      {chat.shop.places?.map(({ id, name, address, miles, minutes }, i) => (
        <OptionRow key={id} label={`${name}, ${t('{miles} mi', { miles })}`} price={t('{miles} mi', { miles })} onPress={() => chat.choosePlace(id, app.language)}>
          <View style={{ flex: 1, gap: 2 }}>
            <T bold size={15}>{name}{i === 0 ? ` · ${t('Nearest')}` : ''}</T>
            <T size={12} tone={color.muted}>{address} · {t('Ready in about {minutes} min', { minutes })}</T>
          </View>
        </OptionRow>
      ))}
      <T size={12} tone={color.muted}>{t('Sample locations and distances.')}</T>
    </View>
  );
}

function ItemsCard({ chat, items }: { chat: ShopChat; items: Item[] }) {
  const { when, priceNote } = chat.shop;
  return (
    <View style={{ gap: 8, paddingVertical: 4 }}>
      {items.map((item) => (
        <OptionRow key={item.name + item.at} label={`${t(item.name, item.values)}, ${detailOf(item, when)}, ${priceOf(item)}`} price={priceOf(item)} isOpen={chat.canPick(item)} onPress={() => chat.pick(item)}>
          <ItemLines item={item} when={when} />
        </OptionRow>
      ))}
      <T size={12} tone={color.muted}>{t(priceNote)}</T>
    </View>
  );
}

/** What's in a food order. `change` adds or takes away one. */
function BasketLines({ lines, change }: { lines: BasketLine[]; change?: (id: string, by: number) => void }) {
  return lines.map(({ id, name, price, count }) => (
    <View key={id} style={styles.row}>
      <T size={14} style={{ flex: 1 }}>{change ? '' : `${count} × `}{t(name)}</T>
      {change && (
        <>
          <RoundButton icon="minus" label={t('One fewer {name}', { name: t(name) })} onPress={() => change(id, -1)} />
          <T bold size={15} aria-live="polite" style={{ minWidth: 20, textAlign: 'center' }}>{count}</T>
          <RoundButton icon="plus" label={t('One more {name}', { name: t(name) })} onPress={() => change(id, 1)} />
        </>
      )}
      <T size={14} tone={color.soft} style={{ minWidth: 36, textAlign: 'right' }}>{dollars(price * count)}</T>
    </View>
  ));
}

const payWays: { id: Pay; name: string }[] = [{ id: 'card', name: 'Test card ending in 4242' }, { id: 'window', name: 'Pay at the pickup window' }];

const PayRow = ({ name, isPicked, onPress }: { name: string; isPicked: boolean; onPress: () => void }) => (
  <Pressable role="radio" aria-checked={isPicked} onPress={onPress} style={[styles.row, { minHeight: 44, paddingHorizontal: 12, borderRadius: 12, borderWidth: 1, borderColor: isPicked ? color.bright : color.fieldLine, backgroundColor: color.field }]}>
    <View style={[styles.center, { width: 18, height: 18, borderRadius: 9, borderWidth: 1.5, borderColor: isPicked ? color.bright : color.lineStrong }]}>{isPicked && <View style={{ width: 9, height: 9, borderRadius: 5, backgroundColor: color.bright }} />}</View>
    <T size={14} style={{ flex: 1 }}>{name}</T>
  </Pressable>
);

/** A food order to pick up: its number for the lane, and when it's ready. */
function PickupCard({ chat, order }: { chat: ShopChat; order: Order }) {
  const { code, item, pickup } = chat.orders.find((other) => other.code === order.code) ?? order;
  const [now, setNow] = useState(Date.now);
  useEffect(() => { const timer = setInterval(() => setNow(Date.now()), 15_000); return () => clearInterval(timer); }, []);
  const { number, readyAt, hereAt, placeID, pay } = pickup!;
  const place = chat.shop.places?.find((other) => other.id === placeID);
  const isReady = readyAt <= now;
  return (
    <View style={{ gap: 10, paddingVertical: 4 }}>
      <T bold size={13} tone={color.muted}>{t('Order {code}', { code })}</T>
      <View style={[styles.row, { justifyContent: 'space-between' }]}>
        <View><T size={12} tone={color.muted}>{t('Pickup number')}</T><Title size={34}>{String(number)}</Title></View>
        <T bold size={18}>{dollars(item.price)}</T>
      </View>
      {place && <Line icon="pin" text={`${place.name} · ${place.address}`} />}
      <BasketLines lines={item.lines ?? []} />
      <T size={13} tone={color.soft}>{pay === 'card' ? t('Paid with the test card. No money moved.') : t('Pay {total} at the pickup window.', { total: dollars(item.price) })}</T>
      <Steps steps={[
        { name: t('Ordered'), when: '', isDone: true },
        { name: t('Ready to pick up'), when: isReady ? '' : t('About {time}', { time: timeLabel(readyAt) }), isDone: isReady },
      ]} />
      {hereAt ? <Line icon="check" text={t('They know you’re here')} /> : <Button small label="I’m here" icon="car" onPress={() => chat.arrive(code, app.language)} />}
      <T size={12} tone={color.muted}>{t('Skip the ordering line: use the pickup lane and give your number.')}</T>
    </View>
  );
}

function OrderCard({ chat, order }: { chat: ShopChat; order: Order }) {
  if (order.pickup) return <PickupCard chat={chat} order={order} />;
  const { code, item } = order;
  return (
    <View style={{ gap: 10, paddingVertical: 4 }}>
      <T bold size={13} tone={color.muted}>{t(chat.shop.when ? 'Booking {code}' : 'Order {code}', { code })}</T>
      <View style={styles.row}><ItemLines item={item} when={chat.shop.when} /><T bold size={15}>{priceOf(item)}</T></View>
      <ExtrasPicker menu={extrasMenu(chat.shop)} lines={order.extras ?? []} title={chat.shop.kind === 'Hotel' ? 'Extras' : 'Food ordered ahead'} />
      {chat.shop.when && <Button small label={chat.shop.kind === 'Hotel' ? 'Change extras or cancel' : 'Change food or cancel'} icon="ticket" finish="graphite" onPress={() => app.openBookings(code)} />}
    </View>
  );
}

function ItemQuoteCard({ chat, id }: { chat: ShopChat; id: string }) {
  const quote = chat.quotes.find((item) => item.id === id)!;
  const { when, question, approve } = chat.shop;
  const menu = extrasMenu(chat.shop);
  const extra = extrasCents(menu, quote.extras ?? []);
  const total = quote.item.price * 100 + extra;
  const asked = extra ? t('AI: Book this, with {extras} of food and extras, for {total}?', { extras: cents(extra), total: cents(total) }) : t(question, { total: dollars(quote.item.price) });
  return (
    <View style={{ gap: 10, paddingVertical: 4 }}>
      <View style={styles.row}><ItemLines item={quote.item} when={when} /><T bold size={15}>{priceOf(quote.item)}</T></View>
      {!!menu.length && (chat.canApprove(quote) ? (
        <>
          <ExtrasPicker menu={menu} lines={quote.extras ?? []} change={(line, by) => chat.changeExtra(id, line, by)} title={chat.shop.kind === 'Hotel' ? 'Add extras' : 'Order food ahead (optional)'} />
          <RulesBox rules={rulesFor(chat.shop.id)} business={chat.shop.name} />
        </>
      ) : <ExtrasPicker menu={menu} lines={quote.extras ?? []} title="Food and extras" />)}
      {quote.item.lines && <BasketLines lines={quote.item.lines} change={chat.canApprove(quote) ? (line, by) => chat.changeLine(id, line, by) : undefined} />}
      {quote.item.lines && chat.canApprove(quote) && (
        <View role="radiogroup" accessibilityLabel={t('How to pay')} style={{ gap: 6 }}>
          <T bold size={13} tone={color.muted}>{t('How to pay')}</T>
          {payWays.map(({ id: pay, name }) => <PayRow key={pay} name={t(name)} isPicked={quote.pay === pay} onPress={() => chat.setPay(id, pay)} />)}
        </View>
      )}
      <Approval question={asked} label={quote.pay === 'card' ? 'Pay and order' : approve} result={quote.result} canApprove={chat.canApprove(quote)}
        approve={() => chat.approve(id, app.language)} decline={() => chat.decline(id, app.language)} />
    </View>
  );
}

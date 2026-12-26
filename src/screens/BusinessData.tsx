import { useState, type ReactNode } from 'react';
import { ScrollView, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { app } from '../appModel.ts';
import { pickDocFile } from '../docFiles.ts';
import { dataRights, dataSources, locationPlan, planOf, planPrice, usualRights, type BusinessData as Data, type DataRight } from '../core/directory.ts';
import {
  answerFromListings, hoursIn, inviteCode, inviteOwner, isLiveLink, isStale, listingText, readRows, samplePoint, withData, type BrandLocation, type Listing, type ReadData,
} from '../core/listing.ts';
import { localeOf, t } from '../core/language.ts';
import { Icon } from '../ui/icons.tsx';
import { Button, Choice, Field, KeyboardScreen, PlainButton, RoundButton, T, Title, styles, dismissMode } from '../ui/kit.tsx';
import { dayKey, mostRooms, roomsOn, setRooms, type RoomCounts } from '../core/hotels.ts';
import { color } from '../ui/theme.ts';
import { Picture } from '../ui/Picture.tsx';
import { pickPicture } from '../pictureFiles.ts';
import { rulesText, sampleInbox, usualRules, type BookingRules } from '../core/bookings.ts';
import { InboxRow } from './MyBookings.tsx';
import { planKindNames, seatsOf, type SeatPlan } from '../core/seatPlans.ts';
import { SeatPlanEditor } from './SeatPlanEditor.tsx';
import { BookingFormEditor } from './BookingFormEditor.tsx';
import type { BookingForm } from '../core/bookingForm.ts';
import type { BusinessKind } from '../core/business.ts';
import { say } from './BookingParts.tsx';
import { Chips, Section, syncText } from './BusinessAccount.tsx';

type Adding = 'item' | 'deal' | 'location';

/**
 * Where a business lists what customers' AI answers from: its menu or products, deals, and every location with its hours. It can type
 * them in, upload a sheet, or on bigger plans link a file or its own system. Customer records are a separate, sample connection below.
 */
export function BusinessData() {
  const insets = useSafeAreaInsets();
  const account = app.businessAccount!;
  const plan = planOf(account.plan);
  const listing: Listing = account.listing ?? { id: 'mine', name: account.name, kind: account.kind, about: '', items: [], deals: [], locations: [], sync: plan.sync, syncedAt: Date.now() };
  const [adding, setAdding] = useState<Adding>();
  const [notes, setNotes] = useState<ReadData['problems']>([]);
  const [problem, setProblem] = useState<string>();
  const [link, setLink] = useState(listing.link ?? '');
  const isBrand = plan.id === 'brand';
  const keep = (next: Listing) => app.setBusinessAccount({ ...app.businessAccount!, listing: { ...next, name: account.name, kind: account.kind, sync: plan.sync, isBrand } });
  const canAddPlace = isBrand || listing.locations.length < plan.locations;
  const ownerPrice = planPrice(locationPlan, 'month', app.prices, localeOf(app.language));
  /** The code for the newest invited location, to show once. */
  const [invited, setInvited] = useState<{ place: string; code: string }>();

  const upload = async () => {
    setProblem(undefined);
    const picked = await pickDocFile();
    if (!picked) return;
    if ('problem' in picked) return setProblem(picked.problem);
    if (picked.doc.kind !== 'sheet') return setProblem('Upload a spreadsheet: Excel (.xlsx) or CSV, with column names in the first row.');
    const read = readRows(picked.doc.rows);
    // Locations past the plan aren't listed: the account page offers the plan that fits. A brand's locations come from their owners.
    const room = isBrand ? 0 : plan.locations;
    const problems = read.locations.length > room ? [...read.problems, {
      text: isBrand ? 'Locations on a brand page are added by their owners, so the sheet’s locations were skipped. Invite each owner below.' : 'Your plan lists {count} locations, so only the first {count} were added.', values: { count: room },
    }] : read.problems;
    setNotes(problems);
    if (read.items.length || read.deals.length || (room && read.locations.length)) keep(withData(listing, { ...read, locations: read.locations.slice(0, room) }, Date.now()));
  };

  const saveLink = async () => {
    setProblem(undefined);
    if (!isLiveLink(link)) return setProblem('Use your file’s or system’s https link.');
    keep({ ...listing, link: link.trim() });
    // Live links are read now. Daily and hourly links would be read by Huddle's server on a schedule, which this test version doesn't run.
    if (plan.sync === 'live') setProblem(await app.syncListing());
  };

  return (
    <KeyboardScreen>
    <ScrollView keyboardDismissMode={dismissMode} keyboardShouldPersistTaps="handled" automaticallyAdjustKeyboardInsets contentContainerStyle={{ padding: 20, paddingTop: 8, paddingBottom: insets.bottom + 24, gap: 14 }}>
      <View style={[styles.row, { gap: 12 }]}>
        <RoundButton icon="back" label="Back" onPress={() => app.set({ connectsBusinessData: false })} />
        <View style={{ flex: 1 }}><Title size={22}>{t('Your data')}</Title></View>
      </View>
      <T size={14} tone={color.muted}>{t('Customers’ own Huddle AI answers from what you list here, so keep prices, deals and hours right. Anything it can’t answer goes to your people.')}</T>

      <Section title={t('Your logo')}>
        <View style={[styles.row, { gap: 12 }]}>
          {listing.logo ? <Picture picture={listing.logo} size={64} label={t('{business} logo', { business: account.name })} /> : <View style={{ width: 64, height: 64, borderRadius: 16, borderWidth: 1, borderStyle: 'dashed', borderColor: color.dashed }} />}
          <T size={13} tone={color.muted} style={{ flex: 1 }}>{t(isBrand ? 'Customers see it on your page, bookings and orders, and at every location unless its owner sets its own picture.' : 'Customers see it on your page, cards, bookings and orders.')}</T>
        </View>
        <View style={styles.row}>
          <Button small label={listing.logo ? 'Change logo' : 'Upload your logo'} icon="share" style={{ flex: 1 }}
            onPress={() => void pickPicture().then((picked) => { if (picked && 'uri' in picked) keep({ ...listing, logo: { uri: picked.uri } }); else if (picked) setProblem(picked.problem); })} />
          {listing.logo && <Button small label="Remove" finish="graphite" onPress={() => keep({ ...listing, logo: undefined })} />}
        </View>
        <T size={12} tone={color.muted}>{t('Test version: the picture stays on this phone.')}</T>
      </Section>

      <Section title={t('Keeping it current')}>
        <T size={14} tone={color.soft}>{t(syncText[plan.sync])}</T>
        <T size={13} tone={isStale(listing, Date.now()) ? color.dangerText : color.muted}>{t('Last updated {time}', { time: new Date(listing.syncedAt).toLocaleString(localeOf(app.language), { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }) })}</T>
        <Button small label="Upload a sheet" icon="share" onPress={() => void upload()} />
        <T size={12} tone={color.muted}>{t('Excel or CSV with column names, such as Name, Price, Category, Address, Latitude, Longitude, Hours, Deal and Ends. A Type column can say item, location or deal.')}</T>
        {plan.sync !== 'upload' && (
          <>
            <Field label={plan.sync === 'live' ? 'Your system’s link' : 'Your file’s link'} value={link} onChangeText={setLink} autoCapitalize="none" keyboardType="url" maxLength={300} />
            <Button small label={plan.sync === 'live' ? 'Connect live link' : 'Save link'} finish="graphite" onPress={() => void saveLink()} />
            {plan.sync === 'live' && !!listing.link && <Button small label="Sync now" finish="graphite" onPress={() => void app.syncListing().then(setProblem)} />}
            <T size={12} tone={color.muted}>{t('Test version: links aren’t read. A live link updates sample prices and stock, to show how it works.')}</T>
          </>
        )}
        {!!problem && <T size={13} tone={color.dangerText} aria-live="polite">{t(problem)}</T>}
        {notes.map((note, i) => <T key={i} size={13} tone={color.dangerText}>{t(note.text, note.values)}</T>)}
      </Section>

      <Section title={t('Menu, products or schedule')}>
        {listing.items.map((item) => (
          <Row key={item.id} text={`${item.name} · $${item.price}${item.at ? ` · ${item.at.replace('T', ' ')}` : ''}${item.left !== undefined ? ` · ${t('{count} left', { count: item.left })}` : ''}`}
            remove={() => keep({ ...listing, items: listing.items.filter((other) => other !== item) })} />
        ))}
        {adding === 'item' ? <AddItem done={(item) => { if (item) keep({ ...listing, items: [...listing.items, item] }); setAdding(undefined); }} />
          : <Button small label="Add an item" finish="graphite" onPress={() => setAdding('item')} />}
      </Section>

      <Section title={t('Deals')}>
        {listing.deals.map((deal) => (
          <Row key={deal.id} text={deal.endsAt ? `${deal.title} · ${t('until {day}', { day: new Date(deal.endsAt).toLocaleDateString(localeOf(app.language)) })}` : deal.title}
            remove={() => keep({ ...listing, deals: listing.deals.filter((other) => other !== deal) })} />
        ))}
        {adding === 'deal' ? <AddDeal done={(title, days) => {
          if (title) keep({ ...listing, deals: [...listing.deals, { id: `deal-${Date.now()}`, title, ...(days && { endsAt: Date.now() + days * 86_400_000 }) }] });
          setAdding(undefined);
        }} /> : <Button small label="Add a deal" finish="graphite" onPress={() => setAdding('deal')} />}
      </Section>

      <Section title={t('Locations')}>
        <T size={13} tone={color.muted}>{isBrand ? t('Each location’s owner adds it to your page and pays {price} a month for it. Customers see it once they join.', { price: ownerPrice })
          : t('{count} of {total} locations on your plan', { count: listing.locations.length, total: plan.locations })}</T>
        {listing.locations.map((location) => (
          <Row key={location.id} text={`${location.name} · ${location.address}${location.at ? '' : ` · ${t('no map point')}`}${!isBrand ? ''
            : location.owner?.status === 'active' ? ` · ${t('run by {name}', { name: location.owner.name ?? '' })}` : location.owner?.status === 'invited' ? ` · ${t('waiting for its owner, code {code}', { code: location.owner.code ?? '' })}` : ` · ${t('owner left')}`}`}
            remove={() => keep({ ...listing, locations: listing.locations.filter((other) => other !== location) })} />
        ))}
        {invited && <T bold size={14} aria-live="polite">{t('Send code {code} to the owner of {place}. They join from Huddle for Business on their own phone.', invited)}</T>}
        {adding === 'location' ? <AddLocation done={(location) => {
          if (location && isBrand) {
            const code = inviteCode();
            keep(inviteOwner(listing, location, code));
            setInvited({ place: location.name, code });
          } else if (location) keep({ ...listing, locations: [...listing.locations, location] });
          setAdding(undefined);
        }} /> : <Button small label={isBrand ? 'Invite a location owner' : 'Add a location'} finish="graphite" disabled={!canAddPlace} onPress={() => { setInvited(undefined); setAdding('location'); }} />}
        {isBrand && <T size={12} tone={color.muted}>{t('Test version: codes aren’t sent. Owners join on their own phone, so a code made here can’t be used on this one.')}</T>}
        {!canAddPlace && <T size={13} tone={color.muted}>{t('To list more locations, choose a bigger plan on your account page.')}</T>}
      </Section>

      <BookingFormSection form={listing.bookingForm} kind={account.kind} businessName={account.name} keep={(bookingForm) => keep({ ...listing, bookingForm })} />
      <SeatMaps plans={listing.seatPlans ?? []} keep={(seatPlans) => keep({ ...listing, seatPlans })} />

      <TryIt listing={listing} />
      <BookingRulesEditor rules={listing.bookingRules ?? usualRules} keep={(bookingRules) => keep({ ...listing, bookingRules })} />
      {account.kind === 'Hotel' && <RoomsSection rooms={listing.rooms} keep={(rooms) => keep({ ...listing, rooms })} />}
      <BookingInbox rules={listing.bookingRules ?? usualRules} />
      <Records />
    </ScrollView>
    </KeyboardScreen>
  );
}

const Row = ({ text, remove }: { text: string; remove: () => void }) => (
  <View style={styles.row}>
    <T size={14} tone={color.soft} style={{ flex: 1 }}>{text}</T>
    <Button small label="Remove" finish="graphite" onPress={remove} />
  </View>
);

const Form = ({ children, ok, done }: { children: ReactNode; ok: boolean; done: (isSaved: boolean) => void }) => (
  <View style={{ gap: 8 }}>
    {children}
    <View style={styles.row}>
      <Button small label="Add" disabled={!ok} onPress={() => done(true)} style={{ flex: 1 }} />
      <Button small label="Cancel" finish="graphite" onPress={() => done(false)} />
    </View>
  </View>
);

function AddItem({ done }: { done: (item?: Listing['items'][number]) => void }) {
  const [name, setName] = useState('');
  const [price, setPrice] = useState('');
  const [detail, setDetail] = useState('');
  const amount = Number(price.replace(/[^0-9.]/g, ''));
  const ok = !!name.trim() && !!price.trim() && Number.isFinite(amount);
  return (
    <Form ok={ok} done={(isSaved) => done(isSaved && ok ? { id: `item-${Date.now()}`, name: name.trim(), price: amount, ...(detail.trim() && { detail: detail.trim() }) } : undefined)}>
      <Field label="Name" value={name} onChangeText={setName} maxLength={60} />
      <Field label="Price" value={price} onChangeText={setPrice} keyboardType="decimal-pad" maxLength={10} />
      <Field label="Details (optional)" value={detail} onChangeText={setDetail} maxLength={120} />
    </Form>
  );
}

function AddDeal({ done }: { done: (title?: string, days?: number) => void }) {
  const [title, setTitle] = useState('');
  const [days, setDays] = useState('');
  return (
    <Form ok={!!title.trim()} done={(isSaved) => done(isSaved ? title.trim() : undefined, Number(days) > 0 ? Math.round(Number(days)) : undefined)}>
      <Field label="The deal, such as 2 burgers for $10" value={title} onChangeText={setTitle} maxLength={80} />
      <Field label="Days it lasts (optional)" value={days} onChangeText={setDays} keyboardType="number-pad" maxLength={3} />
    </Form>
  );
}

function AddLocation({ done }: { done: (location?: BrandLocation) => void }) {
  const [name, setName] = useState('');
  const [address, setAddress] = useState('');
  const [hours, setHours] = useState('');
  const [point, setPoint] = useState('');
  const open = hoursIn(hours);
  const [latitude, longitude] = point.split(',').map((part) => Number(part.trim()));
  const hasPoint = point.includes(',') && Number.isFinite(latitude) && Number.isFinite(longitude) && Math.abs(latitude) <= 90 && Math.abs(longitude) <= 180;
  const ok = !!name.trim() && !!address.trim() && !!open && (!point.trim() || hasPoint);
  return (
    <Form ok={ok} done={(isSaved) => done(isSaved && ok ? { id: `place-${Date.now()}`, name: name.trim(), address: address.trim(), hours: open!, ...(hasPoint && { at: { latitude, longitude } }) } : undefined)}>
      <Field label="Location name" value={name} onChangeText={setName} maxLength={40} />
      <Field label="Address" value={address} onChangeText={setAddress} maxLength={120} />
      <Field label="Hours, such as 6am-11pm or 24 hours" value={hours} onChangeText={setHours} maxLength={30} />
      <Field label="Latitude, longitude (for nearby search)" value={point} onChangeText={setPoint} keyboardType="numbers-and-punctuation" maxLength={40} />
      {!!hours.trim() && !open && <T size={13} tone={color.dangerText}>{t('Write hours like 6am-11pm, 6-23 or 24 hours.')}</T>}
    </Form>
  );
}

/** Ask like a customer, to see what their AI will answer from this data. */
function TryIt({ listing }: { listing: Listing }) {
  const [question, setQuestion] = useState('');
  const [answer, setAnswer] = useState<string>();
  const ask = () => {
    if (!question.trim()) return;
    const reply = answerFromListings(`${listing.name} ${question}`, [listing], { here: listing.locations.find((location) => location.at)?.at ?? samplePoint, now: new Date() });
    setAnswer(reply ? listingText(reply, app.language) : t('Customers’ AI can’t answer that from your data, so it offers your chat and a call.'));
  };
  return (
    <Section title={t('Ask like a customer')}>
      <Field label="Such as: are you open now? Any deals?" value={question} onChangeText={(value) => { setQuestion(value); setAnswer(undefined); }} maxLength={200} onSubmitEditing={ask} />
      <Button small label="Ask" finish="graphite" disabled={!question.trim()} onPress={ask} />
      {!!answer && <T size={14} aria-live="polite">{answer}</T>}
    </Section>
  );
}

/** Customer records, such as bookings and orders, from the business's own system. The connection is a sample. */
function Records() {
  const account = app.businessAccount!;
  const { data } = account;
  const [source, setSource] = useState<Data['source']>();
  const keep = (value?: Data) => app.setBusinessAccount({ ...app.businessAccount!, data: value });
  const toggle = (right: DataRight, isAllowed: boolean) =>
    data && keep({ ...data, allowed: isAllowed ? [...data.allowed, right] : data.allowed.filter((item) => item !== right) });
  const rights = (names: readonly DataRight[]) => names.map((right) => (
    <Choice key={right} label={t(right)} value={!!data?.allowed.includes(right)} onChange={(value) => toggle(right, value)} />
  ));
  return !data ? (
    <Section title={t('Customer records (optional)')}>
      <T size={14} tone={color.muted}>{t('Huddle finds a customer’s records by their phone number. AI uses only that customer’s records to answer them.')}</T>
      <T bold size={13} tone={color.muted}>{t('Where is your data?')}</T>
      <Chips options={dataSources} chosen={source} onChoose={setSource} />
      <T size={13} tone={color.muted}>{t('Test version: this connects made-up records, not your real system.')}</T>
      <Button small label="Connect sample data" disabled={!source} onPress={() => source && keep({ source, allowed: usualRights })} />
    </Section>
  ) : (
    <>
      <Section title={t('{source}: sample connected', { source: t(data.source) })}>
        <T size={13} tone={color.muted}>{t('Test version: this connects made-up records, not your real system.')}</T>
        <Button small label="Disconnect" finish="graphite" onPress={() => keep(undefined)} />
      </Section>
      <Section title={t('AI may read')}>{rights(dataRights.reads)}</Section>
      <Section title={t('AI may do')}>
        {rights(dataRights.does)}
        <T size={13} tone={color.muted}>{t('Anything turned off goes to your people.')}</T>
      </Section>
      <Section title={t('Always on')}>
        <Rule text={t('Customers confirm who they are before AI shows their records.')} />
        <Rule text={t('AI asks the customer before it books, changes or charges anything.')} />
      </Section>
    </>
  );
}

const Rule = ({ text }: { text: string }) => (
  <View style={styles.row}><Icon name="lock" size={16} color={color.soft} /><T size={14} tone={color.soft} style={{ flex: 1 }}>{text}</T></View>
);

const ruleChoices: { key: keyof BookingRules; title: string; options: number[]; label: (value: number) => string }[] = [
  { key: 'freeCancelHours', title: 'Free to cancel until', options: [2, 4, 24, 48, 72], label: (value) => t('{count} hours before', { count: value }) },
  { key: 'lateFeePercent', title: 'After that, keep as a fee', options: [0, 25, 50, 100], label: (value) => `${value}%` },
  { key: 'noRefundHours', title: 'No refund in the last', options: [0, 1, 2, 24], label: (value) => (value ? t('{count} hours', { count: value }) : t('Never')) },
  { key: 'changeFeeCents', title: 'Fee to change seats late', options: [0, 500, 1000, 2500], label: (value) => (value ? `$${value / 100}` : t('Free')) },
  { key: 'lastChangeHours', title: 'Changes close', options: [0.25, 1, 2, 24], label: (value) => (value < 1 ? t('{count} minutes before', { count: value * 60 }) : t('{count} hours before', { count: value })) },
];

/** How customers may change or cancel bookings. Customers see these sentences before every change, with the fee worked out. */
function BookingRulesEditor({ rules, keep }: { rules: BookingRules; keep: (rules: BookingRules) => void }) {
  return (
    <Section title={t('Changes and cancelling')}>
      <T size={13} tone={color.muted}>{t('Customers change seats or food, or cancel, in My bookings. They see these rules and any fee before they confirm.')}</T>
      {ruleChoices.map(({ key, title, options, label }) => (
        <View key={key} style={{ gap: 6 }}>
          <T bold size={13} tone={color.muted}>{t(title)}</T>
          <Chips options={options.map(label)} chosen={label(rules[key])}
            onChoose={(chosen) => { const value = options.find((option) => label(option) === chosen)!; keep({ ...rules, [key]: value, ...(key === 'freeCancelHours' && { freeChangeHours: value }) }); }} />
        </View>
      ))}
      <View style={{ gap: 2 }}>{rulesText(rules).map((line) => <T key={line.text} size={13} tone={color.soft}>{say(line)}</T>)}</View>
    </Section>
  );
}

/**
 * For a hotel without a booking system: how many rooms are free each day. Customers then ask for a room, and the owner
 * confirms each one. A hotel with its own system connects it in Your data instead.
 */
function RoomsSection({ rooms, keep }: { rooms?: RoomCounts; keep: (rooms: RoomCounts | undefined) => void }) {
  const [showsDays, setShowsDays] = useState(false);
  const requests = app.bookings.list.filter((booking) => booking.isRequest && booking.businessID === 'mine');
  if (!rooms) {
    return (
      <Section title={t('Rooms in Huddle')}>
        <T size={13} tone={color.muted}>{t('No booking system? Say how many rooms are free, and customers ask for one. You confirm each request.')}</T>
        <Button small label="Run my rooms in Huddle" onPress={() => keep({ usual: 4, byDay: {} })} />
      </Section>
    );
  }
  const today = new Date();
  const days = Array.from({ length: 14 }, (_, i) => new Date(today.getFullYear(), today.getMonth(), today.getDate() + i));
  return (
    <Section title={t('Rooms in Huddle')}>
      <Counter label={t('Rooms free most days')} value={rooms.usual} change={(count) => keep(setRooms(rooms, count))} />
      <PlainButton label={showsDays ? 'Hide days' : 'Change a day'} onPress={() => setShowsDays(!showsDays)} />
      {showsDays && days.map((day) => {
        const key = dayKey(day);
        return <Counter key={key} label={day.toLocaleDateString(localeOf(app.language), { weekday: 'short', month: 'short', day: 'numeric' })} value={roomsOn(rooms, key)} change={(count) => keep(setRooms(rooms, count, key))} />;
      })}
      <T bold size={13} tone={color.muted}>{t('Requests to confirm')}</T>
      {requests.length ? requests.map((booking) => (
        <View key={booking.code} style={[styles.box, { padding: 12, gap: 6 }]}>
          <T bold size={14}>{t(booking.title, booking.titleValues)}</T>
          <T size={13} tone={color.soft}>{booking.detail}</T>
          <View style={styles.row}>
            <Button small label="Confirm" style={{ flex: 1 }} onPress={() => app.bookings.confirmRequest(booking.code, booking.baseCents)} />
            <Button small label="Can't take it" finish="graphite" onPress={() => app.bookings.declineRequest(booking.code)} />
          </View>
        </View>
      )) : <T size={13} tone={color.muted}>{t('No requests waiting.')}</T>}
      <PlainButton label="Stop running rooms in Huddle" onPress={() => keep(undefined)} />
    </Section>
  );
}

function Counter({ label, value, change }: { label: string; value: number; change: (count: number) => void }) {
  return (
    <View style={[styles.row, { gap: 10 }]}>
      <T size={14} style={{ flex: 1 }}>{label}</T>
      <RoundButton icon="minus" label={t('Fewer rooms')} size={34} disabled={value <= 0} onPress={() => change(value - 1)} />
      <T bold size={16} style={{ minWidth: 28, textAlign: 'center' }}>{value}</T>
      <RoundButton icon="plus" label={t('More rooms')} size={34} disabled={value >= mostRooms} onPress={() => change(value + 1)} />
    </View>
  );
}

/** New bookings, changes and cancels from customers, with any fee or refund. */
function BookingInbox({ rules }: { rules: BookingRules }) {
  const real = app.bookings.inboxFor('mine');
  const entries = real.length ? [...real].reverse() : sampleInbox('mine', rules, Date.now());
  return (
    <Section title={t('Bookings inbox')}>
      {!real.length && <T size={13} tone={color.muted}>{t('Nothing from customers yet. Here’s how changes and cancels will look, worked out from your rules.')}</T>}
      {entries.map((entry) => <InboxRow key={entry.id} entry={entry} />)}
    </Section>
  );
}

/** Each screen, bus or hall the business sells seats in, drawn once. Customers book from these exact maps. */
/** What customers fill in when they book. The business edits it on its own screen, with a back arrow and Save at the top. */
function BookingFormSection({ form, kind, businessName, keep }: { form?: BookingForm; kind: BusinessKind; businessName: string; keep: (form: BookingForm | undefined) => void }) {
  const [isEditing, setEditing] = useState(false);
  const [saved, setSaved] = useState(false);
  return (
    <Section title={t('Booking form')}>
      <T size={13} tone={color.muted}>{form
        ? t('{people}, then {count} questions. {site}', { people: form.people.label, count: form.fields.length, site: form.siteOnly ? t('Customers book on your site.') : form.siteLink ? t('Your site is offered too.') : '' })
        : t('Ask how many people, then anything you need, such as a time, seating, food to add or travel insurance. Or send customers to your own booking page.')}</T>
      {form?.fields.map((item) => <T key={item.id} size={13} tone={color.soft}>{`· ${item.label}${item.options.length ? ` (${item.options.map((choice) => choice.name).join(', ')})` : ''}`}</T>)}
      {saved && <T size={13} tone={color.soft} aria-live="polite">{t('Saved. Customers see it next time they book.')}</T>}
      <Button small label={form ? 'Edit booking form' : 'Set up booking form'} finish={form ? 'graphite' : 'silver'} onPress={() => { setSaved(false); setEditing(true); }} />
      {isEditing && <BookingFormEditor form={form} kind={kind} businessName={businessName} close={() => setEditing(false)} save={(next) => { keep(next); setSaved(!!next); }} />}
    </Section>
  );
}

function SeatMaps({ plans, keep }: { plans: SeatPlan[]; keep: (plans: SeatPlan[]) => void }) {
  const [editing, setEditing] = useState<SeatPlan | 'new'>();
  const [saved, setSaved] = useState<string>();
  return (
    <Section title={t('Seat maps')}>
      <T size={13} tone={color.muted}>{t('Draw each theater screen, bus or hall once, with its real seats and prices. Customers pick their seats on it.')}</T>
      {plans.map((plan) => (
        <View key={plan.id} style={styles.row}>
          <T size={14} tone={color.soft} style={{ flex: 1 }}>{`${plan.name} · ${t(planKindNames[plan.kind])} · ${t('{count} seats', { count: seatsOf(plan).length })}`}</T>
          <Button small label="Edit" finish="graphite" onPress={() => setEditing(plan)} />
          <Button small label="Remove" finish="graphite" onPress={() => keep(plans.filter((other) => other.id !== plan.id))} />
        </View>
      ))}
      {!!saved && <T size={13} tone={color.soft} aria-live="polite">{t('Saved {name}. Tap Edit to change it any time.', { name: saved })}</T>}
      <Button small label="Add a seat map" finish="graphite" onPress={() => { setSaved(undefined); setEditing('new'); }} />
      {editing && <SeatPlanEditor plan={editing === 'new' ? undefined : editing} close={() => setEditing(undefined)}
        save={(plan) => { keep(plans.some((other) => other.id === plan.id) ? plans.map((other) => (other.id === plan.id ? plan : other)) : [...plans, plan]); setSaved(plan.name); }} />}
    </Section>
  );
}

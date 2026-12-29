import { useState, type ReactNode } from 'react';
import { Pressable, ScrollView, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { app } from '../appModel.ts';
import { locationPlan, planOf, planPrice } from '../core/directory.ts';
import {
  hoursIn, inviteCode, inviteOwner, type BrandLocation, type Listing,
} from '../core/listing.ts';
import { localeOf, t } from '../core/language.ts';
import { Button, Field, KeyboardScreen, PlainButton, RoundButton, T, Title, styles, dismissMode } from '../ui/kit.tsx';
import { dayKey, mostRooms, roomsOn, setRooms, type RoomCounts } from '../core/hotels.ts';
import { color } from '../ui/theme.ts';
import { rulesText, sampleInbox, usualRules, type BookingRules } from '../core/bookings.ts';
import { InboxRow } from './MyBookings.tsx';
import { planFromReading, planKindNames, seatsOf, type PlanKind, type SeatPlan } from '../core/seatPlans.ts';
import { dayTimes, localTime, mergeSchedule, nextDays, showingWords, timeAt, type ScheduleReading, type Showing } from '../core/showings.ts';
import { Icon } from '../ui/icons.tsx';
import { pickPlanFile, pickPlanPhoto } from '../pictureFiles.ts';
import { AIWave } from '../ui/AIWave.tsx';
import { SeatPlanEditor } from './SeatPlanEditor.tsx';
import { BookingFormEditor } from './BookingFormEditor.tsx';
import type { BookingForm } from '../core/bookingForm.ts';
import type { BusinessKind } from '../core/business.ts';
import { say } from './BookingParts.tsx';
import { Chips, Section } from './BusinessAccount.tsx';
import { hasTestData } from '../testData.ts';

type Adding = 'location';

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
  const isBrand = plan.id === 'brand';
  const keep = (next: Listing) => app.setBusinessAccount({ ...app.businessAccount!, listing: { ...next, name: account.name, kind: account.kind, sync: plan.sync, isBrand } });
  const canAddPlace = isBrand || listing.locations.length < plan.locations;
  const ownerPrice = planPrice(locationPlan, 'month', app.prices, localeOf(app.language));
  /** The code for the newest invited location, to show once. */
  const [invited, setInvited] = useState<{ place: string; code: string }>();

  return (
    <KeyboardScreen>
    <ScrollView keyboardDismissMode={dismissMode} keyboardShouldPersistTaps="handled" automaticallyAdjustKeyboardInsets contentContainerStyle={{ padding: 20, paddingTop: 8, paddingBottom: insets.bottom + 24, gap: 14 }}>
      <View style={[styles.row, { gap: 12 }]}>
        <RoundButton icon="back" label="Back" onPress={() => app.set({ connectsBusinessData: false })} />
        <View style={{ flex: 1 }}><Title size={22}>{t('Bookings and locations')}</Title></View>
      </View>
      <T size={14} tone={color.muted}>{t('What customers fill in to book, your rules for changes, and where your stores are. Your prices and menu come from your own links.')}</T>

      <Section title={t('Locations')} isDone={listing.locations.length > 0} isOptional summary={listing.locations.length ? listing.locations.map((location) => location.name).join(', ') : t('No locations yet')}>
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
      {/* Only cinemas, bus companies and venues have seats; each has its own kind. */}
      {seatKindOf(account.kind) && <T size={13} tone={color.soft}>{t('Add your shows first. Seating is optional: without it, customers ask for a number of tickets.')}</T>}
      {seatKindOf(account.kind) && <Showings kind={seatKindOf(account.kind)!} plans={(listing.seatPlans ?? []).filter((plan) => plan.kind === seatKindOf(account.kind))}
        showings={listing.showings ?? []} keep={(showings) => keep({ ...listing, showings })} />}
      {seatKindOf(account.kind) && <SeatMaps plans={listing.seatPlans ?? []} keep={(seatPlans) => keep({ ...listing, seatPlans })} />}

      <BookingRulesEditor rules={listing.bookingRules ?? usualRules} keep={(bookingRules) => keep({ ...listing, bookingRules })} />
      {account.kind === 'Hotel' && <RoomsSection rooms={listing.rooms} keep={(rooms) => keep({ ...listing, rooms })} />}
      <BookingInbox rules={listing.bookingRules ?? usualRules} />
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
    <Section title={t('Changes and cancelling')} isDone summary={rulesText(rules).map((line) => say(line)).join(' · ')}>
      <T size={13} tone={color.muted}>{t('Customers change seats or food, or cancel, in My bookings. They see these rules and any fee before they confirm.')}</T>
      {ruleChoices.map(({ key, title, options, label }) => (
        <View key={key} style={{ gap: 6 }}>
          <T bold size={15}>{t(title)}</T>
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
      <T bold size={15}>{t('Requests to confirm')}</T>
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
  const entries = real.length ? [...real].reverse() : hasTestData ? sampleInbox('mine', rules, Date.now()) : [];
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
    <Section title={t('Booking form')} isDone={!!form} summary={form ? t('{count} questions', { count: form.fields.length }) : t('Not set up')}>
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
  const [notes, setNotes] = useState<string[]>();
  return (
    <Section title={t('Step 2 · Seating')} isOptional isDone={plans.length > 0} summary={plans.length ? plans.map((plan) => `${plan.name} (${seatsOf(plan).length})`).join(', ') : t('No seat maps yet')}>
      <T size={13} tone={color.muted}>{t('Have a seating plan? Add it so customers pick their own seats. Upload your floor plan, or draw each screen, bus or hall once with its seats and prices. Then pick it on each show.')}</T>
      {plans.map((plan) => (
        <View key={plan.id} style={styles.row}>
          <T size={14} tone={color.soft} style={{ flex: 1 }}>{`${plan.name} · ${t(planKindNames[plan.kind])} · ${t('{count} seats', { count: seatsOf(plan).length })}`}</T>
          <Button small label="Edit" finish="graphite" onPress={() => setEditing(plan)} />
          <Button small label="Copy" finish="graphite" hint={t('Copy {name} for another screen like it', { name: plan.name })}
            onPress={() => keep([...plans, { ...plan, id: `plan-${Date.now().toString(36)}`, name: t('{name} copy', { name: plan.name }).slice(0, 40) }])} />
          <Button small label="Remove" finish="graphite" onPress={() => keep(plans.filter((other) => other.id !== plan.id))} />
        </View>
      ))}
      {!!saved && <T size={13} tone={color.soft} aria-live="polite">{t('Saved {name}. Tap Edit to change it any time.', { name: saved })}</T>}
      <Button small label="Add a seat map" finish="graphite" onPress={() => { setSaved(undefined); setEditing('new'); }} />
      <FromFloorPlan count={plans.length} open={(plan, notes) => { setSaved(undefined); setNotes(notes); setEditing(plan); }} />
      {editing && <SeatPlanEditor plan={editing === 'new' ? undefined : editing} notes={notes} close={() => { setEditing(undefined); setNotes(undefined); }}
        save={(plan) => { keep(plans.some((other) => other.id === plan.id) ? plans.map((other) => (other.id === plan.id ? plan : other)) : [...plans, plan]); setSaved(plan.name); }} />}
    </Section>
  );
}

/**
 * A seat map built by Huddle's AI from a picture or PDF of the business's floor plan. It opens in the editor with what
 * AI wasn't sure of, so the business checks and fixes it; nothing is saved until they do.
 */
function FromFloorPlan({ count, open }: { count: number; open: (plan: SeatPlan, notes: string[]) => void }) {
  const [isReading, setReading] = useState(false);
  const [problem, setProblem] = useState<string>();
  const kindOf = (business?: BusinessKind): PlanKind => seatKindOf(business) ?? 'cinema';
  const read = async (pick: () => Promise<{ image: string } | { problem: string } | undefined>) => {
    setProblem(undefined);
    const picked = await pick();
    if (!picked) return;
    if ('problem' in picked) { setProblem(picked.problem); return; }
    if (!app.aiServer) { setProblem('Building from a plan needs Huddle’s server.'); return; }
    setReading(true);
    try {
      const kind = kindOf(app.businessAccount?.kind);
      const reading = await app.aiServer.readSeatPlan(picked.image, kind);
      const plan = planFromReading(reading, t(kind === 'bus' ? 'Bus {count}' : kind === 'hall' ? 'Hall {count}' : 'Screen {count}', { count: count + 1 }), kind, `plan-${Date.now().toString(36)}`);
      const seats = seatsOf(plan).length;
      if (!seats) { setProblem(reading.unsure[0] ?? 'Huddle AI couldn’t find seats in that file. Try a clearer picture of the plan.'); return; }
      const counted = reading.printedSeats
        ? reading.printedSeats === seats ? t('AI found {count} seats, the same as your plan says.', { count: seats })
          : t('AI found {found} seats, and your plan says {printed}. Check the rows before saving.', { found: seats, printed: reading.printedSeats })
        : t('AI found {count} seats in {rows} rows.', { count: seats, rows: plan.decks[0]!.rows.length });
      open(plan, [counted, ...reading.unsure, t('Set a price for each kind of seat, then save.')]);
    } catch (error) {
      setProblem(error instanceof Error ? error.message : 'Try again.');
    } finally { setReading(false); }
  };
  return (
    <View style={[styles.box, { padding: 14, gap: 8, borderWidth: 1, borderColor: color.line }]}>
      <T bold size={15}>{t('Build from a floor plan')}</T>
      <T size={13} tone={color.muted}>{t('Upload a picture or PDF of your seating plan. Huddle AI draws the seat map, and you check it before saving. Make one for each screen.')}</T>
      {isReading ? <View style={[styles.row, { gap: 8 }]}><AIWave size={5} /><T size={13} tone={color.muted}>{t('Reading your plan…')}</T></View> : (
        <View style={styles.row}>
          <Button small label="Picture" icon="image" onPress={() => void read(pickPlanPhoto)} style={{ flex: 1 }} />
          <Button small label="PDF or file" icon="doc" finish="graphite" onPress={() => void read(pickPlanFile)} style={{ flex: 1 }} />
        </View>
      )}
      {!!problem && <T size={13} tone={color.dangerText}>{t(problem)}</T>}
    </View>
  );
}

/** What each kind of business has seats for, if any. */
const seatKindOf = (business?: BusinessKind): PlanKind | undefined => (business === 'Cinema' ? 'cinema' : business === 'Bus company' ? 'bus' : business === 'Event venue' ? 'hall' : undefined);
const dayText = (at: number) => new Date(at).toLocaleDateString(localeOf(app.language), { weekday: 'short', month: 'short', day: 'numeric' });
const clockText = (at: number) => new Date(at).toLocaleTimeString(localeOf(app.language), { hour: 'numeric', minute: '2-digit' });

/**
 * What customers book: a movie on a screen with its times, a bus trip from one place to another, or an event in a
 * hall. Published with the page; customers pick a time, then seats.
 */
function Showings({ kind, plans, showings, keep }: { kind: PlanKind; plans: SeatPlan[]; showings: Showing[]; keep: (showings: Showing[]) => void }) {
  const words = showingWords[kind];
  const [editing, setEditing] = useState<Showing>();
  if (editing) return <ShowingEditor kind={kind} plans={plans} start={editing} close={() => setEditing(undefined)}
    save={(show) => { keep(showings.some((one) => one.id === show.id) ? showings.map((one) => (one.id === show.id ? show : one)) : [...showings, show]); setEditing(undefined); }}
    remove={() => { keep(showings.filter((one) => one.id !== editing.id)); setEditing(undefined); }} />;
  return (
    <Section title={t('Step 1 · {section}', { section: t(words.section) })} isDone={showings.length > 0} summary={showings.length ? showings.map((show) => show.title).join(', ') : t('Nothing added yet')}>
      <T size={13} tone={color.muted}>{t(words.empty)}</T>
      {<FromSchedule kind={kind} plans={plans} showings={showings} keep={keep} />}
      {showings.map((show) => (
        <Pressable key={show.id} role="button" onPress={() => setEditing(show)} style={[styles.row, { gap: 10, minHeight: 48 }]}>
          <View style={{ flex: 1 }}>
            <T bold size={15}>{show.title}{show.from && show.to ? ` · ${show.from} → ${show.to}` : ''}</T>
            <T size={12} tone={color.muted}>{[plans.find((plan) => plan.id === show.plan)?.name ?? t('Tickets, no seats'), t('{count} times', { count: show.times.length })].join(' · ')}</T>
          </View>
          <Icon name="next" size={16} color={color.faint} />
        </Pressable>
      ))}
      <Button small label={words.add} icon="plus" finish="graphite" onPress={() => setEditing({ id: `show-${Date.now().toString(36)}`, title: '', plan: plans[0]?.id ?? '', times: [] })} />
    </Section>
  );
}

function ShowingEditor({ kind, plans, start, save, close, remove }: { kind: PlanKind; plans: SeatPlan[]; start: Showing; save: (show: Showing) => void; close: () => void; remove: () => void }) {
  const [show, setShow] = useState(start);
  const [today] = useState(() => Date.now());
  const days = nextDays(today);
  const [day, setDay] = useState(days[0]!);
  const words = showingWords[kind];
  const addTime = (minutes: number) => {
    const at = timeAt(day, minutes);
    if (show.times.some((time) => time.at === at) || at < today) return;
    setShow({ ...show, times: [...show.times, { id: `time-${at.toString(36)}`, at }].sort((a, b) => a.at - b.at) });
  };
  const ready = show.title.trim() && show.times.length && (kind !== 'bus' || (show.from?.trim() && show.to?.trim()));
  return (
    <Section title={t(words.add)}>
      <Field label={words.title} value={show.title} onChangeText={(title) => setShow({ ...show, title: title.slice(0, 60) })} maxLength={60} />
      {kind === 'bus' && (
        <View style={styles.row}>
          <Field label="From" value={show.from ?? ''} onChangeText={(from) => setShow({ ...show, from })} maxLength={60} style={{ flex: 1 }} />
          <Field label="To" value={show.to ?? ''} onChangeText={(to) => setShow({ ...show, to })} maxLength={60} style={{ flex: 1 }} />
        </View>
      )}
      {!!plans.length && <T bold size={15}>{t(kind === 'bus' ? 'Which bus (optional)' : kind === 'hall' ? 'Which hall (optional)' : 'Which screen (optional)')}</T>}
      {!!plans.length && <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 6 }}>
        <Pressable role="button" aria-selected={!show.plan} onPress={() => setShow({ ...show, plan: '' })} style={[styles.chip, { minHeight: 40 }, !show.plan && { backgroundColor: color.white }]}>
          <T bold size={13} tone={!show.plan ? color.ink : color.white}>{t('Tickets, no seats')}</T>
        </Pressable>
        {plans.map((plan) => (
          <Pressable key={plan.id} role="button" aria-selected={show.plan === plan.id} onPress={() => setShow({ ...show, plan: plan.id })}
            style={[styles.chip, { minHeight: 40 }, show.plan === plan.id && { backgroundColor: color.white }]}>
            <T bold size={13} tone={show.plan === plan.id ? color.ink : color.white}>{plan.name}</T>
          </Pressable>
        ))}
      </ScrollView>}
      <T bold size={15}>{t(kind === 'bus' ? 'When it leaves: pick a day, then tap times' : 'Pick a day, then tap the times')}</T>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 6 }}>
        {days.map((one) => (
          <Pressable key={one} role="button" aria-selected={day === one} onPress={() => setDay(one)} style={[styles.chip, { minHeight: 40 }, day === one && { backgroundColor: color.white }]}>
            <T bold size={13} tone={day === one ? color.ink : color.white}>{dayText(one)}</T>
          </Pressable>
        ))}
      </ScrollView>
      {/* Every time left that day, all in view: times already past today aren't shown. */}
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
        {dayTimes.filter((minutes) => timeAt(day, minutes) > today).map((minutes) => {
          const at = timeAt(day, minutes);
          const isOn = show.times.some((time) => time.at === at);
          return (
            <Pressable key={minutes} role="button" aria-selected={isOn} onPress={() => (isOn ? setShow({ ...show, times: show.times.filter((time) => time.at !== at) }) : addTime(minutes))}
              style={[styles.chip, { minHeight: 38, paddingHorizontal: 10 }, isOn && { backgroundColor: color.accent }]}>
              <T bold size={13}>{clockText(at)}</T>
            </Pressable>
          );
        })}
        {!dayTimes.some((minutes) => timeAt(day, minutes) > today) && <T size={13} tone={color.muted}>{t('No times left today. Pick another day.')}</T>}
      </View>
      {show.times.map((time) => (
        <View key={time.id} style={[styles.row, { gap: 8, minHeight: 40 }]}>
          <T size={14} style={{ flex: 1 }}>{dayText(time.at)} · {clockText(time.at)}</T>
          <Button small label="Remove" finish="graphite" onPress={() => setShow({ ...show, times: show.times.filter((one) => one.id !== time.id) })} />
        </View>
      ))}
      <View style={styles.row}>
        <Button small label="Save" disabled={!ready} onPress={() => save({ ...show, title: show.title.trim(), from: show.from?.trim(), to: show.to?.trim() })} style={{ flex: 1 }} />
        <Button small label="Cancel" finish="graphite" onPress={close} style={{ flex: 1 }} />
      </View>
      {start.title && <Button small label="Remove" finish="graphite" onPress={remove} />}
      <T size={12} tone={color.faint}>{t('Publish your page again to show changes to customers.')}</T>
    </Section>
  );
}

type ReadShow = ScheduleReading['shows'][number] & { isOn: boolean };

/**
 * Movies and times, bus trips or events read by Huddle AI from a picture or PDF of the business's schedule. The
 * business checks the list, picks a screen for any AI couldn't match, and adds them; nothing is added before that.
 */
function FromSchedule({ kind, plans, showings, keep }: { kind: PlanKind; plans: SeatPlan[]; showings: Showing[]; keep: (showings: Showing[]) => void }) {
  const [isReading, setReading] = useState(false);
  const [problem, setProblem] = useState<string>();
  const [found, setFound] = useState<{ shows: ReadShow[]; unsure: string[] }>();
  const [done, setDone] = useState<string>();
  const [now] = useState(() => Date.now());
  const read = async (pick: () => Promise<{ image: string } | { problem: string } | undefined>) => {
    setProblem(undefined); setDone(undefined);
    const picked = await pick();
    if (!picked) return;
    if ('problem' in picked) { setProblem(picked.problem); return; }
    if (!app.aiServer) { setProblem('Reading a schedule needs Huddle’s server.'); return; }
    setReading(true);
    try {
      const day = new Date();
      const today = `${day.getFullYear()}-${String(day.getMonth() + 1).padStart(2, '0')}-${String(day.getDate()).padStart(2, '0')}`;
      const reading = await app.aiServer.readSchedule(picked.image, kind, plans.map((plan) => plan.name), today);
      if (!reading.shows.length) { setProblem(reading.unsure[0] ?? 'Huddle AI couldn’t find a schedule in that file. Try a clearer picture.'); return; }
      setFound({
        shows: reading.shows.map((show) => ({ ...show, plan: plans.find((plan) => plan.name === show.plan)?.id ?? '', isOn: true })),
        unsure: reading.unsure,
      });
    } catch (error) {
      setProblem(error instanceof Error ? error.message : 'Try again.');
    } finally { setReading(false); }
  };
  const change = (i: number, next: Partial<ReadShow>) => setFound(found && { ...found, shows: found.shows.map((show, j) => (j === i ? { ...show, ...next } : show)) });
  const add = () => {
    if (!found) return;
    const result = mergeSchedule(showings, found.shows.filter((show) => show.isOn), Date.now(), (i) => `show-${Date.now().toString(36)}-${i}`);
    keep(result.showings);
    setFound(undefined);
    setDone(t('Added {count} times. Publish your page again to show them to customers.', { count: result.added }));
  };
  return (
    <View style={[styles.box, { padding: 14, gap: 8, borderWidth: 1, borderColor: color.line }]}>
      <T bold size={15}>{t('Fill in from your schedule')}</T>
      {!found && <T size={13} tone={color.muted}>{t(kind === 'bus' ? 'Upload a picture or PDF of your timetable. Huddle AI fills in each trip and when it leaves, and you check them before adding.' : 'Upload a picture or PDF of your schedule. Huddle AI fills in each show and its times, and you check them before adding.')}</T>}
      {isReading ? <View style={[styles.row, { gap: 8 }]}><AIWave size={5} /><T size={13} tone={color.muted}>{t('Reading your schedule…')}</T></View> : !found && (
        <View style={styles.row}>
          <Button small label="Picture" icon="image" onPress={() => void read(pickPlanPhoto)} style={{ flex: 1 }} />
          <Button small label="PDF or file" icon="doc" finish="graphite" onPress={() => void read(pickPlanFile)} style={{ flex: 1 }} />
        </View>
      )}
      {found && (
        <>
          {!!found.unsure.length && (
            <View style={{ padding: 10, borderRadius: 10, borderWidth: 1, borderColor: '#5A4012', backgroundColor: '#1E170A', gap: 4 }}>
              <T bold size={13} tone="#FF9F0A">{t('Check these')}</T>
              {found.unsure.map((one) => <T key={one} size={13} tone={color.soft}>• {one}</T>)}
            </View>
          )}
          {found.shows.map((show, i) => {
            const upcoming = show.times.map(localTime).filter((at) => at > now).sort((a, b) => a - b);
            return (
              <View key={`${show.title}-${i}`} style={{ gap: 6, paddingVertical: 6, borderTopWidth: i ? 1 : 0, borderColor: color.line, opacity: show.isOn ? 1 : 0.45 }}>
                <Pressable role="checkbox" aria-checked={show.isOn} onPress={() => change(i, { isOn: !show.isOn })} style={[styles.row, { gap: 10, minHeight: 40 }]}>
                  <Icon name={show.isOn ? 'check' : 'close'} size={18} color={show.isOn ? color.accent : color.faint} />
                  <View style={{ flex: 1 }}>
                    <T bold size={15}>{show.title}{show.from && show.to ? ` · ${show.from} → ${show.to}` : ''}</T>
                    <T size={12} tone={color.muted} numberOfLines={3}>{upcoming.length ? upcoming.slice(0, 8).map((at) => `${dayText(at)} ${clockText(at)}`).join(' · ') + (upcoming.length > 8 ? ` · +${upcoming.length - 8}` : '') : t('All these times have passed')}</T>
                  </View>
                </Pressable>
                {show.isOn && !!plans.length && (
                  <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 6 }}>
                    <Pressable role="button" aria-selected={!show.plan} onPress={() => change(i, { plan: '' })} style={[styles.chip, { minHeight: 34 }, !show.plan && { backgroundColor: color.white }]}>
                      <T bold size={12} tone={!show.plan ? color.ink : color.white}>{t('Tickets, no seats')}</T>
                    </Pressable>
                    {plans.map((plan) => (
                      <Pressable key={plan.id} role="button" aria-selected={show.plan === plan.id} onPress={() => change(i, { plan: plan.id })}
                        style={[styles.chip, { minHeight: 34 }, show.plan === plan.id && { backgroundColor: color.white }]}>
                        <T bold size={12} tone={show.plan === plan.id ? color.ink : color.white}>{plan.name}</T>
                      </Pressable>
                    ))}
                  </ScrollView>
                )}
              </View>
            );
          })}
          <View style={styles.row}>
            <Button small label="Add these" disabled={!found.shows.some((show) => show.isOn)} onPress={add} style={{ flex: 1 }} />
            <Button small label="Cancel" finish="graphite" onPress={() => setFound(undefined)} style={{ flex: 1 }} />
          </View>
        </>
      )}
      {!!problem && <T size={13} tone={color.dangerText}>{t(problem)}</T>}
      {!!done && <T size={13} tone="#30D158">{done}</T>}
    </View>
  );
}

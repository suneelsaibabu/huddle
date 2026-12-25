// My bookings: everything this person booked, soonest first. Each can change seats or food, or be cancelled,
// under its business's own rules. What it costs shows first, and nothing changes until the customer confirms.
import { useState } from 'react';
import { Linking, Pressable, ScrollView, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { app, useApp } from '../appModel.ts';
import { AirlineChat } from '../core/airline.ts';
import {
  cancelTerms, changeExtra, dollars, isProposal, isUpcoming, layoutOf, moneyLine, priceOf, titleOf, toggleSeat, type InboxEntry, type Line, type MyBooking,
} from '../core/bookings.ts';
import { timeLabel } from '../core/catalog.ts';
import { localeOf, t } from '../core/language.ts';
import { Picture } from '../ui/Picture.tsx';
import { Icon } from '../ui/icons.tsx';
import { Button, PlainButton, RoundButton, T, Title, styles } from '../ui/kit.tsx';
import { color } from '../ui/theme.ts';
import { ExtrasPicker, ProposalCard, RulesBox, say } from './BookingParts.tsx';
import { SeatPicker, SeatPreview } from './SeatPicker.tsx';
import { chatAt } from './Business.tsx';

const dayLabel = (at: number) => new Date(at).toLocaleDateString(localeOf(app.language), { weekday: 'short', month: 'short', day: 'numeric' });
export const whenOf = (booking: MyBooking) => `${dayLabel(booking.startsAt)}, ${timeLabel(booking.startsAt)}`;
const kindIcons = { flight: 'ticket', movie: 'film', table: 'food', room: 'store' } as const;

export function MyBookings() {
  useApp();
  const insets = useSafeAreaInsets();
  const [showsInbox, setShowsInbox] = useState(false);
  const open = app.bookingCode ? app.bookings.find(app.bookingCode) : undefined;
  return (
    <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ padding: 20, paddingTop: insets.top + 8, paddingBottom: insets.bottom + 24, gap: 14 }}>
      <View style={[styles.row, { gap: 12 }]}>
        <RoundButton icon="back" label="Back" onPress={() => app.set(open ? { bookingCode: undefined } : { showsBookings: false })} />
        <View style={{ flex: 1 }}><Title size={22}>{open ? t(open.title, open.titleValues) : t('My bookings')}</Title></View>
      </View>
      {open ? <Detail booking={open} /> : (
        <>
          <View role="tablist" style={[styles.row, { gap: 6 }]}>
            <Tab text={t('Bookings')} isOn={!showsInbox} onPress={() => setShowsInbox(false)} />
            <Tab text={t('What businesses see')} isOn={showsInbox} onPress={() => setShowsInbox(true)} />
          </View>
          {showsInbox ? <SentToBusinesses /> : <List />}
        </>
      )}
    </ScrollView>
  );
}

const Tab = ({ text, isOn, onPress }: { text: string; isOn: boolean; onPress: () => void }) => (
  <Pressable role="tab" aria-selected={isOn} onPress={onPress} style={[styles.chip, { borderColor: isOn ? color.bright : color.fieldLine }]}>
    <T bold size={13} tone={isOn ? color.white : color.muted}>{text}</T>
  </Pressable>
);

function List() {
  const all = app.bookings.all;
  const now = Date.now();
  if (!all.length) return <T tone={color.muted}>{t('Nothing booked yet. Book a flight, a table, a room or movie tickets in a business’s chat or the Together Tab, and it shows here.')}</T>;
  return (
    <>
      {all.map((booking) => <Row key={booking.code} booking={booking} isPast={!isUpcoming(booking, now)} />)}
      <T size={12} tone={color.faint}>{t('Ask Huddle AI too, such as “move me to an aisle seat” or “cancel Friday’s tickets”. It shows the change and any fee, and waits for your tap.')}</T>
    </>
  );
}

/** One booking in the list, with the movie's poster or the business's logo. */
export function Row({ booking, isPast }: { booking: MyBooking; isPast?: boolean }) {
  const isCancelled = booking.status === 'cancelled';
  return (
    <Pressable role="button" onPress={() => app.openBookings(booking.code)} style={({ pressed }) => [styles.box, styles.row, { gap: 12, opacity: pressed ? 0.7 : isPast || isCancelled ? 0.6 : 1 }]}>
      <Picture picture={booking.picture} size={booking.kind === 'movie' ? 40 : 44} tall={booking.kind === 'movie'} label={booking.kind === 'movie' ? t('Poster for {title}', { title: titleOf(booking) }) : t('{business} logo', { business: booking.businessName })} />
      <View style={{ flex: 1, gap: 2 }}>
        <T bold size={15}>{t(booking.title, booking.titleValues)}</T>
        <T size={13} tone={color.muted}>{booking.businessName} · {whenOf(booking)}</T>
        <T size={12} tone={color.soft}>{[booking.seats.length && t('Seats {seats}', { seats: booking.seats.join(', ') }), booking.extras.length && t('{count} extras', { count: booking.extras.reduce((sum, line) => sum + line.count, 0) }), booking.group && t('With {who}', { who: booking.group.payerName })].filter(Boolean).join(' · ')}</T>
      </View>
      <T bold size={12} tone={isCancelled ? color.dangerText : color.soft}>{t(isCancelled ? 'Cancelled' : isPast ? 'Past' : 'Upcoming')}</T>
      <Icon name="next" size={16} color={color.faint} />
    </Pressable>
  );
}

type Editing = 'seats' | 'extras' | undefined;

function Detail({ booking }: { booking: MyBooking }) {
  const [editing, setEditing] = useState<Editing>();
  const [isMapOpen, setMapOpen] = useState(false);
  const [seats, setSeats] = useState(booking.seats);
  const [extras, setExtras] = useState(booking.extras);
  const [proposalID, setProposalID] = useState<string>();
  const [problem, setProblem] = useState<Line>();
  const layout = layoutOf(booking);
  const now = Date.now();
  // Booked on the place's own site: changes and cancels happen there.
  const canAct = !booking.siteLink && isUpcoming(booking, now) && (!booking.group || booking.group.paidByMe) && !booking.history.some((line) => line.text === 'Booked on their site');
  const proposal = proposalID ? app.bookings.proposal(proposalID) : undefined;
  const review = (action: 'cancel' | { seats?: string[]; extras?: typeof extras }) => {
    const made = app.bookings.propose(booking.code, action);
    if (isProposal(made)) { setProposalID(made.id); setProblem(undefined); } else setProblem(made);
  };
  const start = (what: Editing) => { setEditing(what); setMapOpen(what === 'seats'); setSeats(booking.seats); setExtras(booking.extras); setProposalID(undefined); setProblem(undefined); };
  const chat = app.businesses.find((item) => item.info.id === booking.businessID);
  const chatBooking = chat instanceof AirlineChat ? chat.bookings.find((item) => item.code === booking.code) : undefined;
  const cancel = cancelTerms(booking, now);
  return (
    <>
      <View style={[styles.box, { flexDirection: 'row', gap: 12 }]}>
        <Picture picture={booking.picture} size={booking.kind === 'movie' ? 72 : 64} tall={booking.kind === 'movie'} label={booking.kind === 'movie' ? t('Poster for {title}', { title: titleOf(booking) }) : t('{business} logo', { business: booking.businessName })} />
        <View style={{ flex: 1, gap: 3 }}>
          <T bold size={16}>{booking.businessName}</T>
          <T size={14} tone={color.soft}>{whenOf(booking)}</T>
          {!!booking.detail && <T size={13} tone={color.muted}>{t(booking.detail)}</T>}
          <T size={13} tone={color.muted}>{t('Booking {code}', { code: booking.code })}</T>
          {booking.seats.length > 0 && <T size={14}>{t('Seats {seats}', { seats: booking.seats.join(', ') })}</T>}
          <T bold size={14}>{t('Paid {total}', { total: dollars(booking.paidCents) })}</T>
          {booking.status === 'cancelled' && <T bold size={13} tone={color.dangerText}>{t('Cancelled')}</T>}
          {booking.isRequest && <T bold size={13} tone={color.soft}>{t('Waiting for {business} to confirm. Nothing is paid yet.', { business: booking.businessName })}</T>}
          {booking.group && <T size={12} tone={color.muted}>{booking.group.paidByMe ? t('You paid. Your friend sees any change in your chat.') : t('{who} paid, so only {who} can change or cancel these.', { who: booking.group.payerName })}</T>}
        </View>
      </View>

      {booking.history.some((line) => line.text === 'Booked on their site') && (
        <View style={{ gap: 6 }}>
          <T size={13} tone={color.muted}>{t('Booked on {business}’s own site. Change or cancel it there.', { business: booking.businessName })}</T>
          {booking.siteLink && <Button label="Open their site" icon="globe" finish="graphite" onPress={() => void Linking.openURL(booking.siteLink!)} />}
        </View>
      )}
      <ExtrasPicker menu={booking.menu.filter((extra) => booking.extras.some((line) => line.id === extra.id))} lines={booking.extras} title="Food and extras" />

      {canAct && editing === undefined && (
        <View style={{ gap: 8 }}>
          {layout && <Button label="Change seats" icon="ticket" finish="graphite" onPress={() => start('seats')} />}
          {booking.menu.length > 0 && <Button label={booking.kind === 'table' ? 'Change food ordered ahead' : 'Change food and extras'} icon="food" finish="graphite" onPress={() => start('extras')} />}
          {chatBooking && chat instanceof AirlineChat && <Button label="Change flight" icon="ticket" finish="graphite" onPress={() => { chatAt(chat.info.id); chat.offerChange(chatBooking, app.language); }} />}
          {!proposal && <Button label="Cancel booking" icon="close" finish="graphite" onPress={() => review('cancel')} />}
          {!proposal && !cancel.problem && <T size={12} tone={color.muted}>{t('Cancelling now: {money}', { money: say(moneyLine(cancel, booking.businessName)) })}</T>}
        </View>
      )}

      {editing === 'seats' && layout && (
        <View style={[styles.box, { gap: 10 }]}>
          <T size={13} tone={color.muted}>{booking.people === 1 ? t('Tap a free seat.') : t('Tap {count} free seats.', { count: booking.people })}</T>
          <SeatPreview layout={layout} seatKey={booking.seatKey ?? ''} current={booking.seats} picked={seats} onOpen={() => setMapOpen(true)}
            label={t('Seats {seats}', { seats: [...seats].sort().join(', ') || '—' })} />
          {isMapOpen && (
            <SeatPicker layout={layout} seatKey={booking.seatKey ?? ''} current={booking.seats} picked={seats} count={booking.people} picture={booking.picture}
              title={t(booking.title, booking.titleValues)} subtitle={`${booking.businessName} · ${whenOf(booking)}`} close={() => setMapOpen(false)}
              onTap={(seat) => { setSeats(toggleSeat(layout, booking.seatKey ?? '', seats, seat, booking.people, booking.seats)); setProposalID(undefined); }}
              footer={<T size={12} tone={color.muted}>{t('New price: {total}', { total: dollars(priceOf({ ...booking, seats })) })}</T>} />
          )}
          <T size={13} tone={color.soft}>{t('New price: {total}', { total: dollars(priceOf({ ...booking, seats })) })}</T>
          <View style={styles.row}>
            <Button small label="Review change" disabled={seats.length !== booking.people} onPress={() => review({ seats })} style={{ flex: 1 }} />
            <Button small label="Back" finish="graphite" onPress={() => start(undefined)} />
          </View>
        </View>
      )}

      {editing === 'extras' && (
        <View style={[styles.box, { gap: 10 }]}>
          <ExtrasPicker menu={booking.menu} lines={extras} change={(id, by) => { setExtras(changeExtra(booking.menu, extras, id, by)); setProposalID(undefined); }} />
          <View style={styles.row}>
            <Button small label="Review change" onPress={() => review({ extras })} style={{ flex: 1 }} />
            <Button small label="Back" finish="graphite" onPress={() => start(undefined)} />
          </View>
        </View>
      )}

      {problem && <T aria-live="polite" size={13} tone={color.dangerText}>{say(problem)}</T>}
      {proposal && <ProposalCard id={proposal.id} />}
      {proposal?.result && <PlainButton label="Done" text="Done" tone={color.soft} onPress={() => start(undefined)} />}

      <RulesBox rules={booking.rules} business={booking.businessName} />

      <View style={{ gap: 4 }}>
        <T bold size={13} tone={color.muted}>{t('History')}</T>
        {booking.history.map((line, i) => (
          <T key={i} size={13} tone={color.soft}>
            {dayLabel(line.at)} · {say(line)}{line.chargeCents ? ` · ${t('paid {amount}', { amount: dollars(line.chargeCents) })}` : ''}{line.refundCents ? ` · ${t('{amount} back', { amount: dollars(line.refundCents) })}` : ''}
          </T>
        ))}
      </View>
      <T size={12} tone={color.faint}>{t('Test version: no money moves, and the businesses are made up, so no real system is told.')}</T>
    </>
  );
}

/** Every booking, change and cancel this phone sent, as each business sees it in its Huddle for Business inbox. */
function SentToBusinesses() {
  const entries = [...app.bookings.inbox].reverse();
  return (
    <>
      <T size={13} tone={color.muted}>{t('Each business sees your bookings, changes and cancels in its inbox, with any fee or refund.')}</T>
      {!entries.length && <T tone={color.muted}>{t('Nothing sent yet.')}</T>}
      {entries.map((entry) => <InboxRow key={entry.id} entry={entry} business={entry.businessName} />)}
    </>
  );
}

/** One line of a business's inbox. */
export function InboxRow({ entry, business }: { entry: InboxEntry; business?: string }) {
  const what = { booked: 'New booking', changed: 'Changed', cancelled: 'Cancelled' }[entry.kind];
  return (
    <View style={[styles.box, { gap: 3 }]}>
      <View style={styles.row}>
        <T bold size={14} tone={entry.kind === 'cancelled' ? color.dangerText : color.white} style={{ flex: 1 }}>{t(what)} · {entry.customer}</T>
        <T size={12} tone={color.muted}>{dayLabel(entry.at)}, {timeLabel(entry.at)}</T>
      </View>
      <T size={13} tone={color.soft}>{[business, t(entry.title, entry.titleValues), entry.code, `${t('for')} ${dayLabel(entry.startsAt)}`].filter(Boolean).join(' · ')}</T>
      {entry.lines.map((line, i) => <T key={i} size={13}>{say(line)}</T>)}
      <T size={12} tone={color.muted}>{[entry.chargeCents && t('Paid {amount}', { amount: dollars(entry.chargeCents) }), entry.feeCents && t('Fee kept {amount}', { amount: dollars(entry.feeCents) }), entry.refundCents && t('Refunded {amount}', { amount: dollars(entry.refundCents) })].filter(Boolean).join(' · ') || t('No money changed hands')}</T>
      {entry.isSample && <T size={11} tone={color.faint}>{t('Sample')}</T>}
    </View>
  );
}

// What every booking screen shares: the seat map, food and extras, the business's rules, and a change waiting for the customer's tap.
import { Fragment } from 'react';
import { Pressable, View } from 'react-native';
import { app } from '../appModel.ts';
import {
  dollars, extrasCents, isAisle, isWindow, moneyLine, rulesText, seatID, seatState, stillHolds, type BookingRules, type Extra, type ExtraLine, type Line, type SeatLayout,
} from '../core/bookings.ts';
import { t } from '../core/language.ts';
import { Icon } from '../ui/icons.tsx';
import { Button, RoundButton, T, styles } from '../ui/kit.tsx';
import { color } from '../ui/theme.ts';

export const say = (line: Line) => t(line.text, line.values);

const seatLook = {
  free: { background: color.surface, border: color.fieldLine, ink: color.soft },
  taken: { background: color.line, border: color.line, ink: color.faint },
  yours: { background: '#3A3D44', border: color.soft, ink: color.white },
  picked: { background: color.white, border: color.white, ink: color.ink },
};

/**
 * Seats from the business's own seat map. Taken seats can't be tapped. `current` are the customer's seats now, when changing them.
 * The front is at the top: the screen at a cinema, the nose of a plane.
 */
export function SeatMap({ layout, seatKey, picked, current = [], onTap }: { layout: SeatLayout; seatKey: string; picked: string[]; current?: string[]; onTap: (seat: string) => void }) {
  const small = layout.columns.length > 6 ? 30 : 34;
  return (
    <View style={{ gap: 5 }}>
      <T size={11} tone={color.faint} style={{ textAlign: 'center' }}>{t(layout.id === 'cinema' ? 'Screen' : 'Front of the plane')}</T>
      {layout.rows.map((row) => (
        <View key={row} style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
          <T size={11} tone={color.faint} style={{ width: 18 }}>{row}</T>
          {layout.columns.map((column, i) => {
            const seat = seatID(row, column);
            const state = seatState(layout, seatKey, seat, current, picked);
            const look = seatLook[state];
            const isExtra = layout.extra?.rows.includes(row);
            const what = [state === 'taken' ? t('taken') : state === 'picked' ? t('picked') : state === 'yours' ? t('your seat now') : t('free'),
              isAisle(layout, seat) && t('aisle'), isWindow(layout, seat) && t('window'), isExtra && layout.extra && `${t(layout.extra.name)} +${dollars(layout.extra.cents)}`].filter(Boolean).join(', ');
            return (
              <Fragment key={seat}>
                <Pressable role="button" disabled={state === 'taken'} aria-disabled={state === 'taken'} aria-selected={state === 'picked'} accessibilityLabel={`${t('Seat {seat}', { seat })}, ${what}`}
                  onPress={() => onTap(seat)}
                  style={[styles.center, { flex: 1, height: small, borderRadius: 7, borderWidth: isExtra && state === 'free' ? 1.5 : 1, borderColor: isExtra && state === 'free' ? color.dashed : look.border, backgroundColor: look.background }]}>
                  <T bold size={10} tone={look.ink}>{state === 'taken' ? '×' : column}</T>
                </Pressable>
                {layout.aisleAfter.includes(i) && <View style={{ width: 10 }} />}
              </Fragment>
            );
          })}
        </View>
      ))}
      <View style={[styles.row, { flexWrap: 'wrap', gap: 10, marginTop: 4 }]}>
        <Key look={seatLook.picked} text={t('Picked')} />
        {!!current.length && <Key look={seatLook.yours} text={t('Your seat now')} />}
        <Key look={seatLook.taken} text={t('Taken')} />
        {layout.extra && <T size={11} tone={color.muted}>{t('Dashed: {name}, {price} more a seat', { name: t(layout.extra.name), price: dollars(layout.extra.cents) })}</T>}
      </View>
    </View>
  );
}

const Key = ({ look, text }: { look: (typeof seatLook)[keyof typeof seatLook]; text: string }) => (
  <View style={[styles.row, { gap: 4 }]}>
    <View style={{ width: 12, height: 12, borderRadius: 3, borderWidth: 1, borderColor: look.border, backgroundColor: look.background }} />
    <T size={11} tone={color.muted}>{text}</T>
  </View>
);

/** Food, drinks and add-ons from the business's menu. `change` adds or takes away one. */
export function ExtrasPicker({ menu, lines, change, title = 'Add food and extras' }: { menu: Extra[]; lines: ExtraLine[]; change?: (id: string, by: number) => void; title?: string }) {
  if (!menu.length) return null;
  const total = extrasCents(menu, lines);
  return (
    <View style={{ gap: 6 }}>
      <T bold size={13} tone={color.muted}>{t(title)}</T>
      {menu.map((extra) => {
        const count = lines.find((line) => line.id === extra.id)?.count ?? 0;
        return (
          <View key={extra.id} style={[styles.row, { minHeight: 44 }]}>
            <View style={{ flex: 1 }}>
              <T size={14}>{t(extra.name)}</T>
              <T size={12} tone={color.muted}>{[extra.detail && t(extra.detail), dollars(extra.cents)].filter(Boolean).join(' · ')}</T>
            </View>
            {change ? (
              <>
                <RoundButton icon="minus" size={36} label={t('One fewer {name}', { name: t(extra.name) })} disabled={!count} onPress={() => change(extra.id, -1)} />
                <T bold size={15} aria-live="polite" style={{ minWidth: 20, textAlign: 'center' }}>{count}</T>
                <RoundButton icon="plus" size={36} label={t('One more {name}', { name: t(extra.name) })} onPress={() => change(extra.id, 1)} />
              </>
            ) : <T size={14} tone={color.soft}>{count ? `${count} ×` : ''}</T>}
          </View>
        );
      })}
      {total > 0 && <T size={12} tone={color.soft}>{t('Food and extras: {total}', { total: dollars(total) })}</T>}
    </View>
  );
}

/** The business's own rules, shown before every yes. */
export function RulesBox({ rules, business }: { rules: BookingRules; business: string }) {
  return (
    <View style={{ gap: 3, padding: 10, borderRadius: 12, borderWidth: 1, borderColor: color.line }}>
      <T bold size={12} tone={color.muted}>{t('{business}’s rules for changes and cancelling', { business })}</T>
      {rulesText(rules).map((line) => <T key={line.text} size={12} tone={color.soft}>{say(line)}</T>)}
    </View>
  );
}

/** A change or cancel shown with exactly what changes and what it costs. Nothing happens until Confirm. */
export function ProposalCard({ id }: { id: string }) {
  const { bookings } = app;
  const proposal = bookings.proposal(id);
  if (!proposal) return null;
  const booking = bookings.find(proposal.code);
  const business = booking?.businessName ?? '';
  const isCancel = proposal.action === 'cancel';
  const holds = !!booking && stillHolds(proposal, booking, Date.now());
  return (
    <View style={[styles.box, { gap: 8, borderWidth: 1, borderColor: color.dashed }]}>
      <View style={styles.row}>
        <Icon name={isCancel ? 'close' : 'ticket'} size={16} color={color.soft} />
        <T bold size={14} style={{ flex: 1 }}>{booking ? `${t(booking.title, booking.titleValues)} · ${business}` : t('Booking')}</T>
      </View>
      {proposal.lines.map((line) => <T key={line.text + JSON.stringify(line.values)} size={14}>{say(line)}</T>)}
      <T bold size={14}>{say(moneyLine(proposal.terms, business))}</T>
      {booking && <RulesBox rules={booking.rules} business={business} />}
      {booking?.group && !booking.group.paidByMe && <T size={12} tone={color.dangerText}>{t('{who} paid for these tickets, so only {who} can change or cancel them.', { who: booking.group.payerName })}</T>}
      {proposal.result ? (
        <T size={13} tone={color.soft}>{t(proposal.result === 'confirmed' ? (isCancel ? 'Cancelled. {business} was told.' : 'Changed. {business} was told.') : proposal.result === 'declined' ? 'Okay, nothing was changed.' : 'This changed since it was shown, so nothing was changed. Ask again for the latest.', { business })}</T>
      ) : holds ? (
        <>
          <T size={12} tone={color.muted}>{t('Test only: no money moves, and the business’s system isn’t really told.')}</T>
          <View style={styles.row}>
            <Button small label={isCancel ? 'Confirm cancel' : 'Confirm change'} onPress={() => app.bookings.confirm(id)} style={{ flex: 1 }} />
            <Button small label="Not now" finish="graphite" onPress={() => app.bookings.decline(id)} />
          </View>
        </>
      ) : <T size={13} tone={color.soft}>{t('This changed since it was shown, so nothing was changed. Ask again for the latest.')}</T>}
    </View>
  );
}

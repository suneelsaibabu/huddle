// A business's own seat map, as customers book it: the screen, driver or stage at the top, each deck on its own tab,
// seats others have taken or are holding grayed out live. Picked seats are held for 8 minutes while the customer books.
import { useEffect, useRef, useState } from 'react';
import { Pressable, ScrollView, View } from 'react-native';
import { Modal } from '../ui/Modal.tsx';
import { SafeAreaProvider, useSafeAreaInsets } from 'react-native-safe-area-context';
import { dollars } from '../core/bookings.ts';
import { t } from '../core/language.ts';
import { seatSource, type SeatAnswer } from '../core/seatClient.ts';
import { maxSeatsAtOnce, type SeatView } from '../core/seatHolds.ts';
import { cellOf, frontOf, seatKindNames, seatsOf, totalOf, width, type SeatKind, type SeatPlan } from '../core/seatPlans.ts';
import { Icon } from '../ui/icons.tsx';
import { Button, RoundButton, T, styles } from '../ui/kit.tsx';
import { color } from '../ui/theme.ts';
import { Key, ScreenArc, seatLook } from './BookingParts.tsx';

type Look = (typeof seatLook)[keyof typeof seatLook];
const sizes = [22, 28, 34, 42];

/** How a seat of each kind is marked on the map, apart from being free or taken. */
const markOf: Record<SeatKind, string> = { regular: '', premium: '★', wheelchair: '♿', couple: '♥', sleeper: '' };

/** One deck of a map. `lookOf` colors each seat; `onTap` gets the row, column and seat, if it is one. */
/** A small ✕ that removes a whole row or column of the map. */
function Remove({ size, label, onPress }: { size: number; label: string; onPress: () => void }) {
  return (
    <Pressable role="button" accessibilityLabel={label} hitSlop={4} onPress={onPress}
      style={[styles.center, { width: size, height: Math.round(size * 0.8), borderRadius: 6, borderWidth: 1, borderColor: '#4A2A2C', backgroundColor: '#1A1112' }]}>
      <Icon name="close" size={Math.round(size * 0.45)} color={color.dangerText} />
    </Pressable>
  );
}

export function PlanGrid({ plan, deck, size, lookOf, onTap, labelOf, edit }: {
  plan: SeatPlan; deck: number; size: number; lookOf: (seat: string, kind: SeatKind) => Look;
  onTap?: (row: number, column: number, seat?: string) => void; labelOf?: (seat: string, kind: SeatKind) => string;
  /** While a business edits its map: a ✕ on each row and column removes it. */
  edit?: { removeRow: (row: number) => void; removeColumn: (column: number) => void };
}) {
  const shown = plan.decks[deck];
  const seats = seatsOf(plan).filter((seat) => seat.deck === deck);
  const at = new Map(seats.map((seat) => [`${seat.row}/${seat.column}`, seat]));
  const gap = Math.max(3, Math.round(size / 8));
  const columns = width(shown);
  const rowWidth = columns * (size + gap);
  return (
    <View style={{ gap, alignSelf: 'center' }}>
      {plan.kind === 'cinema' ? <ScreenArc width={rowWidth + 40} /> : (
        <View style={{ alignItems: plan.kind === 'bus' ? 'flex-start' : 'center', marginBottom: 6, marginLeft: plan.kind === 'bus' ? 22 : 0, width: plan.kind === 'bus' ? undefined : rowWidth + 40 }}>
          <View style={{ paddingHorizontal: 10, paddingVertical: 4, borderRadius: 8, borderWidth: 1, borderColor: color.fieldLine }}>
            <T size={10} bold tone={color.muted} style={{ letterSpacing: 2 }}>{t(frontOf[plan.kind])}</T>
          </View>
        </View>
      )}
      {edit && columns > 1 && (
        <View style={{ flexDirection: 'row', alignItems: 'center', gap }}>
          <View style={{ width: 18 }} />
          {Array.from({ length: columns }, (_, c) => <Remove key={c} size={size} label={t('Remove column {count}', { count: c + 1 })} onPress={() => edit.removeColumn(c)} />)}
        </View>
      )}
      {shown.rows.map((row, r) => (
        <View key={r} style={{ flexDirection: 'row', alignItems: 'center', gap }}>
          <T size={11} tone={color.faint} style={{ width: 18, textAlign: 'center' }}>{row.label}</T>
          {Array.from({ length: columns }, (_, c) => {
            const seat = at.get(`${r}/${c}`);
            const kind = cellOf(row.cells[c] ?? '.');
            const tall = kind === 'sleeper';
            const box = { width: size, height: tall ? size * 1.7 : Math.round(size * 0.92), borderRadius: tall ? 6 : 3, borderTopLeftRadius: tall ? 6 : Math.max(5, size / 4), borderTopRightRadius: tall ? 6 : Math.max(5, size / 4) };
            if (!seat) {
              return onTap
                ? <Pressable key={c} role="button" accessibilityLabel={t('Empty space, row {row}', { row: row.label })} onPress={() => onTap(r, c)} style={[box, { borderWidth: 1, borderStyle: 'dashed', borderColor: '#2A2C31' }]} />
                : <View key={c} style={box} />;
            }
            const look = lookOf(seat.id, seat.kind);
            const isPremium = seat.kind === 'premium' || seat.kind === 'couple';
            return (
              <Pressable key={c} role="button" accessibilityLabel={labelOf ? labelOf(seat.id, seat.kind) : seat.id} disabled={!onTap || look === seatLook.taken && !labelOf}
                onPress={() => onTap?.(r, c, seat.id)} hitSlop={size < 28 ? 3 : 0}
                style={[styles.center, box, { borderWidth: isPremium && look === seatLook.free ? 1.5 : 1, borderStyle: look === seatLook.taken ? 'dashed' : 'solid', borderColor: isPremium && look === seatLook.free ? color.soft : look.border, backgroundColor: look.background }]}>
                <T bold size={Math.min(11, Math.round(size / 3))} tone={look.ink}>{look === seatLook.taken ? '' : markOf[seat.kind] || seat.id.replace(`${shown.prefix}${row.label}`, '')}</T>
              </Pressable>
            );
          })}
          <T size={11} tone={color.faint} style={{ width: 18, textAlign: 'center' }}>{row.label}</T>
          {edit && shown.rows.length > 1 && <Remove size={size} label={t('Remove row {row}', { row: row.label })} onPress={() => edit.removeRow(r)} />}
        </View>
      ))}
    </View>
  );
}

export const DeckTabs = ({ plan, deck, setDeck }: { plan: SeatPlan; deck: number; setDeck: (deck: number) => void }) => (plan.decks.length < 2 ? null : (
  <View style={[styles.row, { justifyContent: 'center', gap: 8 }]}>
    {plan.decks.map((item, i) => (
      <Pressable key={i} role="tab" aria-selected={deck === i} onPress={() => setDeck(i)} style={[styles.chip, deck === i && { backgroundColor: color.white, borderColor: color.white }]}>
        <T bold size={13} tone={deck === i ? color.ink : color.soft}>{t(item.name)}</T>
      </Pressable>
    ))}
  </View>
));

export type PlanPickerProps = {
  plan: SeatPlan; seatKey: string; title: string; subtitle?: string; count?: number;
  close: () => void; booked?: (seats: string[], cents: number) => void;
};

export function PlanPicker(props: PlanPickerProps) {
  return (
    <Modal visible animationType="slide" presentationStyle="fullScreen" onRequestClose={props.close} statusBarTranslucent>
      <SafeAreaProvider><Picker {...props} /></SafeAreaProvider>
    </Modal>
  );
}

const clock = (ms: number) => { const s = Math.max(0, Math.ceil(ms / 1000)); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; };

function Picker({ plan, seatKey, title, subtitle, count = maxSeatsAtOnce, close, booked }: PlanPickerProps) {
  const insets = useSafeAreaInsets();
  const [deck, setDeck] = useState(0);
  const [size, setSize] = useState(1);
  const [picked, setPicked] = useState<string[]>([]);
  const [view, setView] = useState<SeatView>({ taken: [], mine: [], booked: [] });
  const [problem, setProblem] = useState<string>();
  const [now, setNow] = useState(Date.now());
  const [isBusy, setBusy] = useState(false);
  const [done, setDone] = useState<string[]>();
  const holding = useRef(false);

  const take = (answer: SeatAnswer) => {
    setView(answer.view);
    holding.current = answer.view.mine.length > 0;
    if (answer.problem) setProblem(answer.problem);
    return answer;
  };
  // Other people's picks show within seconds, and a seat someone else just took is let go of here.
  useEffect(() => {
    let isOpen = true;
    const look = () => seatSource.look(seatKey).then((answer) => {
      if (!isOpen) return;
      take(answer);
      setPicked((mine) => mine.filter((seat) => !answer.view.taken.includes(seat)));
    });
    void look();
    const timer = setInterval(look, 4000);
    const tick = setInterval(() => setNow(Date.now()), 1000);
    return () => { isOpen = false; clearInterval(timer); clearInterval(tick); if (holding.current) void seatSource.release(seatKey); };
  }, [seatKey]);

  const isHeld = view.mine.length > 0 && !!view.until && view.until > now;
  useEffect(() => {
    if (view.mine.length && view.until && view.until <= now) { setView({ ...view, mine: [], until: undefined }); setProblem('Your hold ran out, so the seats were let go. Pick them again.'); }
  }, [now, view]);

  const all = seatsOf(plan);
  const kinds = [...new Set(all.map((seat) => seat.kind))];
  const lookOf = (seat: string): Look => (done?.includes(seat) || view.booked.includes(seat) ? seatLook.yours
    : picked.includes(seat) || view.mine.includes(seat) ? seatLook.picked : view.taken.includes(seat) ? seatLook.taken : seatLook.free);
  const shownSeats = isHeld ? view.mine : picked;
  const cents = totalOf(plan, shownSeats);

  const tap = (_row: number, _column: number, seat?: string) => {
    if (!seat || isHeld || done || view.taken.includes(seat)) return;
    setProblem(undefined);
    setPicked((mine) => (mine.includes(seat) ? mine.filter((item) => item !== seat) : [...mine, seat].slice(-count)));
  };
  const holdSeats = async () => {
    setBusy(true);
    const answer = take(await seatSource.hold(seatKey, picked));
    setBusy(false);
    if (answer.gone?.length) {
      setPicked((mine) => mine.filter((seat) => !answer.gone!.includes(seat)));
      setProblem(t('This seat was just taken: {seats}. Pick another seat.', { seats: answer.gone.join(', ') }));
    }
  };
  const book = async () => {
    setBusy(true);
    const seats = view.mine;
    const answer = take(await seatSource.book(seatKey));
    setBusy(false);
    if (answer.expired) return setProblem('Your hold ran out, so the seats were let go. Pick them again.');
    if (answer.problem) return;
    setPicked([]);
    setDone(seats);
    booked?.(seats, totalOf(plan, seats));
  };
  const letGo = async () => { take(await seatSource.release(seatKey)); };

  return (
    <View style={{ flex: 1, backgroundColor: color.black, paddingTop: insets.top + 6, paddingBottom: insets.bottom + 12 }}>
      <View style={[styles.row, { gap: 10, paddingHorizontal: 12, paddingBottom: 10, borderBottomWidth: 1, borderColor: '#1F2024' }]}>
        <RoundButton icon="close" label="Close seat map" onPress={close} />
        <View style={{ flex: 1, minWidth: 0 }}>
          <T bold size={16} numberOfLines={1}>{title}</T>
          {!!subtitle && <T size={12} tone={color.muted} numberOfLines={1}>{subtitle}</T>}
        </View>
      </View>

      <View style={{ paddingTop: 12 }}><DeckTabs plan={plan} deck={deck} setDeck={setDeck} /></View>
      <ScrollView style={{ flex: 1 }} contentContainerStyle={{ flexGrow: 1, justifyContent: 'center', paddingVertical: 16 }} maximumZoomScale={3} minimumZoomScale={1} pinchGestureEnabled showsVerticalScrollIndicator={false}>
        <ScrollView horizontal contentContainerStyle={{ flexGrow: 1, justifyContent: 'center', paddingHorizontal: 16 }} showsHorizontalScrollIndicator={false}>
          <PlanGrid plan={plan} deck={deck} size={sizes[size]} lookOf={lookOf} onTap={tap}
            labelOf={(seat, kind) => `${t('Seat {seat}', { seat })}, ${t(seatKindNames[kind])}, ${plan.prices[kind] !== undefined ? dollars(plan.prices[kind]!) : ''}, ${lookOf(seat) === seatLook.taken ? t('taken') : lookOf(seat) === seatLook.picked ? t('picked') : t('free')}`} />
        </ScrollView>
      </ScrollView>

      <View style={{ paddingHorizontal: 14, gap: 10 }}>
        <View style={[styles.row, { flexWrap: 'wrap', justifyContent: 'center', gap: 10 }]}>
          <RoundButton icon="minus" label="Zoom out" size={36} disabled={size === 0} onPress={() => setSize(size - 1)} />
          <Key look={seatLook.free} text={t('Free')} />
          <Key look={seatLook.picked} text={t('Picked')} />
          <Key look={seatLook.taken} text={t('Taken')} />
          <RoundButton icon="plus" label="Zoom in" size={36} disabled={size === sizes.length - 1} onPress={() => setSize(size + 1)} />
        </View>
        <T size={11} bold tone={color.faint} style={{ textAlign: 'center', letterSpacing: 0.6 }}>
          {kinds.map((kind) => `${markOf[kind] ? `${markOf[kind]} ` : ''}${t(seatKindNames[kind])} ${plan.prices[kind] !== undefined ? dollars(plan.prices[kind]!) : ''}`).join('   ·   ')}
        </T>
        <View style={{ gap: 8, padding: 12, borderRadius: 14, borderWidth: 1, borderColor: color.dashed, backgroundColor: color.surface }}>
          {done ? (
            <>
              <T bold size={15} aria-live="polite">{t('Booked: seats {seats}', { seats: done.join(', ') })}</T>
              <T size={13} tone={color.muted}>{t('Total {price}', { price: dollars(totalOf(plan, done)) })}</T>
              <Button label="Done" onPress={close} />
            </>
          ) : (
            <>
              <View style={styles.row}>
                <T bold size={15} style={{ flex: 1 }} aria-live="polite">{shownSeats.length ? t('Seats {seats}', { seats: [...shownSeats].sort().join(', ') }) : t('Tap the seats you want')}</T>
                {!!shownSeats.length && <T bold size={15}>{dollars(cents)}</T>}
              </View>
              {isHeld && <T size={13} tone={color.soft} aria-live="polite">{t('Held for you for {time}. Book before it runs out.', { time: clock(view.until! - now) })}</T>}
              {!!problem && <T size={13} tone={color.dangerText} aria-live="polite">{t(problem)}</T>}
              {isHeld ? (
                <View style={styles.row}>
                  <Button label={t('Book for {price}', { price: dollars(cents) })} disabled={isBusy} onPress={() => void book()} style={{ flex: 1 }} />
                  <Button label="Change" finish="graphite" disabled={isBusy} onPress={() => void letGo()} />
                </View>
              ) : <Button label="Hold these seats" disabled={!picked.length || isBusy} onPress={() => void holdSeats()} />}
              <T size={11} tone={color.faint}>{t('Test version: no money moves. Seats are held for 8 minutes so no one else can take them.')}</T>
            </>
          )}
        </View>
      </View>
    </View>
  );
}

// Where a business draws a seat map once for each screen, bus or hall: start from a shape close to theirs, pick a tool, and tap
// the grid. Customers then book from this exact map, and Preview opens it the way they'll see it.
import { useState } from 'react';
import { Pressable, ScrollView, View } from 'react-native';
import { Modal } from '../ui/Modal.tsx';
import { SafeAreaProvider, useSafeAreaInsets } from 'react-native-safe-area-context';
import { dollars } from '../core/bookings.ts';
import { t } from '../core/language.ts';
import {
  addColumn, addRow, cellOf, planFrom, planKindNames, planProblem, removeRowAt, removeColumnAt, seatKindNames, seatsOf, setCell, templates, toggleUpperDeck,
  type Cell, type SeatKind, type SeatPlan,
} from '../core/seatPlans.ts';
import { Button, Field, RoundButton, T, Title, KeyboardScreen, styles, dismissMode } from '../ui/kit.tsx';
import { color } from '../ui/theme.ts';
import { seatLook } from './BookingParts.tsx';
import { DeckTabs, PlanGrid, PlanPicker } from './PlanPicker.tsx';

const tools: { cell: Cell; name: string }[] = [
  { cell: 'regular', name: 'Seat' }, { cell: 'premium', name: 'Premium' }, { cell: 'wheelchair', name: 'Wheelchair' },
  { cell: 'couple', name: 'Couple' }, { cell: 'sleeper', name: 'Sleeper' }, { cell: 'gap', name: 'Gap or aisle' },
];
const toolLook: Record<SeatKind, (typeof seatLook)[keyof typeof seatLook]> = {
  regular: seatLook.free, premium: seatLook.yours, wheelchair: { background: '#24303A', border: '#8FA3B5', ink: color.white }, couple: { background: '#3A2A33', border: '#B58FA3', ink: color.white }, sleeper: seatLook.free,
};

/** `notes`: what AI said about a map it read from a floor plan, shown until the business saves. */
export function SeatPlanEditor(props: { plan?: SeatPlan; save: (plan: SeatPlan) => void; close: () => void; notes?: string[] }) {
  return (
    <Modal visible animationType="slide" presentationStyle="fullScreen" onRequestClose={props.close} statusBarTranslucent>
      <SafeAreaProvider><Editor {...props} /></SafeAreaProvider>
    </Modal>
  );
}

function Editor({ plan: start, save, close, notes }: { plan?: SeatPlan; save: (plan: SeatPlan) => void; close: () => void; notes?: string[] }) {
  const insets = useSafeAreaInsets();
  const [plan, setPlan] = useState<SeatPlan | undefined>(start);
  const [tool, setTool] = useState<Cell>('regular');
  const [deck, setDeck] = useState(0);
  const [previews, setPreviews] = useState(false);

  if (!plan) {
    return (
      <View style={{ flex: 1, backgroundColor: color.black, paddingTop: insets.top + 6 }}>
        <Header title="New seat map" close={close} />
        <ScrollView contentContainerStyle={{ padding: 16, gap: 10, paddingBottom: insets.bottom + 24 }}>
          <T size={14} tone={color.muted}>{t('Start from the shape closest to yours. You can change every seat next.')}</T>
          {templates.map((template) => (
            <Pressable key={template.id} role="button" onPress={() => setPlan(planFrom(template, `plan-${Date.now()}`))} style={({ pressed }) => [styles.box, { gap: 4, opacity: pressed ? 0.75 : 1 }]}>
              <T bold size={15}>{t(template.name)}</T>
              <T size={13} tone={color.muted}>{t(template.detail)}</T>
            </Pressable>
          ))}
        </ScrollView>
      </View>
    );
  }

  const problem = planProblem(plan);
  const count = seatsOf(plan).length;
  const used = [...new Set(seatsOf(plan).map((seat) => seat.kind))];
  const tap = (row: number, column: number) => {
    const now = cellOf(plan.decks[deck].rows[row]?.cells[column] ?? '.');
    setPlan(setCell(plan, deck, row, column, now === tool ? 'gap' : tool));
  };
  const setPrice = (kind: SeatKind, text: string) => {
    const amount = Number(text.replace(/[^0-9.]/g, ''));
    setPlan({ ...plan, prices: { ...plan.prices, [kind]: text.trim() && Number.isFinite(amount) ? Math.round(amount * 100) : undefined } });
  };

  return (
    <KeyboardScreen style={{ backgroundColor: color.black, paddingTop: insets.top + 6 }}>
      <Header title={start ? 'Edit seat map' : 'New seat map'} close={close} save={() => { save(plan); close(); }} canSave={!problem} />
      <ScrollView keyboardDismissMode={dismissMode} contentContainerStyle={{ padding: 16, gap: 14, paddingBottom: insets.bottom + 24 }}>
        {!!notes?.length && (
          <View role="alert" style={[styles.box, { padding: 14, gap: 6, borderWidth: 1, borderColor: '#FF9F0A' }]}>
            <T bold size={14}>{t('Built by Huddle AI from your plan: check it before saving')}</T>
            {notes.map((note) => <T key={note} size={13} tone={color.soft}>• {note}</T>)}
          </View>
        )}
        <Field label="Name, such as Screen 1 or Bus 12" value={plan.name} onChangeText={(name) => setPlan({ ...plan, name: name.slice(0, 40) })} maxLength={40} />
        <T size={13} tone={color.muted}>{t('{kind} · {count} seats', { kind: t(planKindNames[plan.kind]), count })}</T>

        <View style={{ gap: 8 }}>
          <T bold size={13} tone={color.muted}>{t('Tap a tool, then tap the grid. Tap again to clear. Tap ✕ to remove a whole row or column.')}</T>
          <ScrollView horizontal style={{ flexGrow: 0 }} showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
            {tools.map((item) => (
              <Pressable key={item.cell} role="button" aria-selected={tool === item.cell} onPress={() => setTool(item.cell)}
                style={[styles.chip, tool === item.cell && { backgroundColor: color.white, borderColor: color.white }]}>
                <T bold size={13} tone={tool === item.cell ? color.ink : color.soft}>{t(item.name)}</T>
              </Pressable>
            ))}
          </ScrollView>
        </View>

        <DeckTabs plan={plan} deck={deck} setDeck={setDeck} />
        <View style={[styles.box, { paddingVertical: 16 }]}>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ flexGrow: 1, justifyContent: 'center' }}>
            <PlanGrid plan={plan} deck={deck} size={28} lookOf={(_seat, kind) => toolLook[kind]} onTap={(row, column) => tap(row, column)}
              labelOf={(seat, kind) => `${seat}, ${t(seatKindNames[kind])}`}
              edit={{ removeRow: (row) => setPlan(removeRowAt(plan, deck, row)), removeColumn: (column) => setPlan(removeColumnAt(plan, deck, column)) }} />
          </ScrollView>
        </View>

        <View style={[styles.row, { flexWrap: 'wrap', gap: 8 }]}>
          <Button small label="Add a row" icon="plus" finish="graphite" onPress={() => setPlan(addRow(plan, deck))} />
          <Button small label="Add a column" icon="plus" finish="graphite" onPress={() => setPlan(addColumn(plan, deck))} />
          {plan.kind === 'bus' && <Button small label={plan.decks.length > 1 ? 'Remove upper deck' : 'Add an upper deck'} finish="graphite" onPress={() => { setDeck(0); setPlan(toggleUpperDeck(plan)); }} />}
        </View>

        <View style={[styles.box, { gap: 10 }]}>
          <T bold size={15}>{t('Prices')}</T>
          {used.map((kind) => (
            <View key={kind} style={[styles.row, { gap: 10 }]}>
              <T size={14} tone={color.soft} style={{ flex: 1 }}>{t(seatKindNames[kind])}</T>
              <View style={{ width: 120 }}>
                <Field label="Price" value={plan.prices[kind] !== undefined ? String(plan.prices[kind]! / 100) : ''} onChangeText={(text) => setPrice(kind, text)} keyboardType="decimal-pad" maxLength={9} />
              </View>
            </View>
          ))}
          {!!used.length && <T size={12} tone={color.muted}>{used.map((kind) => (plan.prices[kind] !== undefined ? `${t(seatKindNames[kind])} ${dollars(plan.prices[kind]!)}` : '')).filter(Boolean).join(' · ')}</T>}
        </View>

        {!!problem && <T size={13} tone={color.dangerText} aria-live="polite">{t(problem)}</T>}
        <View style={styles.row}>
          <Button label="Save seat map" disabled={!!problem} onPress={() => { save(plan); close(); }} style={{ flex: 1 }} />
          <Button label="Preview" finish="graphite" disabled={!!problem} onPress={() => setPreviews(true)} />
        </View>
        <T size={12} tone={color.muted}>{t('Customers book from this exact map. Seats they hold or book show as taken to everyone else right away.')}</T>
      </ScrollView>
      {previews && <PlanPicker plan={plan} seatKey={`preview/${plan.id}`} title={plan.name} subtitle={t('Preview: how customers see it')} close={() => setPreviews(false)} />}
    </KeyboardScreen>
  );
}

/** Back without saving on the left, and Save always in reach on the right, so a long map never hides it. */
const Header = ({ title, close, save, canSave }: { title: string; close: () => void; save?: () => void; canSave?: boolean }) => (
  <View style={[styles.row, { gap: 10, paddingHorizontal: 12, paddingBottom: 10, borderBottomWidth: 1, borderColor: '#1F2024' }]}>
    <RoundButton icon="back" label="Back without saving" onPress={close} />
    <View style={{ flex: 1 }}><Title size={20}>{t(title)}</Title></View>
    {save && <Button small label="Save" disabled={!canSave} onPress={save} />}
  </View>
);

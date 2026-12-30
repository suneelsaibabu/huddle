// Where a business sets what customers fill in when they book: how many people, then its own questions, options and prices.
import { useState } from 'react';
import { Keyboard, Pressable, ScrollView, View } from 'react-native';
import { Modal } from '../ui/Modal.tsx';
import { SafeAreaProvider, useSafeAreaInsets } from 'react-native-safe-area-context';
import type { BusinessKind } from '../core/business.ts';
import {
  addField, changeField, fieldKindHints, fieldKindNames, fieldKinds, formFor, formLimits, formProblem, hasOptions, hasPrices, moveField, newOption, problemField, removeField, tidyForm,
  type BookingField, type BookingForm,
} from '../core/bookingForm.ts';
import { t } from '../core/language.ts';
import { Icon } from '../ui/icons.tsx';
import { Button, Choice, Field, KeyboardScreen, RoundButton, T, Title, dismissMode, styles } from '../ui/kit.tsx';
import { color } from '../ui/theme.ts';
import { BookingFormSheet } from './BookingFormSheet.tsx';

type Props = { form?: BookingForm; kind: BusinessKind; businessName: string; save: (form: BookingForm | undefined) => void; close: () => void };

export function BookingFormEditor(props: Props) {
  return (
    <Modal visible animationType="slide" presentationStyle="fullScreen" onRequestClose={props.close} statusBarTranslucent>
      <SafeAreaProvider><Editor {...props} /></SafeAreaProvider>
    </Modal>
  );
}

const priceText = (cents?: number) => (cents ? String(cents / 100) : '');
const centsOf = (text: string) => { const amount = Number(text.replace(/[^0-9.]/g, '')); return text.trim() && Number.isFinite(amount) ? Math.round(amount * 100) : undefined; };

function Editor({ form: start, kind, businessName, save, close }: Props) {
  const insets = useSafeAreaInsets();
  const [form, setForm] = useState<BookingForm>(start ?? formFor(kind));
  const [previews, setPreviews] = useState(false);
  const [isAdding, setAdding] = useState(false);
  const problem = formProblem(form);
  const named = problemField(form);
  const keep = () => { Keyboard.dismiss(); save(tidyForm(form)); close(); };
  const people = form.people;
  const setPeople = (change: Partial<BookingForm['people']>) => setForm({ ...form, people: { ...people, ...change } });

  return (
    <KeyboardScreen style={{ backgroundColor: color.black, paddingTop: insets.top + 6 }}>
      <View style={[styles.row, { gap: 10, paddingHorizontal: 12, paddingBottom: 10, borderBottomWidth: 1, borderColor: '#1F2024' }]}>
        <RoundButton icon="back" label="Back without saving" onPress={close} />
        <View style={{ flex: 1 }}><Title size={20}>{t('Booking form')}</Title></View>
        <Button small label="Save" disabled={!!problem} onPress={keep} />
      </View>
      <ScrollView keyboardDismissMode={dismissMode} keyboardShouldPersistTaps="handled" automaticallyAdjustKeyboardInsets contentContainerStyle={{ padding: 16, gap: 14, paddingBottom: insets.bottom + 24 }}>
        <T size={14} tone={color.muted}>{t('What customers fill in when they book. Every booking asks how many people. Add your own questions, choices and paid extras below.')}</T>

        <View style={[styles.box, { gap: 10, padding: 14 }]}>
          <T bold size={15}>{t('How many people')}</T>
          <Field label="Called, such as Guests, Passengers or Tickets" value={people.label} onChangeText={(label) => setPeople({ label })} maxLength={formLimits.label} />
          <View style={styles.row}>
            <Field label="Fewest" value={String(people.min || '')} onChangeText={(text) => setPeople({ min: Number(text.replace(/\D/g, '')) })} keyboardType="number-pad" maxLength={2} style={{ flex: 1 }} />
            <Field label="Most" value={String(people.max || '')} onChangeText={(text) => setPeople({ max: Number(text.replace(/\D/g, '')) })} keyboardType="number-pad" maxLength={2} style={{ flex: 1 }} />
          </View>
        </View>

        {form.fields.map((item, i) => (
          <FieldEditor key={item.id} item={item} isFirst={i === 0} isLast={i === form.fields.length - 1} hasProblem={named?.id === item.id}
            change={(change) => setForm(changeField(form, item.id, change))} move={(by) => setForm(moveField(form, item.id, by))} remove={() => setForm(removeField(form, item.id))} />
        ))}

        {isAdding ? (
          <View style={[styles.box, { gap: 8, padding: 14 }]}>
            <T bold size={15}>{t('Add a question')}</T>
            {fieldKinds.map((fieldKind) => (
              <Pressable key={fieldKind} role="button" onPress={() => { setForm(addField(form, fieldKind)); setAdding(false); }}
                style={({ pressed }) => [styles.divider, { paddingVertical: 10, gap: 2, opacity: pressed ? 0.7 : 1 }]}>
                <T bold size={15}>{t(fieldKindNames[fieldKind])}</T>
                <T size={13} tone={color.muted}>{t(fieldKindHints[fieldKind])}</T>
              </Pressable>
            ))}
            <Button small label="Cancel" finish="graphite" onPress={() => setAdding(false)} />
          </View>
        ) : (
          <Button label="Add a question" icon="plus" finish="graphite" disabled={form.fields.length >= formLimits.fields} onPress={() => setAdding(true)} />
        )}

        <View style={[styles.box, { gap: 10, padding: 14 }]}>
          <T bold size={15}>{t('Your own booking page')}</T>
          <T size={13} tone={color.muted}>{t('If you also take bookings on your site, add its link. Customers see a button to book there.')}</T>
          <Field label="https://your-site.com/book" value={form.siteLink ?? ''} onChangeText={(siteLink) => setForm({ ...form, siteLink })} autoCapitalize="none" keyboardType="url" maxLength={200} />
          <Choice label={t('Customers book only on my site')} value={!!form.siteOnly} onChange={(siteOnly) => setForm({ ...form, siteOnly })} />
        </View>

        {!!problem && <T size={13} tone={color.dangerText} aria-live="polite">{t(problem, { field: named?.label ?? '' })}</T>}
        <View style={styles.row}>
          <Button label="Save booking form" disabled={!!problem} onPress={keep} style={{ flex: 1 }} />
          <Button label="Preview" finish="graphite" disabled={!!problem} onPress={() => setPreviews(true)} />
        </View>
        <Button small label={t('Start again from the {kind} form', { kind: t(kind) })} finish="graphite" onPress={() => setForm(formFor(kind))} />
        {start && <Button small label="Stop taking bookings in Huddle" finish="graphite" onPress={() => { save(undefined); close(); }} />}
        <T size={12} tone={color.muted}>{t('Ask only what you need for the booking. Don’t ask for card numbers, passwords or ID numbers here: payment and ID checks happen in a safe step of their own.')}</T>
      </ScrollView>
      {previews && <BookingFormSheet form={tidyForm(form)} businessName={businessName} preview close={() => setPreviews(false)} />}
    </KeyboardScreen>
  );
}

function FieldEditor({ item, isFirst, isLast, hasProblem, change, move, remove }: {
  item: BookingField; isFirst: boolean; isLast: boolean; hasProblem: boolean; change: (change: Partial<BookingField>) => void; move: (by: -1 | 1) => void; remove: () => void;
}) {
  const setOption = (id: string, values: { name?: string; cents?: number }) => change({ options: item.options.map((choice) => (choice.id === id ? { ...choice, ...values } : choice)) });
  return (
    <View style={[styles.box, { gap: 10, padding: 14, borderColor: hasProblem ? color.dangerText : color.edge }]}>
      <View style={styles.row}>
        <T bold size={12} tone={color.bright} style={{ flex: 1 }}>{t(fieldKindNames[item.kind]).toUpperCase()}</T>
        <RoundButton icon="up" label="Move up" size={34} disabled={isFirst} onPress={() => move(-1)} />
        <RoundButton icon="down" label="Move down" size={34} disabled={isLast} onPress={() => move(1)} />
        <RoundButton icon="close" label={t('Remove {field}', { field: item.label })} size={34} onPress={remove} />
      </View>
      <Field label="Question, such as Seating or Travel insurance" value={item.label} onChangeText={(label) => change({ label })} maxLength={formLimits.label} />
      {hasOptions(item.kind) && (
        <View style={{ gap: 8 }}>
          {item.options.map((choice) => (
            <View key={choice.id} style={styles.row}>
              <Field label={item.kind === 'times' ? 'Time, such as 7:30 PM' : 'Option'} value={choice.name} onChangeText={(name) => setOption(choice.id, { name })} maxLength={formLimits.label} style={{ flex: 1 }} />
              {hasPrices(item.kind) && <Field label="Price" value={priceText(choice.cents)} onChangeText={(text) => setOption(choice.id, { cents: centsOf(text) })} keyboardType="decimal-pad" maxLength={8} style={{ width: 86 }} />}
              <Pressable role="button" accessibilityLabel={t('Remove {field}', { field: choice.name })} hitSlop={6} onPress={() => change({ options: item.options.filter((other) => other.id !== choice.id) })}
                style={[styles.center, { width: 36, height: 36, borderRadius: 18, borderWidth: 1, borderColor: '#4A2A2C', backgroundColor: '#1A1112' }]}>
                <Icon name="close" size={14} color={color.dangerText} />
              </Pressable>
            </View>
          ))}
          <Button small label="Add an option" icon="plus" finish="graphite" disabled={item.options.length >= formLimits.options} onPress={() => change({ options: [...item.options, newOption(item.kind === 'times' ? '' : '')] })} />
          {hasPrices(item.kind) && <T size={12} tone={color.muted}>{t('Leave the price empty for options that cost nothing extra.')}</T>}
        </View>
      )}
      {item.kind === 'yesno' && <Field label="Price, if any" value={priceText(item.cents)} onChangeText={(text) => change({ cents: centsOf(text) ?? 0 })} keyboardType="decimal-pad" maxLength={8} />}
      {item.kind !== 'text' && item.kind !== 'times' && hasPrices(item.kind) && <Choice label={t('Price is for each person')} value={!!item.perPerson} onChange={(perPerson) => change({ perPerson })} />}
      {item.kind !== 'extras' && <Choice label={t('Customers must answer')} value={!!item.required} onChange={(required) => change({ required })} />}
    </View>
  );
}

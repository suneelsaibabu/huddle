import { useState } from 'react';
import { Pressable, View } from 'react-native';
import type { Region } from '../core/countries.ts';
import { driverNoteLength, sampleDriver } from '../core/food.ts';
import { t } from '../core/language.ts';
import { Icon } from '../ui/icons.tsx';
import { Avatar, Button, Field, PlainButton, T, styles } from '../ui/kit.tsx';
import { color } from '../ui/theme.ts';

/** Who has the food and how to reach them. A real one comes from the delivery company, with a number that hides both sides' own. */
export function DriverInfo({ canCall, region }: { canCall: boolean; region?: Region }) {
  const [isCalling, setCalling] = useState(false);
  const { name, car, plate, phone } = sampleDriver;
  return (
    <View style={{ gap: 8 }}>
      <View style={[styles.row, { gap: 10 }]}>
        <Avatar name={name} size={40} />
        <View style={{ flex: 1 }}>
          <T bold size={15}>{name} · {t('Sample')}</T>
          <T size={13} tone={color.soft}>{car} · {plate}</T>
          {canCall && (!region || region === 'US') && <T size={13} tone={color.soft} selectable>{phone}</T>}
        </View>
        {canCall && <Button small label="Call" hint={t('Call {who}', { who: name })} icon="phone" onPress={() => setCalling(true)} />}
      </View>
      {canCall && isCalling && <T size={13} tone={color.soft} aria-live="polite">{t('This driver is made up, so nobody would answer. With real bookings this calls your driver.')}</T>}
    </View>
  );
}

const quickNotes = ['Leave it at the door', 'Hand it to me', 'Call me when you’re here'];

/** Instructions for the driver. They can change until the food arrives. */
export function DriverNote({ note, isWithDriver, save }: { note: string; isWithDriver: boolean; save: (note: string) => void }) {
  const [isEditing, setEditing] = useState(false);
  const [text, setText] = useState(note);
  const send = (value: string) => { save(value); setText(value); setEditing(false); };
  if (note && !isEditing) {
    return (
      <View style={styles.row}>
        <Icon name="chats" size={16} color={color.soft} />
        <T size={13} tone={color.soft} style={{ flex: 1 }} aria-live="polite">{t(isWithDriver ? '{who} sees: {note}' : 'Your driver will see: {note}', { who: sampleDriver.name, note })}</T>
        <PlainButton label="Edit instructions" text="Edit" tone={color.soft} onPress={() => { setText(note); setEditing(true); }} style={{ marginVertical: -10 }} />
      </View>
    );
  }
  return (
    <View style={{ gap: 8 }}>
      <T bold size={13}>{t('Instructions for the driver')}</T>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
        {quickNotes.map((item) => <Pressable key={item} role="button" onPress={() => send(t(item))} style={styles.chip}><T bold size={12} tone={color.soft}>{t(item)}</T></Pressable>)}
      </View>
      <View style={styles.row}>
        <Field label="Your own instructions" placeholder="Gate code, floor, where to park" value={text} onChangeText={setText} maxLength={driverNoteLength} onSubmitEditing={() => text.trim() && send(text.trim())} style={{ flex: 1, minWidth: 0 }} />
        <Button small label="Send" disabled={!text.trim()} onPress={() => send(text.trim())} />
      </View>
    </View>
  );
}

// Birthdays, anniversaries and festivals, and who gets a wish from AI on the day.
import { useState } from 'react';
import { Pressable, TextInput, View } from 'react-native';
import { app } from '../appModel.ts';
import { localeOf, t } from '../core/language.ts';
import { makeID } from '../core/room.ts';
import { dateKinds, dateLimits, festivals, nextOn, wishZones, type DateKind, type PendingWish } from '../core/savedDates.ts';
import { Icon } from '../ui/icons.tsx';
import { Button, Choice, Field, PlainButton, T, styles } from '../ui/kit.tsx';
import { color } from '../ui/theme.ts';
import { Sheet } from './Sheet.tsx';

const months = Array.from({ length: 12 }, (_, i) => new Date(2027, i, 1).toLocaleString(localeOf(app.language), { month: 'short' }));

export function SavedDates({ close }: { close: () => void }) {
  const [isAdding, setAdding] = useState(app.savedDates.length === 0);
  const now = new Date();
  const chats = app.sessions.filter((session) => session.friend);
  return (
    <Sheet title={t('Saved dates')} close={close}>
      <T size={14} tone={color.soft}>{t('On the day, AI writes a fresh wish and sends it to the chat you pick. Choose Ask me first to check it before it goes.')}</T>
      {app.savedDates.map((date) => {
        const next = nextOn(date, now);
        const chat = chats.find((session) => session.id === date.chatID);
        return (
          <View key={date.id} style={[styles.box, styles.row, { padding: 12, gap: 10 }]}>
            <View style={{ flex: 1, gap: 2 }}>
              <T bold size={15}>{date.kind === 'Festival' ? date.name : `${date.name} · ${t(date.kind)}`}</T>
              <T size={12} tone={color.muted}>
                {[next ? next.toLocaleDateString(localeOf(app.language), { month: 'short', day: 'numeric' }) : t('Date not listed for next year'), chat ? t('To {who}', { who: chat.friendName }) : t('Chat not found'), t(date.askFirst ? 'Ask me first' : 'Sends by itself')].join(' · ')}
              </T>
            </View>
            <Pressable role="button" accessibilityLabel={t('Remove {name}', { name: date.name })} hitSlop={10} onPress={() => app.removeDate(date.id)}>
              <Icon name="trash" size={18} color={color.muted} />
            </Pressable>
          </View>
        );
      })}
      {isAdding ? <NewDate close={() => setAdding(false)} /> : <Button label="Add a date" icon="plus" onPress={() => setAdding(true)} />}
      <T size={12} tone={color.muted}>{t('Wishes go out at 12:00 AM in their time, when Huddle is open then; otherwise as soon as you open it that day. Festival dates that follow the moon are set for each year.')}</T>
    </Sheet>
  );
}

function NewDate({ close }: { close: () => void }) {
  const chats = app.sessions.filter((session) => session.friend);
  const [kind, setKind] = useState<DateKind>('Birthday');
  const [name, setName] = useState('');
  const [festival, setFestival] = useState(festivals[0]!.name);
  const [month, setMonth] = useState(new Date().getMonth() + 1);
  const [day, setDay] = useState('');
  const [chatID, setChatID] = useState(chats[0]?.id ?? '');
  const [askFirst, setAskFirst] = useState(false);
  const [timeZone, setTimeZone] = useState('');
  const [note, setNote] = useState('');
  const [problem, setProblem] = useState<string>();
  const isFestival = kind === 'Festival';
  const save = () => {
    const found = app.saveDate({ id: makeID(), kind, name: isFestival ? festival : name, month, day: Number(day), ...(isFestival && { festival, month: 1, day: 1 }), chatID, askFirst, note, ...(timeZone && { timeZone }) });
    if (found) setProblem(found);
    else close();
  };
  return (
    <View style={[styles.box, { padding: 14, gap: 10 }]}>
      <Chips options={dateKinds.map((item) => ({ id: item, label: t(item) }))} chosen={kind} choose={(id) => setKind(id as DateKind)} />
      {isFestival ? (
        <Chips options={festivals.map((item) => ({ id: item.name, label: item.name }))} chosen={festival} choose={setFestival} />
      ) : (
        <>
          <Field label={kind === 'Other' ? 'What it is, such as Ravi’s graduation' : 'Whose day, such as Mom'} value={name} maxLength={dateLimits.name} onChangeText={setName} />
          <Chips options={months.map((label, i) => ({ id: String(i + 1), label }))} chosen={String(month)} choose={(id) => setMonth(Number(id))} />
          <TextInput accessibilityLabel={t('Day of the month')} placeholder={t('Day, such as 14')} placeholderTextColor={color.faint} keyboardType="number-pad" maxLength={2}
            value={day} onChangeText={(text) => setDay(text.replace(/\D/g, ''))} keyboardAppearance="dark" style={[styles.field, { minHeight: 44 }]} />
        </>
      )}
      <T bold size={13} tone={color.muted}>{t('Who gets the wish')}</T>
      {chats.length ? <Chips options={chats.map((session) => ({ id: session.id, label: session.friendName }))} chosen={chatID} choose={setChatID} />
        : <T size={13} tone={color.soft}>{t('Start a chat with someone first.')}</T>}
      <T bold size={13} tone={color.muted}>{t('Where they live')}</T>
      <Chips options={wishZones.map((item) => ({ id: item.zone, label: t(item.label) }))} chosen={timeZone} choose={setTimeZone} />
      <T size={12} tone={color.muted}>{t('It goes out at 12:00 AM on their day, in their time.')}</T>
      <Field label="Something AI can use (optional)" placeholder={t('Such as turning 60, or loves cricket')} value={note} maxLength={dateLimits.note} onChangeText={setNote} />
      <Choice label={t('Ask me first')} value={askFirst} onChange={setAskFirst} />
      {!!problem && <T size={13} tone={color.dangerText} aria-live="polite">{t(problem)}</T>}
      <View style={styles.row}>
        <Button small label="Save date" style={{ flex: 1 }} onPress={save} />
        {app.savedDates.length > 0 && <Button small label="Cancel" finish="graphite" onPress={close} />}
      </View>
    </View>
  );
}

function Chips({ options, chosen, choose }: { options: { id: string; label: string }[]; chosen: string; choose: (id: string) => void }) {
  return (
    <View style={[styles.row, { flexWrap: 'wrap', gap: 6 }]}>
      {options.map((option) => (
        <Pressable key={option.id} role="radio" aria-checked={option.id === chosen} onPress={() => choose(option.id)}
          style={[styles.chip, { minHeight: 32 }, option.id === chosen && { borderColor: color.bright, backgroundColor: color.field }]}>
          <T bold size={12}>{option.label}</T>
        </Pressable>
      ))}
    </View>
  );
}

/** Today's wishes waiting for a yes, at the top of Chats: send as written, change it first, or skip it. */
export function WishesToSend() {
  if (!app.pendingWishes.length) return null;
  return <View style={{ gap: 8, paddingHorizontal: 16, paddingBottom: 8 }}>{app.pendingWishes.map((wish) => <WishCard key={`${wish.dateID}-${wish.year}`} wish={wish} />)}</View>;
}

function WishCard({ wish }: { wish: PendingWish }) {
  const [text, setText] = useState(wish.text);
  const date = app.savedDates.find((item) => item.id === wish.dateID);
  const who = app.sessions.find((session) => session.id === wish.chatID)?.friendName ?? '';
  return (
    <View style={[styles.box, { padding: 12, gap: 8 }]}>
      <View style={[styles.row, { gap: 6 }]}><Icon name="sparkle" size={14} color={color.bright} /><T bold size={13}>{t('Wish for {name}, ready to send to {who}', { name: date?.name ?? '', who })}</T></View>
      <TextInput multiline accessibilityLabel={t('The wish')} value={text} onChangeText={setText} maxLength={1000} keyboardAppearance="dark" style={[styles.field, { minHeight: 70, textAlignVertical: 'top' }]} />
      <View style={styles.row}>
        <Button small label="Send" icon="send" disabled={!text.trim()} style={{ flex: 1 }} onPress={() => void app.sendWish(wish, text)} />
        <PlainButton label="Skip" onPress={() => app.dropWish(wish)} />
      </View>
    </View>
  );
}

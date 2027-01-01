// Schedule a message: write it (or say it), pick the day and time, and Huddle's server sends it then, even if the phone
// is off. Said aloud, the words show as they're spoken, and AI reads the message, the day and the time out of them.
// Only the writer sees a waiting message; it can be changed or cancelled until it sends.
import * as Haptics from 'expo-haptics';
import { useEffect, useRef, useState } from 'react';
import { Pressable, ScrollView, Switch, TextInput, View } from 'react-native';
import { app } from '../appModel.ts';
import { localeOf, t, type Language } from '../core/language.ts';
import { AIWave } from '../ui/AIWave.tsx';
import { Calendar } from '../ui/Calendar.tsx';
import { Icon } from '../ui/icons.tsx';
import { T, styles } from '../ui/kit.tsx';
import { SwipeSheet } from '../ui/SwipeSheet.tsx';
import { color } from '../ui/theme.ts';
import { listen, type Voice } from '../voice';

export type ScheduledMessage = { id: string; text: string; at: number; kind?: 'message' | 'reminder'; tellMe?: boolean };

const pad = (n: number) => String(n).padStart(2, '0');
const dayOf = (at: number) => { const d = new Date(at); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; };
const clockOf = (at: number) => { const d = new Date(at); return `${pad(d.getHours())}:${pad(d.getMinutes())}`; };
/** The phone's own day and time as one moment. */
const momentOf = (day: string, clock: string) => new Date(+day.slice(0, 4), +day.slice(5, 7) - 1, +day.slice(8, 10), +clock.slice(0, 2), +clock.slice(3, 5)).getTime();
const quickTimes = ['09:00', '12:00', '18:00', '21:00'];
/** A time less than a minute away is too soon: it couldn't be set before it's due. */
const isTooSoon = (at: number) => at < Date.now() + 60_000;

/** "Fri, Jan 8 · 12:00 AM" in the person's language. */
export function whenText(at: number) {
  const locale = localeOf(app.language);
  return `${new Date(at).toLocaleDateString(locale, { weekday: 'short', month: 'short', day: 'numeric' })} · ${new Date(at).toLocaleTimeString(locale, { hour: 'numeric', minute: '2-digit' })}`;
}
const clockText = (clock: string) => new Date(2000, 0, 1, +clock.slice(0, 2), +clock.slice(3, 5)).toLocaleTimeString(localeOf(app.language), { hour: 'numeric', minute: '2-digit' });

/** This person's waiting messages in a chat, kept fresh while the screen is open. */
export function useScheduled(chatID: string) {
  const [list, setList] = useState<ScheduledMessage[]>([]);
  useEffect(() => {
    let isDone = false;
    const load = () => void app.aiServer?.scheduledIn(chatID).then((found) => { if (!isDone) setList(found.scheduled); }).catch(() => {});
    load();
    const timer = setInterval(load, 30_000);
    return () => { isDone = true; clearInterval(timer); };
  }, [chatID]);
  return [list, setList] as const;
}

/** The sheet to write or change a scheduled message. */
export function ScheduleSheet({ chatID, to, editing, close, changed, waiting, reopen }: {
  chatID: string; to: string; editing?: ScheduledMessage; close: () => void; changed: (list: ScheduledMessage[]) => void;
  /** Messages already waiting in this chat, shown under a new one so they can be changed; tapping one opens it. */ waiting?: ScheduledMessage[]; reopen?: (one: ScheduledMessage) => void;
}) {
  const [text, setText] = useState(editing?.text ?? '');
  const [day, setDay] = useState(editing ? dayOf(editing.at) : '');
  const [clock, setClock] = useState(editing ? clockOf(editing.at) : '09:00');
  const [showsOther, setShowsOther] = useState(!!editing && !quickTimes.includes(clockOf(editing.at)));
  const [isReminder, setReminder] = useState(editing?.kind === 'reminder');
  const [tellMe, setTellMe] = useState(editing?.tellMe ?? true);
  const [problem, setProblem] = useState<string>();
  const [isSaving, setSaving] = useState(false);
  const [isListening, setListening] = useState(false);
  const [isReading, setReading] = useState(false);
  const voice = useRef<Voice | undefined>(undefined);
  useEffect(() => () => voice.current?.cancel(), []);
  const openedAt = useState(() => Date.now())[0];

  // Say it: the words show as they're spoken; when they stop, AI picks out the message, the day and the time.
  const speak = () => {
    if (voice.current) { voice.current.stop(); return; }
    setProblem(undefined); setListening(true);
    void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {});
    let said = '';
    voice.current = listen((app.speechLanguage ?? app.language) as Language, {
      heard: (words) => { said = words; setText(words); },
      done: (issue) => {
        voice.current = undefined; setListening(false);
        if (issue && !said) { setProblem(issue); return; }
        if (said.trim()) void read(said);
      },
    }, undefined, { live: true });
  };
  const read = async (said: string) => {
    setReading(true);
    try {
      const found = await app.aiServer!.readScheduleWords({ text: said, to, offset: -new Date().getTimezoneOffset() });
      if (found.message) setText(found.message);
      if (found.isReminder) setReminder(true);
      if (found.at && found.at > Date.now()) { setDay(dayOf(found.at)); setClock(clockOf(found.at)); setShowsOther(!quickTimes.includes(clockOf(found.at))); }
      else if (!found.day) setProblem('Pick the day below.');
    } catch { setProblem('AI couldn’t read that. Type it, then pick the day and time.'); } finally { setReading(false); }
  };

  const at = day ? momentOf(day, clock) : undefined;
  const save = async () => {
    if (!text.trim()) { setProblem('Write the message first.'); return; }
    if (!at) { setProblem('Pick the day below.'); return; }
    if (isTooSoon(at)) { setProblem('Pick a time later than now.'); return; }
    setSaving(true); setProblem(undefined);
    try {
      const found = editing ? await app.aiServer!.reschedule({ id: chatID, scheduled: editing.id, text: text.trim(), at, kind: isReminder ? 'reminder' : 'message', tellMe: !isReminder && tellMe }) : await app.aiServer!.schedule({ id: chatID, text: text.trim(), at, kind: isReminder ? 'reminder' : 'message', tellMe: !isReminder && tellMe });
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
      changed(found.scheduled); close();
    } catch (error) {
      const code = error instanceof Error ? error.message : '';
      setProblem(code.includes('too-many') ? 'You can have up to 20 waiting in a chat.' : code.includes('too-far') ? 'Pick a day within a year.' : 'Couldn’t schedule it. Try again.');
    } finally { setSaving(false); }
  };
  const cancel = async () => {
    if (!editing) return;
    try { changed((await app.aiServer!.unschedule({ id: chatID, scheduled: editing.id })).scheduled); close(); } catch { setProblem('Couldn’t cancel it. Try again.'); }
  };

  return (
    <SwipeSheet close={close} avoidsKeyboard style={{ maxHeight: '92%' }} header={(
      <View style={{ paddingHorizontal: 20, paddingBottom: 8, gap: 2 }}>
        <T bold size={22}>{isReminder ? t(editing ? 'Change reminder' : 'Remind me') : t(editing ? 'Change scheduled message' : 'Schedule a message')}</T>
        <T size={13} tone={color.muted}>{isReminder ? t('Only you get it: an alert on your phone at that time.') : t('To {name}. Huddle sends it for you, even if your phone is off.', { name: to })}</T>
      </View>
    )}>
      <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ paddingHorizontal: 16, paddingBottom: 30, gap: 14 }}>
        {/* Send a message to the chat, or a reminder just for me. */}
        <View style={[styles.row, { padding: 4, borderRadius: 24, backgroundColor: '#1C1C1E' }]}>
          {([[false, 'send', 'Send a message'], [true, 'bell', 'Remind me']] as const).map(([reminder, icon, label]) => {
            const isOn = isReminder === reminder;
            return (
              <Pressable key={label} role="radio" aria-checked={isOn} onPress={() => { void Haptics.selectionAsync(); setReminder(reminder); }}
                style={[styles.row, { flex: 1, gap: 7, height: 38, borderRadius: 19, justifyContent: 'center', backgroundColor: isOn ? '#F5F5F7' : 'transparent' }]}>
                <Icon name={icon} size={15} color={isOn ? '#000000' : color.white} />
                <T bold size={14} tone={isOn ? '#000000' : color.white}>{t(label)}</T>
              </Pressable>
            );
          })}
        </View>
        <View style={{ flexDirection: 'row', alignItems: 'flex-end', gap: 8 }}>
          <TextInput accessibilityLabel={t('Message')} value={text} onChangeText={(value) => { setProblem(undefined); setText(value); }} multiline maxLength={2000}
            placeholder={t(isListening ? 'Listening…' : isReminder ? 'What to remind you, like “call Sundar about the trip”' : 'Type it, or tap the mic and say it, like “wish happy birthday Friday at midnight”')} placeholderTextColor={color.faint} keyboardAppearance="dark"
            style={{ flex: 1, minHeight: 70, maxHeight: 160, padding: 14, borderRadius: 16, borderWidth: 1, borderColor: isListening ? '#8FA2FF' : '#FFFFFF1A', backgroundColor: '#1C1C21', color: color.white, fontSize: 16 }} />
          <Pressable role="button" accessibilityLabel={t(isListening ? 'Stop listening' : 'Say it')} onPress={speak} disabled={isReading}
            style={({ pressed }) => [styles.center, { width: 48, height: 48, borderRadius: 24, backgroundColor: isListening ? '#F5F5F7' : pressed ? '#2C2C2E' : '#1C1C1E', borderWidth: 1, borderColor: '#FFFFFF26' }]}>
            {isListening ? <AIWave size={4} tint="#000000" /> : <Icon name="mic" size={20} color={color.white} />}
          </Pressable>
        </View>
        {isListening && <T size={12} tone={color.muted}>{t('Listening… tap the dots when you’re done.')}</T>}
        {isReading && <View style={[styles.row, { gap: 8 }]}><AIWave size={4} /><T size={12} tone={color.muted}>{t('Huddle AI is setting the day and time…')}</T></View>}

        <Calendar chosen={day} onChoose={(picked) => { setProblem(undefined); setDay(picked); }} locale={localeOf(app.language)} today={openedAt} />

        <View style={{ gap: 8 }}>
          <T bold size={15}>{t('Time')}</T>
          <View style={[styles.row, { gap: 8, flexWrap: 'wrap' }]}>
            {quickTimes.map((one) => {
              const isOn = !showsOther && clock === one;
              return (
                <Pressable key={one} role="button" accessibilityState={{ selected: isOn }} onPress={() => { setShowsOther(false); setClock(one); }}
                  style={[styles.center, { height: 38, paddingHorizontal: 14, borderRadius: 19, backgroundColor: isOn ? '#F5F5F7' : '#1C1C1E' }]}>
                  <T bold size={13} tone={isOn ? '#000000' : color.white}>{clockText(one)}</T>
                </Pressable>
              );
            })}
            <Pressable role="button" accessibilityState={{ selected: showsOther }} onPress={() => setShowsOther(true)}
              style={[styles.center, { height: 38, paddingHorizontal: 14, borderRadius: 19, backgroundColor: showsOther ? '#F5F5F7' : '#1C1C1E' }]}>
              <T bold size={13} tone={showsOther ? '#000000' : color.white}>{showsOther ? clockText(clock) : t('Other')}</T>
            </Pressable>
          </View>
          {showsOther && <ClockPicker clock={clock} change={setClock} />}
        </View>

        {!isReminder && (
          <View style={[styles.row, { gap: 12, padding: 14, borderRadius: 16, backgroundColor: '#141416' }]}>
            <Icon name="bell" size={18} color="#C9BFFF" />
            <View style={{ flex: 1 }}>
              <T bold size={14}>{t('Tell me when it’s sent')}</T>
              <T size={12} tone={color.muted}>{t('An alert on your phone')}</T>
            </View>
            <Switch value={tellMe} onValueChange={(value) => { void Haptics.selectionAsync(); setTellMe(value); }} accessibilityLabel={t('Tell me when it’s sent')} />
          </View>
        )}
        {!!problem && <T size={13} tone={color.dangerText}>{t(problem)}</T>}
        <Pressable role="button" onPress={() => void save()} disabled={isSaving || isReading}
          style={({ pressed }) => [styles.row, styles.center, { gap: 8, height: 52, borderRadius: 26, backgroundColor: pressed ? '#C7C7CC' : '#F5F5F7' }]}>
          {isSaving ? <AIWave size={5} tint="#000000" /> : <><Icon name={isReminder ? 'bell' : 'clock'} size={17} color="#000000" /><T bold size={16} tone="#000000">{isReminder ? (at ? t('Remind me · {when}', { when: whenText(at) }) : t('Remind me')) : at ? t('Schedule · {when}', { when: whenText(at) }) : t('Schedule')}</T></>}
        </Pressable>
        {!editing && !!waiting?.length && reopen && (
          <View style={{ gap: 8, paddingTop: 6 }}>
            <T bold size={15}>{t('Waiting')}</T>
            <ScheduledCards list={waiting} open={reopen} />
          </View>
        )}
        {editing && (
          <Pressable role="button" onPress={() => void cancel()} style={[styles.center, { height: 46 }]}>
            <T bold size={15} tone={color.dangerText}>{t(isReminder ? 'Cancel this reminder' : 'Cancel this message')}</T>
          </Pressable>
        )}
      </ScrollView>
    </SwipeSheet>
  );
}

function Step({ label, up, down, value }: { label: string; up: () => void; down: () => void; value: string }) {
  return (
    <View style={{ alignItems: 'center', gap: 4 }}>
      <Pressable role="button" accessibilityLabel={t('{part} up', { part: t(label) })} hitSlop={8} onPress={up}><Icon name="up" size={18} color={color.white} /></Pressable>
      <T bold size={26} style={{ fontVariant: ['tabular-nums'] }}>{value}</T>
      <Pressable role="button" accessibilityLabel={t('{part} down', { part: t(label) })} hitSlop={8} onPress={down}><Icon name="down" size={18} color={color.white} /></Pressable>
    </View>
  );
}

/** Hours and minutes with arrows, in five-minute steps. */
function ClockPicker({ clock, change }: { clock: string; change: (clock: string) => void }) {
  const hour = +clock.slice(0, 2), minute = +clock.slice(3, 5);
  const set = (h: number, m: number) => { void Haptics.selectionAsync(); change(`${pad((h + 24) % 24)}:${pad((m + 60) % 60)}`); };
  return (
    <View style={[styles.row, styles.center, { gap: 18, padding: 12, borderRadius: 16, backgroundColor: '#141416' }]}>
      <Step label="Hour" value={pad(hour)} up={() => set(hour + 1, minute)} down={() => set(hour - 1, minute)} />
      <T bold size={26}>:</T>
      <Step label="Minute" value={pad(minute)} up={() => set(hour, minute + 5 - (minute % 5))} down={() => set(hour, minute % 5 ? minute - (minute % 5) : minute - 5)} />
      <T size={15} tone={color.soft}>{clockText(clock)}</T>
    </View>
  );
}

/** Waiting messages, shown in the chat above the message box and in Contact info: tap one to change or cancel it. */
export function ScheduledCards({ list, open }: { list: ScheduledMessage[]; open: (one: ScheduledMessage) => void }) {
  if (!list.length) return null;
  return (
    <View style={{ gap: 6 }}>
      {list.map((one) => (
        <Pressable key={one.id} role="button" accessibilityLabel={`${t('Scheduled')}: ${one.text}. ${whenText(one.at)}`} onPress={() => open(one)}
          style={({ pressed }) => [styles.row, { gap: 10, padding: 12, borderRadius: 16, borderWidth: 1, borderStyle: 'dashed', borderColor: '#8E7CFF80', backgroundColor: pressed ? '#8E7CFF33' : '#8E7CFF1F' }]}>
          <Icon name={one.kind === 'reminder' ? 'bell' : 'clock'} size={16} color="#C9BFFF" />
          <View style={{ flex: 1, minWidth: 0 }}>
            <T bold size={14} numberOfLines={1}>{one.text}</T>
            <T size={12} tone="#C9BFFF">{t(one.kind === 'reminder' ? 'Reminder · {when}' : 'Scheduled · {when}', { when: whenText(one.at) })}</T>
          </View>
          <T bold size={12} tone={color.bright}>{t('Edit')}</T>
        </Pressable>
      ))}
    </View>
  );
}

// Splits: shared bills in a chat or group, and the Splits page in You. Black with chrome buttons, as in the Huddle
// Splits design: the total big at the top, who owes whom with Remind and Settle up, the bills day by day, and History.
// Bills are added by typing or saying them ("I paid 60 for dinner, split 4 ways"), from a photo of the bill, or on the
// bill card. Huddle never moves money: Settle up only notes that someone paid. Each page swipes right to go back;
// sheets drag down to close.
import { useEffect, useId, useMemo, useRef, useState, type ComponentRef, type ReactNode } from 'react';
import { Pressable, ScrollView, StyleSheet, Switch, Text, TextInput, View, type StyleProp, type ViewStyle } from 'react-native';
import * as Haptics from 'expo-haptics';
import Svg, { Defs, LinearGradient, Rect, Stop } from 'react-native-svg';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { app, useApp } from '../appModel.ts';
import { localeOf, t } from '../core/language.ts';
import {
  centsOf, currencies, moneyOf, owedBy, splitCategories, type BillDraft, type Cents, type MySplits, type PaidHow, type Receipt, type SplitExpense,
  type SplitMethod, type SplitPayment, type SplitsView,
} from '../core/splits.ts';
import { pickBillPhoto } from '../pictureFiles.ts';
import { AIWave } from '../ui/AIWave.tsx';
import { Icon, type IconName } from '../ui/icons.tsx';
import { T, dismissMode, styles } from '../ui/kit.tsx';
import { Modal } from '../ui/Modal.tsx';
import { color, titleFont } from '../ui/theme.ts';
import { Sheet } from './Sheet.tsx';
import { useVoice } from './useVoice.ts';

// The design's colors: black, chrome and graphite, with green for money coming back and coral for money owed.
const ink = {
  green: '#4ADE80', red: '#FF8A7A', amber: '#FFB86B', hint: '#A8ABB2', soft: '#C9CCD1', light: '#D4D6DA', faint: '#8C8F96',
  line: '#1F2024', card: '#17181B', cardLine: '#26282D', field: '#121316', fieldLine: '#33363C', dash: '#8E929A', well: '#0E0F11', face: '#D9DBDF', dark: '#0A0A0B',
};
const offset = () => -new Date().getTimezoneOffset();
const todayKey = () => new Date(Date.now() + offset() * 60_000).toISOString().slice(0, 10);
const yesterdayKey = () => new Date(Date.now() - 86_400_000 + offset() * 60_000).toISOString().slice(0, 10);
const dayName = (day: string) => (day === todayKey() ? t('Today') : day === yesterdayKey() ? t('Yesterday') : new Date(`${day}T12:00:00`).toLocaleDateString(localeOf(app.language), { month: 'short', day: 'numeric' }));
const moneyIn = (currency: string) => (cents: Cents) => moneyOf(cents, currency, localeOf(app.language));
const symbolOf = (currency: string) => moneyOf(0, currency, localeOf(app.language)).replace(/[\d.,\s ]/g, '') || currency;
const typed = (cents: Cents | undefined) => (cents ? (cents / 100).toFixed(2).replace(/\.00$/, '') : '');
const howNames: Record<PaidHow, string> = { cash: 'Cash', online: 'Online transfer', other: 'Other' };
const howIcons: Record<PaidHow, IconName> = { cash: 'cash', online: 'bank', other: 'dots' };
const listOf = (names: string[]) => { try { return new Intl.ListFormat(localeOf(app.language), { type: 'conjunction' }).format(names); } catch { return names.join(', '); } };
const problemText = (error: unknown) => {
  const code = (error as { code?: string }).code;
  if (code === 'limit') return 'Today’s free AI answers are used up. They come back tomorrow. You can still add bills by hand.';
  if (code === 'too-many') return 'That’s the most for today. Try again tomorrow.';
  if (code === 'gone') return 'This chat’s Splits aren’t open to you.';
  return error instanceof Error && error.message && !/^\w+$/.test(error.message) ? error.message : 'Something went wrong. Try again.';
};

// ——— The chrome pieces ———

/** A top-to-bottom shine behind a button or card. */
function Shine({ top, bottom, radius, across, middle }: { top: string; bottom: string; radius: number; across?: boolean; middle?: string }) {
  const id = `shine${useId().replace(/[^a-zA-Z0-9]/g, '')}`;
  return (
    // In its own layer over the whole button, so it never takes room from the label.
    <View aria-hidden pointerEvents="none" style={StyleSheet.absoluteFill}>
    <Svg width="100%" height="100%">
      <Defs><LinearGradient id={id} x1="0" y1="0" x2={across ? '1' : '0'} y2="1">{[top, ...(middle ? [middle] : []), bottom].map((stop, i, all) => <Stop key={i} offset={String(i / (all.length - 1))} stopColor={stop} />)}</LinearGradient></Defs>
      <Rect width="100%" height="100%" rx={radius} ry={radius} fill={`url(#${id})`} />
    </Svg>
    </View>
  );
}

type Finish = 'chrome' | 'graphite' | 'plain' | 'outline' | 'off';
const finishes: Record<Finish, { line: string; text: string; shine?: [string, string]; fill?: string; weight: '600' | '700' }> = {
  chrome: { line: '#F0F2F5', text: ink.dark, shine: ['#E4E6EA', '#A7ABB2'], weight: '700' },
  graphite: { line: '#50535B', text: '#FFFFFF', shine: ['#3B3E45', '#26282D'], weight: '600' },
  plain: { line: ink.fieldLine, text: '#FFFFFF', fill: ink.card, weight: '600' },
  outline: { line: ink.fieldLine, text: '#FFFFFF', fill: 'transparent', weight: '600' },
  off: { line: '#3A3C42', text: ink.hint, fill: ink.cardLine, weight: '700' },
};

/** A chrome, graphite or plain button: a pill, or a wide one with `radius`. */
function Pill({ label, onPress, onLongPress, finish = 'chrome', icon, height = 36, radius, size = 13, disabled, hint, style, flex, iconOnly }: {
  label: string; onPress: () => void; onLongPress?: () => void; finish?: Finish; icon?: IconName; height?: number; radius?: number; size?: number; disabled?: boolean; hint?: string; style?: StyleProp<ViewStyle>; flex?: boolean; iconOnly?: boolean;
}) {
  const look = finishes[disabled && finish === 'chrome' ? 'off' : finish];
  const round = radius ?? height / 2;
  return (
    <Pressable role="button" aria-label={label} accessibilityHint={hint && t(hint)} disabled={disabled} onPress={onPress} onLongPress={onLongPress}
      style={({ pressed }) => [styles.row, { height, minWidth: height, paddingHorizontal: height > 44 ? 16 : 12, gap: 8, justifyContent: 'center', borderRadius: round, borderWidth: 1, borderColor: look.line, backgroundColor: look.fill, overflow: 'hidden', opacity: pressed ? 0.8 : 1 }, flex && { flex: 1 }, finish === 'chrome' && !disabled && lift, style]}>
      {look.shine && <Shine top={look.shine[0]} bottom={look.shine[1]} radius={round} />}
      {!!icon && <Icon name={icon} size={iconOnly ? 20 : size + 5} color={look.text} />}
      {!iconOnly && <Text numberOfLines={1} style={{ fontSize: size, fontWeight: look.weight, color: look.text }}>{t(label)}</Text>}
    </Pressable>
  );
}
const lift: ViewStyle = { shadowColor: '#000000', shadowOpacity: 0.6, shadowRadius: 8, shadowOffset: { width: 0, height: 4 } };

/** A round chrome or graphite button with an icon, such as Splits in the chat header. */
export function ChromeRound({ icon, label, onPress, finish = 'graphite', size = 44, children }: { icon?: IconName; label: string; onPress: () => void; finish?: 'chrome' | 'graphite' | 'plain'; size?: number; children?: ReactNode }) {
  const look = finishes[finish];
  return (
    <Pressable role="button" aria-label={t(label)} onPress={onPress} style={({ pressed }) => [styles.center, { width: size, height: size, borderRadius: size / 2, borderWidth: 1, borderColor: look.line, backgroundColor: look.fill, overflow: 'hidden', opacity: pressed ? 0.8 : 1 }, finish === 'chrome' && lift]}>
      {look.shine && <Shine top={look.shine[0]} bottom={look.shine[1]} radius={size / 2} />}
      {children ?? (icon && <Icon name={icon} size={Math.round(size * 0.45)} color={look.text} />)}
    </Pressable>
  );
}

/** A row of choices where the chosen one is chrome, such as Equally · Percent · Shares · Exact. */
function Segment<K extends string>({ options, value, pick, label, height = 38 }: { options: [K, string][]; value: K; pick: (key: K) => void; label: string; height?: number }) {
  return (
    <View role="radiogroup" aria-label={t(label)} style={[styles.row, { gap: 4, padding: 4, borderRadius: 14, backgroundColor: ink.field, borderWidth: 1, borderColor: ink.cardLine }]}>
      {options.map(([key, name]) => {
        const isOn = key === value;
        return (
          <Pressable key={key} role="radio" aria-checked={isOn} onPress={() => pick(key)} style={[styles.center, { flex: 1, height, borderRadius: 10, borderWidth: 1, borderColor: isOn ? '#F0F2F5' : 'transparent', overflow: 'hidden' }]}>
            {isOn && <Shine top="#E4E6EA" bottom="#A7ABB2" radius={10} />}
            <Text numberOfLines={1} style={{ fontSize: 13, fontWeight: '700', color: isOn ? ink.dark : ink.light }}>{t(name)}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}

/** A person's first letter in a light circle; dashed for someone not on Huddle. */
function Face({ name, isGuest, size = 36, isOff }: { name: string; isGuest?: boolean; size?: number; isOff?: boolean }) {
  return (
    <View aria-hidden style={[styles.center, { width: size, height: size, borderRadius: size / 2, backgroundColor: isGuest ? 'transparent' : ink.face, borderWidth: 1, borderStyle: isGuest ? 'dashed' : 'solid', borderColor: isGuest ? ink.dash : ink.face, opacity: isOff ? 0.35 : 1 }]}>
      <Text style={{ fontSize: Math.round(size * 0.39), fontWeight: '700', color: isGuest ? ink.face : ink.dark }}>{(name || '?').slice(0, 1).toUpperCase()}</Text>
    </View>
  );
}

/** A heading over a part of the page. */
function Heading({ children }: { children: string }) {
  return <Text role="heading" style={{ fontSize: 13, fontWeight: '700', color: '#FFFFFF', textTransform: 'uppercase', letterSpacing: 0.8 }}>{t(children)}</Text>;
}

/** Big money in the design's display type. */
function Big({ children, size = 48, tone = '#FFFFFF' }: { children: string; size?: number; tone?: string }) {
  return <Text numberOfLines={1} adjustsFontSizeToFit style={{ fontFamily: titleFont, fontSize: size, lineHeight: Math.round(size * 1.12), color: tone }}>{children}</Text>;
}

/** The bright card at the top: what I get back (green to blue), owe (coral to pink) or all settled (violet to pink). */
const moods = {
  back: { colors: ['#0FB981', '#0EA5E9', '#6366F1'], emoji: '💸' },
  owe: { colors: ['#FF8A4C', '#FF4D6D', '#C026D3'], emoji: '🧾' },
  even: { colors: ['#7C5CFF', '#C04BFF', '#FF5CA8'], emoji: '🎉' },
} as const;
function Total({ cents, currency, label, detail }: { cents: Cents; currency: string; label?: string; detail?: string }) {
  const mood = moods[cents > 0 ? 'back' : cents < 0 ? 'owe' : 'even'];
  return (
    <View style={{ borderRadius: 24, paddingHorizontal: 20, paddingVertical: 18, gap: 4, overflow: 'hidden', shadowColor: mood.colors[1], shadowOpacity: 0.45, shadowRadius: 18, shadowOffset: { width: 0, height: 8 } }}>
      <Shine across top={mood.colors[0]} middle={mood.colors[1]} bottom={mood.colors[2]} radius={24} />
      {/* Soft bubbles of light, for fun. */}
      <View aria-hidden style={{ position: 'absolute', width: 160, height: 160, borderRadius: 80, right: -50, top: -60, backgroundColor: '#FFFFFF22' }} />
      <View aria-hidden style={{ position: 'absolute', width: 90, height: 90, borderRadius: 45, right: 50, bottom: -45, backgroundColor: '#FFFFFF18' }} />
      <View aria-hidden style={{ position: 'absolute', width: 28, height: 28, borderRadius: 14, right: 26, bottom: 22, backgroundColor: '#FFFFFF30' }} />
      <View style={[styles.row, { gap: 8 }]}>
        <Text aria-hidden style={{ fontSize: 18 }}>{mood.emoji}</Text>
        <T size={14} tone="#FFFFFFE6" style={{ fontWeight: '600' }}>{t(label ?? (cents > 0 ? 'You get back' : cents < 0 ? 'You owe' : 'Splits'))}</T>
      </View>
      <Big tone="#FFFFFF">{cents ? moneyIn(currency)(Math.abs(cents)) : t('All settled up')}</Big>
      <T size={13} tone="#FFFFFFD9">{detail ?? (cents ? '' : t('Nobody owes anything. Nice!'))}</T>
    </View>
  );
}

/** A page's top bar: back, the title and what it's for, and a button on the right. */
function PageTop({ title, detail, right }: { title: string; detail?: string; right?: ReactNode }) {
  return (
    <View style={[styles.row, { gap: 8, paddingLeft: 4, paddingRight: 12, paddingBottom: 8 }]}>
      <Pressable role="button" aria-label={t('Back')} onPress={() => app.groupBack()} style={[styles.center, { width: 36, height: 44 }]}><Icon name="back" size={22} /></Pressable>
      <View style={{ flex: 1, minWidth: 0, gap: 1 }}>
        <Text role="heading" style={{ fontFamily: titleFont, fontSize: 20, color: '#FFFFFF' }}>{t(title)}</Text>
        {!!detail && <T size={12} tone={ink.hint} numberOfLines={1}>{detail}</T>}
      </View>
      {right}
    </View>
  );
}

/** One line of a list: a dark card. */
function Card({ children, onPress, isFaded, style }: { children: ReactNode; onPress?: () => void; isFaded?: boolean; style?: StyleProp<ViewStyle> }) {
  const look: ViewStyle = { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 9, paddingHorizontal: 12, borderRadius: 14, borderWidth: 1, borderColor: isFaded ? ink.line : ink.cardLine, backgroundColor: isFaded ? 'transparent' : ink.card };
  return onPress ? <Pressable role="button" onPress={onPress} style={({ pressed }) => [look, pressed && { backgroundColor: '#202226' }, style]}>{children}</Pressable> : <View style={[look, style]}>{children}</View>;
}

/** A dashed box, for what AI read or heard. */
function Dashed({ children, style }: { children: ReactNode; style?: StyleProp<ViewStyle> }) {
  return <View style={[{ borderWidth: 1.5, borderStyle: 'dashed', borderColor: ink.dash, borderRadius: 16, padding: 12, backgroundColor: ink.well, gap: 8 }, style]}>{children}</View>;
}

// ——— The Splits page of one chat ———

/** Splits in one chat or group. `draft` opens the bill card with what AI or the chat chip found; `history` shows History. */
export function SplitsPage({ id, draft: firstDraft, history: isHistory }: { id: string; draft?: BillDraft; history?: boolean }) {
  useApp();
  const insets = useSafeAreaInsets();
  const [view, setView] = useState<SplitsView>();
  const [problem, setProblem] = useState<string>();
  const [note, setNote] = useState<string>();
  const [bill, setBill] = useState<{ draft?: BillDraft; editing?: SplitExpense; receipt?: Receipt; heard?: string } | undefined>(firstDraft ? { draft: firstDraft } : undefined);
  const [settling, setSettling] = useState<{ from?: string; to?: string; amount?: Cents; how?: PaidHow }>();
  const [open, setOpen] = useState<SplitExpense>();
  const [asked, setAsked] = useState('');
  const [heard, setHeard] = useState('');
  const [isAsking, setAsking] = useState(false);
  const [answer, setAnswer] = useState(false);
  // A new chat's Splits start in the person's own country's money, such as ₹ in India.
  const currency = useMemo(() => app.prices.currency || 'USD', []);
  // Fresh every 12 seconds while open, so others' bills and payments show.
  useEffect(() => {
    const load = async () => { try { setView(await app.aiServer!.splits(id, currency)); setProblem(undefined); } catch (error) { setProblem(problemText(error)); } };
    void load();
    const timer = setInterval(() => void load(), 12_000);
    return () => clearInterval(timer);
  }, [id, currency]);
  const act = async (work: () => Promise<SplitsView>, done?: string) => {
    try { setView(await work()); setProblem(undefined); if (done) { setNote(t(done)); void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success); } } catch (error) { setProblem(problemText(error)); throw error; }
  };
  // Typed or said: a bill opens the card to check, a payment opens Settle up, a question shows everyone's balance.
  const ask = async (words: string) => {
    const text = words.trim();
    if (!text || isAsking) return;
    setAsking(true); setProblem(undefined); setAnswer(false); setHeard(text);
    try {
      const found = await app.aiServer!.askSplits({ id, text, offset: offset(), language: app.language });
      if (found.kind === 'expense') setBill({ draft: found.expense, heard: text });
      else if (found.kind === 'payment') setSettling(found.payment);
      else if (found.kind === 'question') setAnswer(true);
      else setProblem(t('Try saying it like: I paid 60 for dinner, split 4 ways.'));
      setAsked('');
    } catch (error) { setProblem(problemText(error)); } finally { setAsking(false); setHeard(''); }
  };
  const voice = useVoice({ begin: () => { setAsked(''); setHeard(''); }, heard: setHeard, submit: (words) => void ask(words), live: false, untilStopped: true });
  const photo = async (from: 'camera' | 'photos') => {
    const picked = await pickBillPhoto(from);
    if (!picked) return;
    if ('problem' in picked) { setProblem(t(picked.problem)); return; }
    setAsking(true); setProblem(undefined);
    try { const receipt = await app.aiServer!.readReceipt(picked.image); if (!receipt.items.length && !receipt.total) setProblem(t('Couldn’t read a bill in that photo. Try a clearer one.')); else setBill({ receipt }); } catch (error) { setProblem(problemText(error)); } finally { setAsking(false); }
  };
  const frame = (top: ReactNode, body: ReactNode, bottom?: ReactNode) => (
    <View style={{ flex: 1, backgroundColor: '#000000', paddingTop: insets.top + 4 }}>
      {top}
      <ScrollView keyboardDismissMode={dismissMode} keyboardShouldPersistTaps="handled" contentContainerStyle={{ paddingHorizontal: 16, paddingTop: 2, paddingBottom: bottom ? 16 : insets.bottom + 24, gap: 12 }}>{body}</ScrollView>
      {bottom}
    </View>
  );
  if (!view) return frame(<PageTop title={isHistory ? 'History' : 'Splits'} />, problem ? <T tone={color.dangerText}>{problem}</T> : <AIWave />);
  const money = moneyIn(view.currency);
  const nameOf = (key: string) => { const one = view.people.find((person) => person.key === key); return !one ? t('Someone') : one.isMe ? t('You') : one.name; };
  const isGuest = (key: string) => !!view.people.find((person) => person.key === key)?.isGuest;
  const mine = view.debts.filter((one) => one.from === view.me || one.to === view.me);
  const others = view.debts.filter((one) => one.from !== view.me && one.to !== view.me);
  const live = view.expenses.filter((one) => !one.deletedAt && !one.isSettled);
  const toCheck = view.payments.filter((one) => one.status === 'ok' && one.canReject);
  const past: { at: number; day: string; expense?: SplitExpense; payment?: SplitPayment }[] = [
    ...view.expenses.filter((one) => one.deletedAt || one.isSettled).map((one) => ({ at: one.deletedAt ?? one.at, day: one.day, expense: one })),
    ...view.payments.map((one) => ({ at: one.at, day: one.day, payment: one })),
  ].sort((a, b) => b.at - a.at).slice(0, 150);
  const members = view.people.filter((one) => one.isMember).length;
  const sheets = (
    <>
      {!!bill && <BillSheet id={id} view={view} start={bill} close={() => setBill(undefined)} done={(next, words) => { setView(next); setBill(undefined); setOpen(undefined); setNote(t(words)); void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success); }} />}
      {!!settling && <SettleSheet id={id} view={view} start={settling} close={() => setSettling(undefined)} done={(next) => { setView(next); setSettling(undefined); setNote(t('Saved. They’ll get a notification.')); }} />}
      {!!open && <BillDetails one={open} view={view} nameOf={nameOf} close={() => setOpen(undefined)} edit={() => { setBill({ editing: open }); setOpen(undefined); }}
        remove={() => void act(() => app.aiServer!.removeSplit(id, open.id), 'Deleted. You can restore it from History.').then(() => setOpen(undefined)).catch(() => {})}
        restore={() => void act(() => app.aiServer!.restoreSplit(id, open.id), 'Restored.').then(() => setOpen(undefined)).catch(() => {})} />}
    </>
  );
  const checks = toCheck.map((one) => <CheckPayment key={one.id} one={one} money={money} nameOf={nameOf} act={act} id={id} />);
  const notes = (
    <>
      {!!problem && <T size={13} tone={color.dangerText}>{problem}</T>}
      {!!note && <T size={13} tone={ink.soft} aria-live="polite">{note}</T>}
    </>
  );

  // History: payments and settled or deleted bills, day by day. Not paid / Not right puts an amount back as owed.
  if (isHistory) {
    const days = [...new Set(past.map((row) => row.day))];
    return frame(<PageTop title="History" detail={`${view.name} · ${t('{count} settled', { count: past.length })}`} />, (
      <>
        {notes}
        {checks}
        {!past.length && <T size={14} tone={ink.hint} style={{ textAlign: 'center', paddingVertical: 12 }}>{t('Nothing here yet.')}</T>}
        {days.map((day) => (
          <View key={day} style={{ gap: 8 }}>
            <T size={12} tone={ink.soft} style={{ fontWeight: '600', marginTop: 4 }}>{dayName(day)}</T>
            {past.filter((row) => row.day === day).map((row) => (row.expense
              ? <BillRow key={row.expense.id} one={row.expense} view={view} nameOf={nameOf} onPress={() => setOpen(row.expense!)} />
              : <PaymentRow key={row.payment!.id} one={row.payment!} view={view} money={money} nameOf={nameOf} isGuest={isGuest} act={act} id={id} />))}
          </View>
        ))}
        <T size={12} tone={ink.faint} style={{ textAlign: 'center', marginTop: 6 }}>{t('Settled items move here. Tap Not paid or Not right to put an amount back as owed.')}</T>
        {sheets}
      </>
    ));
  }

  const owesMe = mine.filter((one) => one.to === view.me).map((one) => nameOf(one.from));
  const iOwe = mine.filter((one) => one.from === view.me).map((one) => nameOf(one.to));
  const detail = [owesMe.length ? t(owesMe.length > 1 ? '{names} owe you.' : '{names} owes you.', { names: listOf(owesMe) }) : '', iOwe.length ? t('You owe {names}.', { names: listOf(iOwe) }) : ''].filter(Boolean).join(' ');
  const days = [...new Set(live.map((one) => one.day))].sort().reverse();
  const mic = voice.isListening
    ? <ChromeRound label="Stop listening" finish="chrome" onPress={voice.stop}><AIWave size={4} tint="#000000" /></ChromeRound>
    : <ChromeRound icon="mic" label="Add by voice" onPress={voice.start} />;
  const top = <PageTop title="Splits" detail={view.isDirect ? view.name : `${view.name} · ${t('{count} people', { count: members })}`} right={view.canChange && !isAsking ? mic : isAsking ? <AIWave size={5} /> : undefined} />;
  return frame(top, (
    <>
      <Total cents={view.balance} currency={view.currency} detail={detail || undefined} />
      {/* Heard or typed: what AI is working on. */}
      {(voice.isListening || isAsking) && !!(heard || voice.isListening) && (
        <Dashed style={[styles.row, { gap: 10 }]}>
          <ChromeRound icon="mic" label="Stop listening" finish="chrome" size={36} onPress={voice.isListening ? voice.stop : () => {}} />
          <View style={{ flex: 1, gap: 2 }}>
            <T size={12} tone={ink.hint}>{t(voice.isListening ? 'Listening…' : 'You said')}</T>
            {!!heard && <T size={14}>{`“${heard}”`}</T>}
            {isAsking && <View style={[styles.row, { gap: 8 }]}><AIWave size={4} /><T size={12} tone={ink.soft}>{t('Huddle AI is working it out…')}</T></View>}
          </View>
        </Dashed>
      )}
      {!!voice.problem && <T size={13} tone={color.dangerText}>{t(voice.problem)}</T>}
      {view.canChange && !voice.isListening && (
        <View style={[styles.row, { gap: 8 }]}>
          <TextInput value={asked} onChangeText={setAsked} placeholder={t('Type: I paid 60 for dinner, split 4 ways')} placeholderTextColor={ink.faint} accessibilityLabel={t('Type a bill, a payment or a question')}
            keyboardAppearance="dark" returnKeyType="send" submitBehavior="submit" multiline onSubmitEditing={() => void ask(asked)} maxLength={1500} editable={!isAsking}
            style={{ flex: 1, minHeight: 44, maxHeight: 160, borderRadius: 22, borderWidth: 1, borderColor: ink.fieldLine, backgroundColor: ink.field, paddingHorizontal: 16, paddingTop: 12, paddingBottom: 12, fontSize: 15, lineHeight: 20, color: '#FFFFFF' }} />
          {!!asked.trim() && <ChromeRound icon="send" label="Ask" finish="chrome" onPress={() => void ask(asked)} />}
        </View>
      )}
      {notes}
      {answer && <Answer view={view} nameOf={nameOf} close={() => setAnswer(false)} />}
      {checks}

      {/* Who owes whom: mine first, with Remind and Settle up. */}
      {!!(mine.length || others.length) && (
        <View style={{ gap: 2 }}>
          <Heading>Balances</Heading>
          {mine.map((one, i) => {
            const isOwedToMe = one.to === view.me;
            const other = isOwedToMe ? one.from : one.to;
            const person = view.people.find((p) => p.key === other);
            return (
              <View key={`${one.from}-${one.to}`} style={[styles.row, { gap: 10, paddingVertical: 8, borderBottomWidth: i < mine.length - 1 || others.length ? 1 : 0, borderColor: ink.line }]}>
                <Face name={nameOf(other)} isGuest={person?.isGuest} />
                <View style={{ flex: 1, minWidth: 0 }}>
                  <T size={14} bold numberOfLines={1}>{isOwedToMe ? t('{name} owes you', { name: nameOf(other) }) : t('You owe {name}', { name: nameOf(other) })}</T>
                  <T size={14} tone={isOwedToMe ? ink.green : ink.red} style={{ fontWeight: '700' }}>{money(one.amount)}</T>
                </View>
                {isOwedToMe && person?.isMember && view.canChange && <Pill label="Remind" finish="graphite" onPress={() => void act(() => app.aiServer!.remindSplit(id, other), 'Reminder sent in the chat.').catch(() => {})} />}
                <Pill label="Settle up" onPress={() => setSettling({ from: one.from, to: one.to, amount: one.amount })} />
              </View>
            );
          })}
          {others.map((one) => <T key={`${one.from}-${one.to}`} size={13} tone={ink.hint} style={{ paddingVertical: 4 }}>{t('{from} owes {to} {amount}', { from: nameOf(one.from), to: nameOf(one.to), amount: money(one.amount) })}</T>)}
        </View>
      )}

      {/* The bills, day by day. */}
      <View style={{ gap: 6 }}>
        <Heading>Expenses</Heading>
        {!days.length && <T size={14} tone={ink.hint} style={{ paddingVertical: 6 }}>{t('No open bills. Tap Add expense, or type “I paid 40 for pizza” in the chat.')}</T>}
        {days.map((day) => (
          <View key={day} style={{ gap: 6 }}>
            <T size={12} tone={ink.soft} style={{ fontWeight: '600', marginTop: 2 }}>{dayName(day)}</T>
            {live.filter((one) => one.day === day).map((one) => <BillRow key={one.id} one={one} view={view} nameOf={nameOf} onPress={() => setOpen(one)} />)}
          </View>
        ))}
      </View>

      <Pressable role="button" onPress={() => app.openGroupPage({ name: 'splits', id, history: true })} style={({ pressed }) => [styles.row, { gap: 10, padding: 12, minHeight: 44, borderRadius: 14, borderWidth: 1, borderColor: ink.fieldLine, opacity: pressed ? 0.7 : 1 }]}>
        <Icon name="clock" size={18} />
        <T size={14} bold style={{ flex: 1 }}>{t('History')}</T>
        <T size={13} tone={ink.hint}>{t('{count} settled', { count: past.length })}</T>
        <Icon name="next" size={16} color={ink.hint} />
      </Pressable>

      {view.canChange && <SplitSettings chatID={id} view={view} act={(work) => act(work)} />}
      {!view.canChange && <T size={12} tone={ink.hint}>{t('You left this chat. You can still see and settle your balance here.')}</T>}
      <T size={12} tone={ink.faint}>{t('Huddle never moves money. Settle up notes how someone paid you back.')}</T>
      {sheets}
    </>
  ), view.canChange && (
    <View style={[styles.row, { gap: 10, paddingHorizontal: 16, paddingTop: 10, paddingBottom: insets.bottom + 10, borderTopWidth: 1, borderColor: ink.line, backgroundColor: '#000000' }]}>
      <Pill label="Add expense" icon="plus" size={15} height={48} radius={16} flex disabled={isAsking} onPress={() => setBill({})} />
      <Pill label="Upload" finish="graphite" icon="image" size={14} height={48} radius={16} disabled={isAsking} hint="Pick a bill photo from your Photos" onPress={() => void photo('photos')} />
      <Pill label="Take a photo of a bill" finish="graphite" icon="camera" iconOnly height={48} radius={16} disabled={isAsking} onPress={() => void photo('camera')} style={{ width: 48, paddingHorizontal: 0 }} />
    </View>
  ));
}

/** "How much do I get back, and how much does each owe?", answered from Huddle's own math. */
function Answer({ view, nameOf, close }: { view: SplitsView; nameOf: (key: string) => string; close: () => void }) {
  const money = moneyIn(view.currency);
  return (
    <Dashed>
      <View style={[styles.row, { gap: 8 }]}>
        <Icon name="sparkle" size={14} color="#E4E6EA" />
        <T bold size={14} style={{ flex: 1 }}>{view.balance > 0 ? t('You get back {amount} in all.', { amount: money(view.balance) }) : view.balance < 0 ? t('You owe {amount} in all.', { amount: money(-view.balance) }) : t('You’re all settled up.')}</T>
        <Pressable role="button" aria-label={t('Close')} onPress={close} style={[styles.center, { width: 32, height: 32 }]}><Icon name="close" size={16} color={ink.hint} /></Pressable>
      </View>
      {view.debts.length ? view.debts.map((one) => <T key={`${one.from}-${one.to}`} size={14}>{`• ${t('{from} owes {to} {amount}', { from: nameOf(one.from), to: nameOf(one.to), amount: money(one.amount) })}`}</T>) : <T size={14} tone={ink.soft}>{t('Nobody owes anything.')}</T>}
    </Dashed>
  );
}

function BillRow({ one, view, nameOf, onPress }: { one: SplitExpense; view: SplitsView; nameOf: (key: string) => string; onPress: () => void }) {
  const money = moneyIn(view.currency);
  const mine = (one.paid[view.me] ?? 0) - (one.owe[view.me] ?? 0);
  const payers = Object.keys(one.paid);
  const isStruck = one.isSettled || !!one.deletedAt;
  const who = payers.length > 1 ? t('{count} people paid {amount}', { count: payers.length, amount: money(one.amount) }) : t('{name} paid {amount}', { name: nameOf(payers[0] ?? ''), amount: money(one.amount) });
  return (
    <Card onPress={onPress} isFaded={isStruck}>
      <View style={{ flex: 1, minWidth: 0, gap: 1 }}>
        <T size={14} bold numberOfLines={1} tone={isStruck ? ink.hint : '#FFFFFF'} style={isStruck && { textDecorationLine: 'line-through' }}>{one.title}</T>
        <T size={12} tone={isStruck ? ink.faint : ink.hint} numberOfLines={1}>{[who, one.items?.length ? t('from a bill photo') : '', one.repeat ? t(one.repeat === 'weekly' ? 'Every week' : 'Every month') : ''].filter(Boolean).join(' · ')}</T>
      </View>
      {isStruck ? <Badge label={one.deletedAt ? 'Deleted' : 'Settled'} />
        : !!mine && <View style={{ alignItems: 'flex-end', gap: 1 }}><T size={12} tone={ink.hint}>{t(mine > 0 ? 'you lent' : 'you owe')}</T><T size={14} tone={mine > 0 ? ink.green : ink.red} style={{ fontWeight: '700' }}>{money(Math.abs(mine))}</T></View>}
    </Card>
  );
}

function Badge({ label }: { label: string }) {
  return <Text style={{ fontSize: 12, fontWeight: '600', color: ink.hint, borderWidth: 1, borderColor: ink.fieldLine, borderRadius: 999, paddingHorizontal: 10, paddingVertical: 4, overflow: 'hidden' }}>{t(label)}</Text>;
}

type Act = (work: () => Promise<SplitsView>, done?: string) => Promise<void>;

/** A payment in History: who paid whom and how, with Not paid (the one who was paid) or Not right (the other one). */
function PaymentRow({ one, view, money, nameOf, isGuest, act, id }: { one: SplitPayment; view: SplitsView; money: (cents: Cents) => string; nameOf: (key: string) => string; isGuest: (key: string) => boolean; act: Act; id: string }) {
  const isOff = one.status !== 'ok';
  const other = one.from === view.me ? one.to : one.from;
  const line = one.from === view.me ? t('You paid {name} {amount}', { name: nameOf(one.to), amount: money(one.amount) })
    : one.to === view.me ? t('{name} paid you {amount}', { name: nameOf(one.from), amount: money(one.amount) })
      : t('{from} paid {to} {amount}', { from: nameOf(one.from), to: nameOf(one.to), amount: money(one.amount) });
  const by = one.by === view.me ? t('you marked it') : t('{name} marked it', { name: nameOf(one.by) });
  return (
    <Card isFaded={isOff}>
      <Face name={nameOf(other)} isGuest={isGuest(other)} size={32} isOff={isOff} />
      <View style={{ flex: 1, minWidth: 0, gap: 1 }}>
        <T size={14} bold tone={isOff ? ink.hint : '#FFFFFF'} style={isOff && { textDecorationLine: 'line-through' }}>{line}</T>
        <T size={12} tone={ink.hint}>{[t(howNames[one.how]), by, one.status === 'rejected' ? t('Removed as not right') : one.status === 'unpaid' ? t('Marked not paid') : ''].filter(Boolean).join(' · ')}</T>
      </View>
      {one.canUnpay && <Pill label="Not paid" finish="outline" onPress={() => void act(() => app.aiServer!.unpayPayment(id, one.id), 'It’s owed again.').catch(() => {})} />}
      {!one.canUnpay && one.canReject && <Pill label="Not right" finish="outline" onPress={() => void act(() => app.aiServer!.rejectPayment(id, one.id), 'Removed. The balance is back.').catch(() => {})} />}
    </Card>
  );
}

/** Someone noted that I paid them: a dashed box to check it, with Not right. */
function CheckPayment({ one, money, nameOf, act, id }: { one: SplitPayment; money: (cents: Cents) => string; nameOf: (key: string) => string; act: Act; id: string }) {
  return (
    <Dashed>
      <Text style={{ fontSize: 11, fontWeight: '700', letterSpacing: 0.7, textTransform: 'uppercase', color: '#FFFFFF' }}>{t('Check this')}</Text>
      <View style={[styles.row, { gap: 10 }]}>
        <View style={[styles.center, { width: 34, height: 34, borderRadius: 9, borderWidth: 1, borderColor: '#50535B', overflow: 'hidden' }]}><Shine top="#3B3E45" bottom="#26282D" radius={9} /><Icon name="receipt" size={16} /></View>
        <T size={13} style={{ flex: 1, lineHeight: 18 }}>{t('{name} marked that you paid them {amount} ({how}).', { name: nameOf(one.by), amount: money(one.amount), how: t(howNames[one.how]).toLowerCase() })}</T>
        <Pill label="Not right" finish="graphite" onPress={() => void act(() => app.aiServer!.rejectPayment(id, one.id), 'Removed. The balance is back.').catch(() => {})} />
      </View>
    </Dashed>
  );
}

function SplitSettings({ chatID, view, act }: { chatID: string; view: SplitsView; act: (work: () => Promise<SplitsView>) => Promise<void> }) {
  const [showsCurrency, setShowsCurrency] = useState(false);
  return (
    <View style={{ gap: 12, padding: 14, borderRadius: 14, backgroundColor: ink.card, borderWidth: 1, borderColor: ink.cardLine }}>
      <Pressable role="button" onPress={() => setShowsCurrency(!showsCurrency)} style={[styles.row, { gap: 8 }]}>
        <T bold size={14} style={{ flex: 1 }}>{t('Currency')}</T>
        <T size={14} tone={ink.soft}>{view.currency}</T>
        <Icon name={showsCurrency ? 'up' : 'down'} size={14} color={ink.soft} />
      </Pressable>
      {showsCurrency && (
        <View style={[styles.row, { gap: 6, flexWrap: 'wrap' }]}>
          {currencies.map((one) => <Pill key={one} label={one} height={34} finish={one === view.currency ? 'chrome' : 'plain'} onPress={() => void act(() => app.aiServer!.splitSettings(chatID, { currency: one })).catch(() => {})} />)}
        </View>
      )}
      {!view.isDirect && (
        <View style={[styles.row, { gap: 8 }]}>
          <View style={{ flex: 1 }}>
            <T bold size={14}>{t('Simplify debts')}</T>
            <T size={12} tone={ink.hint}>{t('Fewer payments: if A owes B and B owes C, A pays C.')}</T>
          </View>
          <Switch value={view.simplify} onValueChange={(value) => void act(() => app.aiServer!.splitSettings(chatID, { simplify: value })).catch(() => {})} accessibilityLabel={t('Simplify debts')} />
        </View>
      )}
    </View>
  );
}

/** One bill: who paid, each person's share, its history, and Edit, Delete or Restore. */
function BillDetails({ one, view, nameOf, close, edit, remove, restore }: { one: SplitExpense; view: SplitsView; nameOf: (key: string) => string; close: () => void; edit: () => void; remove: () => void; restore: () => void }) {
  const money = moneyIn(view.currency);
  const rows = (list: Record<string, Cents>) => Object.entries(list).map(([key, cents]) => (
    <View key={key} style={[styles.row, { gap: 10, paddingVertical: 6, borderBottomWidth: 1, borderColor: ink.line }]}>
      <Face name={nameOf(key)} size={30} isGuest={!!view.people.find((person) => person.key === key)?.isGuest} />
      <T size={14} bold style={{ flex: 1 }}>{nameOf(key)}</T>
      <T size={14} style={{ fontWeight: '700' }}>{money(cents)}</T>
    </View>
  ));
  return (
    <Sheet title={one.title} close={close}>
      <View style={{ gap: 2 }}>
        <T size={13} tone={ink.hint}>{[t(one.category), dayName(one.day), one.repeat ? t(one.repeat === 'weekly' ? 'Every week' : 'Every month') : ''].filter(Boolean).join(' · ')}</T>
        <Big size={40}>{money(one.amount)}</Big>
      </View>
      <Heading>Paid by</Heading>
      <View>{rows(one.paid)}</View>
      <Heading>Split</Heading>
      <View>{rows(one.owe)}</View>
      {!!one.items?.length && (
        <View style={{ gap: 4 }}>
          <Heading>Items</Heading>
          {one.items.map((item, i) => <T key={i} size={13} tone={ink.soft}>{`${item.name} · ${money(item.price)} · ${item.people.length ? item.people.map(nameOf).join(', ') : t('everyone')}`}</T>)}
          {!!(one.tax || one.tip) && <T size={13} tone={ink.soft}>{t('Tax and tip {amount}, split {how}', { amount: money((one.tax ?? 0) + (one.tip ?? 0)), how: t(one.extrasBy === 'share' ? 'by share' : 'equally') })}</T>}
        </View>
      )}
      <View style={{ gap: 4 }}>
        <Heading>History</Heading>
        {one.history.map((step, i) => <T key={i} size={13} tone={ink.hint}>{`${step.by} ${step.what} · ${new Date(step.at).toLocaleString(localeOf(app.language), { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })}`}</T>)}
      </View>
      {one.canChange && (one.deletedAt ? <Pill label="Restore" icon="undo" height={50} radius={16} size={16} onPress={restore} /> : (
        <View style={[styles.row, { gap: 10 }]}>
          <Pill label="Edit" icon="compose" height={50} radius={16} size={16} flex onPress={edit} />
          <Pill label="Delete" icon="trash" finish="graphite" height={50} radius={16} size={16} flex onPress={remove} />
        </View>
      ))}
    </Sheet>
  );
}

type Person = { key: string; name: string; isMe: boolean; isGuest: boolean };

/**
 * The bill card: what it was, who paid, and how it's split. Opened empty, from AI (typed or said), from a photo of the
 * bill (each person ticks their items), or to edit a bill. Amounts can be typed by hand or said ("Ravi 20, Asha 15").
 */
function BillSheet({ id, view, start, close, done }: { id: string; view: SplitsView; start: { draft?: BillDraft; editing?: SplitExpense; receipt?: Receipt; heard?: string }; close: () => void; done: (view: SplitsView, words: string) => void }) {
  const from = start.editing ?? start.draft;
  const money = moneyIn(view.currency);
  const known: Person[] = view.people.filter((one) => one.isMember || one.isGuest || one.isMe).map((one) => ({ key: one.key, name: one.isMe ? t('You') : one.name, isMe: one.isMe, isGuest: one.isGuest }));
  const [guests, setGuests] = useState<Person[]>(() => [...new Set([...(from?.people ?? []), ...Object.keys(from?.paid ?? {})].filter((key) => key.startsWith('new:')))].map((key) => ({ key, name: key.slice(4), isMe: false, isGuest: true })));
  const people = [...known, ...guests];
  const everyone = view.people.filter((one) => one.isMember).map((one) => one.key);
  const receipt = start.receipt;
  const [title, setTitle] = useState(from?.title ?? receipt?.title ?? '');
  const [amountText, setAmountText] = useState(typed(from?.amount ?? receipt?.total));
  const [category, setCategory] = useState(from?.category ?? (receipt ? 'Food' : undefined));
  const [day, setDay] = useState(from?.day || todayKey());
  const [paid, setPaid] = useState<Record<string, string>>(() => (from?.paid && Object.keys(from.paid).length ? Object.fromEntries(Object.entries(from.paid).map(([key, cents]) => [key, typed(cents)])) : { [view.me]: '' }));
  const [inSplit, setInSplit] = useState<string[]>(() => (from?.people?.length ? from.people : everyone));
  const [method, setMethod] = useState<SplitMethod>(from?.method ?? (receipt ? 'items' : 'equal'));
  const [values, setValues] = useState<Record<string, string>>(() => Object.fromEntries(Object.entries(from?.values ?? {}).map(([key, value]) => [key, from?.method === 'exact' ? typed(value) : String(value)])));
  const [items, setItems] = useState(() => (from?.items ?? receipt?.items.map((item) => ({ ...item, people: [] as string[] })) ?? []));
  const [taxText, setTaxText] = useState(typed(from?.tax ?? receipt?.tax));
  const [tipText, setTipText] = useState(typed(from?.tip ?? receipt?.tip));
  const [extrasBy, setExtrasBy] = useState<'equal' | 'share'>(from?.extrasBy ?? 'equal');
  const [repeat, setRepeat] = useState(from?.repeat);
  const [guestName, setGuestName] = useState('');
  const [problem, setProblem] = useState<string>();
  const [isSaving, setSaving] = useState(false);
  const [isAsking, setAsking] = useState(false);
  const [said, setSaid] = useState('');
  const [heard, setHeard] = useState(start.heard ?? '');
  const [picksPayer, setPicksPayer] = useState(false);
  const amountBox = useRef<ComponentRef<typeof TextInput>>(null);
  const amount = centsOf(amountText) ?? 0;
  const payers = Object.keys(paid);
  const isSeveral = payers.length > 1;
  const nameOf = (key: string) => people.find((one) => one.key === key)?.name ?? t('Someone');
  const draft = (): BillDraft => ({
    title: title.trim() || (category ? t(category) : t('Expense')), category, day, amount,
    paid: isSeveral ? Object.fromEntries(payers.map((key) => [key, centsOf(paid[key] ?? '') ?? 0])) : { [payers[0] ?? view.me]: amount },
    people: inSplit, method,
    values: Object.fromEntries(inSplit.map((key) => [key, method === 'exact' ? centsOf(values[key] ?? '') ?? 0 : Number(values[key] ?? 0) || 0])),
    ...(method === 'items' && { items, tax: centsOf(taxText) ?? 0, tip: centsOf(tipText) ?? 0, extrasBy }),
    ...(repeat && { repeat }),
  });
  const preview = amount ? owedBy({ ...draft(), values: draft().values }) : undefined;
  const share = preview && 'owe' in preview ? preview.owe : {};
  // What's still missing, such as "$10.00 left to add up to $60.00" while typing exact amounts.
  const typedSum = inSplit.reduce((all, key) => all + (method === 'exact' ? centsOf(values[key] ?? '') ?? 0 : Number(values[key] ?? 0) || 0), 0);
  const left = method === 'exact' ? amount - typedSum : method === 'percent' ? 100 - typedSum : 0;
  const shareValues = Object.values(share);
  const isEven = shareValues.length > 0 && shareValues.every((cents) => Math.abs(cents - shareValues[0]!) <= 1);
  const hint = !amount ? t('Type the total, or say the bill.')
    : method === 'exact' && left ? t(left > 0 ? '{amount} left to add up to {total}' : '{amount} too much for {total}', { amount: money(Math.abs(left)), total: money(amount) })
      : method === 'percent' && left ? t(left > 0 ? '{count}% left to add up to 100%' : '{count}% too much', { count: Math.abs(left) })
        : preview && 'problem' in preview ? t(preview.problem)
          : method === 'equal' && isEven ? t('Everyone pays {amount}', { amount: money(shareValues[0]!) })
            : t('Split {count} ways', { count: inSplit.length });
  const isShort = !!amount && ((method === 'exact' || method === 'percent') && left !== 0 || !!(preview && 'problem' in preview));
  const save = async () => {
    const bill = draft();
    if (!bill.title) { setProblem(t('Add what it was for.')); return; }
    if (preview && 'problem' in preview) { setProblem(t(preview.problem)); return; }
    const paidTotal = Object.values(bill.paid).reduce((all, cents) => all + cents, 0);
    if (paidTotal !== amount) { setProblem(t('What each person paid needs to add up to the total.')); return; }
    setSaving(true); setProblem(undefined);
    try {
      done(start.editing ? await app.aiServer!.editSplit(id, start.editing.id, bill) : await app.aiServer!.addSplit(id, bill), start.editing ? 'Saved.' : 'Added. A short line went in the chat.');
    } catch (error) { setProblem(problemText(error)); } finally { setSaving(false); }
  };
  // Said or typed into the card, such as "Ravi 20, Asha 15" or "split it equally": AI changes the card, you check it.
  const change = async (words: string) => {
    if (!words.trim()) return;
    setAsking(true); setProblem(undefined); setHeard(words.trim());
    try {
      const found = await app.aiServer!.askSplits({ id, text: words, draft: draft(), offset: offset(), language: app.language });
      if (found.kind !== 'expense') { setProblem(t('Try saying the amounts, like: Ravi 20, Asha 15.')); return; }
      const next = found.expense;
      const newGuests = found.guests.filter((name) => !guests.some((one) => one.name.toLowerCase() === name.toLowerCase()));
      if (newGuests.length) setGuests([...guests, ...newGuests.map((name) => ({ key: `new:${name}`, name, isMe: false, isGuest: true }))]);
      if (next.title) setTitle(next.title);
      if (next.amount) setAmountText(typed(next.amount));
      if (next.category) setCategory(next.category);
      if (next.day) setDay(next.day);
      if (next.people.length) setInSplit(next.people);
      if (Object.keys(next.paid).length) setPaid(Object.fromEntries(Object.entries(next.paid).map(([key, cents]) => [key, typed(cents)])));
      if (method !== 'items' || next.method !== 'equal') setMethod(next.method);
      if (next.values) setValues(Object.fromEntries(Object.entries(next.values).map(([key, value]) => [key, next.method === 'exact' ? typed(value) : String(value)])));
      setSaid('');
    } catch (error) { setProblem(problemText(error)); } finally { setAsking(false); }
  };
  const voice = useVoice({ begin: () => setSaid(''), heard: setSaid, submit: (words) => void change(words), live: false, untilStopped: true });
  const toggle = (list: string[], key: string) => (list.includes(key) ? list.filter((one) => one !== key) : [...list, key]);
  const addGuest = () => {
    const name = guestName.trim().slice(0, 40);
    if (!name) return;
    const key = `new:${name}`;
    if (!people.some((one) => one.name.toLowerCase() === name.toLowerCase())) setGuests([...guests, { key, name, isMe: false, isGuest: true }]);
    setInSplit([...new Set([...inSplit, people.find((one) => one.name.toLowerCase() === name.toLowerCase())?.key ?? key])]);
    setGuestName('');
  };
  const box = (isTyping: boolean, isEmpty?: boolean) => ({ minWidth: 84, height: 40, paddingHorizontal: 10, paddingVertical: 0, includeFontPadding: false, textAlignVertical: 'center' as const, borderRadius: 10, borderWidth: 1, borderColor: isTyping ? (isEmpty ? ink.amber : '#6B6E75') : 'transparent', backgroundColor: isTyping ? ink.field : 'transparent', fontSize: 14, fontWeight: '700' as const, color: '#FFFFFF', textAlign: 'right' as const });
  const methods: [SplitMethod, string][] = [['equal', 'Equally'], ['percent', 'Percent'], ['shares', 'Shares'], ['exact', 'Exact'], ...(items.length ? [['items', 'Items'] as [SplitMethod, string]] : [])];
  const chipRow = (children: ReactNode) => <ScrollView horizontal showsHorizontalScrollIndicator={false} keyboardShouldPersistTaps="handled" style={{ flexGrow: 0 }} contentContainerStyle={{ gap: 6 }}>{children}</ScrollView>;
  const inSplitPeople = people.filter((one) => inSplit.includes(one.key));
  const total = money(amount);
  return (
    <Sheet title={t(start.editing ? 'Edit expense' : receipt ? 'Bill photo' : 'Add expense')} close={close}>
      {/* Say or type: the bill, or changes such as "Ravi 20, Asha 15", "Ravi and I paid 60 and 40", "split it equally". */}
      {receipt ? (
        <Dashed style={[styles.row, { gap: 12, padding: 10 }]}>
          <View aria-hidden style={{ width: 50, height: 64, borderRadius: 6, padding: 8, gap: 4, overflow: 'hidden', transform: [{ rotate: '-4deg' }], ...lift }}>
            <Shine top="#F4F5F7" bottom="#C9CCD1" radius={6} />
            {[0.7, 1, 1, 0.8, 1].map((width, i) => <View key={i} style={{ height: i ? 3 : 4, borderRadius: 2, backgroundColor: i ? ink.faint : '#6B6E75', width: `${width * 100}%` }} />)}
            <View style={{ height: 4, borderRadius: 2, backgroundColor: '#6B6E75', width: '50%', alignSelf: 'flex-end' }} />
          </View>
          <View style={{ flex: 1, gap: 3 }}>
            <View style={[styles.row, { gap: 5 }]}><Icon name="sparkle" size={13} color="#E4E6EA" /><T size={12} tone="#E4E6EA" style={{ fontWeight: '700' }}>{t(receipt.tax || receipt.tip ? 'AI read {count} items, tax and tip' : 'AI read {count} items', { count: receipt.items.length })}</T></View>
            <T size={14}>{`${receipt.title ? `${receipt.title}. ` : ''}${t('Tap who had each item.')}`}</T>
          </View>
        </Dashed>
      ) : (
        <Dashed style={[styles.row, { gap: 10, paddingVertical: 10 }]}>
          {voice.isListening ? <ChromeRound label="Stop listening" finish="chrome" size={36} onPress={voice.stop}><AIWave size={3} tint="#000000" /></ChromeRound>
            : <ChromeRound icon="mic" label="Say it" finish="chrome" size={36} onPress={voice.start} />}
          <View style={{ flex: 1, gap: 2 }}>
            {!!(heard || voice.isListening) && <T size={12} tone={ink.hint}>{t(voice.isListening ? 'Listening…' : 'You said')}</T>}
            {voice.isListening ? <T size={14}>{said ? `“${said}”` : ''}</T> : heard && !said ? <Pressable onPress={() => setHeard('')}><T size={14}>{`“${heard}”`}</T></Pressable> : (
              <TextInput value={said} onChangeText={setSaid} placeholder={t('Say or type: Ravi 20, Asha 15')} placeholderTextColor={ink.faint} accessibilityLabel={t('Say or type the amounts')} keyboardAppearance="dark"
                returnKeyType="send" submitBehavior="submit" multiline onSubmitEditing={() => void change(said)} style={{ fontSize: 14, lineHeight: 19, maxHeight: 140, color: '#FFFFFF', paddingVertical: 4 }} />
            )}
          </View>
          {!!said.trim() && !voice.isListening && <Pill label="Use" height={32} disabled={isAsking} onPress={() => void change(said)} />}
        </Dashed>
      )}
      {isAsking && <View style={[styles.row, { gap: 8 }]}><AIWave size={5} /><T size={13} tone={ink.soft}>{t('Huddle AI is filling it in…')}</T></View>}
      {!!voice.problem && <T size={13} tone={color.dangerText}>{t(voice.problem)}</T>}
      {from && 'needsAmounts' in from && from.needsAmounts && <T size={13} tone={ink.amber}>{t('Type how much each person had, or say it. Or tap Equally.')}</T>}

      {/* What it was and the total, big. */}
      <View style={[styles.row, { alignItems: 'flex-end', gap: 12 }]}>
        <View style={{ flex: 1, gap: 2 }}>
          <TextInput value={title} onChangeText={setTitle} placeholder={t('What was it for?')} placeholderTextColor={ink.faint} accessibilityLabel={t('What it was for')} maxLength={60} keyboardAppearance="dark" style={{ fontSize: 14, color: ink.soft, paddingVertical: 2 }} />
          <View style={[styles.row, { gap: 2 }]}>
            <Text style={{ fontFamily: titleFont, fontSize: 44, color: amount ? '#FFFFFF' : ink.faint }}>{symbolOf(view.currency)}</Text>
            <TextInput ref={amountBox} value={amountText} onChangeText={setAmountText} placeholder="0.00" placeholderTextColor={ink.faint} accessibilityLabel={t('Total')} keyboardType="decimal-pad" keyboardAppearance="dark"
              style={{ flex: 1, fontFamily: titleFont, fontSize: 44, color: '#FFFFFF', paddingVertical: 0 }} />
          </View>
        </View>
        <Pill label="Edit" finish="plain" onPress={() => amountBox.current?.focus()} />
      </View>

      {/* Who paid. */}
      <View style={[styles.row, { gap: 10, paddingVertical: 8, paddingHorizontal: 12, borderRadius: 14, backgroundColor: ink.card, borderWidth: 1, borderColor: ink.cardLine }]}>
        <T size={13} tone={ink.hint} style={{ width: 58 }}>{t('Paid by')}</T>
        <Pressable role="button" aria-label={t('Change who paid')} onPress={() => setPicksPayer(!picksPayer)} style={{ flex: 1, paddingVertical: 6 }}><T size={14} bold numberOfLines={1}>{payers.map(nameOf).join(', ')}</T></Pressable>
        <Pill label={isSeveral ? 'One payer' : '+ Another payer'} finish="graphite" onPress={() => setPaid(isSeveral ? { [payers[0] ?? view.me]: '' } : { ...paid, [people.find((one) => !payers.includes(one.key))?.key ?? view.me]: '' })} />
      </View>
      {(picksPayer || isSeveral) && chipRow(people.map((one) => (
        <Pill key={one.key} label={one.name} height={34} finish={payers.includes(one.key) ? 'chrome' : 'plain'}
          onPress={() => setPaid(isSeveral ? (payers.includes(one.key) && payers.length > 1 ? Object.fromEntries(Object.entries(paid).filter(([key]) => key !== one.key)) : { ...paid, [one.key]: paid[one.key] ?? '' }) : { [one.key]: '' })} />
      )))}
      {isSeveral && payers.map((key) => (
        <View key={key} style={[styles.row, { gap: 10 }]}>
          <Face name={nameOf(key)} size={30} />
          <T size={14} bold style={{ flex: 1 }}>{t('{name} paid', { name: nameOf(key) })}</T>
          <TextInput value={paid[key]} onChangeText={(text) => setPaid({ ...paid, [key]: text })} placeholder="0" placeholderTextColor={ink.faint} keyboardType="decimal-pad" accessibilityLabel={t('{name} paid', { name: nameOf(key) })} keyboardAppearance="dark" style={box(true, !paid[key])} />
        </View>
      ))}

      {/* How it's split. */}
      <View style={{ gap: 8 }}>
        <T size={13} tone={ink.hint}>{t('Split')}</T>
        <Segment label="How to split" options={methods} value={method} pick={setMethod} />
      </View>

      {method === 'items' ? (
        <View style={{ gap: 10 }}>
          {/* Each item, with a round button for each person who had it. Anything nobody tapped is shared by everyone. */}
          <View aria-hidden style={[styles.row, { justifyContent: 'flex-end', gap: 6 }]}>
            {inSplitPeople.map((one) => <Text key={one.key} numberOfLines={1} style={{ width: 36, textAlign: 'center', fontSize: 11, fontWeight: '600', color: ink.hint }}>{one.name}</Text>)}
          </View>
          {items.map((item, i) => (
            <View key={i} style={[styles.row, { gap: 10, paddingVertical: 7, borderBottomWidth: 1, borderColor: ink.line }]}>
              <View style={{ flex: 1, minWidth: 0 }}><T size={14} bold numberOfLines={2}>{item.name}</T><T size={12} tone={ink.hint}>{money(item.price)}</T></View>
              <View style={[styles.row, { gap: 6 }]}>
                {inSplitPeople.map((one) => {
                  const isOn = !item.people.length || item.people.includes(one.key);
                  return (
                    <Pressable key={one.key} role="checkbox" aria-checked={isOn} aria-label={t(isOn ? '{name} had this' : '{name} did not have this', { name: one.name })}
                      onPress={() => setItems(items.map((old, j) => { if (j !== i) return old; const next = toggle(old.people.length ? old.people : inSplitPeople.map((person) => person.key), one.key); return { ...old, people: next.length === inSplitPeople.length ? [] : next }; }))}
                      style={[styles.center, { width: 36, height: 36, borderRadius: 18, borderWidth: 1, borderColor: isOn ? '#F0F2F5' : '#3A3C42', overflow: 'hidden', opacity: item.people.length || isOn ? 1 : 0.6 }]}>
                      {isOn && <Shine top="#E4E6EA" bottom="#A7ABB2" radius={18} />}
                      <Text style={{ fontSize: 13, fontWeight: '700', color: isOn ? ink.dark : ink.faint }}>{one.name.slice(0, 1).toUpperCase()}</Text>
                    </Pressable>
                  );
                })}
              </View>
            </View>
          ))}
          <T size={12} tone={ink.hint}>{t('Tap who had each item. Anything nobody tapped is shared by everyone.')}</T>
          <View style={{ gap: 8, padding: 12, borderRadius: 14, backgroundColor: ink.card, borderWidth: 1, borderColor: ink.cardLine }}>
            <View style={[styles.row, { gap: 8 }]}>
              <T size={14} tone={ink.soft}>{t('Tax')}</T>
              <TextInput value={taxText} onChangeText={setTaxText} placeholder="0" placeholderTextColor={ink.faint} keyboardType="decimal-pad" accessibilityLabel={t('Tax')} keyboardAppearance="dark" style={[box(true), { minWidth: 70, flex: 1 }]} />
              <T size={14} tone={ink.soft}>{t('Tip')}</T>
              <TextInput value={tipText} onChangeText={setTipText} placeholder="0" placeholderTextColor={ink.faint} keyboardType="decimal-pad" accessibilityLabel={t('Tip')} keyboardAppearance="dark" style={[box(true), { minWidth: 70, flex: 1 }]} />
            </View>
            <Segment label="Split tax and tip" height={36} options={[['equal', 'Split equally'], ['share', 'By each share']]} value={extrasBy} pick={setExtrasBy} />
          </View>
        </View>
      ) : (
        <View>
          {people.map((one) => {
            const isIn = inSplit.includes(one.key);
            const isTyping = isIn && method !== 'equal';
            const payerSub = payers.includes(one.key) ? t('paid {amount}', { amount: money(isSeveral ? centsOf(paid[one.key] ?? '') ?? 0 : amount) }) : t(one.isGuest ? 'not on Huddle' : one.isMe ? 'you' : 'on Huddle');
            return (
              <View key={one.key} style={[styles.row, { gap: 10, paddingVertical: 7, borderBottomWidth: 1, borderColor: ink.line }]}>
                <Pressable role="checkbox" aria-checked={isIn} aria-label={t('{name} is in this', { name: one.name })} onPress={() => setInSplit(toggle(inSplit, one.key))} style={[styles.row, { flex: 1, gap: 10, minWidth: 0 }]}>
                  <Face name={one.name} isGuest={one.isGuest} size={34} isOff={!isIn} />
                  <View style={{ flex: 1, minWidth: 0 }}>
                    <T size={14} bold numberOfLines={1} tone={isIn ? '#FFFFFF' : ink.faint}>{one.name}</T>
                    <T size={12} tone={ink.hint} numberOfLines={1}>{isIn ? payerSub : t('Not in this · tap to add')}</T>
                  </View>
                </Pressable>
                {!isIn ? null : isTyping ? (
                  <TextInput value={values[one.key] ?? ''} onChangeText={(text) => setValues({ ...values, [one.key]: text })} placeholder={method === 'percent' ? '%' : method === 'shares' ? '1' : t('Type')} placeholderTextColor={method === 'exact' ? ink.amber : ink.faint}
                    keyboardType="decimal-pad" accessibilityLabel={t('{name}’s part', { name: one.name })} keyboardAppearance="dark" style={box(true, method === 'exact' && !values[one.key])} />
                ) : <Text style={[box(false), { lineHeight: 40 }]}>{share[one.key] !== undefined ? money(share[one.key]!) : '—'}</Text>}
              </View>
            );
          })}
          <View style={[styles.row, { gap: 10, paddingVertical: 7 }]}>
            <View style={[styles.center, { width: 34, height: 34, borderRadius: 17, borderWidth: 1, borderStyle: 'dashed', borderColor: ink.dash }]}><Icon name="plus" size={16} color={ink.face} /></View>
            <TextInput value={guestName} onChangeText={setGuestName} placeholder={t('Add someone not on Huddle')} placeholderTextColor={ink.faint} accessibilityLabel={t('Add someone not on Huddle')} maxLength={40} keyboardAppearance="dark" returnKeyType="done" onSubmitEditing={addGuest} style={{ flex: 1, fontSize: 14, color: '#FFFFFF', paddingVertical: 6 }} />
            {!!guestName.trim() && <Pill label="Add" height={32} onPress={addGuest} />}
          </View>
        </View>
      )}

      {/* Each person's share from a bill photo, worked out as you tap. */}
      {method === 'items' && !!Object.keys(share).length && (
        <View style={{ borderRadius: 18, padding: 12, gap: 8, borderWidth: 1, borderColor: '#2E3035', overflow: 'hidden' }}>
          <Shine top="#1E2023" bottom="#101113" radius={18} />
          <View style={[styles.row, { flexWrap: 'wrap', rowGap: 8 }]}>
            {Object.entries(share).map(([key, cents]) => (
              <View key={key} style={{ width: '25%', alignItems: 'center', gap: 2 }}><T size={12} tone={ink.hint} numberOfLines={1}>{nameOf(key)}</T><T size={16} style={{ fontWeight: '700' }}>{money(cents)}</T></View>
            ))}
          </View>
        </View>
      )}
      <T size={13} tone={isShort ? ink.amber : ink.hint} style={{ fontWeight: '600' }}>{hint}</T>

      {/* Kind, day and repeat. */}
      {chipRow(splitCategories.map((one) => <Pill key={one} label={one} height={34} finish={category === one ? 'chrome' : 'plain'} onPress={() => setCategory(one)} />))}
      {chipRow(
        <>
          {[todayKey(), yesterdayKey()].map((one) => <Pill key={one} label={dayName(one)} height={34} finish={day === one ? 'chrome' : 'plain'} onPress={() => setDay(one)} />)}
          {day !== todayKey() && day !== yesterdayKey() && <Pill label={dayName(day)} height={34} onPress={() => {}} />}
          {([undefined, 'weekly', 'monthly'] as const).map((one) => <Pill key={one ?? 'once'} label={one === 'weekly' ? 'Every week' : one === 'monthly' ? 'Every month' : 'Once'} height={34} finish={repeat === one ? 'chrome' : 'plain'} onPress={() => setRepeat(one)} />)}
        </>,
      )}
      {!!problem && <T size={13} tone={color.dangerText}>{problem}</T>}
      <Pill label={isSaving ? 'Saving…' : isShort && method === 'exact' && left > 0 ? t('{amount} left', { amount: money(left) }) : start.editing ? t('Save {amount}', { amount: total }) : receipt ? t('Add {amount} to Splits', { amount: total }) : t('Add {amount}', { amount: total })}
        height={50} radius={16} size={16} disabled={isSaving || !amount || isShort} onPress={() => void save()} />
    </Sheet>
  );
}

/** Settle up: who paid whom, how much and how. Huddle only notes it; the other person is told and can remove it. */
function SettleSheet({ id, view, start, close, done }: { id: string; view: SplitsView; start: { from?: string; to?: string; amount?: Cents; how?: PaidHow }; close: () => void; done: (view: SplitsView) => void }) {
  const money = moneyIn(view.currency);
  const others = view.people.filter((one) => !one.isMe);
  const [other, setOther] = useState(start.from && start.from !== view.me ? start.from : start.to && start.to !== view.me ? start.to : others[0]?.key);
  const [isTheyPaid, setTheyPaid] = useState(start.to ? start.to === view.me : true);
  const isFromRow = !!(start.from && start.to);
  const owedBetween = (key?: string, theyPaid = isTheyPaid) => view.debts.find((one) => (theyPaid ? one.from === key && one.to === view.me : one.from === view.me && one.to === key))?.amount;
  const owed = owedBetween(other);
  const [amountText, setAmountText] = useState(typed(start.amount ?? owed));
  const [how, setHow] = useState<PaidHow>(start.how ?? 'cash');
  const [problem, setProblem] = useState<string>();
  const [isSaving, setSaving] = useState(false);
  const amountBox = useRef<ComponentRef<typeof TextInput>>(null);
  const amount = centsOf(amountText) ?? 0;
  const person = view.people.find((one) => one.key === other);
  const name = person?.name ?? t('Someone');
  const save = async () => {
    if (!other || !amount) return;
    setSaving(true); setProblem(undefined);
    try { done(await app.aiServer!.settleSplit({ id, from: isTheyPaid ? other : view.me, to: isTheyPaid ? view.me : other, amount, how })); } catch (error) { setProblem(problemText(error)); } finally { setSaving(false); }
  };
  const pickPerson = (key: string, theyPaid = isTheyPaid) => { setOther(key); setAmountText(typed(owedBetween(key, theyPaid))); };
  return (
    <Sheet title={t('Settle up with {name}', { name })} close={close}>
      <View style={[styles.row, { gap: 12 }]}>
        <Face name={name} isGuest={person?.isGuest} size={44} />
        <T size={13} tone={ink.hint} style={{ flex: 1 }}>
          {owed ? <>{t(isTheyPaid ? '{name} owes you' : 'You owe {name}', { name })} <Text style={{ fontWeight: '700', color: isTheyPaid ? ink.green : ink.red }}>{money(owed)}</Text></> : t('Nothing owed between you right now.')}
        </T>
      </View>
      {/* Opened from AI or with nobody picked: who paid whom. */}
      {!isFromRow && (
        <>
          <Segment label="Who paid" options={[['in', 'They paid me'], ['out', 'I paid them']]} value={isTheyPaid ? 'in' : 'out'} pick={(key) => { setTheyPaid(key === 'in'); if (other) pickPerson(other, key === 'in'); }} />
          <ScrollView horizontal showsHorizontalScrollIndicator={false} keyboardShouldPersistTaps="handled" style={{ flexGrow: 0 }} contentContainerStyle={{ gap: 6 }}>
            {others.map((one) => <Pill key={one.key} label={one.name} height={34} finish={other === one.key ? 'chrome' : 'plain'} onPress={() => pickPerson(one.key)} />)}
          </ScrollView>
        </>
      )}
      <View style={{ gap: 8 }}>
        <T size={13} tone={ink.hint}>{t(isTheyPaid ? 'Amount {name} paid you' : 'Amount you paid {name}', { name })}</T>
        <View style={[styles.row, { gap: 6, height: 64, paddingHorizontal: 16, borderRadius: 16, backgroundColor: ink.dark, borderWidth: 1, borderColor: '#50535B' }]}>
          <Text style={{ fontFamily: titleFont, fontSize: 32, color: ink.hint }}>{symbolOf(view.currency)}</Text>
          <TextInput ref={amountBox} value={amountText} onChangeText={setAmountText} placeholder="0.00" placeholderTextColor={ink.faint} keyboardType="decimal-pad" accessibilityLabel={t('Amount')} keyboardAppearance="dark"
            style={{ flex: 1, fontFamily: titleFont, fontSize: 32, color: '#FFFFFF', paddingVertical: 0 }} />
        </View>
        {!!owed && <Segment label="Full or part amount" options={[['full', t('Full {amount}', { amount: money(owed) })], ['part', 'Part of it']]} value={amount === owed ? 'full' : 'part'}
          pick={(key) => { if (key === 'full') setAmountText(typed(owed)); else { setAmountText(''); amountBox.current?.focus(); } }} />}
      </View>
      <View role="radiogroup" aria-label={t('How they paid')} style={{ gap: 6 }}>
        <T size={13} tone={ink.hint}>{t(isTheyPaid ? 'How did {name} pay?' : 'How did you pay?', { name })}</T>
        {(['cash', 'online', 'other'] as const).map((one) => {
          const isOn = how === one;
          return (
            <Pressable key={one} role="radio" aria-checked={isOn} onPress={() => setHow(one)} style={[styles.row, { gap: 12, height: 52, paddingHorizontal: 14, borderRadius: 14, borderWidth: isOn ? 1.5 : 1, borderColor: isOn ? '#E4E6EA' : ink.fieldLine, backgroundColor: isOn ? ink.card : ink.field }]}>
              <Icon name={howIcons[one]} size={20} />
              <T size={15} bold style={{ flex: 1 }}>{t(howNames[one])}</T>
              <View style={[styles.center, { width: 22, height: 22, borderRadius: 11, borderWidth: isOn ? 0 : 1.5, borderColor: '#6B6E75', overflow: 'hidden' }]}>
                {isOn && <><Shine top="#E4E6EA" bottom="#A7ABB2" radius={11} /><Icon name="check" size={12} color={ink.dark} /></>}
              </View>
            </Pressable>
          );
        })}
      </View>
      <View style={[styles.row, { gap: 10, alignItems: 'flex-start', padding: 12, borderRadius: 12, backgroundColor: ink.field }]}>
        <Icon name="bell" size={16} color={ink.soft} />
        <T size={13} tone={ink.soft} style={{ flex: 1, lineHeight: 18 }}>{t('{name} gets a notification. If it’s wrong, {name} can tap Not right to undo it.', { name })}</T>
      </View>
      {!!problem && <T size={13} tone={color.dangerText}>{problem}</T>}
      <Pill label={isSaving ? 'Saving…' : t('Mark {amount} as paid', { amount: money(amount) })} height={50} radius={16} size={16} disabled={isSaving || !amount || !other} onPress={() => void save()} />
    </Sheet>
  );
}

// ——— You → Splits ———

/** You → Splits: the balance with each person across every chat, and every bill day by day. */
export function MySplitsPage() {
  useApp();
  const insets = useSafeAreaInsets();
  const [mine, setMine] = useState<MySplits>();
  const [problem, setProblem] = useState<string>();
  useEffect(() => { void app.aiServer!.mySplits().then(setMine, (error) => setProblem(problemText(error))); }, []);
  const chats = mine ? new Set([...mine.days.map((one) => one.chat), ...mine.people.flatMap((row) => row.chats.map((chat) => chat.id))]).size : 0;
  const days = mine ? [...new Set(mine.days.map((one) => one.day))] : [];
  return (
    <View style={{ flex: 1, backgroundColor: '#000000', paddingTop: insets.top + 4 }}>
      <PageTop title="Splits" detail={mine ? t(chats === 1 ? '1 chat with Splits' : '{count} chats with Splits', { count: chats }) : undefined} />
      <ScrollView keyboardDismissMode={dismissMode} contentContainerStyle={{ paddingHorizontal: 16, paddingBottom: insets.bottom + 24, gap: 12 }}>
        {!mine ? (problem ? <T tone={color.dangerText}>{problem}</T> : <AIWave />) : (
          <>
            {mine.isMixed ? <T size={13} tone={ink.hint}>{t('Your chats use different currencies, so each is shown on its own.')}</T>
              : <Total cents={mine.total} currency={mine.currency} label={mine.total > 0 ? 'Overall, you get back' : mine.total < 0 ? 'Overall, you owe' : 'Splits'} />}
            {!!mine.people.length && (
              <View style={{ gap: 2 }}>
                <Heading>With each person</Heading>
                {mine.people.map((row, i) => (
                  <Pressable key={i} role="button" onPress={() => row.chats[0] && app.openGroupPage({ name: 'splits', id: row.chats[0].id })} style={({ pressed }) => [styles.row, { gap: 10, paddingVertical: 8, borderBottomWidth: i < mine.people.length - 1 ? 1 : 0, borderColor: ink.line, opacity: pressed ? 0.7 : 1 }]}>
                    <Face name={row.name} isGuest={row.isGuest} size={34} />
                    <View style={{ flex: 1, minWidth: 0 }}>
                      <T size={14} bold numberOfLines={1}>{row.amount > 0 ? t('{name} owes you', { name: row.name }) : t('You owe {name}', { name: row.name })}</T>
                      <T size={12} tone={ink.hint} numberOfLines={1}>{row.chats.map((chat) => `${chat.name} ${moneyIn(chat.currency)(Math.abs(chat.amount))}`).join(' · ')}</T>
                    </View>
                    {!mine.isMixed && <T size={15} tone={row.amount > 0 ? ink.green : ink.red} style={{ fontWeight: '700' }}>{moneyIn(mine.currency)(Math.abs(row.amount))}</T>}
                  </Pressable>
                ))}
              </View>
            )}
            <View style={{ gap: 6 }}>
              <Heading>Expenses</Heading>
              {!mine.days.length && <T size={14} tone={ink.hint}>{t('No bills yet. Open a chat and tap Splits, or type “I paid 40 for pizza”.')}</T>}
              {days.map((day) => (
                <View key={day} style={{ gap: 6 }}>
                  <T size={12} tone={ink.soft} style={{ fontWeight: '600', marginTop: 2 }}>{dayName(day)}</T>
                  {mine.days.filter((one) => one.day === day).map((one, i) => {
                    const money = moneyIn(one.currency);
                    const paidBy = (one.paidBy ?? []).map((name) => (name === 'You' ? t('you') : name)).join(', ');
                    return (
                      <Card key={i} onPress={() => app.openGroupPage({ name: 'splits', id: one.chat })}>
                        <View style={{ flex: 1, minWidth: 0, gap: 1 }}>
                          <T size={14} bold numberOfLines={1}>{one.kind === 'payment' ? one.title.replace(/^You paid you$/, '') : one.title}</T>
                          <T size={12} tone={ink.hint} numberOfLines={1}>{[one.chatName, one.kind === 'expense' ? t('{name} paid {amount}', { name: paidBy, amount: money(one.amount) }) : t(howNames[one.how ?? 'other'])].join(' · ')}</T>
                        </View>
                        {!!one.mine && one.kind === 'expense' && <T size={14} tone={one.mine > 0 ? ink.green : ink.red} style={{ fontWeight: '700' }}>{`${one.mine > 0 ? '+' : '−'}${money(Math.abs(one.mine))}`}</T>}
                      </Card>
                    );
                  })}
                </View>
              ))}
            </View>
          </>
        )}
      </ScrollView>
    </View>
  );
}

// ——— In the chat ———

/** The small offer above the chat box after "I paid 40 for pizza". */
export function SplitOffer({ amount, title, currency, add, close, isAdding }: { amount: Cents; title: string; currency?: string; add: () => void; close: () => void; isAdding: boolean }) {
  const insets = useSafeAreaInsets();
  return (
    <View style={[styles.row, { gap: 10, marginBottom: 6, padding: 10, paddingLeft: 12, borderRadius: 16, backgroundColor: ink.well, borderWidth: 1.5, borderStyle: 'dashed', borderColor: ink.dash, marginHorizontal: insets.left }]}>
      <View style={[styles.center, { width: 36, height: 36, borderRadius: 10, borderWidth: 1, borderColor: '#50535B', overflow: 'hidden' }]}><Shine top="#3B3E45" bottom="#26282D" radius={10} /><Icon name="receipt" size={18} /></View>
      <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
        <T size={14} bold numberOfLines={1}>{t('Add {amount} {title} to Splits?', { amount: currency ? moneyOf(amount, currency, localeOf(app.language)) : typed(amount), title })}</T>
        <T size={12} tone={ink.hint} numberOfLines={1}>{t('Paid by you · split equally')}</T>
      </View>
      {isAdding ? <AIWave size={4} /> : <Pill label="Add" onPress={add} />}
      <Pressable role="button" aria-label={t('No thanks')} onPress={close} style={[styles.center, { width: 32, height: 36 }]}><Icon name="close" size={16} color={ink.hint} /></Pressable>
    </View>
  );
}

/** Leaving a group while money is still owed: the balances, Settle up first, or Leave anyway. */
export function LeaveWithBalance({ groupName, view, cancel, leave, settle }: { groupName: string; view: SplitsView; cancel: () => void; leave: () => void; settle: () => void }) {
  const money = moneyIn(view.currency);
  const nameOf = (key: string) => view.people.find((one) => one.key === key)?.name ?? t('Someone');
  const mine = view.debts.filter((one) => one.from === view.me || one.to === view.me);
  return (
    <Modal transparent animationType="fade" onRequestClose={cancel}>
      <Pressable aria-hidden onPress={cancel} style={[StyleSheet.absoluteFill, { backgroundColor: '#000000B3' }]} />
      <View style={{ flex: 1, justifyContent: 'center', paddingHorizontal: 24, pointerEvents: 'box-none' }}>
        <View role="alert" style={{ borderRadius: 26, paddingHorizontal: 20, paddingTop: 22, paddingBottom: 18, gap: 14, borderWidth: 1, borderColor: '#3A3D44', overflow: 'hidden', shadowColor: '#000000', shadowOpacity: 0.85, shadowRadius: 24, shadowOffset: { width: 0, height: 24 } }}>
          <Shine top="#24262A" bottom="#121316" radius={26} />
          <View style={[styles.center, { alignSelf: 'center', width: 48, height: 48, borderRadius: 14, borderWidth: 1, borderColor: '#50535B', overflow: 'hidden' }]}><Shine top="#3B3E45" bottom="#26282D" radius={14} /><Icon name="warning" size={24} color={ink.amber} /></View>
          <Text role="heading" style={{ textAlign: 'center', fontFamily: titleFont, fontSize: 21, color: '#FFFFFF' }}>{t('Leave {name}?', { name: groupName })}</Text>
          <T size={14} tone={ink.light} style={{ textAlign: 'center' }}>
            {t(view.balance > 0 ? 'You still get back' : 'You still owe')} <Text style={{ fontWeight: '700', color: view.balance > 0 ? ink.green : ink.red }}>{money(Math.abs(view.balance))}</Text> {t('in this group.')}
          </T>
          {!!mine.length && (
            <View style={{ gap: 6, padding: 12, borderRadius: 14, backgroundColor: ink.well, borderWidth: 1, borderColor: ink.cardLine }}>
              {mine.map((one) => (
                <View key={`${one.from}-${one.to}`} style={[styles.row, { justifyContent: 'space-between' }]}>
                  <T size={14}>{one.to === view.me ? t('{name} owes you', { name: nameOf(one.from) }) : t('You owe {name}', { name: nameOf(one.to) })}</T>
                  <T size={14} bold tone={one.to === view.me ? ink.green : ink.red} style={{ fontWeight: '700' }}>{money(one.amount)}</T>
                </View>
              ))}
            </View>
          )}
          <T size={13} tone={ink.hint} style={{ textAlign: 'center' }}>{t('If you leave now, these amounts stay in the group and the others can still see them.')}</T>
          <Pill label="Settle up first" height={50} radius={16} size={16} onPress={settle} />
          <View style={[styles.row, { gap: 8 }]}>
            <Pill label="Cancel" finish="plain" height={46} radius={14} size={15} flex onPress={cancel} />
            <Pressable role="button" onPress={leave} style={({ pressed }) => [styles.center, { flex: 1, height: 46, borderRadius: 14, borderWidth: 1, borderColor: '#5A3A36', backgroundColor: '#1E1413', opacity: pressed ? 0.8 : 1 }]}>
              <Text style={{ fontSize: 15, fontWeight: '700', color: ink.red }}>{t('Leave anyway')}</Text>
            </Pressable>
          </View>
        </View>
      </View>
    </Modal>
  );
}

// Splits: shared bills in a chat or group, and the Splits tab in You. The page shows the total big at the top, who
// owes whom, and the bills day by day; settled ones are struck through and move to History. Bills are added by typing
// or saying them ("I paid 60 for dinner, split 4 ways"), from a photo of the bill, or on the bill card. Huddle never
// moves money: Settle up only notes that someone paid. Each page swipes right to go back; sheets drag down to close.
import { useEffect, useMemo, useState } from 'react';
import { Pressable, ScrollView, Switch, TextInput, View } from 'react-native';
import * as Haptics from 'expo-haptics';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { app, useApp } from '../appModel.ts';
import { localeOf, t } from '../core/language.ts';
import {
  categoryEmoji, centsOf, currencies, moneyOf, owedBy, splitCategories, type BillDraft, type Cents, type MySplits, type PaidHow, type Receipt, type SplitExpense,
  type SplitMethod, type SplitPayment, type SplitPerson, type SplitsView,
} from '../core/splits.ts';
import { pickBillPhoto } from '../pictureFiles.ts';
import { AIWave } from '../ui/AIWave.tsx';
import { Icon } from '../ui/icons.tsx';
import { Button, PlainButton, RoundButton, T, styles } from '../ui/kit.tsx';
import { color } from '../ui/theme.ts';
import { Sheet } from './Sheet.tsx';
import { useVoice } from './useVoice.ts';

const green = '#30D158';
const red = '#FF6B6B';
const offset = () => -new Date().getTimezoneOffset();
const todayKey = () => new Date(Date.now() + offset() * 60_000).toISOString().slice(0, 10);
const yesterdayKey = () => new Date(Date.now() - 86_400_000 + offset() * 60_000).toISOString().slice(0, 10);
const dayName = (day: string) => (day === todayKey() ? t('Today') : day === yesterdayKey() ? t('Yesterday') : new Date(`${day}T12:00:00`).toLocaleDateString(localeOf(app.language), { weekday: 'short', month: 'short', day: 'numeric' }));
const moneyIn = (currency: string) => (cents: Cents) => moneyOf(cents, currency, localeOf(app.language));
const typed = (cents: Cents | undefined) => (cents ? (cents / 100).toFixed(2).replace(/\.00$/, '') : '');
const howNames: Record<PaidHow, string> = { cash: 'Cash', online: 'Online transfer', other: 'Other' };
const problemText = (error: unknown) => {
  const code = (error as { code?: string }).code;
  if (code === 'limit') return 'Today’s free AI answers are used up. They come back tomorrow. You can still add bills by hand.';
  if (code === 'too-many') return 'That’s the most for today. Try again tomorrow.';
  if (code === 'gone') return 'This chat’s Splits aren’t open to you.';
  return error instanceof Error && error.message && !/^\w+$/.test(error.message) ? error.message : 'Something went wrong. Try again.';
};

/** The big line at the top: what I get back or owe. */
function Total({ cents, currency, label }: { cents: Cents; currency: string; label?: string }) {
  const money = moneyIn(currency);
  return (
    <View style={[styles.box, { padding: 18, gap: 4, alignItems: 'center' }]}>
      <T size={13} tone={color.muted}>{t(label ?? (cents > 0 ? 'You get back' : cents < 0 ? 'You owe' : 'Splits'))}</T>
      <T bold size={34} tone={cents > 0 ? green : cents < 0 ? red : color.white}>{cents ? money(Math.abs(cents)) : t('All settled up')}</T>
    </View>
  );
}

/** Splits in one chat or group. `draft` opens the bill card with what AI or the chat chip found. */
export function SplitsPage({ id, draft: firstDraft }: { id: string; draft?: BillDraft }) {
  useApp();
  const [view, setView] = useState<SplitsView>();
  const [problem, setProblem] = useState<string>();
  const [note, setNote] = useState<string>();
  const [bill, setBill] = useState<{ draft?: BillDraft; editing?: SplitExpense; receipt?: Receipt } | undefined>(firstDraft ? { draft: firstDraft } : undefined);
  const [settling, setSettling] = useState<{ from?: string; to?: string; amount?: Cents; how?: PaidHow }>();
  const [open, setOpen] = useState<SplitExpense>();
  const [showsHistory, setShowsHistory] = useState(false);
  const [asked, setAsked] = useState('');
  const [isAsking, setAsking] = useState(false);
  const [answer, setAnswer] = useState<boolean>(false);
  const currency = useMemo(() => { try { return new Intl.NumberFormat(localeOf(app.language), { style: 'currency', currency: localeOf(app.language).endsWith('IN') ? 'INR' : 'USD' }).resolvedOptions().currency; } catch { return 'USD'; } }, []);
  const [now, setNow] = useState(() => Date.now());
  // Fresh every 12 seconds while open, so others' bills and payments show.
  useEffect(() => {
    const load = async () => { try { setView(await app.aiServer!.splits(id, currency)); setProblem(undefined); } catch (error) { setProblem(problemText(error)); } setNow(Date.now()); };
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
    setAsking(true); setProblem(undefined); setAnswer(false);
    try {
      const found = await app.aiServer!.askSplits({ id, text, offset: offset(), language: app.language });
      if (found.kind === 'expense') setBill({ draft: found.expense });
      else if (found.kind === 'payment') setSettling(found.payment);
      else if (found.kind === 'question') setAnswer(true);
      else setProblem(t('Try saying it like: I paid 60 for dinner, split 4 ways.'));
      setAsked('');
    } catch (error) { setProblem(problemText(error)); } finally { setAsking(false); }
  };
  const voice = useVoice({ begin: () => setAsked(''), heard: setAsked, submit: (words) => void ask(words) });
  const photo = async (from: 'camera' | 'photos') => {
    const picked = await pickBillPhoto(from);
    if (!picked) return;
    if ('problem' in picked) { setProblem(t(picked.problem)); return; }
    setAsking(true); setProblem(undefined);
    try { const receipt = await app.aiServer!.readReceipt(picked.image); if (!receipt.items.length && !receipt.total) setProblem(t('Couldn’t read a bill in that photo. Try a clearer one.')); else setBill({ receipt }); } catch (error) { setProblem(problemText(error)); } finally { setAsking(false); }
  };
  if (!view) return problem ? <T tone={color.dangerText}>{problem}</T> : <AIWave />;
  const money = moneyIn(view.currency);
  const nameOf = (key: string) => { const one = view.people.find((person) => person.key === key); return !one ? t('Someone') : one.isMe ? t('You') : one.isGuest ? t('{name} (not on Huddle)', { name: one.name }) : one.name; };
  const mine = view.debts.filter((one) => one.from === view.me || one.to === view.me);
  const others = view.debts.filter((one) => one.from !== view.me && one.to !== view.me);
  const live = view.expenses.filter((one) => !one.deletedAt && !one.isSettled);
  const recentPayments = view.payments.filter((one) => one.status === 'ok' && now - one.at < 14 * 86_400_000);
  const days = [...new Set([...live.map((one) => one.day), ...recentPayments.map((one) => one.day)])].sort().reverse();
  const history: { at: number; expense?: SplitExpense; payment?: SplitPayment }[] = [...view.expenses.filter((one) => one.deletedAt || one.isSettled).map((one) => ({ at: one.deletedAt ?? one.at, expense: one })), ...view.payments.map((one) => ({ at: one.at, payment: one }))].sort((a, b) => b.at - a.at).slice(0, 100);
  return (
    <>
      <Total cents={view.balance} currency={view.currency} />
      {/* Ask or add: type or say a bill, a payment or a question, or take a photo of the bill. */}
      {view.canChange && (
        <View style={{ gap: 8 }}>
          <View style={[styles.row, { gap: 8 }]}>
            <TextInput value={asked} onChangeText={setAsked} placeholder={t(voice.isListening ? 'Listening…' : 'I paid 60 for dinner, split 4 ways')} placeholderTextColor={color.faint} accessibilityLabel={t('Type or say a bill')}
              keyboardAppearance="dark" returnKeyType="send" onSubmitEditing={() => void ask(asked)} maxLength={1500}
              style={{ flex: 1, minHeight: 44, borderRadius: 22, borderWidth: 1, borderColor: voice.isListening ? color.white : color.fieldLine, backgroundColor: color.panel, paddingHorizontal: 16, fontSize: 16, color: color.white }} />
            {asked.trim() && !voice.isListening ? <RoundButton icon="send" label="Ask" finish="silver" disabled={isAsking} onPress={() => void ask(asked)} />
              : voice.isListening ? (
                <Pressable role="button" accessibilityLabel={t('Stop listening')} onPress={voice.stop} style={[styles.center, { width: 44, height: 44, borderRadius: 22, backgroundColor: '#F5F5F7' }]}><AIWave size={4} tint="#000000" /></Pressable>
              ) : <RoundButton icon="wave" label="Say it" onPress={voice.start} disabled={isAsking} />}
            <RoundButton icon="camera" label="Photo of the bill" onPress={() => void photo('camera')} disabled={isAsking} />
          </View>
          {isAsking && <View style={[styles.row, { gap: 8 }]}><AIWave size={5} /><T size={13} tone={color.soft}>{t('Huddle AI is working it out…')}</T></View>}
          {!!voice.problem && <T size={13} tone={color.dangerText}>{t(voice.problem)}</T>}
          <View style={[styles.row, { gap: 8 }]}>
            <Button small label="Add a bill" icon="plus" onPress={() => setBill({})} style={{ flex: 1 }} />
            <Button small label="Settle up" icon="check" finish="graphite" onPress={() => setSettling({})} style={{ flex: 1 }} />
            <Button small label="Bill photo" icon="image" finish="graphite" onPress={() => void photo('photos')} style={{ flex: 1 }} />
          </View>
        </View>
      )}
      {!!problem && <T size={13} tone={color.dangerText}>{problem}</T>}
      {!!note && <T size={13} tone={color.soft} aria-live="polite">{note}</T>}
      {answer && <Answer view={view} nameOf={nameOf} close={() => setAnswer(false)} />}

      {/* Who owes whom: mine first, with Remind and Settle up. */}
      {!!mine.length && (
        <View style={[styles.box, { padding: 14, gap: 10 }]}>
          {mine.map((one) => {
            const isOwedToMe = one.to === view.me;
            const other = isOwedToMe ? one.from : one.to;
            const person = view.people.find((p) => p.key === other);
            return (
              <View key={`${one.from}-${one.to}`} style={{ gap: 8 }}>
                <View style={[styles.row, { gap: 8 }]}>
                  <T size={15} style={{ flex: 1 }}>{isOwedToMe ? t('{name} owes you', { name: nameOf(other) }) : t('You owe {name}', { name: nameOf(other) })}</T>
                  <T bold size={16} tone={isOwedToMe ? green : red}>{money(one.amount)}</T>
                </View>
                <View style={[styles.row, { gap: 8 }]}>
                  {isOwedToMe && person?.isMember && view.canChange && <Button small label="Remind" icon="bell" finish="graphite" style={{ flex: 1 }} onPress={() => void act(() => app.aiServer!.remindSplit(id, other), 'Reminder sent in the chat.').catch(() => {})} />}
                  <Button small label="Settle up" icon="check" finish="graphite" style={{ flex: 1 }} onPress={() => setSettling({ from: one.from, to: one.to, amount: one.amount })} />
                </View>
              </View>
            );
          })}
        </View>
      )}
      {!!others.length && (
        <View style={{ gap: 4 }}>
          {others.map((one) => <T key={`${one.from}-${one.to}`} size={13} tone={color.muted}>{t('{from} owes {to} {amount}', { from: nameOf(one.from), to: nameOf(one.to), amount: money(one.amount) })}</T>)}
        </View>
      )}

      {/* Day by day: who paid and who owes. */}
      {!days.length && <T size={14} tone={color.muted} style={{ textAlign: 'center', paddingVertical: 8 }}>{t('No open bills. Add one above, or type “I paid 40 for pizza” in the chat.')}</T>}
      {days.map((day) => (
        <View key={day} style={{ gap: 8 }}>
          <T bold size={15}>{dayName(day)}</T>
          {live.filter((one) => one.day === day).map((one) => <BillRow key={one.id} one={one} view={view} nameOf={nameOf} onPress={() => setOpen(one)} />)}
          {recentPayments.filter((one) => one.day === day).map((one) => <PaymentRow key={one.id} one={one} money={money} nameOf={nameOf} act={act} id={id} />)}
        </View>
      ))}

      <Pressable role="button" onPress={() => setShowsHistory(!showsHistory)} style={[styles.row, { gap: 8, paddingVertical: 6 }]}>
        <T bold size={15} style={{ flex: 1 }}>{t('History')}</T>
        <Icon name={showsHistory ? 'up' : 'down'} size={16} color={color.soft} />
      </Pressable>
      {showsHistory && (history.length ? history.map((row) => (row.expense
        ? <BillRow key={row.expense.id} one={row.expense} view={view} nameOf={nameOf} onPress={() => setOpen(row.expense!)} />
        : <PaymentRow key={row.payment!.id} one={row.payment!} money={money} nameOf={nameOf} act={act} id={id} />)) : <T size={13} tone={color.muted}>{t('Nothing here yet.')}</T>)}

      {view.canChange && <SplitSettings chatID={id} view={view} act={(work) => act(work)} />}
      {!view.canChange && <T size={12} tone={color.muted}>{t('You left this chat. You can still see and settle your balance here.')}</T>}
      <T size={12} tone={color.faint}>{t('Huddle never moves money. Settle up notes how someone paid you back.')}</T>

      {!!bill && <BillSheet id={id} view={view} start={bill} close={() => setBill(undefined)} done={(next, words) => { setView(next); setBill(undefined); setOpen(undefined); setNote(t(words)); void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success); }} />}
      {!!settling && <SettleSheet id={id} view={view} start={settling} close={() => setSettling(undefined)} done={(next) => { setView(next); setSettling(undefined); setNote(t('Saved. They’ll get a notification.')); }} />}
      {!!open && <BillDetails one={open} view={view} nameOf={nameOf} close={() => setOpen(undefined)} edit={() => { setBill({ editing: open }); setOpen(undefined); }}
        remove={() => void act(() => app.aiServer!.removeSplit(id, open.id), 'Deleted. You can restore it from History.').then(() => setOpen(undefined)).catch(() => {})}
        restore={() => void act(() => app.aiServer!.restoreSplit(id, open.id), 'Restored.').then(() => setOpen(undefined)).catch(() => {})} />}
    </>
  );
}

/** "How much do I get back, and how much does each owe?", answered from Huddle's own math. */
function Answer({ view, nameOf, close }: { view: SplitsView; nameOf: (key: string) => string; close: () => void }) {
  const money = moneyIn(view.currency);
  return (
    <View style={[styles.box, { padding: 14, gap: 8 }]}>
      <View style={[styles.row, { gap: 8 }]}>
        <Icon name="sparkle" size={16} color={color.soft} />
        <T bold size={15} style={{ flex: 1 }}>{view.balance > 0 ? t('You get back {amount} in all.', { amount: money(view.balance) }) : view.balance < 0 ? t('You owe {amount} in all.', { amount: money(-view.balance) }) : t('You’re all settled up.')}</T>
        <PlainButton icon="close" label="Close" onPress={close} />
      </View>
      {view.debts.length ? view.debts.map((one) => <T key={`${one.from}-${one.to}`} size={14}>{`• ${t('{from} owes {to} {amount}', { from: nameOf(one.from), to: nameOf(one.to), amount: money(one.amount) })}`}</T>) : <T size={14} tone={color.soft}>{t('Nobody owes anything.')}</T>}
    </View>
  );
}

function BillRow({ one, view, nameOf, onPress }: { one: SplitExpense; view: SplitsView; nameOf: (key: string) => string; onPress: () => void }) {
  const money = moneyIn(view.currency);
  const mine = (one.paid[view.me] ?? 0) - (one.owe[view.me] ?? 0);
  const payers = Object.keys(one.paid);
  const isStruck = one.isSettled || !!one.deletedAt;
  return (
    <Pressable role="button" onPress={onPress} style={({ pressed }) => [styles.box, styles.row, { padding: 12, gap: 12 }, pressed && { backgroundColor: color.raised }]}>
      <T size={22}>{categoryEmoji[one.category] ?? '🧾'}</T>
      <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
        <T bold size={15} numberOfLines={1} style={isStruck && { textDecorationLine: 'line-through', color: color.muted }}>{one.title}</T>
        <T size={12} tone={color.muted} numberOfLines={1}>{[payers.length > 1 ? t('{count} people paid {amount}', { count: payers.length, amount: money(one.amount) }) : t('{name} paid {amount}', { name: nameOf(payers[0] ?? ''), amount: money(one.amount) }), one.deletedAt ? t('Deleted') : one.isSettled ? t('Settled') : one.repeat ? t(one.repeat === 'weekly' ? 'Every week' : 'Every month') : ''].filter(Boolean).join(' · ')}</T>
      </View>
      {!isStruck && !!mine && <View style={{ alignItems: 'flex-end' }}><T size={11} tone={color.muted}>{t(mine > 0 ? 'you get back' : 'you owe')}</T><T bold size={14} tone={mine > 0 ? green : red}>{money(Math.abs(mine))}</T></View>}
    </Pressable>
  );
}

function PaymentRow({ one, money, nameOf, act, id }: { one: SplitPayment; money: (cents: Cents) => string; nameOf: (key: string) => string; act: (work: () => Promise<SplitsView>, done?: string) => Promise<void>; id: string }) {
  const isOff = one.status !== 'ok';
  return (
    <View style={[styles.box, { padding: 12, gap: 8 }]}>
      <View style={[styles.row, { gap: 12 }]}>
        <T size={22}>✅</T>
        <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
          <T bold size={15} style={isOff && { textDecorationLine: 'line-through', color: color.muted }}>{t('{from} paid {to} {amount}', { from: nameOf(one.from), to: nameOf(one.to), amount: money(one.amount) })}</T>
          <T size={12} tone={color.muted}>{[t(howNames[one.how]), dayName(one.day), t('noted by {name}', { name: nameOf(one.by) }), one.status === 'rejected' ? t('Removed as not right') : one.status === 'unpaid' ? t('Marked not paid') : ''].filter(Boolean).join(' · ')}</T>
        </View>
      </View>
      {(one.canReject || one.canUnpay) && (
        <View style={[styles.row, { gap: 8 }]}>
          {one.canReject && <Button small label="Not right? Remove it" icon="close" finish="graphite" style={{ flex: 1 }} onPress={() => void act(() => app.aiServer!.rejectPayment(id, one.id), 'Removed. The balance is back.').catch(() => {})} />}
          {one.canUnpay && <Button small label="Not paid" icon="undo" finish="graphite" style={{ flex: 1 }} onPress={() => void act(() => app.aiServer!.unpayPayment(id, one.id), 'It’s owed again.').catch(() => {})} />}
        </View>
      )}
    </View>
  );
}

function SplitSettings({ chatID, view, act }: { chatID: string; view: SplitsView; act: (work: () => Promise<SplitsView>) => Promise<void> }) {
  const [showsCurrency, setShowsCurrency] = useState(false);
  return (
    <View style={[styles.box, { padding: 14, gap: 12 }]}>
      <Pressable role="button" onPress={() => setShowsCurrency(!showsCurrency)} style={[styles.row, { gap: 8 }]}>
        <T bold size={15} style={{ flex: 1 }}>{t('Currency')}</T>
        <T size={14} tone={color.soft}>{view.currency}</T>
        <Icon name={showsCurrency ? 'up' : 'down'} size={14} color={color.soft} />
      </Pressable>
      {showsCurrency && (
        <View style={[styles.row, { gap: 8, flexWrap: 'wrap' }]}>
          {currencies.map((one) => (
            <Pressable key={one} role="button" aria-selected={one === view.currency} onPress={() => void act(() => app.aiServer!.splitSettings(chatID, { currency: one })).catch(() => {})}
              style={[{ paddingHorizontal: 12, minHeight: 34, justifyContent: 'center', borderRadius: 17, borderWidth: 1, borderColor: one === view.currency ? color.white : color.line, backgroundColor: color.panel }]}>
              <T size={13} bold={one === view.currency}>{one}</T>
            </Pressable>
          ))}
        </View>
      )}
      {!view.isDirect && (
        <View style={[styles.row, { gap: 8 }]}>
          <View style={{ flex: 1 }}>
            <T bold size={15}>{t('Simplify debts')}</T>
            <T size={12} tone={color.muted}>{t('Fewer payments: if A owes B and B owes C, A pays C.')}</T>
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
  return (
    <Sheet title={one.title} close={close}>
      <T bold size={26}>{money(one.amount)}</T>
      <T size={13} tone={color.muted}>{[`${categoryEmoji[one.category]} ${t(one.category)}`, dayName(one.day), one.repeat ? t(one.repeat === 'weekly' ? 'Every week' : 'Every month') : ''].filter(Boolean).join(' · ')}</T>
      <T bold size={15}>{t('Paid by')}</T>
      {Object.entries(one.paid).map(([key, cents]) => <View key={key} style={[styles.row, { justifyContent: 'space-between' }]}><T size={15}>{nameOf(key)}</T><T size={15}>{money(cents)}</T></View>)}
      <T bold size={15}>{t('Split')}</T>
      {Object.entries(one.owe).map(([key, cents]) => <View key={key} style={[styles.row, { justifyContent: 'space-between' }]}><T size={15}>{nameOf(key)}</T><T size={15}>{money(cents)}</T></View>)}
      {!!one.items?.length && (
        <>
          <T bold size={15}>{t('Items')}</T>
          {one.items.map((item, i) => <T key={i} size={13} tone={color.soft}>{`${item.name} · ${money(item.price)}${item.people.length ? ` · ${item.people.map(nameOf).join(', ')}` : ` · ${t('everyone')}`}`}</T>)}
          {!!(one.tax || one.tip) && <T size={13} tone={color.soft}>{t('Tax and tip {amount}, split {how}', { amount: money((one.tax ?? 0) + (one.tip ?? 0)), how: t(one.extrasBy === 'share' ? 'by share' : 'equally') })}</T>}
        </>
      )}
      <T bold size={15}>{t('History')}</T>
      {one.history.map((step, i) => <T key={i} size={13} tone={color.muted}>{`${step.by} ${step.what} · ${new Date(step.at).toLocaleString(localeOf(app.language), { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })}`}</T>)}
      {one.canChange && (one.deletedAt ? <Button label="Restore" icon="undo" onPress={restore} /> : (
        <View style={[styles.row, { gap: 8 }]}>
          <Button label="Edit" icon="compose" onPress={edit} style={{ flex: 1 }} />
          <Button label="Delete" icon="trash" finish="graphite" onPress={remove} style={{ flex: 1 }} />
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
function BillSheet({ id, view, start, close, done }: { id: string; view: SplitsView; start: { draft?: BillDraft; editing?: SplitExpense; receipt?: Receipt }; close: () => void; done: (view: SplitsView, words: string) => void }) {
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
  const amount = centsOf(amountText) ?? 0;
  const payers = Object.keys(paid);
  const isSeveral = payers.length > 1;
  const nameOf = (key: string) => people.find((one) => one.key === key)?.name ?? t('Someone');
  const draft = (): BillDraft => ({
    title: title.trim(), category, day, amount,
    paid: isSeveral ? Object.fromEntries(payers.map((key) => [key, centsOf(paid[key] ?? '') ?? 0])) : { [payers[0] ?? view.me]: amount },
    people: inSplit, method,
    values: Object.fromEntries(inSplit.map((key) => [key, method === 'exact' ? centsOf(values[key] ?? '') ?? 0 : Number(values[key] ?? 0) || 0])),
    ...(method === 'items' && { items, tax: centsOf(taxText) ?? 0, tip: centsOf(tipText) ?? 0, extrasBy }),
    ...(repeat && { repeat }),
  });
  const preview = amount ? owedBy({ ...draft(), values: draft().values }) : undefined;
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
    setAsking(true); setProblem(undefined);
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
  const voice = useVoice({ begin: () => setSaid(''), heard: setSaid, submit: (words) => void change(words) });
  const toggle = (list: string[], key: string) => (list.includes(key) ? list.filter((one) => one !== key) : [...list, key]);
  const addGuest = () => {
    const name = guestName.trim().slice(0, 40);
    if (!name) return;
    const key = `new:${name}`;
    if (!people.some((one) => one.name.toLowerCase() === name.toLowerCase())) setGuests([...guests, { key, name, isMe: false, isGuest: true }]);
    setInSplit([...new Set([...inSplit, people.find((one) => one.name.toLowerCase() === name.toLowerCase())?.key ?? key])]);
    setGuestName('');
  };
  const field = { minHeight: 44, borderRadius: 12, borderWidth: 1, borderColor: color.fieldLine, backgroundColor: color.panel, paddingHorizontal: 14, fontSize: 16, color: color.white } as const;
  const chip = (isOn: boolean) => [{ paddingHorizontal: 12, minHeight: 36, justifyContent: 'center' as const, borderRadius: 18, borderWidth: 1, borderColor: isOn ? color.white : color.line, backgroundColor: isOn ? color.raised : color.panel }];
  const methods: [SplitMethod, string][] = [['equal', 'Equally'], ['exact', 'Amounts'], ['percent', '%'], ['shares', 'Shares'], ...(items.length ? [['items', 'Items'] as [SplitMethod, string]] : [])];
  const share = preview && 'owe' in preview ? preview.owe : {};
  return (
    <Sheet title={t(start.editing ? 'Edit bill' : 'Add a bill')} close={close}>
      {/* Say or type changes: "Ravi 20, Asha 15", "Ravi and I paid 60 and 40", "split it equally". */}
      <View style={[styles.row, { gap: 8 }]}>
        <TextInput value={said} onChangeText={setSaid} placeholder={t(voice.isListening ? 'Listening…' : 'Say or type: Ravi 20, Asha 15')} placeholderTextColor={color.faint} accessibilityLabel={t('Say or type the amounts')} keyboardAppearance="dark"
          returnKeyType="send" onSubmitEditing={() => void change(said)} style={[field, { flex: 1, borderRadius: 22 }]} />
        {said.trim() && !voice.isListening ? <RoundButton icon="send" label="Change the bill" finish="silver" disabled={isAsking} onPress={() => void change(said)} />
          : voice.isListening ? <Pressable role="button" accessibilityLabel={t('Stop listening')} onPress={voice.stop} style={[styles.center, { width: 44, height: 44, borderRadius: 22, backgroundColor: '#F5F5F7' }]}><AIWave size={4} tint="#000000" /></Pressable>
          : <RoundButton icon="wave" label="Say it" onPress={voice.start} disabled={isAsking} />}
      </View>
      {isAsking && <View style={[styles.row, { gap: 8 }]}><AIWave size={5} /><T size={13} tone={color.soft}>{t('Huddle AI is filling it in…')}</T></View>}
      {from && 'needsAmounts' in from && from.needsAmounts && <T size={13} tone={color.soft}>{t('Type how much each person had, or say it. Or tap Equally.')}</T>}

      <TextInput value={title} onChangeText={setTitle} placeholder={t('What was it for? Such as Dinner')} placeholderTextColor={color.faint} accessibilityLabel={t('What it was for')} maxLength={60} keyboardAppearance="dark" style={field} />
      <TextInput value={amountText} onChangeText={setAmountText} placeholder={t('Total, such as 40')} placeholderTextColor={color.faint} accessibilityLabel={t('Total')} keyboardType="decimal-pad" keyboardAppearance="dark" style={[field, { fontSize: 22, fontWeight: '700' }]} />
      <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ flexGrow: 0 }} contentContainerStyle={{ gap: 8 }}>
        {splitCategories.map((one) => <Pressable key={one} role="button" aria-selected={category === one} onPress={() => setCategory(one)} style={chip(category === one)}><T size={13} bold={category === one}>{`${categoryEmoji[one]} ${t(one)}`}</T></Pressable>)}
      </ScrollView>
      <View style={[styles.row, { gap: 8 }]}>
        {[todayKey(), yesterdayKey()].map((one) => <Pressable key={one} role="button" aria-selected={day === one} onPress={() => setDay(one)} style={chip(day === one)}><T size={13} bold={day === one}>{dayName(one)}</T></Pressable>)}
        {day !== todayKey() && day !== yesterdayKey() && <View style={chip(true)}><T size={13} bold>{dayName(day)}</T></View>}
      </View>

      <T bold size={15}>{t('Paid by')}</T>
      <View style={[styles.row, { gap: 8, flexWrap: 'wrap' }]}>
        {people.map((one) => (
          <Pressable key={one.key} role="button" aria-selected={payers.includes(one.key)} onPress={() => setPaid(isSeveral ? (payers.includes(one.key) && payers.length > 1 ? Object.fromEntries(Object.entries(paid).filter(([key]) => key !== one.key)) : { ...paid, [one.key]: paid[one.key] ?? '' }) : { [one.key]: '' })} style={chip(payers.includes(one.key))}>
            <T size={13} bold={payers.includes(one.key)}>{one.name}</T>
          </Pressable>
        ))}
      </View>
      <Pressable role="switch" aria-checked={isSeveral} onPress={() => setPaid(isSeveral ? { [payers[0] ?? view.me]: '' } : { ...paid, ...(payers.includes(view.me) ? {} : { [view.me]: '' }) })} style={[styles.row, { gap: 8 }]}>
        <Switch value={isSeveral} onValueChange={() => setPaid(isSeveral ? { [payers[0] ?? view.me]: '' } : { ...paid, [people.find((one) => !payers.includes(one.key))?.key ?? view.me]: '' })} accessibilityLabel={t('More than one person paid')} />
        <T size={14} tone={color.soft}>{t('More than one person paid')}</T>
      </Pressable>
      {isSeveral && payers.map((key) => (
        <View key={key} style={[styles.row, { gap: 8 }]}>
          <T size={15} style={{ flex: 1 }}>{nameOf(key)}</T>
          <TextInput value={paid[key]} onChangeText={(text) => setPaid({ ...paid, [key]: text })} placeholder="0" placeholderTextColor={color.faint} keyboardType="decimal-pad" accessibilityLabel={t('{name} paid', { name: nameOf(key) })} keyboardAppearance="dark" style={[field, { width: 110, textAlign: 'right' }]} />
        </View>
      ))}

      <T bold size={15}>{t('Split between')}</T>
      <View style={[styles.row, { gap: 8, flexWrap: 'wrap' }]}>
        {people.map((one) => <Pressable key={one.key} role="checkbox" aria-checked={inSplit.includes(one.key)} onPress={() => setInSplit(toggle(inSplit, one.key))} style={chip(inSplit.includes(one.key))}><T size={13} bold={inSplit.includes(one.key)}>{`${inSplit.includes(one.key) ? '✓ ' : ''}${one.name}${one.isGuest ? ` (${t('not on Huddle')})` : ''}`}</T></Pressable>)}
      </View>
      <View style={[styles.row, { gap: 8 }]}>
        <TextInput value={guestName} onChangeText={setGuestName} placeholder={t('Add someone not on Huddle')} placeholderTextColor={color.faint} accessibilityLabel={t('Add someone not on Huddle')} maxLength={40} keyboardAppearance="dark" returnKeyType="done" onSubmitEditing={addGuest} style={[field, { flex: 1 }]} />
        <RoundButton icon="plus" label="Add person" onPress={addGuest} disabled={!guestName.trim()} />
      </View>

      <View style={[styles.row, { gap: 8, flexWrap: 'wrap' }]}>
        {methods.map(([one, label]) => <Pressable key={one} role="tab" aria-selected={method === one} onPress={() => setMethod(one)} style={chip(method === one)}><T size={13} bold={method === one}>{t(label)}</T></Pressable>)}
      </View>
      {method === 'items' ? (
        <View style={{ gap: 10 }}>
          <T size={12} tone={color.muted}>{t('Tap who had each item. Anything nobody tapped is shared by everyone.')}</T>
          {items.map((item, i) => (
            <View key={i} style={[styles.box, { padding: 10, gap: 8 }]}>
              <View style={[styles.row, { justifyContent: 'space-between' }]}><T size={14} bold style={{ flex: 1 }}>{item.name}</T><T size={14}>{money(item.price)}</T></View>
              <View style={[styles.row, { gap: 6, flexWrap: 'wrap' }]}>
                {people.filter((one) => inSplit.includes(one.key)).map((one) => <Pressable key={one.key} role="checkbox" aria-checked={item.people.includes(one.key)} onPress={() => setItems(items.map((old, j) => (j === i ? { ...old, people: toggle(old.people, one.key) } : old)))} style={chip(item.people.includes(one.key))}><T size={12} bold={item.people.includes(one.key)}>{one.name}</T></Pressable>)}
              </View>
            </View>
          ))}
          <View style={[styles.row, { gap: 8 }]}>
            <TextInput value={taxText} onChangeText={setTaxText} placeholder={t('Tax')} placeholderTextColor={color.faint} keyboardType="decimal-pad" accessibilityLabel={t('Tax')} keyboardAppearance="dark" style={[field, { flex: 1 }]} />
            <TextInput value={tipText} onChangeText={setTipText} placeholder={t('Tip')} placeholderTextColor={color.faint} keyboardType="decimal-pad" accessibilityLabel={t('Tip')} keyboardAppearance="dark" style={[field, { flex: 1 }]} />
          </View>
          <View style={[styles.row, { gap: 8 }]}>
            <Switch value={extrasBy === 'share'} onValueChange={(value) => setExtrasBy(value ? 'share' : 'equal')} accessibilityLabel={t('Split tax and tip by what each person had')} />
            <T size={14} tone={color.soft} style={{ flex: 1 }}>{t(extrasBy === 'share' ? 'Tax and tip by what each person had' : 'Tax and tip split equally')}</T>
          </View>
        </View>
      ) : method !== 'equal' && (
        <View style={{ gap: 8 }}>
          {inSplit.map((key) => (
            <View key={key} style={[styles.row, { gap: 8 }]}>
              <T size={15} style={{ flex: 1 }}>{nameOf(key)}</T>
              <TextInput value={values[key] ?? ''} onChangeText={(text) => setValues({ ...values, [key]: text })} placeholder={method === 'percent' ? '%' : method === 'shares' ? '1' : '0'} placeholderTextColor={color.faint}
                keyboardType="decimal-pad" accessibilityLabel={t('{name}’s part', { name: nameOf(key) })} keyboardAppearance="dark" style={[field, { width: 110, textAlign: 'right' }]} />
            </View>
          ))}
        </View>
      )}
      {/* Each person's share, worked out as you type. */}
      {!!Object.keys(share).length && (
        <View style={[styles.box, { padding: 12, gap: 4 }]}>
          {Object.entries(share).map(([key, cents]) => <View key={key} style={[styles.row, { justifyContent: 'space-between' }]}><T size={14} tone={color.soft}>{nameOf(key)}</T><T size={14} bold>{money(cents)}</T></View>)}
        </View>
      )}
      {preview && 'problem' in preview && <T size={13} tone={color.soft}>{t(preview.problem)}</T>}

      <View style={[styles.row, { gap: 8 }]}>
        {([undefined, 'weekly', 'monthly'] as const).map((one) => <Pressable key={one ?? 'once'} role="radio" aria-checked={repeat === one} onPress={() => setRepeat(one)} style={chip(repeat === one)}><T size={13} bold={repeat === one}>{t(one === 'weekly' ? 'Every week' : one === 'monthly' ? 'Every month' : 'Once')}</T></Pressable>)}
      </View>
      {!!problem && <T size={13} tone={color.dangerText}>{problem}</T>}
      <Button label={isSaving ? 'Saving…' : start.editing ? 'Save' : 'Add'} icon="check" disabled={isSaving || !amount || !title.trim()} onPress={() => void save()} />
    </Sheet>
  );
}

/** Settle up: who paid whom, how much and how. Huddle only notes it; the other person is told and can remove it. */
function SettleSheet({ id, view, start, close, done }: { id: string; view: SplitsView; start: { from?: string; to?: string; amount?: Cents; how?: PaidHow }; close: () => void; done: (view: SplitsView) => void }) {
  const money = moneyIn(view.currency);
  const others = view.people.filter((one) => !one.isMe);
  const [other, setOther] = useState(start.from && start.from !== view.me ? start.from : start.to && start.to !== view.me ? start.to : others[0]?.key);
  const [isTheyPaid, setTheyPaid] = useState(start.to ? start.to === view.me : true);
  const owed = view.debts.find((one) => (isTheyPaid ? one.from === other && one.to === view.me : one.from === view.me && one.to === other))?.amount;
  const [amountText, setAmountText] = useState(typed(start.amount ?? owed));
  const [how, setHow] = useState<PaidHow>(start.how ?? 'cash');
  const [problem, setProblem] = useState<string>();
  const [isSaving, setSaving] = useState(false);
  const amount = centsOf(amountText) ?? 0;
  const nameOf = (key?: string) => { const one = view.people.find((person: SplitPerson) => person.key === key); return one ? (one.isGuest ? t('{name} (not on Huddle)', { name: one.name }) : one.name) : ''; };
  const save = async () => {
    if (!other || !amount) return;
    setSaving(true); setProblem(undefined);
    try { done(await app.aiServer!.settleSplit({ id, from: isTheyPaid ? other : view.me, to: isTheyPaid ? view.me : other, amount, how })); } catch (error) { setProblem(problemText(error)); } finally { setSaving(false); }
  };
  const chip = (isOn: boolean) => [{ paddingHorizontal: 12, minHeight: 38, justifyContent: 'center' as const, borderRadius: 19, borderWidth: 1, borderColor: isOn ? color.white : color.line, backgroundColor: isOn ? color.raised : color.panel }];
  return (
    <Sheet title={t('Settle up')} close={close}>
      <View style={[styles.row, { gap: 8 }]}>
        <Pressable role="radio" aria-checked={isTheyPaid} onPress={() => setTheyPaid(true)} style={[chip(isTheyPaid), { flex: 1, alignItems: 'center' }]}><T size={14} bold={isTheyPaid}>{t('They paid me')}</T></Pressable>
        <Pressable role="radio" aria-checked={!isTheyPaid} onPress={() => setTheyPaid(false)} style={[chip(!isTheyPaid), { flex: 1, alignItems: 'center' }]}><T size={14} bold={!isTheyPaid}>{t('I paid them')}</T></Pressable>
      </View>
      <View style={[styles.row, { gap: 8, flexWrap: 'wrap' }]}>
        {others.map((one) => <Pressable key={one.key} role="radio" aria-checked={other === one.key} onPress={() => { setOther(one.key); const due = view.debts.find((debt) => (isTheyPaid ? debt.from === one.key && debt.to === view.me : debt.from === view.me && debt.to === one.key)); setAmountText(typed(due?.amount)); }} style={chip(other === one.key)}><T size={13} bold={other === one.key}>{nameOf(one.key)}</T></Pressable>)}
      </View>
      {!!other && <T size={13} tone={color.soft}>{owed ? t(isTheyPaid ? '{name} owes you {amount}' : 'You owe {name} {amount}', { name: nameOf(other), amount: money(owed) }) : t('Nothing owed between you right now.')}</T>}
      <TextInput value={amountText} onChangeText={setAmountText} placeholder={t('Amount')} placeholderTextColor={color.faint} keyboardType="decimal-pad" accessibilityLabel={t('Amount')} keyboardAppearance="dark"
        style={{ minHeight: 50, borderRadius: 12, borderWidth: 1, borderColor: color.fieldLine, backgroundColor: color.panel, paddingHorizontal: 14, fontSize: 22, fontWeight: '700', color: color.white }} />
      <T bold size={15}>{t('How')}</T>
      <View style={[styles.row, { gap: 8 }]}>
        {(['cash', 'online', 'other'] as const).map((one) => <Pressable key={one} role="radio" aria-checked={how === one} onPress={() => setHow(one)} style={[chip(how === one), { flex: 1, alignItems: 'center' }]}><T size={13} bold={how === one}>{t(howNames[one])}</T></Pressable>)}
      </View>
      {!!problem && <T size={13} tone={color.dangerText}>{problem}</T>}
      <Button label={isSaving ? 'Saving…' : 'Save'} icon="check" disabled={isSaving || !amount || !other} onPress={() => void save()} />
      <T size={12} tone={color.muted}>{t('{name} gets a notification and can remove it if it’s not right.', { name: nameOf(other) || t('They') })}</T>
    </Sheet>
  );
}

/** You → Splits: the balance with each person across every chat, and every bill day by day. */
export function MySplitsPage() {
  useApp();
  const [mine, setMine] = useState<MySplits>();
  const [problem, setProblem] = useState<string>();
  useEffect(() => { void app.aiServer!.mySplits().then(setMine, (error) => setProblem(problemText(error))); }, []);
  if (!mine) return problem ? <T tone={color.dangerText}>{problem}</T> : <AIWave />;
  const days = [...new Set(mine.days.map((one) => one.day))];
  return (
    <>
      {mine.isMixed ? <T size={13} tone={color.muted}>{t('Your chats use different currencies, so each is shown on its own.')}</T> : <Total cents={mine.total} currency={mine.currency} />}
      {!!mine.people.length && <T bold size={17}>{t('People')}</T>}
      {mine.people.map((row, i) => (
        <View key={i} style={[styles.box, { padding: 12, gap: 6 }]}>
          <View style={[styles.row, { gap: 8 }]}>
            <T bold size={15} style={{ flex: 1 }}>{row.isGuest ? t('{name} (not on Huddle)', { name: row.name }) : row.name}</T>
            {!mine.isMixed && <T bold size={15} tone={row.amount > 0 ? green : red}>{`${row.amount > 0 ? t('owes you') : t('you owe')} ${moneyIn(mine.currency)(Math.abs(row.amount))}`}</T>}
          </View>
          {row.chats.map((chat) => (
            <Pressable key={chat.id} role="button" onPress={() => app.openGroupPage({ name: 'splits', id: chat.id })} style={[styles.row, { gap: 8 }]}>
              <T size={13} tone={color.muted} style={{ flex: 1 }}>{chat.name}</T>
              <T size={13} tone={chat.amount > 0 ? green : red}>{moneyIn(chat.currency)(Math.abs(chat.amount))}</T>
              <Icon name="next" size={12} color={color.faint} />
            </Pressable>
          ))}
        </View>
      ))}
      {!mine.days.length && <T size={14} tone={color.muted} style={{ textAlign: 'center' }}>{t('No bills yet. Open a chat and tap Splits, or type “I paid 40 for pizza”.')}</T>}
      {days.map((day) => (
        <View key={day} style={{ gap: 8 }}>
          <T bold size={15}>{dayName(day)}</T>
          {mine.days.filter((one) => one.day === day).map((one, i) => (
            <Pressable key={i} role="button" onPress={() => app.openGroupPage({ name: 'splits', id: one.chat })} style={({ pressed }) => [styles.box, styles.row, { padding: 12, gap: 12 }, pressed && { backgroundColor: color.raised }]}>
              <T size={20}>{one.kind === 'payment' ? '✅' : categoryEmoji[one.category ?? 'Other']}</T>
              <View style={{ flex: 1, minWidth: 0 }}>
                <T bold size={14} numberOfLines={1}>{one.kind === 'payment' ? one.title.replace(/^You paid you$/, '') : one.title}</T>
                <T size={12} tone={color.muted} numberOfLines={1}>{[one.chatName, one.kind === 'expense' ? t('{name} paid {amount}', { name: (one.paidBy ?? []).map((name) => (name === 'You' ? t('You') : name)).join(', '), amount: moneyIn(one.currency)(one.amount) }) : t(howNames[one.how ?? 'other'])].join(' · ')}</T>
              </View>
              {!!one.mine && one.kind === 'expense' && <T bold size={14} tone={one.mine > 0 ? green : red}>{`${one.mine > 0 ? '+' : '−'}${moneyIn(one.currency)(Math.abs(one.mine))}`}</T>}
            </Pressable>
          ))}
        </View>
      ))}
    </>
  );
}

/** The small offer above the chat box after "I paid 40 for pizza". */
export function SplitOffer({ amount, title, currency, add, close, isAdding }: { amount: Cents; title: string; currency?: string; add: () => void; close: () => void; isAdding: boolean }) {
  const insets = useSafeAreaInsets();
  return (
    <View style={[styles.row, { gap: 10, marginBottom: 6, padding: 10, paddingLeft: 14, borderRadius: 16, backgroundColor: '#1C1C1E', borderWidth: 1, borderColor: '#FFFFFF17', marginHorizontal: insets.left }]}>
      <Icon name="receipt" size={16} color={color.soft} />
      <T size={14} style={{ flex: 1 }} numberOfLines={2}>{t('Add {amount} {title} to Splits?', { amount: currency ? moneyOf(amount, currency, localeOf(app.language)) : typed(amount), title })}</T>
      {isAdding ? <AIWave size={4} /> : <Button small label="Add" onPress={add} />}
      <PlainButton icon="close" label="No thanks" onPress={close} />
    </View>
  );
}

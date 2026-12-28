// Charity lives: the host picks a charity before going live, fans see the goal and give. TEST MODE until a charity
// donation partner (such as Every.org) is set up: the charities are made up, giving is pretend, and no money moves.
// With a partner, Donate opens the partner's own page in Safari, where Apple Pay works, and Huddle never holds the money.
import * as Haptics from 'expo-haptics';
import { useState } from 'react';
import { Pressable, Switch, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { charityCauses, charityTestMode, donationAmounts, donationMost, testCharities } from '../core/charity.ts';
import { t } from '../core/language.ts';
import { flagOf } from '../core/movieTalk.ts';
import { T, styles } from '../ui/kit.tsx';
import { SwipeSheet } from '../ui/SwipeSheet.tsx';
import { color } from '../ui/theme.ts';
import { talkFetch } from './MovieTalk.tsx';

const tint = '#FF375F';
const causeEmoji: Record<string, string> = { Children: '🧒', Health: '🩺', Animals: '🐾', Education: '📚', 'Disaster relief': '🆘', Environment: '🌱' };

/** A live's charity as the server shows it. */
export type CharityView = { id: string; name: string; cause: string; country: string; goal: number | null; why: string | null; raised: number; donors: number;
  isPaused: boolean; isTest: boolean; topDonors: { name: string; amount: number }[] };

/** The small TEST mark on anything pretend. */
export function TestBadge() {
  if (!charityTestMode) return null;
  return (
    <View style={{ paddingHorizontal: 6, height: 18, borderRadius: 5, justifyContent: 'center', backgroundColor: '#F5C451' }}>
      <T bold size={10} tone="#000000" style={{ letterSpacing: 0.6 }}>{t('TEST')}</T>
    </View>
  );
}

/** Pick a charity from the list, by cause. */
export function CharityPicker({ picked, pick, close }: { picked?: string; pick: (id: string) => void; close: () => void }) {
  const insets = useSafeAreaInsets();
  const [cause, setCause] = useState<string>();
  const shown = testCharities.filter((one) => !cause || one.cause === cause);
  return (
    <SwipeSheet close={close} header={
      <View style={{ paddingHorizontal: 18, paddingTop: 6, paddingBottom: 10, gap: 4 }}>
        <View style={[styles.row, { gap: 8 }]}><T bold size={18}>{t('Pick a charity')}</T><TestBadge /></View>
        <T size={13} tone={color.muted}>{charityTestMode ? t('Test mode: these charities are made up and no money moves.') : t('Registered charities only. Every dollar goes to the charity.')}</T>
      </View>
    }>
      <View style={{ paddingHorizontal: 14, paddingBottom: insets.bottom + 16, gap: 12 }}>
        <View style={[styles.row, { gap: 6, flexWrap: 'wrap' }]}>
          {[undefined, ...charityCauses].map((one) => {
            const isOn = cause === one;
            return (
              <Pressable key={one ?? 'all'} role="radio" aria-checked={isOn} onPress={() => { void Haptics.selectionAsync(); setCause(one); }}
                style={{ height: 32, paddingHorizontal: 12, borderRadius: 16, justifyContent: 'center', borderWidth: 1, borderColor: isOn ? '#F5F5F7' : color.edge, backgroundColor: isOn ? '#F5F5F7' : 'transparent' }}>
                <T bold size={13} tone={isOn ? '#000000' : color.white}>{one ? `${causeEmoji[one]} ${t(one)}` : t('All')}</T>
              </Pressable>
            );
          })}
        </View>
        <View style={{ borderRadius: 16, borderWidth: 1, borderColor: color.edge, backgroundColor: color.card }}>
          {shown.map((one, i) => (
            <Pressable key={one.id} role="radio" aria-checked={picked === one.id} onPress={() => { void Haptics.selectionAsync(); pick(one.id); }}
              style={({ pressed }) => [styles.row, { gap: 12, padding: 14, borderTopWidth: i ? 0.5 : 0, borderColor: '#FFFFFF1F', backgroundColor: pressed ? '#FFFFFF0F' : 'transparent' }]}>
              <View style={[styles.center, { width: 40, height: 40, borderRadius: 12, backgroundColor: '#FFFFFF14' }]}><T size={20}>{causeEmoji[one.cause]}</T></View>
              <View style={{ flex: 1, gap: 2 }}>
                <T bold size={15} numberOfLines={1}>{one.name}</T>
                <T size={12} tone={color.muted}>{`${t(one.cause)} · ${flagOf(one.country)} · ✓ ${t('Registered charity')}`}</T>
              </View>
              {picked === one.id && <T bold size={18} tone={tint}>✓</T>}
            </Pressable>
          ))}
        </View>
      </View>
    </SwipeSheet>
  );
}

/** The charity, the goal and how much is raised, at the top of a charity live, with Donate for fans. */
export function CharityBar({ charity, canDonate, onDonate }: { charity: CharityView; canDonate: boolean; onDonate: () => void }) {
  // Small by default so the video stays clear; tap it to read the charity and the host's note.
  const [isOpen, setOpen] = useState(false);
  const part = charity.goal ? Math.min(1, charity.raised / charity.goal) : undefined;
  const amount = charity.goal ? t('${raised} of ${goal}', { raised: charity.raised.toLocaleString(), goal: charity.goal.toLocaleString() })
    : t('${raised} raised', { raised: charity.raised.toLocaleString() });
  return (
    <Pressable role="button" accessibilityLabel={t('Raising money for {charity}', { charity: charity.name })} onPress={() => setOpen((before) => !before)}
      style={{ alignSelf: 'flex-start', maxWidth: '86%', gap: 6, paddingVertical: 6, paddingLeft: 10, paddingRight: canDonate && !charity.isPaused ? 4 : 12, borderRadius: 18, backgroundColor: '#00000080', borderWidth: 0.5, borderColor: '#FFFFFF33' }}>
      <View style={[styles.row, { gap: 7 }]}>
        <T size={13}>{causeEmoji[charity.cause] ?? '❤️'}</T>
        <View style={{ gap: 3, minWidth: 0, flexShrink: 1 }}>
          <T bold size={12} numberOfLines={1}>{amount}</T>
          {part !== undefined && (
            <View style={{ width: 96, height: 3, borderRadius: 2, backgroundColor: '#FFFFFF26', overflow: 'hidden' }}>
              <View style={{ width: `${Math.max(part * 100, 3)}%`, height: 3, borderRadius: 2, backgroundColor: part >= 1 ? '#30D158' : tint }} />
            </View>
          )}
        </View>
        {charity.isTest && <TestBadge />}
        {canDonate && !charity.isPaused && (
          <Pressable role="button" onPress={() => { void Haptics.selectionAsync(); onDonate(); }}
            style={({ pressed }) => [styles.center, { height: 26, paddingHorizontal: 11, borderRadius: 13, backgroundColor: pressed ? '#C92E4D' : tint }]}>
            <T bold size={12}>{t('Donate')}</T>
          </Pressable>
        )}
      </View>
      {isOpen && (
        <View style={{ gap: 3, paddingRight: 8, paddingBottom: 2 }}>
          <T bold size={12}>{t('Raising money for {charity}', { charity: charity.name })}</T>
          <T size={11} tone="#FFFFFFB3">{t('{count} donors', { count: String(charity.donors) })}</T>
          {!!charity.why && <T size={12} tone="#FFFFFFCC" style={{ fontStyle: 'italic' }}>{`“${charity.why}”`}</T>}
        </View>
      )}
      {charity.isPaused && <T size={11} tone="#F5C451">{t('Donations are paused while Huddle checks a report.')}</T>}
    </Pressable>
  );
}

/** Give to the live's charity: an amount, your name or anonymous. Pretend in test mode. */
export function DonateSheet({ hostId, charity, close, onGiven }: { hostId: string; charity: CharityView; close: () => void; onGiven?: () => void }) {
  const insets = useSafeAreaInsets();
  const [amount, setAmount] = useState<number>(10);
  const [own, setOwn] = useState('');
  const [isAnonymous, setAnonymous] = useState(false);
  const [isSending, setSending] = useState(false);
  const [problem, setProblem] = useState<string>();
  const [given, setGiven] = useState<number>();
  const chosen = own ? Number(own) : amount;

  const give = async () => {
    if (isSending) return;
    setSending(true); setProblem(undefined);
    try {
      const response = await talkFetch(`live/donate/${encodeURIComponent(hostId)}`, { method: 'POST', body: JSON.stringify({ amount: chosen, anonymous: isAnonymous }) });
      const answer = (await response.json()) as { error?: string };
      if (response.ok) { void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success); setGiven(chosen); onGiven?.(); }
      else setProblem(t(answer.error ?? 'Something went wrong. Try again.'));
    } catch { setProblem(t('Something went wrong. Try again.')); }
    setSending(false);
  };

  return (
    <SwipeSheet close={close} avoidsKeyboard header={
      <View style={{ paddingHorizontal: 18, paddingTop: 6, paddingBottom: 10, gap: 4 }}>
        <View style={[styles.row, { gap: 8 }]}><T bold size={18}>{t('Donate')}</T>{charity.isTest && <TestBadge />}</View>
        <T size={13} tone={color.muted} numberOfLines={1}>{`${causeEmoji[charity.cause] ?? '❤️'} ${charity.name}`}</T>
      </View>
    }>
      <View style={{ paddingHorizontal: 16, paddingBottom: insets.bottom + 16, gap: 14 }}>
        {given ? (
          <View style={[styles.center, { gap: 8, paddingVertical: 18 }]}>
            <T size={44}>💖</T>
            <T bold size={18}>{t('Thank you for giving ${amount}', { amount: given.toLocaleString() })}</T>
            <T size={13} tone={color.muted} style={{ textAlign: 'center' }}>{charity.isTest ? t('Test mode: no money moved.') : t('Your receipt comes from the charity’s donation partner by email.')}</T>
            <Pressable role="button" onPress={close} style={({ pressed }) => [styles.center, { marginTop: 8, height: 46, alignSelf: 'stretch', borderRadius: 23, backgroundColor: pressed ? '#C7C7CC' : '#F5F5F7' }]}>
              <T bold size={15} tone="#000000">{t('Done')}</T>
            </Pressable>
          </View>
        ) : (
          <>
            <View style={{ flexDirection: 'row', gap: 8 }}>
              {donationAmounts.map((one) => {
                const isOn = !own && amount === one;
                return (
                  <Pressable key={one} role="radio" aria-checked={isOn} onPress={() => { void Haptics.selectionAsync(); setAmount(one); setOwn(''); }}
                    style={[styles.center, { flex: 1, height: 52, borderRadius: 14, borderWidth: 1, borderColor: isOn ? '#F5F5F7' : color.edge, backgroundColor: isOn ? '#F5F5F7' : color.card }]}>
                    <T bold size={17} tone={isOn ? '#000000' : color.white}>{`$${one}`}</T>
                  </Pressable>
                );
              })}
            </View>
            <View style={[styles.row, { gap: 8, height: 48, paddingHorizontal: 14, borderRadius: 14, borderWidth: 1, borderColor: own ? '#F5F5F7' : color.edge, backgroundColor: color.card }]}>
              <T bold size={17} tone={color.muted}>$</T>
              <TextInput value={own} onChangeText={(value) => setOwn(value.replace(/\D/g, '').slice(0, 5))} keyboardType="number-pad" placeholder={t('Other amount')} placeholderTextColor={color.faint}
                keyboardAppearance="dark" accessibilityLabel={t('Other amount')} style={{ flex: 1, color: color.white, fontSize: 17, fontWeight: '700' }} />
            </View>
            <View style={[styles.row, { gap: 12 }]}>
              <View style={{ flex: 1, gap: 2 }}>
                <T bold size={14}>{t('Give anonymously')}</T>
                <T size={12} tone={color.muted}>{isAnonymous ? t('Shown as “Someone”. The host won’t see your name.') : t('Your name shows in the chat and top donors.')}</T>
              </View>
              <Switch value={isAnonymous} onValueChange={setAnonymous} accessibilityLabel={t('Give anonymously')} />
            </View>
            {!!problem && <T size={13} tone="#FF6961">{problem}</T>}
            <Pressable role="button" disabled={isSending || !chosen || chosen > donationMost} onPress={() => void give()}
              style={({ pressed }) => [styles.center, { height: 52, borderRadius: 26, backgroundColor: pressed ? '#C92E4D' : tint, opacity: isSending || !chosen || chosen > donationMost ? 0.5 : 1 }]}>
              <T bold size={16}>{charity.isTest ? t('Donate ${amount} (test)', { amount: (chosen || 0).toLocaleString() }) : t('Donate ${amount}', { amount: (chosen || 0).toLocaleString() })}</T>
            </Pressable>
            <T size={12} tone={color.faint} style={{ textAlign: 'center', lineHeight: 17 }}>
              {charity.isTest ? t('Test mode: the charity is made up and no money moves.') : t('You pay the charity’s donation partner directly. Huddle keeps nothing and never sees your card.')}
            </T>
          </>
        )}
      </View>
    </SwipeSheet>
  );
}

// Charity lives: the host picks a charity before going live, fans see the goal and give. TEST MODE until the charity
// donation partner's key is on Huddle's server: the charities are made up, giving is pretend, and no money moves.
// With the partner (Every.org, for US charities), the host searches real charities, and Donate opens the partner's own
// page in Safari, where Apple Pay works. Huddle never holds the money, and a gift shows once the partner confirms it.
import * as Haptics from 'expo-haptics';
import { Image } from 'expo-image';
import { useEffect, useState } from 'react';
import { Linking, Pressable, Switch, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { charityCauses, donationAmounts, donationMost, type Charity } from '../core/charity.ts';
import { homeCountry } from './LiveConnect.tsx';
import { AIWave } from '../ui/AIWave.tsx';
import { t } from '../core/language.ts';
import { flagOf } from '../core/movieTalk.ts';
import { Icon } from '../ui/icons.tsx';
import { T, styles } from '../ui/kit.tsx';
import { SwipeSheet } from '../ui/SwipeSheet.tsx';
import { color } from '../ui/theme.ts';
import { talkFetch } from './MovieTalk.tsx';

const tint = '#FF375F';
const causeEmoji: Record<string, string> = { Children: '🧒', Health: '🩺', Animals: '🐾', Education: '📚', 'Disaster relief': '🆘', Environment: '🌱' };

/** A live's charity as the server shows it. */
export type CharityView = { id: string; name: string; cause: string | null; country: string; ein: string | null; logo: string | null; website: string | null;
  goal: number | null; why: string | null; raised: number; donors: number; isPaused: boolean; isTest: boolean; partner: string | null; isStaging?: boolean;
  topDonors: { name: string; amount: number }[] };

/** The charity's logo, or its cause's emoji, or a heart. */
export function CharityMark({ charity, size = 40 }: { charity: { logo?: string | null; cause?: string | null }; size?: number }) {
  return (
    <View style={[styles.center, { width: size, height: size, borderRadius: size * 0.3, overflow: 'hidden', backgroundColor: charity.logo ? '#FFFFFF' : '#FFFFFF14' }]}>
      {charity.logo ? <Image source={{ uri: charity.logo }} contentFit="contain" style={{ width: size - 6, height: size - 6 }} accessibilityIgnoresInvertColors />
        : <T size={size / 2}>{(charity.cause && causeEmoji[charity.cause]) || '❤️'}</T>}
    </View>
  );
}

/** The small TEST mark on anything pretend, or with test cards on the partner's practice site. */
export function TestBadge({ isTest = true }: { isTest?: boolean }) {
  if (!isTest) return null;
  return (
    <View style={{ paddingHorizontal: 6, height: 18, borderRadius: 5, justifyContent: 'center', backgroundColor: '#F5C451' }}>
      <T bold size={10} tone="#000000" style={{ letterSpacing: 0.6 }}>{t('TEST')}</T>
    </View>
  );
}

type CharityList = { charities: Charity[]; isTest: boolean; partner: string | null; isStaging?: boolean; isOpen: boolean };

/** Pick a charity: the made-up ones by cause in test mode, else a search of the partner's registered charities. */
export function CharityPicker({ picked, pick, close }: { picked?: string; pick: (charity: Charity, isTest: boolean) => void; close: () => void }) {
  const insets = useSafeAreaInsets();
  const [cause, setCause] = useState<string>();
  const [words, setWords] = useState('');
  const [list, setList] = useState<CharityList>();
  const [problem, setProblem] = useState<string>();
  const [isLooking, setLooking] = useState(true);
  useEffect(() => {
    let isDone = false;
    // A short wait after typing, so each letter isn't a search.
    const timer = setTimeout(() => void (async () => {
      setLooking(true);
      try {
        const response = await talkFetch(`live/charities?q=${encodeURIComponent(words.trim())}&country=${homeCountry() ?? ''}`);
        const answer = (await response.json()) as CharityList & { error?: string };
        if (isDone) return;
        if (response.ok) { setList(answer); setProblem(undefined); } else setProblem(t(answer.error ?? 'Something went wrong. Try again.'));
      } catch { if (!isDone) setProblem(t('Something went wrong. Try again.')); }
      if (!isDone) setLooking(false);
    })(), words ? 450 : 0);
    return () => { isDone = true; clearTimeout(timer); };
  }, [words]);
  const isTest = list?.isTest ?? true;
  const shown = (list?.charities ?? []).filter((one) => !isTest || !cause || one.cause === cause);
  return (
    <SwipeSheet close={close} avoidsKeyboard header={
      <View style={{ paddingHorizontal: 18, paddingTop: 6, paddingBottom: 10, gap: 4 }}>
        <View style={[styles.row, { gap: 8 }]}><T bold size={18}>{t('Pick a charity')}</T><TestBadge isTest={isTest || !!list?.isStaging} /></View>
        <T size={13} tone={color.muted}>{isTest ? t('Test mode: these charities are made up and no money moves.')
          : list?.isStaging ? t('Real US charities from {partner}. Practice mode: test cards only, no money moves.', { partner: list.partner ?? '' })
          : t('Registered US charities from {partner}. Every dollar goes to the charity.', { partner: list?.partner ?? '' })}</T>
      </View>
    }>
      <View style={{ paddingHorizontal: 14, paddingBottom: insets.bottom + 16, gap: 12 }}>
        {list && !list.isOpen ? (
          <View style={[styles.center, { gap: 8, paddingVertical: 24 }]}>
            <T size={36}>🌍</T>
            <T bold size={16}>{t('Charity lives are coming soon in your country.')}</T>
            <T size={13} tone={color.muted} style={{ textAlign: 'center', lineHeight: 18 }}>{t('Huddle is finding a donation partner for charities where you live. You can still give on charity lives from other countries.')}</T>
          </View>
        ) : (
          <>
            {!isTest && (
              <View style={[styles.row, { gap: 8, height: 46, paddingHorizontal: 14, borderRadius: 14, borderWidth: 1, borderColor: color.edge, backgroundColor: color.card }]}>
                <Icon name="search" size={17} color={color.muted} />
                <TextInput value={words} onChangeText={setWords} placeholder={t('Search charities, like food bank')} placeholderTextColor={color.faint} autoFocus maxLength={60}
                  keyboardAppearance="dark" returnKeyType="search" accessibilityLabel={t('Search charities')} style={{ flex: 1, color: color.white, fontSize: 16 }} />
                {isLooking && <AIWave size={5} />}
              </View>
            )}
            {isTest && (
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
            )}
            {!!problem && <T size={13} tone="#FF6961">{problem}</T>}
            {!isTest && !isLooking && words.trim().length >= 2 && !shown.length && !problem && <T size={13} tone={color.muted}>{t('No registered charity found. Try other words.')}</T>}
            {!isTest && !words.trim() && <T size={13} tone={color.muted}>{t('Type a charity’s name or what it does.')}</T>}
            {shown.length > 0 && (
              <View style={{ borderRadius: 16, borderWidth: 1, borderColor: color.edge, backgroundColor: color.card }}>
                {shown.map((one, i) => (
                  <Pressable key={one.id} role="radio" aria-checked={picked === one.id} onPress={() => { void Haptics.selectionAsync(); pick(one, isTest); }}
                    style={({ pressed }) => [styles.row, { gap: 12, padding: 14, borderTopWidth: i ? 0.5 : 0, borderColor: '#FFFFFF1F', backgroundColor: pressed ? '#FFFFFF0F' : 'transparent' }]}>
                    <CharityMark charity={one} />
                    <View style={{ flex: 1, gap: 2 }}>
                      <T bold size={15} numberOfLines={1}>{one.name}</T>
                      {!isTest && !!one.about && <T size={12} tone={color.soft} numberOfLines={2}>{one.about}</T>}
                      <T size={12} tone={color.muted}>{[one.cause && t(one.cause), flagOf(one.country), `✓ ${t('Registered charity')}`, one.ein && `EIN ${one.ein.slice(0, 2)}-${one.ein.slice(2)}`].filter(Boolean).join(' · ')}</T>
                    </View>
                    {picked === one.id && <T bold size={18} tone={tint}>✓</T>}
                  </Pressable>
                ))}
              </View>
            )}
          </>
        )}
      </View>
    </SwipeSheet>
  );
}

/** The charity, the goal and how much is raised, at the top of a charity live, with Donate for fans. */
export function CharityBar({ charity, canDonate, onDonate }: { charity: CharityView; canDonate: boolean; onDonate: () => void }) {
  // A slim strip across the top so the video stays clear; tap it to read the host's note.
  const [isOpen, setOpen] = useState(false);
  const part = charity.goal ? Math.min(1, charity.raised / charity.goal) : undefined;
  return (
    <Pressable role="button" accessibilityLabel={t('Raising money for {charity}', { charity: charity.name })} onPress={() => setOpen((before) => !before)}
      style={{ gap: 6, paddingVertical: 7, paddingHorizontal: 10, borderRadius: 14, backgroundColor: '#00000073', borderWidth: 0.5, borderColor: '#FFFFFF2E' }}>
      <View style={[styles.row, { gap: 7 }]}>
        <CharityMark charity={charity} size={20} />
        <T bold size={12} numberOfLines={1} style={{ flex: 1 }}>
          {charity.goal ? t('${raised} of ${goal} · {count} donors', { raised: charity.raised.toLocaleString(), goal: charity.goal.toLocaleString(), count: String(charity.donors) })
            : t('${raised} raised · {count} donors', { raised: charity.raised.toLocaleString(), count: String(charity.donors) })}
        </T>
        <TestBadge isTest={charity.isTest || !!charity.isStaging} />
        {canDonate && !charity.isPaused && (
          <Pressable role="button" onPress={() => { void Haptics.selectionAsync(); onDonate(); }}
            style={({ pressed }) => [styles.center, { height: 24, paddingHorizontal: 11, borderRadius: 12, backgroundColor: pressed ? '#C92E4D' : tint }]}>
            <T bold size={12}>{t('Donate')}</T>
          </Pressable>
        )}
      </View>
      {part !== undefined && (
        <View style={{ height: 4, borderRadius: 2, backgroundColor: '#FFFFFF2E', overflow: 'hidden' }}>
          <View style={{ width: `${Math.max(part * 100, 2)}%`, height: 4, borderRadius: 2, backgroundColor: part >= 1 ? '#30D158' : tint }} />
        </View>
      )}
      {isOpen && (
        <View style={{ gap: 2 }}>
          <T size={12} tone="#FFFFFFCC" numberOfLines={1}>{t('Raising money for {charity}', { charity: charity.name })}</T>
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
  const [opened, setOpened] = useState<number>();
  const chosen = own ? Number(own) : amount;
  const isAbroad = !charity.isTest && !!homeCountry() && homeCountry() !== charity.country;

  const give = async () => {
    if (isSending) return;
    setSending(true); setProblem(undefined);
    try {
      const response = await talkFetch(`live/donate/${encodeURIComponent(hostId)}`, { method: 'POST', body: JSON.stringify({ amount: chosen, anonymous: isAnonymous }) });
      const answer = (await response.json()) as { error?: string; url?: string };
      if (!response.ok) setProblem(t(answer.error ?? 'Something went wrong. Try again.'));
      // With the partner: finish on its page in Safari. The gift shows here once the partner confirms it.
      else if (answer.url && /^https:\/\/(www|staging)\.every\.org\//.test(answer.url)) { await Linking.openURL(answer.url); setOpened(chosen); }
      else { void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success); setGiven(chosen); onGiven?.(); }
    } catch { setProblem(t('Something went wrong. Try again.')); }
    setSending(false);
  };

  return (
    <SwipeSheet close={close} avoidsKeyboard header={
      <View style={{ paddingHorizontal: 18, paddingTop: 6, paddingBottom: 10, gap: 4 }}>
        <View style={[styles.row, { gap: 8 }]}><T bold size={18}>{t('Donate')}</T><TestBadge isTest={charity.isTest || !!charity.isStaging} /></View>
        <View style={[styles.row, { gap: 8 }]}>
          <CharityMark charity={charity} size={22} />
          <T size={13} tone={color.muted} numberOfLines={1} style={{ flex: 1 }}>{charity.name}</T>
        </View>
      </View>
    }>
      <View style={{ paddingHorizontal: 16, paddingBottom: insets.bottom + 16, gap: 14 }}>
        {opened ? (
          <View style={[styles.center, { gap: 8, paddingVertical: 18 }]}>
            <T size={44}>💖</T>
            <T bold size={18} style={{ textAlign: 'center' }}>{t('Finish giving on {partner}', { partner: charity.partner ?? '' })}</T>
            <T size={13} tone={color.muted} style={{ textAlign: 'center', lineHeight: 18 }}>
              {charity.isStaging ? t('Practice mode: use a test card, no money moves. Your gift shows on the live once {partner} confirms it.', { partner: charity.partner ?? '' })
                : t('Your gift shows on the live once {partner} confirms it. Your receipt comes from {partner} by email.', { partner: charity.partner ?? '' })}
            </T>
            <Pressable role="button" onPress={() => { onGiven?.(); close(); }} style={({ pressed }) => [styles.center, { marginTop: 8, height: 46, alignSelf: 'stretch', borderRadius: 23, backgroundColor: pressed ? '#C7C7CC' : '#F5F5F7' }]}>
              <T bold size={15} tone="#000000">{t('Done')}</T>
            </Pressable>
          </View>
        ) : given ? (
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
              {charity.isTest ? t('Test mode: the charity is made up and no money moves.') : t('You pay {partner} directly in Safari. Huddle keeps nothing and never sees your card.', { partner: charity.partner ?? '' })}
            </T>
            {isAbroad && <T size={12} tone={color.faint} style={{ textAlign: 'center', lineHeight: 17 }}>{t('This charity is in the US. You may not get a tax receipt where you live.')}</T>}
          </>
        )}
      </View>
    </SwipeSheet>
  );
}

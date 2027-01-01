// Gifts in coins, on a live or a call: the gift button, the sheet to pick one, and the big gift that pops up on
// screen when someone sends one. The host earns their share of each gift (see livePlans.ts).
import * as Haptics from 'expo-haptics';
import { useEffect, useRef, useState } from 'react';
import { Pressable, View } from 'react-native';
import Animated, { FadeOut, ZoomIn } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { app } from '../appModel.ts';
import { t } from '../core/language.ts';
import { giftOf, liveGifts, type LiveWallet } from '../core/livePlans.ts';
import { T, styles } from '../ui/kit.tsx';
import { SwipeSheet } from '../ui/SwipeSheet.tsx';
import { color } from '../ui/theme.ts';
import { Coin, liveCountry, useLiveWallet } from './LivePlans.tsx';
import { talkFetch } from './MovieTalk.tsx';

/** The round gift button beside the comment box. */
export function GiftButton({ onPress }: { onPress: () => void }) {
  return (
    <Pressable role="button" accessibilityLabel={t('Send a gift')} onPress={() => { void Haptics.selectionAsync(); onPress(); }}
      style={({ pressed }) => [styles.center, { width: 44, height: 44, borderRadius: 22, backgroundColor: pressed ? '#FF375F' : '#FF375FCC' }]}>
      <T size={20}>🎁</T>
    </Pressable>
  );
}

/** Pick a gift and send it to `to`, with this person's coins shown, and a way to get more. */
export function GiftSheet({ to, name, close, onSent }: { to: string; name: string; close: () => void; onSent?: (gift: string) => void }) {
  const insets = useSafeAreaInsets();
  const { wallet, keep } = useLiveWallet();
  const [sending, setSending] = useState<string>();
  const [problem, setProblem] = useState<string>();
  const [isOut, setOut] = useState(false);
  const coins = wallet?.coins ?? 0;
  const send = async (id: string, price: number) => {
    if (sending) return;
    if (coins < price) { setOut(true); setProblem(undefined); void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning); return; }
    setSending(id); setProblem(undefined); setOut(false);
    try {
      const response = await talkFetch(`live/gift/${encodeURIComponent(to)}`, { method: 'POST', body: JSON.stringify({ gift: id, country: liveCountry() }) });
      const answer = (await response.json()) as { wallet?: LiveWallet; error?: string };
      if (answer.wallet) keep(answer.wallet);
      if (response.ok) { void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success); onSent?.(id); close(); }
      else if (answer.error === 'no-coins') setOut(true);
      else setProblem(t(answer.error ?? 'Something went wrong. Try again.'));
    } catch { setProblem(t('Something went wrong. Try again.')); }
    setSending(undefined);
  };
  return (
    <SwipeSheet close={close} header={
      <View style={[styles.row, { gap: 10, paddingHorizontal: 18, paddingTop: 6, paddingBottom: 12 }]}>
        <View style={{ flex: 1, gap: 2 }}>
          <T bold size={18}>{t('Send a gift')}</T>
          <T size={13} tone={color.muted} numberOfLines={1}>{t('To {name}', { name })}</T>
        </View>
        <View style={[styles.row, { gap: 6, height: 32, paddingLeft: 5, paddingRight: 12, borderRadius: 16, backgroundColor: color.surface, borderWidth: 1, borderColor: color.edge }]}>
          <Coin size={20} />
          <T bold size={14} style={{ fontVariant: ['tabular-nums'] }}>{coins.toLocaleString()}</T>
        </View>
      </View>
    }>
      <View style={{ paddingHorizontal: 14, paddingBottom: insets.bottom + 16, gap: 12 }}>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10 }}>
          {liveGifts.map((gift) => {
            const isShort = coins < gift.coins;
            return (
              <Pressable key={gift.id} role="button" accessibilityLabel={t('{gift}, {coins} coins', { gift: t(gift.name), coins: String(gift.coins) })} disabled={!!sending} onPress={() => void send(gift.id, gift.coins)}
                style={({ pressed }) => [styles.center, { width: '31.4%', aspectRatio: 1, gap: 4, borderRadius: 18, borderWidth: 1, borderColor: color.edge, backgroundColor: pressed ? '#26262A' : color.card, opacity: isShort || (sending && sending !== gift.id) ? 0.45 : 1 }]}>
                <T size={34}>{gift.emoji}</T>
                <T bold size={13}>{t(gift.name)}</T>
                <View style={[styles.row, { gap: 4 }]}><Coin size={13} /><T size={12} tone={color.soft}>{gift.coins.toLocaleString()}</T></View>
              </Pressable>
            );
          })}
        </View>
        {!!problem && <T size={13} tone="#FF6961" style={{ textAlign: 'center' }}>{problem}</T>}
        {isOut && <OutOfCoins coins={coins} onBuy={close} />}
        <Pressable role="button" onPress={() => { close(); app.set({ livePage: 'plans', liveCall: undefined }); }}
          style={({ pressed }) => [styles.row, styles.center, { gap: 8, height: 48, borderRadius: 24, backgroundColor: pressed ? '#C7C7CC' : '#F5F5F7' }]}>
          <Coin size={18} />
          <T bold size={15} tone="#000000">{t('Get coins')}</T>
        </Pressable>
        <T size={12} tone={color.faint} style={{ textAlign: 'center' }}>{t('Getting coins leaves this live.')}</T>
      </View>
    </SwipeSheet>
  );
}

/** A gift someone just sent, big in the middle of the screen for a moment. */
export type GiftPopItem = { id: string; name: string; gift: string };
export function GiftPop({ item, onDone }: { item: GiftPopItem; onDone: () => void }) {
  const gift = giftOf(item.gift);
  // The screen re-draws every second on a live, so the timer keeps the latest onDone without starting again.
  const done = useRef(onDone);
  useEffect(() => { done.current = onDone; }, [onDone]);
  useEffect(() => {
    const timer = setTimeout(() => done.current(), 2600);
    return () => clearTimeout(timer);
  }, [item.id]);
  if (!gift) return null;
  return (
    <View pointerEvents="none" style={{ position: 'absolute', left: 0, right: 0, top: '28%', alignItems: 'center' }}>
      <Animated.View key={item.id} entering={ZoomIn.springify().damping(12)} exiting={FadeOut.duration(300)} style={{ alignItems: 'center', gap: 6 }}>
        <T size={92} style={{ lineHeight: 110 }}>{gift.emoji}</T>
        <View style={{ paddingHorizontal: 14, paddingVertical: 7, borderRadius: 16, backgroundColor: '#000000A6' }}>
          <T bold size={15}>{t('{name} sent a {gift}', { name: item.name, gift: t(gift.name) })}</T>
        </View>
      </Animated.View>
    </View>
  );
}

/**
 * Said plainly when someone hasn't enough coins: their coins have run out, and Buy coins opens the coins page. Back
 * from there returns to the live or call they were on.
 */
export function OutOfCoins({ coins, onBuy }: { coins: number; onBuy?: () => void }) {
  return (
    <Pressable role="button" accessibilityLabel={t('Buy coins')} onPress={() => { void Haptics.selectionAsync(); onBuy?.(); app.set({ livePage: 'plans' }); }}
      style={({ pressed }) => [styles.row, { gap: 12, padding: 14, borderRadius: 18, backgroundColor: pressed ? '#2A2410' : '#1F1A0A', borderWidth: 1, borderColor: '#F5C45166' }]}>
      <Coin size={30} />
      <View style={{ flex: 1, gap: 2 }}>
        <T bold size={15}>{coins > 0 ? t('Not enough coins') : t('Your coins have run out')}</T>
        <T size={13} tone={color.soft} style={{ lineHeight: 18 }}>{coins > 0 ? t('You have {count} coins. Buy more to send this.', { count: String(coins) }) : t('Buy more coins to send gifts and keep talking.')}</T>
      </View>
      <View style={{ height: 34, paddingHorizontal: 14, borderRadius: 17, justifyContent: 'center', backgroundColor: '#F5C451' }}>
        <T bold size={14} tone="#000000">{t('Buy coins')}</T>
      </View>
    </Pressable>
  );
}

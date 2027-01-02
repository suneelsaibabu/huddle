// Live Connect Plus and coins: the free trial's state, the monthly plan, coin packs, purchase history and a monthly
// spending limit. Prices are in the person's own country's money. Test version: no money is charged; the finished
// app buys through Apple or Google.
import * as Haptics from 'expo-haptics';
import { useEffect, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { app, useApp } from '../appModel.ts';
import { localeOf, t } from '../core/language.ts';
import { callExtension, callsAreFree, coinPacks, skipPack, isPlanItem, liveTrial, moneyText, priceOf, spendingLimitsIn, yearSavingIn, type LiveItem, type LiveWallet, type PlanItem } from '../core/livePlans.ts';
import { serverURL } from '../storage.ts';
import { Icon } from '../ui/icons.tsx';
import { T, styles } from '../ui/kit.tsx';
import { SwipeSheet } from '../ui/SwipeSheet.tsx';
import { color } from '../ui/theme.ts';
import { Gradient, talkFetch } from './MovieTalk.tsx';

/** The country whose prices this person sees. */
export const liveCountry = () => app.profile?.country ?? app.prices.id;

/** The last wallet seen, for places that only need to know if following is allowed. */
let lastWallet: LiveWallet | undefined;
export const knownWallet = () => lastWallet;

/** This person's Live Connect wallet from Huddle's server. */
export function useLiveWallet() {
  const [wallet, setWallet] = useState<LiveWallet | undefined>(lastWallet);
  const [canBuy, setCanBuy] = useState(true);
  useEffect(() => {
    if (!serverURL || !app.aiServer) return;
    let isDone = false;
    void (async () => {
      try {
        const response = await talkFetch(`live/wallet?country=${liveCountry()}`);
        if (!response.ok || isDone) return;
        const answer = (await response.json()) as { wallet: LiveWallet; canBuy: boolean };
        lastWallet = answer.wallet; setWallet(answer.wallet); setCanBuy(answer.canBuy);
      } catch { /* shown as loading */ }
    })();
    return () => { isDone = true; };
  }, []);
  const keep = (next: LiveWallet) => { lastWallet = next; setWallet(next); };
  return { wallet, canBuy, keep };
}

const DAY = 86_400_000;
const gold = '#F5C451';

export function LivePlans() {
  useApp();
  const insets = useSafeAreaInsets();
  const { wallet, canBuy, keep } = useLiveWallet();
  const [buying, setBuying] = useState<LiveItem>();
  const [isPickingLimit, setPickingLimit] = useState(false);
  const [problem, setProblem] = useState<string>();
  const country = liveCountry();
  const locale = localeOf(app.language);
  const money = (amount: number, currency: string) => moneyText(amount, currency, locale);
  const plan = priceOf('plan', country);
  const yearPlan = priceOf('plan-year', country);
  const [period, setPeriod] = useState<PlanItem>('plan-year');
  const isYear = period === 'plan-year';
  const perMonth = Math.round((yearPlan.amount / 12) * (Number.isInteger(plan.amount) ? 1 : 100)) / (Number.isInteger(plan.amount) ? 1 : 100);
  const [now] = useState(() => Date.now());
  const hasPlan = !!wallet?.plan;
  const daysLeft = wallet?.trial.endsAt ? Math.max(0, Math.ceil((wallet.trial.endsAt - now) / DAY)) : liveTrial.days;
  const isTrialOver = !!wallet?.trial.isOver;

  const buy = async (item: LiveItem) => {
    setBuying(undefined);
    try {
      const response = await talkFetch('live/buy', { method: 'POST', body: JSON.stringify({ item, country, useCredit: true }) });
      const answer = (await response.json()) as { wallet?: LiveWallet; error?: string };
      void app.loadReferral();
      if (!response.ok || !answer.wallet) { setProblem(answer.error ? t(answer.error) : t('Something went wrong. Try again.')); return; }
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      setProblem(undefined); keep(answer.wallet);
    } catch { setProblem(t('Something went wrong. Try again.')); }
  };
  const setLimit = async (limit: number | null) => {
    setPickingLimit(false);
    try {
      const response = await talkFetch('live/limit', { method: 'POST', body: JSON.stringify({ limit, country }) });
      if (response.ok) keep(((await response.json()) as { wallet: LiveWallet }).wallet);
    } catch { /* stays as it was */ }
  };
  const endPlan = async () => {
    try {
      const response = await talkFetch(`live/plan?country=${country}`, { method: 'DELETE' });
      if (response.ok) keep(((await response.json()) as { wallet: LiveWallet }).wallet);
    } catch { /* stays as it was */ }
  };

  const limitUsed = wallet?.limit ? wallet.spentThisMonth / wallet.limit : 0;
  return (
    <View style={{ flex: 1, backgroundColor: color.black }}>
      <View style={[styles.row, { gap: 6, paddingTop: insets.top + 6, paddingHorizontal: 10, paddingBottom: 8 }]}>
        <Pressable role="button" accessibilityLabel={t('Back')} hitSlop={8} onPress={() => app.set({ livePage: app.plansFrom?.livePage, liveCall: app.plansFrom?.liveCall })} style={[styles.center, { width: 44, height: 44 }]}>
          <Icon name="back" size={22} />
        </Pressable>
        <T bold size={22} style={{ flex: 1, lineHeight: 27 }}>{t('Plans and coins')}</T>
        <CoinCount coins={wallet?.coins ?? 0} />
      </View>

      <ScrollView style={{ flex: 1 }} contentContainerStyle={{ paddingHorizontal: 16, paddingTop: 6, paddingBottom: insets.bottom + 30, gap: 14 }}>
        {/* Calls are free for callers for now: no trial and no Plus to sell. */}
        {callsAreFree && (
          <View style={{ gap: 6, padding: 18, borderRadius: 26, borderWidth: 1, borderColor: '#3DD68C55', backgroundColor: '#0F3D2C' }}>
            <T bold size={24} style={{ lineHeight: 30 }}>{t('Calls are free')}</T>
            <T size={14} tone="#FFFFFFB3" style={{ lineHeight: 20 }}>{t('Call as much as you like, with no time limit and unlimited skips. Coins are for gifts.')}</T>
          </View>
        )}
        {!callsAreFree && (<>
        {/* Where the person is: on the trial, on Plus, or with the trial over. */}
        <View style={{ borderRadius: 26, overflow: 'hidden', borderWidth: 1, borderColor: '#FFFFFF1F' }}>
          <View style={{ position: 'absolute', left: 0, right: 0, top: 0, bottom: 0 }}>
            <Gradient from={hasPlan ? '#0F3D2C' : isTrialOver ? '#3A1518' : '#14233F'} to="#0A0A0B" radius={0} />
          </View>
          <View style={{ padding: 18, gap: 14 }}>
            <View style={[styles.row, { gap: 8 }]}>
              <View style={[styles.row, { gap: 5, height: 26, paddingHorizontal: 10, borderRadius: 13, backgroundColor: hasPlan ? '#3DD68C' : isTrialOver ? '#E5484D' : '#F5F5F7' }]}>
                <Icon name={hasPlan ? 'check' : 'sparkle'} size={12} color={isTrialOver && !hasPlan ? color.white : '#000000'} />
                <T bold size={12} tone={isTrialOver && !hasPlan ? color.white : '#000000'}>{hasPlan ? t('Plus') : isTrialOver ? t('Trial ended') : t('Free trial')}</T>
              </View>
            </View>
            <T bold size={26} style={{ lineHeight: 32 }}>
              {hasPlan ? t('You have Live Connect Plus') : isTrialOver ? t('Your free trial has ended') : !wallet?.trial.startedAt ? t('{days} days free, starting with your first call', { days: String(liveTrial.days) })
                : daysLeft === 1 ? t('1 day left of your free trial') : t('{days} days left of your free trial', { days: String(daysLeft) })}
            </T>
            <T size={14} tone="#FFFFFFB3" style={{ lineHeight: 20, marginTop: -6 }}>
              {hasPlan ? (wallet?.plan?.item === 'plan-year' ? t('Yearly plan. Everything in Live Connect is open.') : t('Monthly plan. Everything in Live Connect is open.'))
                : isTrialOver ? t('Calls and following need Plus now. Your coins and gifts still work.')
                : t('No card needed. When the {days} days end, calls need Plus.', { days: String(liveTrial.days) })}
            </T>
            {!hasPlan && !isTrialOver && (
              <View style={{ height: 6, borderRadius: 3, backgroundColor: '#FFFFFF1F', overflow: 'hidden' }}>
                <View style={{ width: `${Math.round(((liveTrial.days - daysLeft) / liveTrial.days) * 100)}%`, height: 6, borderRadius: 3, backgroundColor: '#F5F5F7' }} />
              </View>
            )}
            <View>
              <Line icon="forward" label={hasPlan ? t('Skips') : t('Skips left today')}
                value={hasPlan ? t('Unlimited') : t('{left} of {all}', { left: String(isTrialOver ? 0 : wallet?.trial.skipsLeft ?? liveTrial.skipsPerDay), all: String(liveTrial.skipsPerDay) })} />
              <Line icon="video" label={t('Each call')} value={hasPlan ? t('No time limit') : t('Up to {count} min', { count: String(liveTrial.callMinutes) })} />
              <Line icon="person" label={t('Following')} value={hasPlan || !isTrialOver ? t('On') : t('Off')} isLast />
            </View>
            {hasPlan && wallet?.plan && (
              <T size={13} tone="#FFFFFFB3">{t('Renews on {date}. Cancel any time.', { date: new Date(wallet.plan.until).toLocaleDateString(locale, { day: 'numeric', month: 'long', year: 'numeric' }) })}</T>
            )}
          </View>
        </View>

        {/* Free next to Plus, so it's clear what the trial gives and what Plus adds. */}
        {!hasPlan && (
          <View style={{ gap: 2 }}>
            <T bold size={12} tone={color.muted} style={{ letterSpacing: 0.6, marginTop: 6, marginBottom: 8 }}>{t('Free trial and Plus').toUpperCase()}</T>
            <View style={[styles.row, { paddingBottom: 8 }]}>
              <View style={{ flex: 1 }} />
              <T bold size={13} tone={color.muted} style={{ width: 92, textAlign: 'center' }}>{t('Free')}</T>
              <T bold size={13} style={{ width: 92, textAlign: 'center' }}>{t('Plus')}</T>
            </View>
            {[
              [t('How long'), t('{days} days', { days: String(liveTrial.days) }), t('Until you cancel')],
              [t('Skips'), t('{count} a day', { count: String(liveTrial.skipsPerDay) }), t('Unlimited')],
              [t('Each call'), t('{count} min', { count: String(liveTrial.callMinutes) }), t('No limit')],
              [t('More skips'), t('{skips} for {coins} coins', { skips: String(skipPack.skips), coins: String(skipPack.coins) }), t('Not needed')],
              [t('More time on a call'), t('{minutes} min for {coins} coins', { minutes: String(callExtension.minutes), coins: String(callExtension.coins) }), t('Not needed')],
              [t('Follow people'), t('During trial'), t('Always')],
              [t('Coins and gifts'), t('Yes'), t('Yes')],
            ].map(([what, free, plus]) => (
              <View key={what} style={[styles.row, { minHeight: 46, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: color.hairline }]}>
                <T size={15} style={{ flex: 1 }}>{what}</T>
                <T size={14} tone={color.muted} style={{ width: 92, textAlign: 'center' }}>{free}</T>
                <T bold size={14} style={{ width: 92, textAlign: 'center' }}>{plus}</T>
              </View>
            ))}
          </View>
        )}

        {/* Plus, monthly or yearly. */}
        {!hasPlan && (
          <View style={{ borderRadius: 24, padding: 18, gap: 16, backgroundColor: color.card, borderWidth: 1.5, borderColor: '#F5F5F7', marginTop: 6 }}>
            <T bold size={20}>{t('Live Connect Plus')}</T>
            <View style={[styles.row, { padding: 4, borderRadius: 22, backgroundColor: '#FFFFFF12' }]}>
              {(['plan', 'plan-year'] as const).map((one) => {
                const isOn = period === one;
                return (
                  <Pressable key={one} role="radio" aria-checked={isOn} onPress={() => { void Haptics.selectionAsync(); setPeriod(one); }}
                    style={[styles.row, styles.center, { flex: 1, gap: 6, height: 38, borderRadius: 19, backgroundColor: isOn ? '#F5F5F7' : 'transparent' }]}>
                    <T bold size={14} tone={isOn ? '#000000' : color.soft}>{one === 'plan' ? t('Monthly') : t('Yearly')}</T>
                    {one === 'plan-year' && (
                      <View style={{ paddingHorizontal: 6, paddingVertical: 1, borderRadius: 8, backgroundColor: isOn ? '#3DD68C' : '#3DD68C33' }}>
                        <T bold size={10} tone={isOn ? '#000000' : '#3DD68C'}>{t('Save {percent}%', { percent: String(yearSavingIn(country)) })}</T>
                      </View>
                    )}
                  </Pressable>
                );
              })}
            </View>
            <View style={{ gap: 2 }}>
              <View style={[styles.row, { alignItems: 'flex-end', gap: 6 }]}>
                <T bold size={34} style={{ lineHeight: 38 }}>{money(isYear ? yearPlan.amount : plan.amount, plan.currency)}</T>
                <T size={14} tone={color.muted} style={{ lineHeight: 26 }}>{isYear ? t('/ year') : t('/ month')}</T>
              </View>
              <T size={13} tone={color.muted}>
                {isYear ? t('Just {price} a month, paid once a year', { price: money(perMonth, plan.currency) }) : t('Paid every month')}
              </T>
            </View>
            {[t('Unlimited skips'), t('Calls with no time limit'), t('Follow people and see when they go live'), t('Cancel any time')].map((perk) => (
              <View key={perk} style={[styles.row, { gap: 10 }]}>
                <View style={[styles.center, { width: 22, height: 22, borderRadius: 11, backgroundColor: '#3DD68C' }]}><Icon name="check" size={13} color="#000000" /></View>
                <T size={15} style={{ flex: 1 }}>{perk}</T>
              </View>
            ))}
            <Pressable role="button" onPress={() => setBuying(period)} style={({ pressed }) => [styles.center, { height: 52, borderRadius: 26, backgroundColor: pressed ? '#C7C7CC' : '#F5F5F7' }]}>
              <T bold size={16} tone="#000000">{isYear ? t('Get Plus for {price} a year', { price: money(yearPlan.amount, plan.currency) }) : t('Get Plus for {price} a month', { price: money(plan.amount, plan.currency) })}</T>
            </Pressable>
          </View>
        )}
        </>)}

        {/* Coins, for gifts in calls and lives. */}
        <View style={[styles.row, { marginTop: 6 }]}>
          <T bold size={12} tone={color.muted} style={{ flex: 1, letterSpacing: 0.6 }}>{t('Coins for gifts').toUpperCase()}</T>
          <T size={12} tone={color.faint}>{t('Gifts start at 10 coins')}</T>
        </View>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10 }}>
          {coinPacks.map((pack) => {
            const price = priceOf(pack.id, country);
            return (
              <Pressable key={pack.id} role="button" accessibilityLabel={t('{count} coins for {price}', { count: String(pack.coins + pack.bonus), price: money(price.amount, price.currency) })}
                onPress={() => setBuying(pack.id)}
                style={({ pressed }) => [{ width: '48%', flexGrow: 1, padding: 14, gap: 10, borderRadius: 22, borderWidth: 1, borderColor: pack.bonus ? '#F5C45155' : color.edge, backgroundColor: pressed ? '#1C1D21' : color.card }]}>
                <View style={[styles.row, { gap: 8 }]}>
                  <Coin size={26} />
                  <T bold size={22} style={{ fontVariant: ['tabular-nums'] }}>{(pack.coins + pack.bonus).toLocaleString(locale)}</T>
                </View>
                <View style={{ height: 20, justifyContent: 'center' }}>
                  {pack.bonus > 0 && (
                    <View style={{ alignSelf: 'flex-start', paddingHorizontal: 8, paddingVertical: 2, borderRadius: 10, backgroundColor: '#F5C45126' }}>
                      <T bold size={11} tone={gold}>{t('+{count} bonus', { count: pack.bonus.toLocaleString(locale) })}</T>
                    </View>
                  )}
                </View>
                {/* The price: a black box with the money in white. */}
                <View style={[styles.center, { height: 40, borderRadius: 14, backgroundColor: '#000000', borderWidth: 1, borderColor: '#FFFFFF33' }]}>
                  <T bold size={16} tone={color.white}>{money(price.amount, price.currency)}</T>
                </View>
              </Pressable>
            );
          })}
        </View>

        {!!problem && <T size={13} tone={color.dangerText}>{problem}</T>}

        {/* What they bought. */}
        <T bold size={12} tone={color.muted} style={{ letterSpacing: 0.6, marginTop: 6 }}>{t('Purchase history').toUpperCase()}</T>
        <View style={{ borderRadius: 20, borderWidth: 1, borderColor: color.edge, backgroundColor: color.card, overflow: 'hidden' }}>
          {!wallet?.history.length && <T size={14} tone={color.muted} style={{ padding: 16 }}>{t('Nothing bought yet.')}</T>}
          {wallet?.history.map((one, i) => (
            <View key={one.id} style={[styles.row, { gap: 12, paddingHorizontal: 14, paddingVertical: 12, borderTopWidth: i ? 1 : 0, borderTopColor: color.edge }]}>
              {isPlanItem(one.item) ? <View style={[styles.center, { width: 30, height: 30, borderRadius: 15, backgroundColor: '#3DD68C' }]}><Icon name="video" size={15} color="#000000" /></View> : <Coin size={30} />}
              <View style={{ flex: 1 }}>
                <T bold size={14}>{one.item === 'plan-year' ? t('Live Connect Plus, 1 year') : one.item === 'plan' ? t('Live Connect Plus, 1 month') : t('{count} coins', { count: String(one.coins ?? 0) })}</T>
                <T size={12} tone={color.muted}>{new Date(one.at).toLocaleString(locale, { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' })}</T>
              </View>
              <T bold size={14} tone={color.soft}>{money(one.amount, one.currency)}</T>
            </View>
          ))}
        </View>

        {/* The monthly spending limit: optional, one small line. */}
        <Pressable role="button" onPress={() => setPickingLimit(true)} style={({ pressed }) => [styles.row, { gap: 8, minHeight: 44, paddingHorizontal: 4, opacity: pressed ? 0.6 : 1 }]}>
          <Icon name="lock" size={14} color={limitUsed >= 0.8 ? gold : color.muted} />
          <T size={14} tone={limitUsed >= 0.8 ? gold : color.muted} style={{ flex: 1 }}>
            {wallet?.limit ? t('Spending limit: {spent} of {limit} this month', { spent: money(wallet.spentThisMonth, wallet.currency), limit: money(wallet.limit, wallet.currency) }) : t('Spending limit: none')}
          </T>
          <Icon name="next" size={14} color={color.faint} />
        </Pressable>
        {limitUsed >= 0.8 && <T size={12} tone={gold} style={{ marginTop: -10, paddingHorizontal: 4 }}>{t('You’re close to your limit for this month.')}</T>}

        {hasPlan && (
          <Pressable role="button" onPress={() => void endPlan()} style={[styles.center, { height: 44 }]}>
            <T bold size={14} tone={color.dangerText}>{t('Cancel Plus')}</T>
          </Pressable>
        )}
        <T size={12} tone={color.faint} style={{ lineHeight: 17 }}>
          {canBuy ? t('Test version: no money is charged. In the finished app, Apple or Google takes payment with your saved card and Face ID, and Huddle never sees your card.')
            : t('Buying needs the App Store or Google Play version of Huddle.')}
        </T>
      </ScrollView>

      {buying && (
        <ConfirmSheet item={buying} country={country} wallet={wallet} money={money} close={() => setBuying(undefined)} confirm={() => void buy(buying)} />
      )}
      {isPickingLimit && (
        <SwipeSheet close={() => setPickingLimit(false)} header={
          <View style={{ paddingHorizontal: 18, paddingTop: 6, paddingBottom: 10, gap: 4 }}>
            <T bold size={18}>{t('Monthly spending limit')}</T>
            <T size={13} tone={color.muted}>{t('Huddle stops purchases that would go over it, and warns you when you’re close.')}</T>
          </View>
        }>
          <View style={{ paddingHorizontal: 14, paddingBottom: insets.bottom + 16, gap: 8 }}>
            {[null, ...spendingLimitsIn(country)].map((limit) => {
              const isOn = (wallet?.limit ?? null) === limit;
              return (
                <Pressable key={String(limit)} role="radio" aria-checked={isOn} onPress={() => void setLimit(limit)}
                  style={({ pressed }) => [styles.row, { gap: 12, height: 54, paddingHorizontal: 16, borderRadius: 16, borderWidth: isOn ? 1.5 : 1, borderColor: isOn ? '#F5F5F7' : color.edge, backgroundColor: pressed ? '#1C1D21' : color.card }]}>
                  <T bold size={15} style={{ flex: 1 }}>{limit === null ? t('No limit') : t('{limit} a month', { limit: money(limit, plan.currency) })}</T>
                  {isOn && <Icon name="check" size={18} color={color.white} />}
                </Pressable>
              );
            })}
          </View>
        </SwipeSheet>
      )}
    </View>
  );
}

/** Before every purchase: what it is, the price, and what it does to this month's spending. */
function ConfirmSheet({ item, country, wallet, money, close, confirm }: { item: LiveItem; country: string; wallet?: LiveWallet; money: (amount: number, currency: string) => string; close: () => void; confirm: () => void }) {
  const insets = useSafeAreaInsets();
  const price = priceOf(item, country);
  const pack = coinPacks.find((one) => one.id === item);
  const after = (wallet?.spentThisMonth ?? 0) + price.amount;
  const isOver = wallet?.limit !== undefined && after > wallet.limit;
  return (
    <SwipeSheet close={close} header={<View style={{ height: 4 }} />}>
      <View style={{ alignItems: 'center', paddingHorizontal: 20, paddingBottom: insets.bottom + 16, gap: 14 }}>
        {pack ? <Coin size={64} /> : <View style={[styles.center, { width: 64, height: 64, borderRadius: 32, backgroundColor: '#3DD68C' }]}><Icon name="video" size={30} color="#000000" /></View>}
        <T bold size={20} style={{ textAlign: 'center' }}>{pack ? t('{count} coins', { count: String(pack.coins + pack.bonus) }) : item === 'plan-year' ? t('Live Connect Plus, yearly') : t('Live Connect Plus, monthly')}</T>
        <T bold size={40} style={{ lineHeight: 46 }}>{money(price.amount, price.currency)}</T>
        <T size={13} tone={color.muted} style={{ textAlign: 'center' }}>
          {pack ? (pack.bonus ? t('{coins} coins plus {bonus} bonus. Coins don’t expire.', { coins: String(pack.coins), bonus: String(pack.bonus) }) : t('Coins don’t expire.')) : item === 'plan-year' ? t('Renews every year until you cancel.') : t('Renews every month until you cancel.')}
        </T>
        {!!app.referral?.credit && price.currency === 'USD' && <T size={13} tone={color.soft} style={{ textAlign: 'center' }}>{t('Your Huddle credit ({amount}) pays first.', { amount: money(app.referral.credit / 100, 'USD') })}</T>}
        {wallet?.limit !== undefined && (
          <T size={13} tone={isOver ? color.dangerText : color.muted} style={{ textAlign: 'center' }}>
            {isOver ? t('This would go over your monthly spending limit.') : t('This month: {spent} of {limit}', { spent: money(after, price.currency), limit: money(wallet.limit, price.currency) })}
          </T>
        )}
        <Pressable role="button" disabled={isOver} onPress={confirm} style={({ pressed }) => [styles.center, { alignSelf: 'stretch', height: 54, borderRadius: 27, backgroundColor: isOver ? color.surface : pressed ? '#C7C7CC' : '#F5F5F7' }]}>
          <T bold size={16} tone={isOver ? color.faint : '#000000'}>{t('Confirm test purchase')}</T>
        </Pressable>
        <Pressable role="button" onPress={close} style={[styles.center, { height: 40 }]}><T bold size={15} tone={color.soft}>{t('Cancel')}</T></Pressable>
        <T size={11} tone={color.faint} style={{ textAlign: 'center' }}>{t('Test version: no money is charged. In the finished app, Apple or Google will ask you to confirm.')}</T>
      </View>
    </SwipeSheet>
  );
}

/** One line of the trial or plan: an icon, what it is, and how much is left. */
function Line({ icon, label, value, isLast }: { icon: 'forward' | 'video' | 'person'; label: string; value: string; isLast?: boolean }) {
  return (
    <View style={[styles.row, { gap: 12, minHeight: 46, borderBottomWidth: isLast ? 0 : StyleSheet.hairlineWidth, borderBottomColor: '#FFFFFF26' }]}>
      <Icon name={icon} size={17} color="#FFFFFFB3" />
      <T size={15} style={{ flex: 1 }}>{label}</T>
      <T bold size={15} style={{ fontVariant: ['tabular-nums'] }}>{value}</T>
    </View>
  );
}

/** A gold coin. */
export function Coin({ size }: { size: number }) {
  return (
    <View style={[styles.center, { width: size, height: size, borderRadius: size / 2, overflow: 'hidden', borderWidth: Math.max(1, size / 14), borderColor: '#FFE7A3' }]}>
      <View style={{ position: 'absolute', left: 0, right: 0, top: 0, bottom: 0 }}><Gradient vertical from="#FFD873" to="#D9962B" radius={0} /></View>
      <View style={{ width: size * 0.42, height: size * 0.42, borderRadius: size, borderWidth: Math.max(1, size / 18), borderColor: '#FFF3CC99' }} />
    </View>
  );
}

/** The coin balance, at the top right. Tapping it opens the plans page. */
export function CoinCount({ coins }: { coins: number }) {
  return (
    <View style={[styles.row, { gap: 6, height: 34, paddingLeft: 6, paddingRight: 12, borderRadius: 17, backgroundColor: color.surface, borderWidth: 1, borderColor: color.edge }]}>
      <Coin size={22} />
      <T bold size={14} style={{ fontVariant: ['tabular-nums'] }}>{coins.toLocaleString()}</T>
    </View>
  );
}

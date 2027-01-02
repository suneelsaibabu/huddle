// Being a host: how it works, where every payment goes (the app store's fee, the host's share, Huddle's share), and
// what a host has earned. Hosting is free: Huddle earns from its share of gifts, not from a host plan. Opened from the
// card on Go Live. Honest about what isn't ready yet: payouts aren't set up, so earnings are counted until they are.
import { useEffect, useState } from 'react';
import { Platform, Pressable, ScrollView, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { app } from '../appModel.ts';
import { localeOf, t } from '../core/language.ts';
import { coinsWorth, hostCut, moneyText, paymentSplit, priceOf, storeFee, withdrawMinimum } from '../core/livePlans.ts';
import { Icon, type IconName } from '../ui/icons.tsx';
import { T, styles } from '../ui/kit.tsx';
import { color } from '../ui/theme.ts';
import { liveCountry, useLiveWallet } from './LivePlans.tsx';
import { talkFetch } from './MovieTalk.tsx';

export type HostDays = { days: number; isStarted: boolean; daysLeft: number; isOver: boolean };

/** The host's free days, from the server. */
export function useHostDays() {
  const [host, setHost] = useState<HostDays>();
  useEffect(() => {
    let isDone = false;
    void talkFetch('live/host').then(async (response) => { if (response.ok && !isDone) setHost(((await response.json()) as { host: HostDays }).host); }).catch(() => {});
    return () => { isDone = true; };
  }, []);
  return host;
}

/** The Go Live card's title: hosting is free. */
export const hostDaysTitle = () => t('Hosting is free');

/** The store the person's phone pays through. */
export const storeName = () => (Platform.OS === 'android' ? 'Google Play' : 'App Store');

function Step({ number, title, about }: { number: number; title: string; about: string }) {
  return (
    <View style={[styles.row, { gap: 14, alignItems: 'flex-start' }]}>
      <View style={[styles.center, { width: 30, height: 30, borderRadius: 15, backgroundColor: '#8E7CFF59' }]}><T bold size={14}>{String(number)}</T></View>
      <View style={{ flex: 1, gap: 2 }}>
        <T bold size={15}>{title}</T>
        <T size={13} tone={color.soft} style={{ lineHeight: 19 }}>{about}</T>
      </View>
    </View>
  );
}

const pct = (share: number) => `${Math.round(share * 100)}%`;

function Share({ tint, title, amount, about }: { tint: string; title: string; amount: string; about: string }) {
  return (
    <View style={[styles.row, { gap: 12, alignItems: 'flex-start' }]}>
      <View style={{ width: 12, height: 12, borderRadius: 6, marginTop: 4, backgroundColor: tint }} />
      <View style={{ flex: 1, gap: 2 }}>
        <View style={[styles.row, { gap: 8 }]}>
          <T bold size={15} style={{ flex: 1 }}>{title}</T>
          <T bold size={15}>{amount}</T>
        </View>
        <T size={12} tone={color.soft} style={{ lineHeight: 17 }}>{about}</T>
      </View>
    </View>
  );
}

function Card({ icon, tint, title, children }: { icon: IconName; tint: string; title: string; children: React.ReactNode }) {
  return (
    <View style={{ gap: 12, padding: 16, borderRadius: 22, borderWidth: 1, borderColor: `${tint}59`, backgroundColor: `${tint}1F` }}>
      <View style={[styles.row, { gap: 10 }]}>
        <View style={[styles.center, { width: 34, height: 34, borderRadius: 11, backgroundColor: `${tint}59` }]}><Icon name={icon} size={16} color={color.white} /></View>
        <T bold size={17}>{title}</T>
      </View>
      {children}
    </View>
  );
}

export function HostPlan() {
  const insets = useSafeAreaInsets();
  const { wallet } = useLiveWallet();
  const country = liveCountry();
  const locale = localeOf(app.language);
  const coins = priceOf('coins-100', country);
  const money = (amount: number) => moneyText(amount, coins.currency, locale);
  const split = paymentSplit(coins.amount);
  const minimum = withdrawMinimum(country);
  return (
    <View style={{ flex: 1, backgroundColor: color.black }}>
      <View style={[styles.row, { gap: 6, paddingTop: insets.top + 6, paddingHorizontal: 10, paddingBottom: 8 }]}>
        <Pressable role="button" accessibilityLabel={t('Back')} hitSlop={8} onPress={() => app.set({ livePage: undefined })} style={[styles.center, { width: 44, height: 44 }]}>
          <Icon name="back" size={22} />
        </Pressable>
        <T bold size={22} style={{ flex: 1, lineHeight: 27 }}>{t('Being a host')}</T>
      </View>
      <ScrollView style={{ flex: 1 }} contentContainerStyle={{ paddingHorizontal: 16, paddingTop: 6, paddingBottom: insets.bottom + 30, gap: 14 }}>
        <View style={{ gap: 6, padding: 18, borderRadius: 24, borderWidth: 1, borderColor: '#8E7CFF80', backgroundColor: '#8E7CFF26' }}>
          <T bold size={24} style={{ lineHeight: 30 }}>{t('Hosting is free')}</T>
          <T size={14} tone="#FFFFFFB3" style={{ lineHeight: 20 }}>{t('No plan to pay for. Go live and take calls as much as you like. Huddle earns only when you do, from a share of the gifts fans send.')}</T>
        </View>

        <Card icon="live" tint="#E5484D" title={t('How hosting works')}>
          <Step number={1} title={t('Go live or take calls')} about={t('Stream to anyone who wants to watch, or take private one-to-one video calls about your topics.')} />
          <Step number={2} title={t('People send you gifts')} about={t('Viewers and callers buy coins and send you gifts, like a rose or a heart.')} />
          <Step number={3} title={t('You earn from every gift')} about={t('You get {cut} of what Huddle receives for each gift, after the {store} fee.', { cut: pct(hostCut), store: storeName() })} />
          <Step number={4} title={t('Withdraw to your bank')} about={t('Once you have {min} or more, you can withdraw it, up to once a week.', { min: moneyText(minimum, coins.currency, locale) })} />
        </Card>

        <Card icon="receipt" tint="#3DD68C" title={t('Where each payment goes')}>
          <T size={13} tone={color.soft} style={{ lineHeight: 19 }}>{t('When a fan pays {amount} for 100 coins and sends them to you:', { amount: money(coins.amount) })}</T>
          {/* One bar split into the three shares, so it's clear at a glance. */}
          <View style={{ flexDirection: 'row', height: 14, borderRadius: 7, overflow: 'hidden', gap: 2 }}>
            <View style={{ flex: split.store, backgroundColor: '#8C8F96' }} />
            <View style={{ flex: split.host, backgroundColor: '#3DD68C' }} />
            <View style={{ flex: split.huddle, backgroundColor: '#8E7CFF' }} />
          </View>
          <Share tint="#8C8F96" title={t('{store} fee', { store: storeName() })} amount={money(split.store)} about={t('Apple and Google take {fee} of every payment made in any app. Huddle never gets this part.', { fee: pct(storeFee) })} />
          <Share tint="#3DD68C" title={t('You get')} amount={money(split.host)} about={t('{cut} of what’s left after the store’s fee.', { cut: pct(hostCut) })} />
          <Share tint="#8E7CFF" title={t('Huddle keeps')} amount={money(split.huddle)} about={t('The other {rest}. It pays for the live video, bank payout fees, safety checks and running the app.', { rest: pct(1 - hostCut) })} />
        </Card>

        <Card icon="gift" tint="#F5C451" title={t('Your earnings')}>
          <View style={[styles.row, { gap: 8 }]}>
            <T bold size={28}>{String(wallet?.earned ?? 0)}</T>
            <T size={15} tone={color.soft}>{t('coins earned from gifts')}</T>
          </View>
          <T size={14} tone={color.soft}>{t('Worth about {amount}', { amount: money(coinsWorth(wallet?.earned ?? 0, country)) })}</T>
          <View style={[styles.center, { height: 48, borderRadius: 24, backgroundColor: '#FFFFFF14', borderWidth: 1, borderColor: '#FFFFFF26' }]}>
            <T bold size={15} tone={color.muted}>{t('Withdraw · coming soon')}</T>
          </View>
          <T size={12} tone={color.muted} style={{ lineHeight: 17 }}>{t('Withdrawing to your bank isn’t ready yet. Your earnings are kept safe and counted until it is, and we’ll tell you when you can withdraw. Your first withdrawal asks for a quick ID check, as banks need.')}</T>
        </Card>

        <Card icon="flag" tint="#4FD1C5" title={t('Rules for hosts')}>
          <T size={13} tone={color.soft} style={{ lineHeight: 20 }}>{t('You must be 18 or older. No sexual content, no flirting for money, and no phone numbers, links or other apps. Breaking the rules stops your lives and your earnings.')}</T>
        </Card>
      </ScrollView>
    </View>
  );
}

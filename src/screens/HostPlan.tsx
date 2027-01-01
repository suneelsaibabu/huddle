// Being a host: how it works, the 15 free days and the plan after them, and what a host earns from gifts. Opened from
// the free-days card on Go Live. Honest about what isn't ready yet: the host plan isn't on sale and payouts aren't set
// up, so earnings are counted and kept until they are.
import { useEffect, useState } from 'react';
import { Pressable, ScrollView, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { app } from '../appModel.ts';
import { t } from '../core/language.ts';
import { hostShare, hostTrial } from '../core/livePlans.ts';
import { Icon, type IconName } from '../ui/icons.tsx';
import { T, styles } from '../ui/kit.tsx';
import { color } from '../ui/theme.ts';
import { useLiveWallet } from './LivePlans.tsx';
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

export const hostDaysTitle = (host: HostDays) => (!host.isStarted ? t('Become a host · {days} days free', { days: String(host.days) })
  : host.isOver ? t('Your {days} free host days are over', { days: String(host.days) })
  : host.daysLeft === 1 ? t('1 free host day left') : t('{count} free host days left', { count: String(host.daysLeft) }));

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
  const host = useHostDays();
  const { wallet } = useLiveWallet();
  const share = `${Math.round(hostShare * 100)}%`;
  return (
    <View style={{ flex: 1, backgroundColor: color.black }}>
      <View style={[styles.row, { gap: 6, paddingTop: insets.top + 6, paddingHorizontal: 10, paddingBottom: 8 }]}>
        <Pressable role="button" accessibilityLabel={t('Back')} hitSlop={8} onPress={() => app.set({ livePage: undefined })} style={[styles.center, { width: 44, height: 44 }]}>
          <Icon name="back" size={22} />
        </Pressable>
        <T bold size={22} style={{ flex: 1, lineHeight: 27 }}>{t('Being a host')}</T>
      </View>
      <ScrollView style={{ flex: 1 }} contentContainerStyle={{ paddingHorizontal: 16, paddingTop: 6, paddingBottom: insets.bottom + 30, gap: 14 }}>
        {/* Where they are now. */}
        <View style={{ gap: 6, padding: 18, borderRadius: 24, borderWidth: 1, borderColor: '#8E7CFF80', backgroundColor: '#8E7CFF26' }}>
          <T bold size={24} style={{ lineHeight: 30 }}>{host ? hostDaysTitle(host) : t('Become a host · {days} days free', { days: String(hostTrial.days) })}</T>
          <T size={14} tone="#FFFFFFB3" style={{ lineHeight: 20 }}>
            {!host || !host.isStarted ? t('Your free days start the first time you go live. Watching lives is always free.')
              : host.isOver ? t('Host plans are coming soon. You can keep going live for now.') : t('Go live as much as you like. Watching lives is always free.')}
          </T>
        </View>

        <Card icon="live" tint="#E5484D" title={t('How hosting works')}>
          <Step number={1} title={t('Go live or take calls')} about={t('Stream to anyone who wants to watch, or take private one-to-one video calls about your topics.')} />
          <Step number={2} title={t('People send you gifts')} about={t('Viewers and callers buy coins and send you gifts, like a rose or a heart.')} />
          <Step number={3} title={t('You earn from every gift')} about={t('You keep {share} of each gift’s coins. Huddle keeps the rest to run the app.', { share })} />
          <Step number={4} title={t('Your earnings add up here')} about={t('Every gift you get is counted in your earnings below.')} />
        </Card>

        <Card icon="sparkle" tint="#8E7CFF" title={t('Plans')}>
          <View style={{ gap: 10 }}>
            <View style={[styles.row, { gap: 12, alignItems: 'flex-start' }]}>
              <Icon name="check" size={16} color="#3DD68C" />
              <View style={{ flex: 1, gap: 2 }}>
                <T bold size={15}>{t('Free: {days} days', { days: String(hostTrial.days) })}</T>
                <T size={13} tone={color.soft} style={{ lineHeight: 19 }}>{t('From your first live. Go live and take calls as much as you like, with everything open.')}</T>
              </View>
            </View>
            <View style={[styles.row, { gap: 12, alignItems: 'flex-start' }]}>
              <Icon name="sparkle" size={16} color="#C9BFFF" />
              <View style={{ flex: 1, gap: 2 }}>
                <T bold size={15}>{t('Host plan: coming soon')}</T>
                <T size={13} tone={color.soft} style={{ lineHeight: 19 }}>{t('After the free days, hosts will need a monthly plan to go live. Its price isn’t set yet. Until it’s on sale, you can keep going live for free.')}</T>
              </View>
            </View>
          </View>
        </Card>

        <Card icon="gift" tint="#F5C451" title={t('Your earnings')}>
          <View style={[styles.row, { gap: 8 }]}>
            <T bold size={28}>{String(wallet?.earned ?? 0)}</T>
            <T size={15} tone={color.soft}>{t('coins earned from gifts')}</T>
          </View>
          <View style={[styles.center, { height: 48, borderRadius: 24, backgroundColor: '#FFFFFF14', borderWidth: 1, borderColor: '#FFFFFF26' }]}>
            <T bold size={15} tone={color.muted}>{t('Withdraw · coming soon')}</T>
          </View>
          <T size={12} tone={color.muted} style={{ lineHeight: 17 }}>{t('Withdrawing to your bank isn’t ready yet. Your earnings are kept safe and counted until it is, and we’ll tell you when you can withdraw.')}</T>
        </Card>

        <Card icon="flag" tint="#4FD1C5" title={t('Rules for hosts')}>
          <T size={13} tone={color.soft} style={{ lineHeight: 20 }}>{t('You must be 18 or older. No sexual content, no flirting for money, and no phone numbers, links or other apps. Breaking the rules stops your lives and your earnings.')}</T>
        </Card>
      </ScrollView>
    </View>
  );
}

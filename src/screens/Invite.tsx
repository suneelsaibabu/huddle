// Invite friends: share a code. When a friend who used it makes their first purchase in Huddle, both get Huddle credit,
// spent in Huddle on Live coins, Plus or promotions. Huddle's server checks the codes and keeps the credit.
import { useEffect, useState } from 'react';
import { Share, View } from 'react-native';
import * as Clipboard from 'expo-clipboard';
import { app, useApp } from '../appModel.ts';
import { money } from '../core/catalog.ts';
import { t } from '../core/language.ts';
import { inviteMessage, referralCreditCents } from '../core/referral.ts';
import { Button, Field, T, styles } from '../ui/kit.tsx';
import { color } from '../ui/theme.ts';
import { AIWave } from '../ui/AIWave.tsx';
import { Sheet } from './Sheet.tsx';

export function Invite({ close }: { close: () => void }) {
  useApp();
  const { referral } = app;
  const [typed, setTyped] = useState(app.pendingInvite ?? '');
  const [problem, setProblem] = useState<string>();
  const [isUsing, setUsing] = useState(false);
  useEffect(() => { void app.loadReferral(); }, []);
  const credit = money(referral?.reward ?? referralCreditCents);
  // A code copied from the invite page, pasted with one tap.
  const paste = async () => {
    const text = (await Clipboard.getStringAsync().catch(() => '')).trim().toUpperCase();
    const code = /HU[A-Z0-9]{6}/.exec(text)?.[0];
    if (code) { setTyped(code); setProblem(undefined); } else setProblem('No invite code copied.');
  };
  const use = async () => {
    setUsing(true);
    setProblem(await app.useInviteCode(typed));
    setUsing(false);
  };
  return (
    <Sheet title={t('Invite friends')} close={close}>
      <T size={14} tone={color.soft}>{t('When a friend joins with your code and makes their first purchase in Huddle, you both get {credit} of Huddle credit.', { credit })}</T>
      <T size={13} tone={color.muted}>{t('Credit pays for Live coins, Plus and business promotions in Huddle. It isn’t cash.')}</T>
      {!referral ? (app.aiServer ? <AIWave /> : <T size={13} tone={color.muted}>{t('Invites need Huddle’s server.')}</T>) : (
        <>
          <View style={[styles.box, { padding: 14, gap: 4, alignItems: 'center' }]}>
            <T size={12} tone={color.muted}>{t('Your code')}</T>
            <T bold size={24} selectable style={{ letterSpacing: 2 }}>{referral.code}</T>
          </View>
          <Button label="Share my code" icon="share" onPress={() => void Share.share({ message: inviteMessage(referral.code, credit) })} />
          <View style={[styles.box, { padding: 14, gap: 6 }]}>
            <T bold size={15}>{t('Your credit: {amount}', { amount: money(referral.credit) })}</T>
            <T size={13} tone={color.soft}>{t('Friends who joined with your code: {count}', { count: String(referral.friends) })}</T>
            <T size={13} tone={color.soft}>{t('Friends who made a purchase: {count}', { count: String(referral.rewardedFriends) })}</T>
            {referral.earned > 0 && <T size={13} tone={color.muted}>{t('Earned so far: {amount}', { amount: money(referral.earned) })}</T>}
          </View>
          {referral.usedCode ? (
            <T size={13} tone={color.muted}>{referral.isRewarded ? t('You got {credit} for joining with a friend’s code.', { credit }) : t('You used a friend’s code. Your credit comes with your first purchase.')}</T>
          ) : !referral.hasPaid && (
            <View style={{ gap: 8 }}>
              <T bold size={15}>{t('Got a friend’s code?')}</T>
              <View style={styles.row}>
                <Field label="Invite code" placeholder="HU4K7Q2M" autoCapitalize="characters" autoCorrect={false} value={typed} maxLength={12}
                  onChangeText={(text) => { setTyped(text); setProblem(undefined); }} style={{ flex: 1 }} />
                {!typed.trim() && <Button small label="Paste" onPress={() => void paste()} />}
                <Button small label="Use" disabled={!typed.trim() || isUsing} onPress={() => void use()} />
              </View>
              {!!problem && <T size={13} tone={color.dangerText} aria-live="polite">{t(problem)}</T>}
            </View>
          )}
          <T size={12} tone={color.muted}>{t('Test version: purchases are test purchases, so credit is test credit too.')}</T>
        </>
      )}
    </Sheet>
  );
}

// Invite friends: share a code, and both get Huddle credit when the friend finishes their first booking.
import { useState } from 'react';
import { Share, View } from 'react-native';
import { app } from '../appModel.ts';
import { money } from '../core/catalog.ts';
import { t } from '../core/language.ts';
import { inviteMessage, referralCreditCents } from '../core/referral.ts';
import { Button, Field, T, styles } from '../ui/kit.tsx';
import { color } from '../ui/theme.ts';
import { Sheet } from './Sheet.tsx';

export function Invite({ close }: { close: () => void }) {
  const { referral } = app;
  const [typed, setTyped] = useState('');
  const [problem, setProblem] = useState<string>();
  const credit = money(referralCreditCents);
  const hasBooked = app.bookings.list.length > 0;
  return (
    <Sheet title={t('Invite friends')} close={close}>
      <T size={14} tone={color.soft}>{t('When a friend you invite makes their first booking, you both get {credit} of Huddle credit.', { credit })}</T>
      <View style={[styles.box, { padding: 14, gap: 4, alignItems: 'center' }]}>
        <T size={12} tone={color.muted}>{t('Your code')}</T>
        <T bold size={24} selectable style={{ letterSpacing: 2 }}>{referral.code}</T>
      </View>
      <Button label="Share my code" icon="share" onPress={() => void Share.share({ message: inviteMessage(referral.code, credit) })} />
      <T bold size={15}>{t('Your credit: {amount}', { amount: money(referral.creditCents) })}</T>
      {referral.invitedBy ? (
        <T size={13} tone={color.muted}>{referral.isRewarded ? t('You got {credit} for joining with {code}.', { credit, code: referral.invitedBy }) : t('Used {code}. Your credit comes with your first booking.', { code: referral.invitedBy })}</T>
      ) : !hasBooked && (
        <View style={{ gap: 8 }}>
          <T bold size={13} tone={color.muted}>{t('Got a friend’s code?')}</T>
          <View style={styles.row}>
            <Field label="Invite code" placeholder="HU4K7Q2M" autoCapitalize="characters" autoCorrect={false} value={typed} maxLength={12}
              onChangeText={(text) => { setTyped(text); setProblem(undefined); }} style={{ flex: 1 }} />
            <Button small label="Use" disabled={!typed.trim()} onPress={() => setProblem(app.useInviteCode(typed))} />
          </View>
          {!!problem && <T size={13} tone={color.dangerText} aria-live="polite">{t(problem)}</T>}
        </View>
      )}
    </Sheet>
  );
}

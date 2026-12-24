import { t } from '../core/language.ts';
import { useState } from 'react';
import { Linking, Platform, Pressable, View } from 'react-native';
import type { ChatSession } from '../core/session.ts';
import { Metal, PlainButton, Button, T, styles } from '../ui/kit.tsx';
import { color } from '../ui/theme.ts';

/** What a card needs from the chat it's in. An order for one person has no chat. */
export type CardPerson = Pick<ChatSession, 'me' | 'nameOf' | 'perform'>;

type Card = { id: string; payer: string };

/** After the payer's yes, a link to the app where they confirm and pay. Huddle itself never orders or pays there. */
export function HandOff({ session, card, appName, url, summary, nextStep }: {
  session: CardPerson; card: Card; appName: string; url: string; /** What the payer approved. */ summary: string; /** What the payer still has to do in the other app. */ nextStep: string;
}) {
  const isPayer = card.payer === session.me;
  const payer = session.nameOf(card.payer);
  return (
    <View style={[styles.box, { gap: 8, borderWidth: 1, borderColor: color.soft }]}>
      <T bold>{isPayer ? t('You approved {what}', { what: summary }) : t('{who} approved {what}', { who: payer, what: summary })}</T>
      {isPayer ? (
        <>
          <T size={13} tone={color.soft}>{nextStep}</T>
          <AppLink label={t('Open {app} to confirm', { app: appName })} url={url} />
        </>
      ) : <T size={13} tone={color.soft}>{t("{who} confirms and pays in {app}. Huddle can't see when that's done.", { who: payer, app: appName })}</T>}
    </View>
  );
}

/** The exact total, and the payer's yes or no. */
export function PayerAsk({ session, card, summary, question, approveLabel, approve, other }: {
  session: CardPerson; card: Card; summary: string; question: string; approveLabel: string; approve: () => void; /** A second way to go on. */ other?: { label: string; approve: () => void };
}) {
  const [saidNotYet, setSaidNotYet] = useState(false);
  const isPayer = card.payer === session.me;
  const payer = session.nameOf(card.payer);
  return (
    <View style={[styles.box, { gap: 8, borderWidth: 1, borderColor: color.dashed }]}>
      <View style={[styles.row, { justifyContent: 'space-between' }]}>
        <T bold size={16} style={{ flexShrink: 1 }}>{summary}</T>
        <T size={12} tone={color.muted}>{isPayer ? t("You're paying.") : t('{who} is paying.', { who: payer })}</T>
      </View>
      {isPayer ? (
        <>
          <T size={14} tone={color.soft}>{question}</T>
          <View style={styles.row}>
            <Button small label={approveLabel} style={{ flex: 1 }} onPress={approve} />
            <Button small label="Not yet" finish="graphite" onPress={() => setSaidNotYet(true)} />
          </View>
          {other && <PlainButton label={other.label} text={other.label} tone={color.soft} onPress={other.approve} style={{ marginVertical: -4 }} />}
          {saidNotYet && <T size={12} tone={color.muted}>{t('Okay, nothing is approved.')}</T>}
        </>
      ) : (
        <>
          <T size={13} tone={color.soft}>{t('Waiting for {who} to approve.', { who: payer })}</T>
          <PlainButton label="I'll pay instead" text="I'll pay instead" tone={color.soft} onPress={() => void session.perform({ type: 'offerToPay', cardID: card.id })} />
        </>
      )}
    </View>
  );
}

/** A real link on the web, where pages can't open other apps from a script. */
export function AppLink({ label, url, isQuiet }: { label: string; url: string; isQuiet?: boolean }) {
  const web = { href: url, hrefAttrs: { target: '_blank', rel: 'noopener' } };
  return (
    <Pressable role="link" accessibilityLabel={label} {...(Platform.OS === 'web' ? web : { onPress: () => void Linking.openURL(url).catch(() => {}) })}
      style={[styles.button, isQuiet && { minHeight: 40, flex: 1 }, { borderColor: isQuiet ? color.lineStrong : color.glassLine }]}>
      {/* Like the main buttons: dark, with white words. */}
      <Metal finish={isQuiet ? 'graphite' : 'glass'} />
      <T bold size={isQuiet ? 14 : undefined} tone={color.white}>{label}</T>
    </Pressable>
  );
}

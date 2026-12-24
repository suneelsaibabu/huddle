import { useState, type ReactNode } from 'react';
import { Modal, Pressable, ScrollView, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { app } from '../appModel.ts';
import { answersLeft, countryPrices, plans, priceLabels, pricesFor, totalFor, type Period } from '../core/aiLimit.ts';
import { localeOf, t } from '../core/language.ts';
import { TopBar } from './TopBar.tsx';
import { Button, Metal, RoundButton, T, Title, styles, dismissMode } from '../ui/kit.tsx';
import { color } from '../ui/theme.ts';

/** How much AI is left today and the ways to get more. It opens by itself when the day's AI runs out. Nothing is ever bought without a yes here. */
export function AIPlans() {
  const insets = useSafeAreaInsets();
  const [confirming, setConfirming] = useState<Period | 'topUp'>();
  const [period, setPeriod] = useState<Period>('month');
  const [country, setCountry] = useState(() => pricesFor(app.profile?.phone));
  const prices = priceLabels(country, localeOf(app.language));
  const use = app.aiUse;
  const left = answersLeft(use);
  const close = () => app.set({ showsPlans: false });
  const midnight = new Date();
  midnight.setHours(24, 0, 0, 0);
  const [problem, setProblem] = useState<string>();
  const time = (use.resetsAt ? new Date(use.resetsAt) : midnight).toLocaleTimeString(localeOf(app.language), { hour: 'numeric', minute: '2-digit' });

  const confirm = (purchase: Period | 'topUp', question: string) => (
    <View style={{ gap: 8 }}>
      <T bold size={14}>{question}</T>
      {purchase !== 'topUp' && <T size={13} tone={color.muted}>{t(purchase === 'year' ? 'Renews every year until you cancel.' : 'Renews every month until you cancel.')}</T>}
      <T size={13} tone={color.muted}>{t('Test version: no money is charged. In the finished app, Apple or Google will ask you to confirm.')}</T>
      <View style={styles.row}>
        <Button small label="Confirm test purchase" onPress={() => { setConfirming(undefined); void app.buy(purchase).then(setProblem); }} style={{ flex: 1 }} />
        <Button small label="Cancel" finish="graphite" onPress={() => setConfirming(undefined)} />
      </View>
    </View>
  );

  return (
    <Modal animationType="slide" onRequestClose={close}>
      <View style={{ flex: 1, width: '100%', maxWidth: 460, alignSelf: 'center', backgroundColor: color.black }}>
        <TopBar />
        <View style={[styles.row, { gap: 12, paddingTop: 8, paddingHorizontal: 16, paddingBottom: 8 }]}>
          <RoundButton icon="close" label="Close" onPress={close} />
          <View style={{ flex: 1 }}><Title size={22}>{t('Huddle AI today')}</Title></View>
        </View>
        <ScrollView keyboardDismissMode={dismissMode} contentContainerStyle={{ padding: 16, gap: 12, paddingBottom: insets.bottom + 24 }}>
          <View aria-live="polite" style={{ gap: 6 }}>
            <T bold size={17}>{left ? t('{left} of {total} answers left today', { left, total: totalFor(use) }) : t("You've used today's AI answers")}</T>
            <T size={14} tone={color.muted}>{t("Chats, calls and everything else keep working. You only pay if you choose a plan or top-up.")}</T>
          </View>

          {problem && <T size={14} tone={color.dangerText} aria-live="polite">{t(problem)}</T>}
          <Option title={t('Wait')} detail={t('You get new answers at {time}.', { time })}>
            {!left && <Button small label="I'll wait" finish="graphite" onPress={close} />}
          </Option>
          <Option title="Huddle Plus" detail={app.aiServer ? t('{count} answers a day, the first {best} from a stronger AI', { count: plans.plus, best: plans.strong }) : t('{count} answers a day', { count: plans.plus })}>
            {use.plus ? (
              <>
                <T bold size={14}>{t(use.plus === 'year' ? 'You have the yearly test plan.' : 'You have the monthly test plan.')}</T>
                <Button small label="End test plan" finish="graphite" onPress={() => void app.buy('end').then(setProblem)} />
              </>
            ) : (
              <>
                <View role="radiogroup" style={{ flexDirection: 'row', gap: 8 }}>
                  <PeriodChoice label={t('Monthly')} price={t('{price} a month', { price: prices.month })} isChosen={period === 'month'} onPress={() => { setPeriod('month'); setConfirming(undefined); }} />
                  <PeriodChoice label={t('Yearly')} price={t('{price} a year', { price: prices.year })} note={t('2 months free')} isChosen={period === 'year'} onPress={() => { setPeriod('year'); setConfirming(undefined); }} />
                </View>
                {confirming === period
                  ? confirm(period, period === 'year' ? t('Get Huddle Plus for {price} a year?', { price: prices.year }) : t('Get Huddle Plus for {price} a month?', { price: prices.month }))
                  : <Button small label="Choose Huddle Plus" onPress={() => setConfirming(period)} />}
              </>
            )}
          </Option>
          <Option title={t('Top-up')} detail={t('{count} more answers, for today only', { count: plans.topUp })} price={t('{price} once', { price: prices.topUp })}>
            {confirming === 'topUp' ? confirm('topUp', t('Add {count} answers for {price}?', { count: plans.topUp, price: prices.topUp }))
              : <Button small label="Choose top-up" finish="graphite" onPress={() => setConfirming('topUp')} />}
          </Option>
          <Option title={t('Your own AI')} detail={t("Use your Claude key, billed by Anthropic. Huddle's limit doesn't apply. ChatGPT isn't available yet.")}>
            <Button small label="Connect your AI" finish="graphite" onPress={() => app.set({ showsPlans: false, isConnectingAI: true })} />
          </Option>
          <T bold size={13} tone={color.muted} style={{ marginTop: 6 }}>{t('Prices for {country}', { country: country.name })}</T>
          <T size={13} tone={color.muted}>{t('Sample prices, set for each country. Tap one to compare. In the finished app, your App Store or Google Play country sets the price.')}</T>
          <View role="radiogroup" style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
            {countryPrices.map((item) => (
              <Pressable key={item.id} role="radio" aria-checked={item === country} accessibilityLabel={item.name} onPress={() => { setCountry(item); setConfirming(undefined); }} style={[styles.chip, { minHeight: 44 }]}>
                {item === country && <Metal finish="silver" />}
                <T bold size={13} tone={item === country ? color.ink : color.soft}>{item.name}</T>
              </Pressable>
            ))}
          </View>
        </ScrollView>
      </View>
    </Modal>
  );
}

function Option({ title, detail, price, children }: { title: string; detail: string; price?: string; children?: ReactNode }) {
  return (
    <View style={[styles.box, { padding: 14, gap: 10 }]}>
      <View style={{ gap: 3 }}>
        <View style={[styles.row, { justifyContent: 'space-between' }]}>
          <T bold size={16} style={{ flexShrink: 1 }}>{title}</T>
          {price && <T bold size={14} tone={color.soft}>{price}</T>}
        </View>
        <T size={13} tone={color.muted}>{detail}</T>
      </View>
      {children}
    </View>
  );
}

function PeriodChoice({ label, price, note, isChosen, onPress }: { label: string; price: string; note?: string; isChosen: boolean; onPress: () => void }) {
  return (
    <Pressable role="radio" aria-checked={isChosen} accessibilityLabel={[label, price, note].filter(Boolean).join(', ')} onPress={onPress}
      style={{ flex: 1, padding: 12, gap: 2, borderRadius: 14, borderWidth: 1.5, borderColor: isChosen ? color.bright : color.line, backgroundColor: color.field }}>
      <T bold size={14}>{label}</T>
      <T size={13} tone={color.soft}>{price}</T>
      {note && <T bold size={12} tone={color.bright}>{note}</T>}
    </Pressable>
  );
}

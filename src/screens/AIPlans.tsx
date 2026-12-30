import { useState, type ReactNode } from 'react';
import { Pressable, ScrollView, View } from 'react-native';
import { Modal } from '../ui/Modal.tsx';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { app } from '../appModel.ts';
import { plusMonthOf, trialDaysLeft, yearSavesPercent, answersLeft, freePlan, placesLeft, plusIn, priceLabels, searchPacks, searchesLeft, topUpAnswers, type Period, type SearchPack } from '../core/aiLimit.ts';
import { AIMeter } from '../ui/AIMeter.tsx';
import { localeOf, t } from '../core/language.ts';
import { TopBar } from './TopBar.tsx';
import { Button, RoundButton, T, Title, styles, dismissMode } from '../ui/kit.tsx';
import { color } from '../ui/theme.ts';

/** How much AI is left today and the ways to get more. It opens by itself when the day's AI runs out. Nothing is ever bought without a yes here. */
export function AIPlans() {
  const insets = useSafeAreaInsets();
  const [confirming, setConfirming] = useState<Period | 'topUp' | SearchPack>();
  const [period, setPeriod] = useState<Period>('month');
  // Only this person's own country's prices are shown. They pick the country at sign-in, or in Settings.
  const country = app.prices;
  const prices = priceLabels(country, localeOf(app.language));
  const use = app.aiUse;
  const left = answersLeft(use);
  const plus = plusIn(use.plus ? use.country : country.id);
  const close = () => app.set({ showsPlans: false });
  const [problem, setProblem] = useState<string>();
  const [today, locale] = [new Date(), localeOf(app.language)];
  const time = use.plus ? new Date(use.monthResetsAt ?? new Date(today.getFullYear(), today.getMonth() + 1, 1)).toLocaleDateString(locale, { month: 'long', day: 'numeric' })
    : new Date(use.resetsAt ?? new Date(today.getFullYear(), today.getMonth(), today.getDate() + 1)).toLocaleTimeString(locale, { hour: 'numeric', minute: '2-digit' });

  const confirm = (purchase: Period | 'topUp' | SearchPack, question: string) => (
    <View style={{ gap: 8 }}>
      <T bold size={14}>{question}</T>
      {(purchase === 'month' || purchase === 'year') && <T size={13} tone={color.muted}>{t(purchase === 'year' ? 'Renews every year until you cancel.' : 'Renews every month until you cancel.')}</T>}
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
          <View style={{ flex: 1 }}><Title size={22}>Huddle AI</Title></View>
        </View>
        <ScrollView keyboardDismissMode={dismissMode} contentContainerStyle={{ padding: 16, gap: 12, paddingBottom: insets.bottom + 24 }}>
          <View aria-live="polite" style={{ gap: 6 }}>
            {!left && <T bold size={17}>{t("You've used your AI answers for now.")}</T>}
            {!!left && !searchesLeft(use) && <T bold size={17}>{t("You've used your web searches for now.")}</T>}
            <View style={[styles.box, { padding: 14 }]}><AIMeter /></View>
            <T size={13} tone={color.muted}>{t('A web search is when AI looks things up for you: a product’s prices, places, events or the latest facts. Plain answers don’t use one.')}</T>
            <T size={14} tone={color.muted}>{t("Chats, calls and everything else keep working. You only pay if you choose a plan or top-up.")}</T>
            <T size={14} tone={color.muted}>{t(use.plus ? 'Your answers start again on {time}.' : 'You get new answers at {time}.', { time })}</T>
            <T size={14} tone={color.muted}>{t('Chats, calls, Live and saved deals don’t use up answers. {count} place searches left this month.', { count: placesLeft(use) })}</T>
          </View>

          {!!problem && <T size={14} tone={color.dangerText} aria-live="polite">{t(problem)}</T>}
          <Option title={t('Free')} detail={t('{count} answers a day, and {searches} web searches and {places} place searches a month', { count: freePlan.answers, searches: freePlan.searches, places: freePlan.places })}>
            {!left && <Button small label="I'll wait" finish="graphite" onPress={close} />}
          </Option>
          <Option title="Huddle Plus" detail={plus.strong ? t('{count} answers and {searches} web searches a month, {best} a day from a stronger AI, and {places} place searches', { count: plus.answers, searches: plus.searches, best: plus.strong, places: plus.places })
            : t('{count} answers and {searches} web searches a month, and {places} place searches', { count: plus.answers, searches: plus.searches, places: plus.places })}>
            <View style={{ gap: 4 }}>
              {/* What the searches are for: Huddle's AI, deals and reviews, news and places. */}
              <T size={13} tone={color.soft}>{t('• Best prices: compare any product across stores in your country')}</T>
              <T size={13} tone={color.soft}>{t('• More deals and products to look through in Reviews')}</T>
              <T size={13} tone={color.soft}>{t('• AI that looks things up: places, events and the latest facts')}</T>
              <T size={13} tone={color.soft}>{t('• News and reviews summed up in your language')}</T>
            </View>
            {use.plus && use.plus !== 'trial' ? (
              <>
                <T bold size={14}>{t(use.plus === 'year' ? 'You have the yearly test plan.' : 'You have the monthly test plan.')}</T>
                <Button small label="End test plan" finish="graphite" onPress={() => void app.buy('end').then(setProblem)} />
              </>
            ) : (
              <>
                {use.plus === 'trial' && <T bold size={14} tone={color.accent}>{t('Free Plus trial: {count} days left. After that you go back to Free, and you’re never charged.', { count: String(trialDaysLeft(use)) })}</T>}
                <View role="radiogroup" style={{ flexDirection: 'row', gap: 8 }}>
                  <PeriodChoice label={t('Monthly')} price={t('{price} a month', { price: prices.month })} isChosen={period === 'month'} onPress={() => { setPeriod('month'); setConfirming(undefined); }} />
                  <PeriodChoice label={t('Yearly')} price={t('{price} a year', { price: prices.year })} note={t('Save {percent}%', { percent: yearSavesPercent(plusMonthOf(country)) })} isChosen={period === 'year'} onPress={() => { setPeriod('year'); setConfirming(undefined); }} />
                </View>
                {confirming === period
                  ? confirm(period, period === 'year' ? t('Get Huddle Plus for {price} a year?', { price: prices.year }) : t('Get Huddle Plus for {price} a month?', { price: prices.month }))
                  : <Button small label="Choose Huddle Plus" onPress={() => setConfirming(period)} />}
              </>
            )}
          </Option>
          {/* Web search packs, for when the plan's searches run out. Used until the month ends. */}
          <Option title={t('Web search packs')} detail={t('More web searches, to use this month. Used only after your plan’s run out.')}>
            {confirming === 'search20' || confirming === 'search50'
              ? confirm(confirming, t('Add {count} web searches for {price}?', { count: searchPacks[confirming], price: prices[confirming] }))
              : (
                <View style={{ flexDirection: 'row', gap: 8 }}>
                  {(['search20', 'search50'] as const).map((pack) => (
                    <Pressable key={pack} role="button" accessibilityLabel={t('{count} web searches for {price}', { count: searchPacks[pack], price: prices[pack] })} onPress={() => setConfirming(pack)}
                      style={({ pressed }) => ({ flex: 1, padding: 12, gap: 2, borderRadius: 14, borderWidth: 1.5, borderColor: pack === 'search50' ? color.bright : color.line, backgroundColor: pressed ? '#FFFFFF14' : color.field })}>
                      <T bold size={15}>{t('{count} searches', { count: searchPacks[pack] })}</T>
                      <T size={13} tone={color.soft}>{t('{price} once', { price: prices[pack] })}</T>
                      {pack === 'search50' && <T bold size={12} tone={color.bright}>{t('Best value')}</T>}
                    </Pressable>
                  ))}
                </View>
              )}
          </Option>
          <Option title={t('Top-up')} detail={t('{count} more answers, to use this month', { count: topUpAnswers })} price={t('{price} once', { price: prices.topUp })}>
            {confirming === 'topUp' ? confirm('topUp', t('Add {count} answers for {price}?', { count: topUpAnswers, price: prices.topUp }))
              : <Button small label="Choose top-up" finish="graphite" onPress={() => setConfirming('topUp')} />}
          </Option>
          <T size={13} tone={color.muted} style={{ marginTop: 6 }}>{t('Prices for {country}, your home country, even when you travel. Sample prices. In the finished app, your App Store or Google Play country sets the price.', { country: country.name })}</T>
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
          {!!price && <T bold size={14} tone={color.soft}>{price}</T>}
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
      {!!note && <T bold size={12} tone={color.bright}>{note}</T>}
    </Pressable>
  );
}

import { useState, type ReactNode } from 'react';
import { Pressable, ScrollView, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { app } from '../appModel.ts';
import { pricesFor, type Period } from '../core/aiLimit.ts';
import { businessKinds, type BusinessKind } from '../core/business.ts';
import { businessPlans, businessPrice, type BusinessPlan } from '../core/directory.ts';
import { localeOf, t } from '../core/language.ts';
import { Icon } from '../ui/icons.tsx';
import { Avatar, Button, Field, Metal, RoundButton, T, Title, styles, dismissMode } from '../ui/kit.tsx';
import { color } from '../ui/theme.ts';

/** Where a business picks a plan, and sees its account after. Nothing is ever bought without a yes here. */
export function BusinessAccount() {
  const insets = useSafeAreaInsets();
  return (
    <ScrollView keyboardDismissMode={dismissMode} keyboardShouldPersistTaps="handled" contentContainerStyle={{ padding: 20, paddingTop: 8, paddingBottom: insets.bottom + 24, gap: 14 }}>
      <View style={[styles.row, { gap: 12 }]}>
        <RoundButton icon="back" label="Back" onPress={() => app.set({ showsBusinessAccount: false })} />
        <View style={{ flex: 1 }}><Title size={22}>Huddle for Business</Title></View>
      </View>
      {app.businessAccount ? <Account /> : <SignUp />}
    </ScrollView>
  );
}

const number = (value: number) => value.toLocaleString(localeOf(app.language));
const priceText = (plan: BusinessPlan, period: Period) =>
  plan.isDaily ? t('Free') : t(period === 'year' ? '{price} a year' : '{price} a month', { price: businessPrice(plan, period, pricesFor(app.profile?.phone), localeOf(app.language)) });

const answersText = (plan: BusinessPlan) => t(plan.isDaily ? '{count} AI answers a day' : '{count} AI answers a month', { count: number(plan.answers) });

function SignUp() {
  const [name, setName] = useState('');
  const [kind, setKind] = useState<BusinessKind>();
  const [period, setPeriod] = useState<Period>('month');
  const [plan, setPlan] = useState<BusinessPlan>(businessPlans[0]);
  const [isConfirming, setConfirming] = useState(false);
  const canChoose = !!name.trim() && !!kind;
  return (
    <>
      <T size={14} tone={color.muted}>{t('A page for your business, and an AI that answers your customers from your own information. A person can take over any time.')}</T>
      <Field label="Business name" value={name} onChangeText={(value) => { setName(value); setConfirming(false); }} maxLength={40} />
      <T bold size={13} tone={color.muted}>{t('Type of business')}</T>
      <Chips options={businessKinds} chosen={kind} onChoose={(value) => { setKind(value); setConfirming(false); }} />
      <T bold size={13} tone={color.muted}>{t('Plan')}</T>
      <Chips options={['Monthly', 'Yearly'] as const} chosen={period === 'month' ? 'Monthly' : 'Yearly'} onChoose={(value) => { setPeriod(value === 'Monthly' ? 'month' : 'year'); setConfirming(false); }} />
      {period === 'year' && <T bold size={13}>{t('2 months free')}</T>}
      <View role="radiogroup" style={{ gap: 8 }}>
        {businessPlans.map((item) => {
          const isChosen = item === plan;
          return (
            <Pressable key={item.id} role="radio" aria-checked={isChosen} onPress={() => { setPlan(item); setConfirming(false); }}
              accessibilityLabel={`${t(item.name)}, ${priceText(item, period)}, ${answersText(item)}`}
              style={[styles.row, { padding: 14, borderRadius: 16, borderWidth: 1.5, borderColor: isChosen ? color.bright : color.line, backgroundColor: color.field }]}>
              <View style={{ flex: 1, gap: 2 }}>
                <T bold size={16}>{t(item.name)}</T>
                <T size={13} tone={color.muted}>{answersText(item)}</T>
              </View>
              <T bold size={15}>{priceText(item, period)}</T>
            </Pressable>
          );
        })}
      </View>
      {plan.isDaily && <T size={13} tone={color.soft}>{t('Free plan: 10 AI answers a day, free forever. When they run out, new questions go to your team until midnight.')}</T>}
      <T size={13} tone={color.muted}>{t('If the month’s answers run out, AI pauses and your people can still chat. You’re never charged extra without your approval. Customers don’t pay to message you.')}</T>
      {isConfirming && canChoose ? (
        <View style={[styles.box, { padding: 14, gap: 8 }]}>
          <T bold size={15}>{t('Get {plan} for {name}: {price}?', { plan: t(plan.name), name: name.trim(), price: priceText(plan, period) })}</T>
          <T size={13} tone={color.muted}>{t(period === 'year' ? 'Renews every year until you cancel.' : 'Renews every month until you cancel.')}</T>
          <T size={13} tone={color.muted}>{t('Test version: no money is charged. Plans and prices are samples.')}</T>
          <View style={styles.row}>
            <Button small label="Confirm test purchase" onPress={() => app.setBusinessAccount({ name: name.trim(), kind, plan: plan.id, period })} style={{ flex: 1 }} />
            <Button small label="Cancel" finish="graphite" onPress={() => setConfirming(false)} />
          </View>
        </View>
      ) : (
        <>
          {!canChoose && <T size={13} tone={color.soft}>{t('Add a name and type to go on.')}</T>}
          <Button label={plan.isDaily ? 'Start free' : 'Continue'} disabled={!canChoose}
            onPress={() => (plan.isDaily && kind ? app.setBusinessAccount({ name: name.trim(), kind, plan: plan.id, period }) : setConfirming(true))} />
        </>
      )}
    </>
  );
}

function Account() {
  const [isEnding, setEnding] = useState(false);
  const account = app.businessAccount!;
  const plan = businessPlans.find((item) => item.id === account.plan)!;
  return (
    <>
      <View style={[styles.row, { gap: 12 }]}>
        <Avatar name={account.name} size={56} />
        <View style={{ flex: 1 }}>
          <T bold size={18}>{account.name}</T>
          <T size={13} tone={color.muted}>{t(account.kind)}</T>
        </View>
      </View>
      <Section title={t('{plan} test plan', { plan: t(plan.name) })}>
        <T size={14} tone={color.soft}>{priceText(plan, account.period)}</T>
        {plan.isDaily ? <FreeUse /> : <T size={14} tone={color.soft}>{t('{used} of {total} AI answers used this month', { used: number(0), total: number(plan.answers) })}</T>}
        {isEnding ? (
          <View style={styles.row}>
            <Button small label="End plan and remove page" onPress={() => app.setBusinessAccount(undefined)} style={{ flex: 1 }} />
            <Button small label="Cancel" finish="graphite" onPress={() => setEnding(false)} />
          </View>
        ) : <Button small label="End test plan" finish="graphite" onPress={() => setEnding(true)} />}
      </Section>
      <Section title={t('Ads on Status')}>
        <T size={14} tone={color.soft}>{t('Post to your followers for free, or pay to reach people who like what you offer.')}</T>
        <Button small label="Post to Status" onPress={() => app.set({ createsAd: true })} />
      </Section>
      <Section title={t('Your data')}>
        <T size={14} tone={color.soft}>{account.data ? t('{source}: sample connected', { source: t(account.data.source) }) : t('Connect your system so AI can answer each customer from their own records.')}</T>
        <Button small label={account.data ? 'Change what AI can use' : 'Connect your data'} finish={account.data ? 'graphite' : 'silver'} onPress={() => app.set({ connectsBusinessData: true })} />
      </Section>
      <Section title={t('Before customers can find you')}>
        <Todo text={t('Huddle checks that the business is yours')} />
        <Todo text={t('Add the people who answer customers')} />
        <T size={13} tone={color.muted}>{t('These steps aren’t built yet, so this page is only on your phone. The sample businesses show how it will look.')}</T>
        <Button small label="See sample businesses" finish="graphite" onPress={() => app.set({ showsBusinessAccount: false, findsBusinesses: true })} />
      </Section>
    </>
  );
}

/** What a free business sees when its answers for the day run out, shown as a sample. */
function FreeUse() {
  const [step, setStep] = useState<'offer' | 'confirm' | 'hidden'>('offer');
  const account = app.businessAccount!;
  const [free, starter] = businessPlans;
  return (
    <>
      <T size={14} tone={color.soft}>{t('{used} of {total} free AI answers used today', { used: number(free.answers), total: number(free.answers) })}</T>
      {step !== 'hidden' && (
        <View style={styles.privateBox}>
          <T bold size={15}>{t('You’ve used today’s 10 free AI answers')}</T>
          <T size={13} tone={color.soft}>{t('New questions now go to your team, and customers can still chat and call you for free. Free AI comes back at midnight.')}</T>
          <T size={13} tone={color.soft}>{t('Starter: {price}, with {count} AI answers.', { price: priceText(starter, 'month'), count: number(starter.answers) })}</T>
          {step === 'confirm' ? (
            <View style={{ gap: 8 }}>
              <T bold size={14}>{t('Get {plan} for {name}: {price}?', { plan: t(starter.name), name: account.name, price: priceText(starter, 'month') })}</T>
              <T size={13} tone={color.muted}>{t('Test version: no money is charged. Plans and prices are samples.')}</T>
              <View style={styles.row}>
                <Button small label="Confirm test purchase" onPress={() => app.setBusinessAccount({ ...account, plan: 'starter', period: 'month' })} style={{ flex: 1 }} />
                <Button small label="Cancel" finish="graphite" onPress={() => setStep('offer')} />
              </View>
            </View>
          ) : (
            <View style={styles.row}>
              <Button small label="Upgrade to Starter" onPress={() => setStep('confirm')} style={{ flex: 1 }} />
              <Button small label="Not now" finish="graphite" onPress={() => setStep('hidden')} />
            </View>
          )}
        </View>
      )}
    </>
  );
}

export const Section = ({ title, children }: { title: string; children: ReactNode }) => (
  <View style={[styles.box, { padding: 14, gap: 10 }]}><T bold size={16}>{title}</T>{children}</View>
);
const Todo = ({ text }: { text: string }) => (
  <View style={styles.row}><Icon name="lock" size={16} color={color.muted} /><T size={14} tone={color.soft} style={{ flex: 1 }}>{text}</T></View>
);

export function Chips<Option extends string>({ options, chosen, onChoose }: { options: readonly Option[]; chosen?: Option; onChoose: (option: Option) => void }) {
  return (
    <View role="radiogroup" style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
      {options.map((option) => (
        <Pressable key={option} role="radio" aria-checked={option === chosen} onPress={() => onChoose(option)} style={[styles.chip, { minHeight: 44 }]}>
          {option === chosen && <Metal finish="silver" />}
          <T bold size={13} tone={option === chosen ? color.ink : color.soft}>{t(option)}</T>
        </Pressable>
      ))}
    </View>
  );
}

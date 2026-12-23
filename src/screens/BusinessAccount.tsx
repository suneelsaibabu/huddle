import { useState, type ReactNode } from 'react';
import { Pressable, ScrollView, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { app } from '../appModel.ts';
import { pricesFor, type Period } from '../core/aiLimit.ts';
import { businessKinds, type BusinessKind } from '../core/business.ts';
import { businessPlans, extraLocationFactor, fitsPlan, planFor, planOf, planPrice, type BusinessPlan } from '../core/directory.ts';
import { isStale, type SyncMode } from '../core/listing.ts';
import { localeOf, t } from '../core/language.ts';
import { Icon } from '../ui/icons.tsx';
import { Avatar, Button, Field, Metal, RoundButton, T, Title, styles } from '../ui/kit.tsx';
import { color } from '../ui/theme.ts';

/** Where a business picks a plan, and sees its account after. Nothing is ever bought without a yes here. */
export function BusinessAccount() {
  const insets = useSafeAreaInsets();
  return (
    <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ padding: 20, paddingTop: 8, paddingBottom: insets.bottom + 24, gap: 14 }}>
      <View style={[styles.row, { gap: 12 }]}>
        <RoundButton icon="back" label="Back" onPress={() => app.set({ showsBusinessAccount: false })} />
        <View style={{ flex: 1 }}><Title size={22}>Huddle for Business</Title></View>
      </View>
      {app.businessAccount ? <Account /> : <SignUp />}
    </ScrollView>
  );
}

const number = (value: number) => value.toLocaleString(localeOf(app.language));
const priceText = (plan: BusinessPlan, period: Period, locations = 0) =>
  !plan.factor ? t('Free') : t(period === 'year' ? '{price} a year' : '{price} a month', { price: planPrice(plan, period, locations, pricesFor(app.profile?.phone), localeOf(app.language)) });

export const syncText: Record<SyncMode, string> = { upload: 'Update by uploading a file or typing it in', daily: 'Reads your file link every day', hourly: 'Reads your file link every hour', live: 'Live link to your own system' };
/** What a plan includes. AI answers aren't on the list: customers' own Huddle AI asks, on their plans. */
const includesText = (plan: BusinessPlan) => [
  t(plan.locations === 1 ? '1 location' : 'Up to {count} locations', { count: number(plan.locations) }),
  t(syncText[plan.sync]),
  t(plan.seats === 1 ? '1 person answering chats' : '{count} people answering chats', { count: number(plan.seats) }),
  t('{count} call minutes a month', { count: number(plan.callMinutes) }),
  ...(extraLocationFactor(plan) !== undefined ? [t('{price} a month for each location past {count}', { price: extraPrice(plan), count: number(plan.locations) })] : []),
].join(' · ');
const extraPrice = (plan: BusinessPlan) => {
  const { currency, month } = pricesFor(app.profile?.phone);
  return new Intl.NumberFormat(localeOf(app.language), { style: 'currency', currency, maximumFractionDigits: 0 }).format(Math.round(month * (extraLocationFactor(plan) ?? 0)));
};

function SignUp() {
  const [name, setName] = useState('');
  const [kind, setKind] = useState<BusinessKind>();
  const [period, setPeriod] = useState<Period>('month');
  const [plan, setPlan] = useState<BusinessPlan>(businessPlans[0]);
  const [isConfirming, setConfirming] = useState(false);
  const canChoose = !!name.trim() && !!kind;
  return (
    <>
      <T size={14} tone={color.muted}>{t('List your menu, prices, deals, locations and hours. Customers’ own Huddle AI finds you and answers from your data, and your people take the chats and calls it can’t.')}</T>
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
              accessibilityLabel={`${t(item.name)}, ${priceText(item, period)}, ${includesText(item)}`}
              style={[styles.row, { padding: 14, borderRadius: 16, borderWidth: 1.5, borderColor: isChosen ? color.bright : color.line, backgroundColor: color.field }]}>
              <View style={{ flex: 1, gap: 2 }}>
                <T bold size={16}>{t(item.name)}</T>
                <T size={13} tone={color.muted}>{includesText(item)}</T>
              </View>
              <T bold size={15}>{priceText(item, period)}</T>
            </Pressable>
          );
        })}
      </View>
      <T size={13} tone={color.muted}>{t('You never pay for AI answers: customers’ own Huddle AI asks, on their own plans. Every plan is found the same way in nearby and AI search. Customers don’t pay to message or call you.')}</T>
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
          <Button label={!plan.factor ? 'Start free' : 'Continue'} disabled={!canChoose}
            onPress={() => (!plan.factor && kind ? app.setBusinessAccount({ name: name.trim(), kind, plan: plan.id, period }) : setConfirming(true))} />
        </>
      )}
    </>
  );
}

function Account() {
  const [isEnding, setEnding] = useState(false);
  const account = app.businessAccount!;
  const plan = planOf(account.plan);
  const { listing } = account;
  const locations = listing?.locations.length ?? 0;
  const better = planFor(locations);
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
        <T size={14} tone={color.soft}>{priceText(plan, account.period, locations)}</T>
        <T size={13} tone={color.muted}>{includesText(plan)}</T>
        <T size={14} tone={color.soft}>{t('{count} of {total} locations listed', { count: number(locations), total: number(plan.locations) })}</T>
        {!fitsPlan(plan, locations) && <ChangePlan to={better} />}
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
        <T size={14} tone={color.soft}>{listing?.items.length || locations
          ? t('{items} items, {deals} deals and {locations} locations listed', { items: number(listing?.items.length ?? 0), deals: number(listing?.deals.length ?? 0), locations: number(locations) })
          : t('Add your menu or products, deals and locations so customers’ AI can answer from them.')}</T>
        {listing && isStale(listing, Date.now()) && <T size={13} tone={color.dangerText}>{t('Your data hasn’t been updated in a while, so customers may see old prices. Update it now.')}</T>}
        {account.data && <T size={13} tone={color.muted}>{t('{source}: sample connected', { source: t(account.data.source) })}</T>}
        <Button small label={listing ? 'Update your data' : 'Add your data'} finish={listing ? 'graphite' : 'silver'} onPress={() => app.set({ connectsBusinessData: true })} />
      </Section>
      <Section title={t('Before customers can find you')}>
        <Todo text={t('Huddle checks that the business is yours')} />
        <Todo text={t('Add the people who answer chats and calls')} />
        <T size={13} tone={color.muted}>{t('These steps aren’t built yet, so this page is only on your phone. The sample businesses show how it will look.')}</T>
        <Button small label="See sample businesses" finish="graphite" onPress={() => app.set({ showsBusinessAccount: false, findsBusinesses: true })} />
      </Section>
    </>
  );
}

/** A business with more locations than its plan lists picks a bigger plan. Nothing is bought without a yes here. */
function ChangePlan({ to }: { to: BusinessPlan }) {
  const [isConfirming, setConfirming] = useState(false);
  const account = app.businessAccount!;
  const locations = account.listing?.locations.length ?? 0;
  const price = priceText(to, account.period, locations);
  return (
    <View style={styles.privateBox}>
      <T bold size={15}>{t('Your plan lists fewer locations than you have')}</T>
      <T size={13} tone={color.soft}>{t('Customers can still find every location you listed before. To add more, choose {plan}: {price}.', { plan: t(to.name), price })}</T>
      {isConfirming ? (
        <View style={{ gap: 8 }}>
          <T bold size={14}>{t('Get {plan} for {name}: {price}?', { plan: t(to.name), name: account.name, price })}</T>
          <T size={13} tone={color.muted}>{t('Test version: no money is charged. Plans and prices are samples.')}</T>
          <View style={styles.row}>
            <Button small label="Confirm test purchase" onPress={() => app.setBusinessAccount({ ...account, plan: to.id })} style={{ flex: 1 }} />
            <Button small label="Cancel" finish="graphite" onPress={() => setConfirming(false)} />
          </View>
        </View>
      ) : <Button small label={`Choose ${to.name}`} onPress={() => setConfirming(true)} />}
    </View>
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

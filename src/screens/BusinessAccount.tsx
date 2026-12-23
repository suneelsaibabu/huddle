import { useState, type ReactNode } from 'react';
import { Pressable, ScrollView, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { app } from '../appModel.ts';
import { pricesFor, type Period } from '../core/aiLimit.ts';
import { businessKinds, type BusinessKind } from '../core/business.ts';
import { brandTotal, businessPlans, fitsPlan, locationPlan, planFor, planOf, planPrice, type BusinessPlan } from '../core/directory.ts';
import { claimed, ended, hoursIn, invitedBy, isStale, itemsAt, sampleInviteCode, withLocation, type BrandLocation, type SyncMode } from '../core/listing.ts';
import { localeOf, t } from '../core/language.ts';
import { Icon } from '../ui/icons.tsx';
import { Avatar, Button, Field, Metal, RoundButton, T, Title, styles } from '../ui/kit.tsx';
import { color } from '../ui/theme.ts';
import { Picture } from '../ui/Picture.tsx';
import { logoFor } from '../core/pictures.ts';
import { pickPicture } from '../pictureFiles.ts';

/** Where a business picks a plan, and sees its account after. Nothing is ever bought without a yes here. */
export function BusinessAccount() {
  const insets = useSafeAreaInsets();
  return (
    <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ padding: 20, paddingTop: 8, paddingBottom: insets.bottom + 24, gap: 14 }}>
      <View style={[styles.row, { gap: 12 }]}>
        <RoundButton icon="back" label="Back" onPress={() => app.set({ showsBusinessAccount: false })} />
        <View style={{ flex: 1 }}><Title size={22}>Huddle for Business</Title></View>
      </View>
      {app.businessAccount?.owns ? <OwnerAccount /> : app.businessAccount ? <Account /> : <SignUp />}
    </ScrollView>
  );
}

const number = (value: number) => value.toLocaleString(localeOf(app.language));
const hourLabel = (hour: number) => new Date(2026, 0, 1, Math.floor(hour), Math.round((hour % 1) * 60)).toLocaleTimeString(localeOf(app.language), { hour: 'numeric', minute: '2-digit' });
const priceText = (plan: BusinessPlan | typeof locationPlan, period: Period) =>
  !plan.factor ? t('Free') : t(period === 'year' ? '{price} a year' : '{price} a month', { price: planPrice(plan, period, pricesFor(app.profile?.phone), localeOf(app.language)) });
/** What one location's owner pays a month. */
const locationPrice = () => planPrice(locationPlan, 'month', pricesFor(app.profile?.phone), localeOf(app.language));

export const syncText: Record<SyncMode, string> = { upload: 'Update by uploading a file or typing it in', daily: 'Reads your file link every day', hourly: 'Reads your file link every hour', live: 'Live link to your own system' };
/** What a plan includes. AI answers aren't on the list: customers' own Huddle AI asks, on their plans. */
const includesText = (plan: BusinessPlan) => [
  plan.id === 'brand' ? t('Brand page, shared menu and deals. Each location’s owner adds it for {price} a month', { price: locationPrice() })
    : t(plan.locations === 1 ? '1 location' : 'Up to {count} locations', { count: number(plan.locations) }),
  t(syncText[plan.sync]),
  t(plan.seats === 1 ? '1 person answering chats' : '{count} people answering chats', { count: number(plan.seats) }),
  t('{count} call minutes a month', { count: number(plan.callMinutes) }),
].join(' · ');
const locationIncludes = () => t('Your location’s hours, local menu changes and bookings, chats with {seats} people answering, and {minutes} call minutes a month', { seats: locationPlan.seats, minutes: number(locationPlan.callMinutes) });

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
      <JoinBrand />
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
  const owned = listing?.locations.filter((location) => location.owner?.status === 'active').length ?? 0;
  const better = planFor(locations);
  return (
    <>
      <View style={[styles.row, { gap: 12 }]}>
        {account.listing?.logo ? <Picture picture={account.listing.logo} size={56} label={t('{business} logo', { business: account.name })} /> : <Avatar name={account.name} size={56} />}
        <View style={{ flex: 1 }}>
          <T bold size={18}>{account.name}</T>
          <T size={13} tone={color.muted}>{t(account.kind)}</T>
        </View>
      </View>
      <Section title={t('{plan} test plan', { plan: t(plan.name) })}>
        <T size={14} tone={color.soft}>{priceText(plan, account.period)}</T>
        <T size={13} tone={color.muted}>{includesText(plan)}</T>
        {plan.id === 'brand' ? (
          <T size={14} tone={color.soft}>{t('{count} locations on your page, each paid by its owner. Together with your page: {total} a month.', { count: number(owned), total: brandTotal(owned, pricesFor(app.profile?.phone), localeOf(app.language)) })}</T>
        ) : <T size={14} tone={color.soft}>{t('{count} of {total} locations listed', { count: number(locations), total: number(plan.locations) })}</T>}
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
  const price = priceText(to, account.period);
  return (
    <View style={styles.privateBox}>
      <T bold size={15}>{t('Your plan lists fewer locations than you have')}</T>
      <T size={13} tone={color.soft}>{to.id === 'brand'
        ? t('For more than 50 locations, choose {plan}: {price} for your brand page, and each location’s owner pays {each} a month.', { plan: t(to.name), price, each: locationPrice() })
        : t('Customers can still find every location you listed before. To add more, choose {plan}: {price}.', { plan: t(to.name), price })}</T>
      {isConfirming ? (
        <View style={{ gap: 8 }}>
          <T bold size={14}>{t('Get {plan} for {name}: {price}?', { plan: t(to.name), name: account.name, price })}</T>
          <T size={13} tone={color.muted}>{t('Test version: no money is charged. Plans and prices are samples.')}</T>
          <View style={styles.row}>
            <Button small label="Confirm test purchase" onPress={() => app.setBusinessAccount({ ...account, plan: to.id, ...(account.listing && { listing: { ...account.listing, isBrand: to.id === 'brand' } }) })} style={{ flex: 1 }} />
            <Button small label="Cancel" finish="graphite" onPress={() => setConfirming(false)} />
          </View>
        </View>
      ) : <Button small label={`Choose ${to.name}`} onPress={() => setConfirming(true)} />}
    </View>
  );
}

/** The owner of one location of a brand, such as a franchise, joins with the code the brand sent them. */
function JoinBrand() {
  const [isOpen, setOpen] = useState(false);
  const [code, setCode] = useState('');
  const [name, setName] = useState('');
  const [isConfirming, setConfirming] = useState(false);
  const found = invitedBy(app.listings, code);
  const price = t('{price} a month', { price: locationPrice() });
  if (!isOpen) return <Button small label="Own a location of a brand? Join with its code" finish="graphite" onPress={() => setOpen(true)} />;
  return (
    <Section title={t('Join a brand as a location owner')}>
      <T size={13} tone={color.muted}>{t('The brand pays for its page, menu and deals. You pay for your own location: {includes}.', { includes: locationIncludes() })}</T>
      <Field label="Code from the brand" value={code} onChangeText={(value) => { setCode(value); setConfirming(false); }} autoCapitalize="characters" maxLength={10} />
      <Field label="Your name" value={name} onChangeText={setName} maxLength={40} />
      <T size={12} tone={color.faint}>{t('Test version: try code {code} for Tumbleweed Burgers, Downtown.', { code: sampleInviteCode })}</T>
      {code.trim().length >= 6 && !found && <T size={13} tone={color.dangerText}>{t('That code doesn’t match a location waiting for its owner.')}</T>}
      {found && <T bold size={14}>{t('{brand}, {place}: {price}', { brand: found.listing.name, place: found.location.name, price })}</T>}
      {found && isConfirming ? (
        <View style={{ gap: 8 }}>
          <T bold size={14}>{t('Add {place} to {brand} for {price}?', { place: found.location.name, brand: found.listing.name, price })}</T>
          <T size={13} tone={color.muted}>{t('Renews every month until you cancel.')}</T>
          <T size={13} tone={color.muted}>{t('Test version: no money is charged. Plans and prices are samples.')}</T>
          <View style={styles.row}>
            <Button small label="Confirm test purchase" style={{ flex: 1 }} onPress={() => app.setBusinessAccount({
              name: `${found.listing.name} ${found.location.name}`, kind: found.listing.kind, plan: locationPlan.id, period: 'month',
              owns: { brandID: found.listing.id, brandName: found.listing.name, location: claimed(found.location, name, Date.now()) },
            })} />
            <Button small label="Cancel" finish="graphite" onPress={() => setConfirming(false)} />
          </View>
        </View>
      ) : <Button small label="Continue" disabled={!found || !name.trim()} onPress={() => setConfirming(true)} />}
    </Section>
  );
}

/** A location owner's account: the location's hours, local menu and bookings. The brand's menu, deals and page stay the brand's. */
function OwnerAccount() {
  const account = app.businessAccount!;
  const owns = account.owns!;
  const { location } = owns;
  const brand = app.listings.find((listing) => listing.id === owns.brandID);
  const [isEnding, setEnding] = useState(false);
  const [hours, setHours] = useState('');
  const [price, setPrice] = useState('');
  const [pricing, setPricing] = useState<string>();
  const keep = (next: BrandLocation) => app.setBusinessAccount({ ...account, owns: { ...owns, location: next } });
  const open = hoursIn(hours);
  const isActive = location.owner?.status === 'active';
  const sold = brand ? itemsAt(withLocation(brand, location), location) : [];
  return (
    <>
      <View style={[styles.row, { gap: 12 }]}>
        <Picture picture={logoFor(brand?.chatID ?? owns.brandID, brand?.logo, location.logo)} size={56} label={t('{business} logo', { business: owns.brandName })} />
        <View style={{ flex: 1 }}>
          <T bold size={18}>{owns.brandName}</T>
          <T size={13} tone={color.muted}>{t('{place} · {address}', { place: location.name, address: location.address })}</T>
        </View>
      </View>
      <Section title={t('Your location’s picture')}>
        <T size={13} tone={color.muted}>{location.logo ? t('Customers see your own picture for this location.') : t('Customers see {brand}’s logo. You can use your own picture for this location.', { brand: owns.brandName })}</T>
        <View style={styles.row}>
          <Button small label={location.logo ? 'Change picture' : 'Use your own picture'} finish="graphite" style={{ flex: 1 }}
            onPress={() => void pickPicture().then((picked) => { if (picked && 'uri' in picked) keep({ ...location, logo: { uri: picked.uri } }); })} />
          {location.logo && <Button small label="Use the brand’s logo" finish="graphite" onPress={() => { const { logo: _logo, ...rest } = location; keep(rest); }} />}
        </View>
      </Section>
      <Section title={t('Location test plan')}>
        <T size={14} tone={color.soft}>{t('{price} a month', { price: locationPrice() })}</T>
        <T size={13} tone={color.muted}>{locationIncludes()}</T>
        <T size={13} tone={isActive ? color.soft : color.dangerText}>{isActive ? t('Customers see your location on {brand}’s page.', { brand: owns.brandName }) : t('Your plan ended, so customers don’t see your location.')}</T>
        {isEnding ? (
          <View style={styles.row}>
            <Button small label="End plan and hide location" onPress={() => { keep(ended(location)); setEnding(false); }} style={{ flex: 1 }} />
            <Button small label="Cancel" finish="graphite" onPress={() => setEnding(false)} />
          </View>
        ) : isActive ? <Button small label="End test plan" finish="graphite" onPress={() => setEnding(true)} />
          : <Button small label="Leave the brand" finish="graphite" onPress={() => app.setBusinessAccount(undefined)} />}
      </Section>
      <Section title={t('Hours')}>
        <T size={14} tone={color.soft}>{location.hours[0] <= 0 && location.hours[1] >= 24 ? t('Open 24 hours') : t('Open {from} to {to}', { from: hourLabel(location.hours[0]), to: hourLabel(location.hours[1]) })}</T>
        <Field label="New hours, such as 6am-11pm or 24 hours" value={hours} onChangeText={setHours} maxLength={30} />
        <Button small label="Save hours" finish="graphite" disabled={!open} onPress={() => { keep({ ...location, hours: open! }); setHours(''); }} />
      </Section>
      <Section title={t('Your local menu')}>
        <T size={13} tone={color.muted}>{t('The brand sets the menu. Mark what you don’t sell, and change prices for your location.')}</T>
        {brand?.items.map((item) => {
          const isSold = sold.some((other) => other.id === item.id);
          const here = sold.find((other) => other.id === item.id);
          return (
            <View key={item.id} style={{ gap: 6 }}>
              <View style={styles.row}>
                <T size={14} tone={isSold ? color.soft : color.muted} style={{ flex: 1 }}>{`${item.name} · $${here?.price ?? item.price}`}{isSold ? '' : ` · ${t('not sold here')}`}</T>
                <Button small label={isSold ? 'Not sold here' : 'Sold here'} finish="graphite"
                  onPress={() => keep({ ...location, lacks: isSold ? [...(location.lacks ?? []), item.id] : (location.lacks ?? []).filter((lack) => lack !== item.id && lack !== item.name) })} />
                {isSold && <Button small label="Price" finish="graphite" onPress={() => { setPricing(pricing === item.id ? undefined : item.id); setPrice(''); }} />}
              </View>
              {pricing === item.id && (
                <View style={styles.row}>
                  <Field label="Price here" value={price} onChangeText={setPrice} keyboardType="decimal-pad" maxLength={8} style={{ flex: 1 }} />
                  <Button small label="Save" disabled={!(Number(price) >= 0) || !price.trim()} onPress={() => { keep({ ...location, prices: { ...location.prices, [item.id]: Number(price) } }); setPricing(undefined); }} />
                </View>
              )}
            </View>
          );
        })}
      </Section>
      <Section title={t('Bookings, chats and calls')}>
        <Button small label={location.takesBookings ? 'Stop taking bookings' : 'Take bookings'} finish="graphite" onPress={() => keep({ ...location, takesBookings: !location.takesBookings })} />
        <T size={13} tone={color.muted}>{t('Chats and calls from customers of your location come to you, not to the brand.')}</T>
      </Section>
      <T size={12} tone={color.faint}>{t('Test version: your changes show on this phone only. In the finished app the brand invites you, and Huddle checks you run this location.')}</T>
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

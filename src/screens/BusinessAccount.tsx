import { TeamNow } from './RealBusiness.tsx';
import type { TeamMember } from '../core/pages.ts';
import { createContext, useContext, useEffect, useRef, useState, type ComponentRef, type ReactNode } from 'react';
import { Keyboard, Pressable, ScrollView, Share, Text, View } from 'react-native';
import { setStringAsync } from 'expo-clipboard';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { app, mostBusinesses } from '../appModel.ts';
import { AdResults } from './Ads.tsx';
import type { Period } from '../core/aiLimit.ts';
import { businessKinds, type BusinessKind } from '../core/business.ts';
import { linkKinds, linkWords, mainLinkOf, planGuide, tidyLink, type GuideAnswer, type PageLinks } from '../core/pageLinks.ts';
import { brandTotal, businessPlans, fitsPlan, locationPlan, minutePack, minutePackPrice, planFor, planOf, planPrice, type BusinessAccount as Account, type BusinessPlan } from '../core/directory.ts';
import {
  claimed, ended, hoursIn, invitedBy, itemsAt,  sampleInviteCode, withLocation, type BrandLocation, type Listing, type SyncMode, mostOfferPercent, tidyOffer } from '../core/listing.ts';
import { localeOf, t } from '../core/language.ts';
import { Icon } from '../ui/icons.tsx';
import { Avatar, Button, Choice, Field, KeyboardScreen, Metal, PlainButton, RoundButton, T, Title, styles, dismissMode } from '../ui/kit.tsx';
import { color } from '../ui/theme.ts';
import { Picture } from '../ui/Picture.tsx';
import { logoFor } from '../core/pictures.ts';
import { pickPicture } from '../pictureFiles.ts';
import { AIField } from '../ui/AIWrite.tsx';
import { AIWave } from '../ui/AIWave.tsx';

/** Where a business picks a plan, and sees its account after. Nothing is ever bought without a yes here. */
export function BusinessAccount() {
  const insets = useSafeAreaInsets();
  const scroller = useRef<ComponentRef<typeof ScrollView>>(null);
  // The keyboard pushes the page up instead of covering the box being typed in.
  return (
    <KeyboardScreen>
      <ScrollView ref={scroller} keyboardDismissMode={dismissMode} keyboardShouldPersistTaps="handled" automaticallyAdjustKeyboardInsets
        contentContainerStyle={{ padding: 20, paddingTop: 8, paddingBottom: insets.bottom + 24, gap: 14 }}>
        <View style={[styles.row, { gap: 12 }]}>
          <RoundButton icon="back" label="Back" onPress={() => app.set({ showsBusinessAccount: false })} />
          <View style={{ flex: 1 }}><Title size={22}>Huddle for Business</Title></View>
        </View>
        <MyBusinesses />
        {app.businessAccount?.owns ? <OwnerAccount /> : app.businessAccount ? <AccountPage top={() => scroller.current?.scrollTo({ y: 0 })} />
          : <SignUp toEnd={() => setTimeout(() => scroller.current?.scrollToEnd(), 250)} top={() => scroller.current?.scrollTo({ y: 0, animated: false })} />}
      </ScrollView>
    </KeyboardScreen>
  );
}

/** The page a business starts with: empty, ready for its details. */
export const startListing = (account: Account): Listing =>
  account.listing ?? { id: 'mine', name: account.name, kind: account.kind, about: '', items: [], deals: [], locations: [], sync: planOf(account.plan).sync, syncedAt: Date.now(), isBrand: account.plan === 'brand' };

/** Buys the plan and launches the page, then shows the welcome. */
const launch = (account: Account, top: () => void) => {
  Keyboard.dismiss();
  const { links, ...rest } = account as Account & { links?: PageLinks };
  app.setBusinessAccount({ ...rest, listing: { ...startListing(rest), ...(links && { links }), launchedAt: Date.now() } });
  top();
};

const number = (value: number) => value.toLocaleString(localeOf(app.language));
const hourLabel = (hour: number) => new Date(2026, 0, 1, Math.floor(hour), Math.round((hour % 1) * 60)).toLocaleTimeString(localeOf(app.language), { hour: 'numeric', minute: '2-digit' });
const priceText = (plan: BusinessPlan | typeof locationPlan, period: Period) =>
  !plan.factor ? t('Free') : t(period === 'year' ? '{price} a year' : '{price} a month', { price: planPrice(plan, period, app.prices, localeOf(app.language)) });
/** What one location's owner pays a month. */
const locationPrice = () => planPrice(locationPlan, 'month', app.prices, localeOf(app.language));

export const syncText: Record<SyncMode, string> = { upload: 'Update by uploading a file or typing it in', daily: 'Reads your file link every day', hourly: 'Reads your file link every hour', live: 'Live link to your own system' };
/** What a plan includes, and who its call minutes are for. AI answers aren't on the list: customers' own Huddle AI asks, on their plans. */
const includesText = (plan: BusinessPlan) => (plan.id === 'brand'
  ? [t('Head office page, shared deals and news'), t('{count} call minutes for your head-office line: complaints and questions about the brand', { count: number(plan.callMinutes) }),
    t('{count} people answering chats', { count: number(plan.seats) }), t('Each store’s owner joins for {price} a month, with their own chat and calls', { price: locationPrice() })]
  : plan.id === 'chain'
    ? [t('One company, up to {count} stores you own', { count: number(plan.locations) }), t('{count} call minutes a month, shared by your stores', { count: number(plan.callMinutes) }),
      t('{count} people answering chats', { count: number(plan.seats) })]
    : [t(plan.locations === 1 ? '1 location' : 'Up to {count} locations', { count: number(plan.locations) }), t(plan.seats === 1 ? '1 person answering chats' : '{count} people answering chats', { count: number(plan.seats) }),
      t('{count} call minutes a month', { count: number(plan.callMinutes) })]).join(' · ');
const locationIncludes = () => t('Your store under the brand, your own chat with {seats} people answering, and {minutes} call minutes a month. The brand’s deals and news are shared with you', { seats: locationPlan.seats, minutes: number(locationPlan.callMinutes) });

/** Launching a page in a few short steps: what it is, its main link, and the plan that fits. */
function SignUp({ toEnd, top }: { toEnd: () => void; top: () => void }) {
  const [answer, setAnswer] = useState<GuideAnswer>();
  const [name, setName] = useState('');
  const [kind, setKind] = useState<BusinessKind>();
  const [link, setLink] = useState('');
  const [period, setPeriod] = useState<Period>('month');
  const [plan, setPlan] = useState<BusinessPlan>(businessPlans[0]);
  const [isConfirming, setConfirming] = useState(false);
  const main = kind ? mainLinkOf[kind] : undefined;
  const tidy = tidyLink(link);
  const isLinkOK = !link.trim() || !!tidy;
  const canChoose = !!name.trim() && !!kind && isLinkOK;
  const account = (): Account => ({ name: name.trim(), kind: kind!, plan: plan.id, period, ...(tidy && main && { links: { [main]: tidy } }) });
  const pick = (value: GuideAnswer) => {
    setAnswer(value);
    setConfirming(false);
    if (value !== 'join') setPlan(businessPlans.find((item) => item.id === value) ?? businessPlans[0]);
  };
  return (
    <>
      <T size={14} tone={color.muted}>{t('Launch your page in a minute. Add a link to your menu, shop or bookings: customers open it for today’s prices, and their Huddle AI reads it to answer them. Orders, returns and complaints come to you in chat.')}</T>
      <T bold size={15}>{t('1. Which fits you?')}</T>
      <View role="radiogroup" style={{ gap: 8 }}>
        {planGuide.map((item) => {
          const isChosen = item.id === answer;
          return (
            <Pressable key={item.id} role="radio" aria-checked={isChosen} onPress={() => pick(item.id)}
              style={[styles.row, { gap: 10, padding: 14, borderRadius: 16, borderWidth: 1.5, borderColor: isChosen ? color.bright : color.line, backgroundColor: color.field }]}>
              <Icon name={isChosen ? 'check' : 'next'} size={16} color={isChosen ? color.bright : color.faint} />
              <T bold={isChosen} size={15} style={{ flex: 1 }}>{t(item.question)}</T>
            </Pressable>
          );
        })}
      </View>
      {answer === 'join' && <JoinBrand isOpen />}
      {!!answer && answer !== 'join' && (
        <>
          <T bold size={15}>{t('2. Your business')}</T>
          <Field label="Business name" value={name} onChangeText={(value) => { setName(value); setConfirming(false); }} maxLength={40} />
          <Chips options={businessKinds} chosen={kind} onChoose={(value) => { setKind(value); setConfirming(false); }} />
          {main && (
            <>
              <Field label={`${t(linkWords[main].field)} (${t('optional')})`} value={link} onChangeText={(value) => { setLink(value); setConfirming(false); }} autoCapitalize="none" keyboardType="url" maxLength={300} />
              {!isLinkOK && <T size={13} tone={color.dangerText}>{t('That doesn’t look like a web link. Try something like yourshop.com/menu.')}</T>}
              <T size={12} tone={color.muted}>{t('Your own page, so prices are always current. You can add more links later.')}</T>
            </>
          )}
          <T bold size={15}>{t('3. Your plan')}</T>
          <Chips options={['Monthly', 'Yearly'] as const} chosen={period === 'month' ? 'Monthly' : 'Yearly'} onChoose={(value) => { setPeriod(value === 'Monthly' ? 'month' : 'year'); setConfirming(false); }} />
          {period === 'year' && <T bold size={13}>{t('2 months free')}</T>}
          <View role="radiogroup" style={{ gap: 8 }}>
            {businessPlans.map((item) => {
              const isChosen = item === plan;
              const isSuggested = item.id === answer || (answer === 'local' && item.id === 'free');
              return (
                <Pressable key={item.id} role="radio" aria-checked={isChosen} onPress={() => { setPlan(item); setConfirming(false); }}
                  accessibilityLabel={`${t(item.name)}, ${priceText(item, period)}, ${includesText(item)}`}
                  style={[styles.row, { padding: 14, borderRadius: 16, borderWidth: 1.5, borderColor: isChosen ? color.bright : color.line, backgroundColor: color.field, opacity: isSuggested || isChosen ? 1 : 0.6 }]}>
                  <View style={{ flex: 1, gap: 2 }}>
                    <T bold size={16}>{t(item.name)}</T>
                    <T size={13} tone={color.muted}>{includesText(item)}</T>
                  </View>
                  <T bold size={15}>{priceText(item, period)}</T>
                </Pressable>
              );
            })}
          </View>
          {plan.id === 'chain' && <T size={13} tone={color.soft}>{t('Own one franchise store of a brand? Pick “I own one store of a brand” above and join with its code instead.')}</T>}
          <T size={13} tone={color.muted}>{t('You never pay for AI answers: customers’ own Huddle AI asks, on their own plans. Customers don’t pay to message or call you.')}</T>
          {isConfirming && canChoose ? (
            <View style={[styles.box, { padding: 14, gap: 8 }]}>
              <T bold size={15}>{t('Get {plan} for {name}: {price}?', { plan: t(plan.name), name: name.trim(), price: priceText(plan, period) })}</T>
              <T size={13} tone={color.muted}>{t(period === 'year' ? 'Renews every year until you cancel.' : 'Renews every month until you cancel.')}</T>
              <T size={13} tone={color.muted}>{t('Test version: no money is charged. Plans and prices are samples.')}</T>
              <View style={styles.row}>
                <Button small label="Confirm test purchase" onPress={() => launch(account(), top)} style={{ flex: 1 }} />
                <Button small label="Cancel" finish="graphite" onPress={() => setConfirming(false)} />
              </View>
            </View>
          ) : (
            <>
              {!canChoose && <T size={13} tone={color.soft}>{t('Add a name and type to go on.')}</T>}
              <Button label={!plan.factor ? 'Launch free' : 'Continue'} disabled={!canChoose}
                onPress={() => { if (!plan.factor) return launch(account(), top); Keyboard.dismiss(); setConfirming(true); toEnd(); }} />
            </>
          )}
        </>
      )}
    </>
  );
}

function AccountPage({ top }: { top: () => void }) {
  const [isEnding, setEnding] = useState(false);
  const account = app.businessAccount!;
  const page = startListing(account);
  const keep = (next: Listing) => app.setBusinessAccount({ ...app.businessAccount!, listing: next });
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
          <T size={13} tone={page.isClosed ? color.dangerText : color.muted}>{page.isClosed ? t('Closed for now') : t(account.kind)}</T>
        </View>
      </View>
      <Launched page={page} keep={keep} />
      <PageDetails page={page} isBrand={plan.id === 'brand'} keep={keep} />
      <PublishPage />
      <Team />
      <Section title={t('Bookings and locations')} summary={[listing?.bookingForm ? t('Booking form on') : t('No booking form yet'), t('{count} locations', { count: number(locations) }), listing?.seatPlans?.length ? t('{count} seat maps', { count: number(listing.seatPlans.length) }) : ''].filter(Boolean).join(' · ')} isDone={!!listing?.bookingForm || !!listing?.seatPlans?.length}>
        <T size={14} tone={color.soft}>{listing?.bookingForm
          ? t('Booking form ready: {count} questions. Requests come to your chat, and you confirm them there.', { count: listing.bookingForm.fields.length })
          : t('Set up what customers fill in to book. Requests come to your chat, and you confirm them there.')}</T>
        {locations > 0 && <T size={13} tone={color.muted}>{t('{count} locations listed', { count: number(locations) })}</T>}
        <Button small label={listing?.bookingForm ? 'Edit bookings and locations' : 'Set up booking form'} finish={listing?.bookingForm ? 'graphite' : 'silver'} onPress={() => app.set({ connectsBusinessData: true })} />
      </Section>
      <Section title={t('Business cards')} isOptional summary={app.serverAds.length ? t('{count} cards', { count: app.serverAds.length }) : t('Post to your followers for free, or pay to reach more people')}>
        <T size={14} tone={color.soft}>{t('Post to your followers for free, or pay to reach people who like what you offer.')}</T>
        <Button small label="Post a business card" onPress={() => app.set({ createsAd: true })} />
        <AdResults />
      </Section>
      <OfferForHuddle page={page} keep={keep} />
      <Section title={t('{plan} test plan', { plan: t(plan.name) })} summary={[priceText(plan, account.period), page.isClosed ? t('Closed for now') : ''].filter(Boolean).join(' · ')} isDone>
        <T size={14} tone={color.soft}>{priceText(plan, account.period)}</T>
        <T size={13} tone={color.muted}>{includesText(plan)}</T>
        {plan.id === 'brand' ? (
          <T size={14} tone={color.soft}>{t('{count} locations on your page, each paid by its owner. Together with your page: {total} a month.', { count: number(owned), total: brandTotal(owned, app.prices, localeOf(app.language)) })}</T>
        ) : <T size={14} tone={color.soft}>{t('{count} of {total} locations listed', { count: number(locations), total: number(plan.locations) })}</T>}
        {!fitsPlan(plan, locations) && <ChangePlan to={better} />}
        <ExtraMinutes included={plan.callMinutes} />
        <Button small label={page.isClosed ? 'Reopen your page' : 'Close for now'} finish="graphite" onPress={() => { keep({ ...page, isClosed: !page.isClosed }); void app.closePage(!page.isClosed).catch(() => {}); }} />
        <T size={12} tone={color.muted}>{t(page.isClosed ? 'Customers and their AI don’t find you while you’re closed. Your data and followers stay.' : 'Closing for now hides your page and every location until you reopen. Nothing is deleted.')}</T>
        {isEnding ? (
          <View style={styles.row}>
            <Button small label="End plan and remove page" onPress={() => { app.setBusinessAccount(undefined); top(); }} style={{ flex: 1 }} />
            <Button small label="Cancel" finish="graphite" onPress={() => setEnding(false)} />
          </View>
        ) : <Button small label="End test plan" finish="graphite" onPress={() => setEnding(true)} />}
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
function JoinBrand({ isOpen: startsOpen = false }: { isOpen?: boolean }) {
  const [isOpen, setOpen] = useState(startsOpen);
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
        {isActive && <ExtraMinutes included={locationPlan.callMinutes} />}
        {isActive && <Button small label={location.isClosed ? 'Reopen this location' : 'Close this location for now'} finish="graphite" onPress={() => keep({ ...location, isClosed: !location.isClosed })} />}
        {location.isClosed && <T size={13} tone={color.dangerText}>{t('Closed for now: customers don’t see this location until you reopen it.')}</T>}
      </Section>
      <Section title={t('Hours')}>
        <T size={14} tone={color.soft}>{location.hours[0] <= 0 && location.hours[1] >= 24 ? t('Open 24 hours') : t('Open {from} to {to}', { from: hourLabel(location.hours[0]), to: hourLabel(location.hours[1]) })}</T>
        <Field label="New hours, such as 6am-11pm or 24 hours" value={hours} onChangeText={setHours} maxLength={30} />
        <Button small label="Save hours" finish="graphite" disabled={!open} onPress={() => { keep({ ...location, hours: open! }); setHours(''); }} />
      </Section>
      <Section title={t('Your local menu')}>
        <T size={13} tone={color.muted}>{t('The brand sets the menu. Mark what you don’t sell, and change prices for your location.')}</T>
        <T size={12} tone={color.muted}>{t('When the brand adds a new item, it shows here by itself, from the brand’s live link or upload. You don’t need to add it.')}</T>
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
      <LocalItems location={location} keep={keep} />
      <Section title={t('Orders, bookings, chats and calls')}>
        <Button small label={location.takesBookings ? 'Stop taking orders and bookings' : 'Take orders and bookings'} finish="graphite" onPress={() => keep({ ...location, takesBookings: !location.takesBookings })} />
        <T size={13} tone={color.muted}>{t('Chats and calls from customers of your location come to you, not to the brand.')}</T>
      </Section>
      <T size={12} tone={color.faint}>{t('Test version: your changes show on this phone only. In the finished app the brand invites you, and Huddle checks you run this location.')}</T>
    </>
  );
}

/** Someone who runs more than one business switches between them here, or adds another. */
function MyBusinesses() {
  const current = app.businessAccount;
  const others = app.otherBusinesses;
  if (!current && !others.length) return null;
  return (
    <View style={{ gap: 8 }}>
      {others.length > 0 && (
        <ScrollView horizontal style={{ flexGrow: 0 }} showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
          {current && <View style={[styles.chip, { minHeight: 40 }]}><Metal finish="silver" /><T bold size={13} tone={color.ink}>{current.name}</T></View>}
          {!current && <View style={[styles.chip, { minHeight: 40 }]}><Metal finish="silver" /><T bold size={13} tone={color.ink}>{t('New business')}</T></View>}
          {others.map((other, i) => (
            <Pressable key={`${other.name}-${i}`} role="button" accessibilityLabel={t('Open {name}', { name: other.name })} onPress={() => app.switchBusiness(i)} style={[styles.chip, { minHeight: 40 }]}>
              <T bold size={13} tone={color.soft}>{other.name}</T>
            </Pressable>
          ))}
        </ScrollView>
      )}
      {current && others.length + 1 < mostBusinesses && <Button small label="Add another business" icon="plus" finish="graphite" onPress={() => app.addBusiness()} />}
      {!current && <T size={13} tone={color.muted}>{t('Each business has its own plan, page and data. Tap one above to go back to it.')}</T>}
    </View>
  );
}

/** Shown once after a business launches: it's live, and what to add so customers find it. */
function Launched({ page, keep }: { page: Listing; keep: (next: Listing) => void }) {
  if (!page.launchedAt) return null;
  const steps: [string, boolean][] = [
    ['Add your logo', !!page.logo],
    [page.isBrand ? 'Tell your brand’s story' : 'Say what you do', !!page.about.trim()],
    [`Add your ${linkWords[mainLinkOf[page.kind]].field.toLowerCase()}`, !!page.links?.[mainLinkOf[page.kind]] || page.items.length > 0],
    ['Set up your booking form', !!page.bookingForm],
    [page.isBrand ? 'Invite your location owners' : 'Add your locations and hours', page.locations.length > 0],
    ['Send your first news to followers', !!page.news?.length],
  ];
  return (
    <View style={[styles.box, { padding: 14, gap: 10, borderColor: color.bright }]} aria-live="polite">
      <View style={[styles.row, { gap: 8 }]}><Icon name="check" size={20} color={color.bright} /><T bold size={17} style={{ flex: 1 }}>{t('You launched {name}', { name: page.name })}</T></View>
      <T size={13} tone={color.soft}>{t('Your page is ready. Add these so customers and their AI can find you:')}</T>
      {steps.map(([text, done]) => (
        <View key={text} style={[styles.row, { gap: 8 }]}>
          <Icon name={done ? 'check' : 'next'} size={15} color={done ? color.bright : color.faint} />
          <T size={14} tone={done ? color.muted : color.soft} style={{ flex: 1, textDecorationLine: done ? 'line-through' : 'none' }}>{t(text)}</T>
        </View>
      ))}
      <Button small label="Got it" finish="graphite" onPress={() => keep({ ...page, launchedAt: undefined })} />
    </View>
  );
}

/** What customers read on the page: what the business does, a brand's story, and its website. */
function PageDetails({ page, isBrand, keep }: { page: Listing; isBrand: boolean; keep: (next: Listing) => void }) {
  const [about, setAbout] = useState(page.about);
  const [history, setHistory] = useState(page.history ?? '');
  const [website, setWebsite] = useState(page.website ?? '');
  const [links, setLinks] = useState<Record<string, string>>(() => ({ ...page.links }));
  const [saved, setSaved] = useState(false);
  const isSite = !website.trim() || !!tidyLink(website);
  // Its main page first, such as a restaurant's menu, then the others it may have.
  const kinds = [mainLinkOf[page.kind], ...linkKinds.filter((one) => one !== mainLinkOf[page.kind])];
  const [showsAll, setShowsAll] = useState(false);
  const areLinksOK = kinds.every((one) => !links[one]?.trim() || !!tidyLink(links[one]!));
  const fold = useFold();
  const save = () => {
    Keyboard.dismiss();
    const kept = Object.fromEntries(kinds.map((one) => [one, tidyLink(links[one] ?? '')]).filter(([, value]) => value));
    keep({ ...page, about: about.trim(), history: history.trim() || undefined, website: tidyLink(website), links: Object.keys(kept).length ? kept : undefined });
    setSaved(true);
    fold?.done();
  };
  const changed = about !== page.about || history !== (page.history ?? '') || website !== (page.website ?? '') || kinds.some((one) => (links[one] ?? '') !== (page.links?.[one] ?? ''));
  return (
    <Section title={t(isBrand ? 'Your brand page' : 'Your page')} isDone={!!page.about.trim()}
      summary={[t(page.kind), page.logo ? t('Logo') : '', t('{count} links', { count: Object.keys(page.links ?? {}).length + (page.website ? 1 : 0) })].filter(Boolean).join(' · ')}>
      <FoldWatch changed={changed} save={isSite && areLinksOK ? save : undefined} />
      <View style={[styles.row, { gap: 12 }]}>
        {page.logo ? <Picture picture={page.logo} size={56} label={t('{business} logo', { business: page.name })} />
          : <View style={{ width: 56, height: 56, borderRadius: 16, borderWidth: 1, borderStyle: 'dashed', borderColor: color.line }} />}
        <View style={{ flex: 1, gap: 6 }}>
          <Button small label={page.logo ? 'Change logo' : 'Upload your logo'} icon="image" finish="graphite"
            onPress={() => void pickPicture().then((picked) => { if (picked && 'uri' in picked) keep({ ...page, logo: { uri: picked.uri } }); })} />
          {page.logo && <PlainButton label="Remove logo" onPress={() => keep({ ...page, logo: undefined })} />}
        </View>
      </View>
      <AIField label={isBrand ? 'What your brand is about' : 'What you do'} value={about} onChangeText={(value) => { setAbout(value); setSaved(false); }} maxLength={160} multiline
        write={{ kind: 'about', business: { name: page.name, kind: page.kind } }} />
      {isBrand && <AIField label="Your story, such as how it started" value={history} onChangeText={(value) => { setHistory(value); setSaved(false); }} maxLength={600} multiline
        write={{ kind: 'history', business: { name: page.name, kind: page.kind } }} />}
      <Field label="Website (optional)" value={website} onChangeText={(value) => { setWebsite(value); setSaved(false); }} autoCapitalize="none" keyboardType="url" maxLength={120} />
      {!isSite && <T size={13} tone={color.dangerText}>{t('Use your website’s https link.')}</T>}
      <T bold size={13} tone={color.muted}>{t('Your links')}</T>
      <T size={12} tone={color.muted}>{t('Customers open these for today’s prices, and their Huddle AI reads them to answer questions. You never type your menu or prices into Huddle.')}</T>
      {(showsAll ? kinds : kinds.slice(0, 1)).map((one) => (
        <Field key={one} label={linkWords[one].field} value={links[one] ?? ''} onChangeText={(value) => { setLinks({ ...links, [one]: value }); setSaved(false); }} autoCapitalize="none" keyboardType="url" maxLength={300} />
      ))}
      {!showsAll && <PlainButton label="Add another link" onPress={() => setShowsAll(true)} />}
      {!areLinksOK && <T size={13} tone={color.dangerText}>{t('That doesn’t look like a web link. Try something like yourshop.com/menu.')}</T>}
      <Button small label={saved ? 'Saved' : 'Save'} disabled={!changed || !isSite || !areLinksOK} onPress={save} />
      <T size={12} tone={color.muted}>{t('Keep it about your business. No phone numbers or home addresses of your people, and nothing customers could mistake for another brand.')}</T>
    </Section>
  );
}

/** A discount for Huddle users, which the business pays for itself. It shows on its page and in Find, and comes off what customers book or order here. */
function OfferForHuddle({ page, keep }: { page: Listing; keep: (next: Listing) => void }) {
  const [percent, setPercent] = useState(page.huddleOffer ? String(page.huddleOffer.percent) : '');
  const [note, setNote] = useState(page.huddleOffer?.note ?? '');
  const [saved, setSaved] = useState(false);
  const offer = tidyOffer(Number(percent), note);
  const fold = useFold();
  const save = () => { Keyboard.dismiss(); keep({ ...page, huddleOffer: offer }); setSaved(true); fold?.done(); };
  return (
    <Section title={t('Discount for Huddle users')} isDone={!!page.huddleOffer} isOptional
      summary={page.huddleOffer ? [t('{percent}% off', { percent: page.huddleOffer.percent }), page.huddleOffer.note].filter(Boolean).join(' · ') : t('No discount')}>
      <FoldWatch changed={percent !== (page.huddleOffer ? String(page.huddleOffer.percent) : '') || note !== (page.huddleOffer?.note ?? '')} save={offer ? save : undefined} />
      <T size={13} tone={color.muted}>{t('Bring in Huddle customers with your own discount. You pay for it; Huddle takes nothing from it.')}</T>
      <View style={styles.row}>
        <Field label="Percent off" placeholder="%" keyboardType="number-pad" maxLength={2} value={percent} onChangeText={(value) => { setPercent(value.replace(/\D/g, '')); setSaved(false); }} style={{ width: 110 }} />
        <AIField label="When it applies (optional)" placeholder={t('Such as weekdays only')} value={note} maxLength={60} onChangeText={(value) => { setNote(value); setSaved(false); }} boxStyle={{ flex: 1 }}
          write={{ kind: 'offer', business: { name: page.name, kind: page.kind } }} />
      </View>
      {!percent && !!note.trim() && <T size={13} tone="#FF9F0A">{t('Type how much off first, such as 10.')}</T>}
      {!!percent && !offer && <T size={13} tone={color.dangerText}>{t('Pick from 1% to {most}%.', { most: mostOfferPercent })}</T>}
      <View style={styles.row}>
        <Button small label={saved ? 'Saved' : 'Save'} disabled={!offer} style={{ flex: 1 }} onPress={save} />
        {page.huddleOffer && <Button small label="Stop the discount" finish="graphite" onPress={() => { keep({ ...page, huddleOffer: undefined }); setPercent(''); setNote(''); }} />}
      </View>
    </Section>
  );
}


/** Chats are free and unlimited. Call minutes come with the plan, and more are sold at what calls cost Huddle. */
function ExtraMinutes({ included }: { included: number }) {
  const account = app.businessAccount!;
  const [isConfirming, setConfirming] = useState(false);
  const extra = account.extraMinutes ?? 0;
  const price = minutePackPrice(app.prices, localeOf(app.language));
  return (
    <View style={{ gap: 8 }}>
      <T size={13} tone={color.soft}>{t('Chats with customers: free and unlimited. Calls: {count} minutes a month.', { count: number(included + extra) })}</T>
      {isConfirming ? (
        <View style={styles.row}>
          <Button small label={t('Buy {count} minutes for {price}', { count: number(minutePack.minutes), price })} style={{ flex: 1 }}
            onPress={() => { app.setBusinessAccount({ ...account, extraMinutes: extra + minutePack.minutes }); setConfirming(false); }} />
          <Button small label="Cancel" finish="graphite" onPress={() => setConfirming(false)} />
        </View>
      ) : <Button small label={t('Add {count} call minutes: {price}', { count: number(minutePack.minutes), price })} finish="graphite" onPress={() => setConfirming(true)} />}
      <T size={12} tone={color.muted}>{t('Extra minutes cost what calls cost us, with nothing added. Test version: no money is charged.')}</T>
    </View>
  );
}

/** Items one location sells on its own, such as a local special. The brand's menu stays the brand's. */
function LocalItems({ location, keep }: { location: BrandLocation; keep: (next: BrandLocation) => void }) {
  const [name, setName] = useState('');
  const [price, setPrice] = useState('');
  const amount = Number(price);
  return (
    <Section title={t('Sold only here')}>
      {(location.localItems ?? []).map((item) => (
        <View key={item.id} style={styles.row}>
          <T size={14} tone={color.soft} style={{ flex: 1 }}>{`${item.name} · $${item.price}`}</T>
          <Button small label="Remove" finish="graphite" onPress={() => keep({ ...location, localItems: (location.localItems ?? []).filter((other) => other.id !== item.id) })} />
        </View>
      ))}
      <Field label="Name, such as Local special" value={name} onChangeText={setName} maxLength={60} />
      <Field label="Price" value={price} onChangeText={setPrice} keyboardType="decimal-pad" maxLength={8} />
      <Button small label="Add item" finish="graphite" disabled={!name.trim() || !price.trim() || !(amount >= 0)}
        onPress={() => { Keyboard.dismiss(); keep({ ...location, localItems: [...(location.localItems ?? []), { id: `local-${Date.now()}`, name: name.trim(), price: amount }] }); setName(''); setPrice(''); }} />
    </Section>
  );
}

type FoldProps = {
  title: string; children: ReactNode;
  /** Given, the section folds to this one line once it's done, with Edit to open it again. */
  summary?: string;
  /** Set up already: starts folded with a ✓. Not done starts open with To do, or Optional when it's `isOptional`. */
  isDone?: boolean; isOptional?: boolean;
};
const FoldContext = createContext<{ done: () => void; changed: (isChanged: boolean, save?: () => void) => void } | undefined>(undefined);
/** Inside a folding section: `done` folds it after a save, and `changed` says there are changes not saved yet. */
export const useFold = () => useContext(FoldContext);

export const Section = (props: FoldProps) => (props.summary === undefined
  ? <View style={[styles.box, { padding: 14, gap: 10 }]}><T bold size={16}>{props.title}</T>{props.children}</View>
  : <Fold {...props} />);

function Fold({ title, children, summary, isDone, isOptional }: FoldProps) {
  // Only what's still to do starts open; done and optional sections start folded.
  const [isOpen, setOpen] = useState(!isDone && !isOptional);
  const [isChanged, setChanged] = useState(false);
  const [asks, setAsks] = useState(false);
  const [justSaved, setJustSaved] = useState(false);
  // How to save what's changed, when it can be saved as it is.
  const [saver, setSaver] = useState<{ save: () => void }>();
  const [fold] = useState(() => ({
    done: () => { setChanged(false); setAsks(false); setJustSaved(true); setOpen(false); },
    changed: (is: boolean, save?: () => void) => { setChanged(is); setSaver(save ? { save } : undefined); },
  }));
  const toggle = () => {
    if (isOpen && isChanged) { setAsks(true); return; }
    setJustSaved(false); setAsks(false); setOpen(!isOpen);
  };
  const tag = justSaved ? { text: t('Saved'), tone: '#30D158' } : isDone ? { text: '✓', tone: '#30D158' } : isOptional ? { text: t('Optional'), tone: color.muted } : { text: t('To do'), tone: '#FF9F0A' };
  return (
    <View style={[styles.box, { padding: 14, gap: 10 }]}>
      <Pressable role="button" aria-expanded={isOpen} onPress={toggle} style={[styles.row, { gap: 10, minHeight: 44 }]}>
        <View style={{ flex: 1, gap: 2 }}>
          <View style={[styles.row, { gap: 8 }]}>
            <T bold size={16}>{title}</T>
            <T bold size={12} tone={tag.tone}>{tag.text}</T>
          </View>
          {!isOpen && !!summary && <T size={13} tone={color.muted} numberOfLines={2}>{summary}</T>}
        </View>
        {isOpen ? <Icon name="up" size={16} color={color.faint} /> : <T bold size={14} tone={color.accent}>{t('Edit')}</T>}
      </Pressable>
      {asks && (
        <View role="alert" style={{ padding: 12, borderRadius: 12, borderWidth: 1, borderColor: '#5A4012', backgroundColor: '#1E170A', gap: 8 }}>
          <T bold size={14}>{t('Save changes?')}</T>
          <T size={13} tone={color.soft}>{t(saver ? 'You changed this section and didn’t save it yet.' : 'You changed this section, but something needs fixing before it can be saved.')}</T>
          <View style={styles.row}>
            {saver ? <Button small label="Save" onPress={() => saver.save()} style={{ flex: 1 }} />
              : <Button small label="Keep editing" onPress={() => setAsks(false)} style={{ flex: 1 }} />}
            <Button small label="Don’t save" finish="graphite" onPress={() => { setChanged(false); setAsks(false); setOpen(false); }} style={{ flex: 1 }} />
          </View>
        </View>
      )}
      {isOpen && <FoldContext.Provider value={fold}>{children}</FoldContext.Provider>}
    </View>
  );
}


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

/**
 * Putting the page on Huddle, so customers find it in the Businesses tab: the business says its details are right,
 * then Huddle's AI reads it. If something looks odd, it says what and asks before publishing. A website isn't needed.
 */
function PublishPage() {
  const page = app.serverPage;
  const [isCorrect, setCorrect] = useState(false);
  const [isWorking, setWorking] = useState(false);
  const [ask, setAsk] = useState<string>();
  const [problem, setProblem] = useState<string>();
  const [unread, setUnread] = useState(0);
  useEffect(() => { void app.loadMyPage(); }, []);
  useEffect(() => { if (page?.status === 'live') void app.aiServer?.inbox(app.ownerWho).then(({ chats }) => setUnread(chats.reduce((sum, chat) => sum + chat.unread, 0))).catch(() => {}); }, [page?.status]);
  if (!app.aiServer) return null;
  const publish = async (confirmed: boolean) => {
    setWorking(true);
    setProblem(undefined);
    try {
      const answer = await app.publishPage(confirmed);
      setAsk(answer.ask);
      if (answer.page) setCorrect(false);
    } catch (error) {
      setProblem(error instanceof Error ? error.message : 'Couldn’t publish. Try again.');
    } finally { setWorking(false); }
  };
  const status = !page ? t('Not on Huddle yet. Customers can’t find you until you publish.')
    : page.status === 'rejected' ? t('Can’t show: {reason}', { reason: page.reason ?? '' })
      : page.isClosed ? t('Closed for now: customers don’t find you.')
        : t(page.checked ? 'Live: customers find you in the Businesses tab. Checked by your website.' : 'Live: customers find you in the Businesses tab, marked New on Huddle.');
  return (
    <Section title={t('Your page on Huddle')} isDone={page?.status === 'live' && !page.isClosed} summary={status}>
      <View style={[styles.row, { gap: 8 }]}>
        <Icon name={page?.status === 'live' && !page.isClosed ? 'check' : 'next'} size={16} color={page?.status === 'live' && !page.isClosed ? '#30D158' : color.faint} />
        <T size={14} tone={page?.status === 'rejected' ? color.dangerText : color.soft} style={{ flex: 1 }}>{status}</T>
      </View>
      {ask ? (
        <View role="alert" style={[styles.box, { padding: 14, gap: 8, borderColor: '#FF9F0A', borderWidth: 1 }]}>
          <View style={[styles.row, { gap: 8 }]}><Icon name="sparkle" size={15} color="#FF9F0A" /><T bold size={14}>{t('Huddle AI noticed something')}</T></View>
          <T size={14} tone={color.soft}>{ask}</T>
          <T size={13} tone={color.muted}>{t('Fix it above and publish again, or publish as it is if it’s right.')}</T>
          <View style={styles.row}>
            <Button small label="Fix it" finish="graphite" onPress={() => setAsk(undefined)} style={{ flex: 1 }} />
            <Button small label="It’s right, publish" disabled={isWorking} onPress={() => void publish(true)} style={{ flex: 1 }} />
          </View>
        </View>
      ) : (
        <>
          <Choice label={t('These details are correct, and this is my business')} value={isCorrect} onChange={setCorrect} />
          <Button label={page ? 'Save and publish changes' : 'Save and publish page'} disabled={!isCorrect || isWorking} onPress={() => void publish(false)} />
          <T size={12} tone={color.muted}>{t('Huddle’s AI reads your page before it shows. No website needed: small businesses show as New on Huddle.')}</T>
        </>
      )}
      {isWorking && <View style={[styles.row, { gap: 8 }]}><AIWave size={5} /><T size={13} tone={color.muted}>{t('Checking your page…')}</T></View>}
      {!!problem && <T size={13} tone={color.dangerText}>{t(problem)}</T>}
      {page?.status === 'live' && (
        <View style={styles.row}>
          <Button small label={unread ? t('Customer chats ({count} new)', { count: unread }) : t('Customer chats')} icon="chats" onPress={() => app.set({ showsInbox: true })} style={{ flex: 1 }} />
          <Button small label="See as customers" finish="graphite" onPress={() => app.set({ openPageID: page.id })} style={{ flex: 1 }} />
        </View>
      )}
    </Section>
  );
}

/**
 * The owner's team: staff join with a one-time code and the owner's yes, answer customers under the name they chose,
 * and can be taken off at once. New customers go to whoever is free.
 */
function Team() {
  const page = app.serverPage;
  const [team, setTeam] = useState<TeamMember[]>();
  const [invites, setInvites] = useState<{ code: string; until: number; days: number }[]>([]);
  const [days, setDays] = useState<1 | 30 | 180>(30);
  const [copied, setCopied] = useState<string>();
  const [showsCode, setShowsCode] = useState(false);
  const [myName, setMyName] = useState('');
  const [problem, setProblem] = useState<string>();
  const isLive = page?.status === 'live';
  useEffect(() => {
    if (!isLive) return;
    void app.aiServer?.inbox(app.ownerWho).then((found) => { setTeam(found.team); setMyName(found.team.find((one) => one.isMe)?.name ?? ''); }).catch(() => {});
    void app.aiServer?.invites(app.pageKey).then(setInvites).catch(() => {});
  }, [isLive]);
  if (!isLive || !app.aiServer) return null;
  const run = async (work: () => Promise<{ team: TeamMember[] }>) => {
    setProblem(undefined);
    try { setTeam((await work()).team); } catch (error) { setProblem(error instanceof Error ? error.message : 'Try again.'); }
  };
  const makeCode = async () => {
    try {
      const made = await app.aiServer!.invite(app.pageKey, days);
      setInvites(made.invites);
    } catch (error) { setProblem(error instanceof Error ? error.message : 'Try again.'); }
  };
  const waiting = team?.filter((one) => one.isWaiting) ?? [];
  const members = team?.filter((one) => !one.isWaiting) ?? [];
  return (
    <Section title={t('Team')} isDone summary={team ? [t('{count} people', { count: members.length }), waiting.length ? t('{count} waiting for your yes', { count: waiting.length }) : ''].filter(Boolean).join(' · ') : ''}>
      <T size={14} tone={color.soft}>{t('Staff answer customer chats from their own Huddle. Each new customer goes to whoever is free, and waits in line when everyone is busy.')}</T>
      {/* The code folds away under one row; open it to see, copy, share or change it. */}
      <Pressable role="button" aria-expanded={showsCode} onPress={() => setShowsCode(!showsCode)} style={[styles.row, { gap: 10, minHeight: 48 }]}>
        <Icon name="plus" size={18} />
        <View style={{ flex: 1 }}>
          <T bold size={15}>{t('Invite staff')}</T>
          <T size={12} tone={color.muted}>{invites[0] ? t('Code {code} · works until {date}', { code: invites[0].code, date: new Date(invites[0].until).toLocaleDateString(localeOf(app.language), { month: 'short', day: 'numeric' }) }) : t('No code yet')}</T>
        </View>
        <Icon name={showsCode ? 'up' : 'down'} size={16} color={color.faint} />
      </Pressable>
      {showsCode && (
        <>
        {invites.map((invite) => (
          <View key={invite.code} style={[styles.box, { padding: 14, gap: 4, borderWidth: 1, borderColor: color.line }]}>
            <Text selectable style={{ fontSize: 26, fontWeight: '700', letterSpacing: 4, color: color.white }}>{invite.code}</Text>
            <T size={13} tone={color.muted}>{t('Works until {date}. Anyone you give it to can ask to join; you allow each one.', { date: new Date(invite.until).toLocaleDateString(localeOf(app.language), { month: 'short', day: 'numeric', year: 'numeric' }) })}</T>
            <T size={12} tone={color.faint}>{t('They enter it in Huddle → You → Work for a business.')}</T>
            <View style={styles.row}>
              <Button small label={copied === invite.code ? 'Copied' : 'Copy'} icon={copied === invite.code ? 'check' : undefined} onPress={() => { void setStringAsync(invite.code); setCopied(invite.code); }} style={{ flex: 1 }} />
              <Button small label="Share" finish="graphite" onPress={() => void Share.share({ message: t('Join {business} on Huddle to answer customers: open Huddle → You → Work for a business, and enter {code}.', { business: page.name, code: invite.code }) })} style={{ flex: 1 }} />
            </View>
            <Button small label="Stop this code" finish="graphite" onPress={() => void app.aiServer!.stopInvite(app.pageKey, invite.code).then(setInvites).catch(() => {})} />
          </View>
        ))}
        {/* One code for everyone joining: big teams keep it for months. Each person still needs your Allow. */}
        <T size={13} tone={color.muted}>{t('The code works for')}</T>
        <View style={[styles.row, { gap: 6 }]}>
          {([[1, '1 day'], [30, '1 month'], [180, '6 months']] as const).map(([value, label]) => (
            <Pressable key={value} role="button" aria-selected={days === value} onPress={() => setDays(value)}
              style={[styles.chip, { flex: 1, minHeight: 40, justifyContent: 'center' }, days === value && { backgroundColor: color.white }]}>
              <T bold size={13} tone={days === value ? color.ink : color.white} style={{ textAlign: 'center' }}>{t(label)}</T>
            </Pressable>
          ))}
        </View>
        <Button label={invites.length ? 'Make a new code' : 'Invite staff'} icon="plus" finish={invites.length ? 'graphite' : undefined} onPress={() => void makeCode()} />
        {!!invites.length && <T size={12} tone={color.faint}>{t('A new code stops this one. People already on your team stay.')}</T>}
        </>
      )}
      {waiting.map((one) => (
        <View key={one.code} style={[styles.box, { padding: 12, gap: 8, borderWidth: 1, borderColor: '#FF9F0A' }]}>
          <T bold size={15}>{t('{name} wants to join', { name: one.name })}</T>
          <View style={styles.row}>
            <Button small label="Allow" onPress={() => void run(() => app.aiServer!.member(app.pageKey, one.code, { allow: true }))} style={{ flex: 1 }} />
            <Button small label="Decline" finish="graphite" onPress={() => void run(() => app.aiServer!.member(app.pageKey, one.code, { remove: true }))} style={{ flex: 1 }} />
          </View>
        </View>
      ))}
      {members.length > 0 && <TeamNow team={members} />}
      {members.map((one) => (
        <View key={one.code} style={[styles.row, { gap: 10, minHeight: 48 }]}>
          <Avatar name={one.name} size={36} />
          <View style={{ flex: 1 }}>
            <T bold size={15}>{one.isMe ? t('{name} (you)', { name: one.name }) : one.name}</T>
            <T size={12} tone={color.muted}>{t(one.role === 'owner' ? 'Owner' : one.role === 'manager' ? 'Manager: sees every chat' : 'Agent: sees chats given to them')}</T>
          </View>
          {one.role !== 'owner' && (
            <>
              <Button small label={one.role === 'manager' ? 'Make agent' : 'Make manager'} finish="graphite"
                onPress={() => void run(() => app.aiServer!.member(app.pageKey, one.code, { role: one.role === 'manager' ? 'agent' : 'manager' }))} />
              <Button small label="Remove" finish="graphite" hint={t('Remove {name}', { name: one.name })} onPress={() => void run(() => app.aiServer!.member(app.pageKey, one.code, { remove: true }))} />
            </>
          )}
        </View>
      ))}
      <Field label={t('Your name in chats')} value={myName} onChangeText={setMyName} placeholder={t('Like Sam')} maxLength={30}
        onBlur={() => { if (myName.trim()) void run(() => app.aiServer!.setStatus(app.ownerWho, { name: myName.trim() })); }} />
      <T size={12} tone={color.faint}>{t('Customers see the name of whoever answers. Remove takes someone off at once, and their open chats go to the rest of the team.')}</T>
      {!!problem && <T size={13} tone={color.dangerText}>{t(problem)}</T>}
    </Section>
  );
}

/** Tells the folding section around it whether there are changes not saved. */
function FoldWatch({ changed, save }: { changed: boolean; save?: () => void }) {
  const fold = useFold();
  // The latest save, behind one steady function, so the section isn't told again on every keystroke.
  const latest = useRef(save);
  useEffect(() => { latest.current = save; });
  const canSave = !!save;
  useEffect(() => { fold?.changed(changed, canSave ? () => latest.current?.() : undefined); }, [fold, changed, canSave]);
  return null;
}

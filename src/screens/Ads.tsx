import { useEffect, useState, type ReactNode } from 'react';
import { Image, Linking, Pressable, ScrollView, View } from 'react-native';
import * as Location from 'expo-location';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { app } from '../appModel.ts';
import { pickVideo, pictureOf as stillOf } from '../adVideos.ts';
import { pickAdPhoto } from '../pictureFiles.ts';
import { AIWriteButton } from '../ui/AIWrite.tsx';
import { adParts } from '../core/writeAsk.ts';
import { adRuns, type AdRun, adTextLength, adTitleLength, interests, type Ad, type AdArea, type AdCount, type AdHours, type Interest, type ShownAd, videoFactor } from '../core/ads.ts';
import { dayTimes, nextDays } from '../core/showings.ts';
import { WheelDropdown } from '../ui/WheelDropdown.tsx';
import { roughPlace } from '../roughLocation.ts';
import { businessPrice } from '../core/directory.ts';
import { languages, localeOf, t } from '../core/language.ts';
import { countryOf, countryPrices } from '../core/aiLimit.ts';
import { Avatar, Button, Choice, Field, Metal, PlainButton, RoundButton, T, Thumb, Title, styles, dismissMode } from '../ui/kit.tsx';
import type { IconName } from '../ui/icons.tsx';
import { color } from '../ui/theme.ts';
import { AdVideo } from './HuddleVideos.tsx';
import { Chips } from './BusinessAccount.tsx';
import { Icon } from '../ui/icons.tsx';

/** `pageID`: the business is on Huddle's server, so following counts there too, and its business sees how many follow. */
export function FollowButton({ id, name, pageID }: { id: string; name: string; pageID?: string }) {
  const follows = app.follows.includes(id);
  return <Button small label={follows ? 'Following' : 'Follow'} icon={follows ? 'check' : undefined} hint={t(follows ? 'Unfollow {name}' : 'Follow {name}', { name })} finish="graphite" onPress={() => { app.follow(id, !follows); if (pageID) void app.aiServer?.followPage(pageID, !follows).catch(() => {}); }} style={{ flex: 1 }} />;
}

const daysText = (days: number) => (days === 1 ? t('1 day') : t('{count} days', { count: days }));
// eslint-disable-next-line @typescript-eslint/no-unused-vars
const viewsText = (views: number) => t('{count} views', { count: views.toLocaleString(localeOf(app.language)) });
const priceOf = (length: { factor: number }, hasVideo = false) => businessPrice({ factor: length.factor * (hasVideo ? videoFactor : 1) }, 'month', app.prices, localeOf(app.language));
const startDay = (at: number) => new Date(at).toLocaleDateString(localeOf(app.language), { weekday: 'short', month: 'short', day: 'numeric' });
const startClock = (at: number) => new Date(at).toLocaleTimeString(localeOf(app.language), { hour: 'numeric', minute: '2-digit' });
export const runWhen = (startsAt: number, endsAt: number) => `${startDay(startsAt)} ${startClock(startsAt)} → ${startDay(endsAt) === startDay(startsAt) ? '' : `${startDay(endsAt)} `}${startClock(endsAt)}`;
const dateText = (at: number) => new Date(at).toLocaleDateString(localeOf(app.language), { month: 'short', day: 'numeric' });

/** The words of an ad. Samples are translated. A person's own ad stays as they wrote it. */
function Words({ ad }: { ad: Pick<Ad, 'title' | 'text' | 'isMine'> }) {
  return (
    <View style={{ gap: 2 }}>
      <T bold size={17}>{ad.isMine ? ad.title : t(ad.title)}</T>
      {!!ad.text && <T size={14} tone={color.soft}>{ad.isMine ? ad.text : t(ad.text)}</T>}
    </View>
  );
}

const AskButton = ({ ad }: { ad: Ad }) => {
  const { action } = ad;
  // A real business's button opens its website or calls it, and counts as a tap for its totals.
  if (action) return <Button small label={action.label} icon={action.kind === 'call' ? 'phone' : 'globe'} onPress={() => void Linking.openURL(app.tapAd({ ...ad, action }))} style={{ flex: 2 }} />;
  return ad.ask ? <Button small label={ad.ask} icon="chats" onPress={() => app.askFromAd(ad)} style={{ flex: 2 }} /> : null;
};

/** The picture beside an ad, from what the business offers. */
const pictureOf: Record<Interest, IconName> = { Travel: 'pin', Food: 'food', Shopping: 'store', Technology: 'phone', Movies: 'film', Music: 'music', Sports: 'ticket', Beauty: 'beauty', Footwear: 'shoe' };

/** The words of an ad with its picture beside them. */
function Body({ ad }: { ad: Ad }) {
  return (
    <View style={[styles.row, { gap: 14, alignItems: 'center' }]}>
      <View style={{ flex: 1 }}><Words ad={ad} /></View>
      {ad.picture
        ? <Image source={{ uri: `data:image/jpeg;base64,${ad.picture}` }} aria-hidden style={{ width: 76, height: 76, borderRadius: 16, backgroundColor: color.field }} />
        : stillOf(ad.businessID) && !ad.isMine
        ? <Image source={stillOf(ad.businessID)} aria-hidden style={{ width: 76, height: 76, borderRadius: 16, backgroundColor: color.field }} />
        : <Thumb icon={pictureOf[ad.interest] ?? 'store'} />}
    </View>
  );
}

/** 1,240 as "1.2K", in the person's language. */
const shortCount = (count: number) => new Intl.NumberFormat(localeOf(app.language), { notation: 'compact', maximumFractionDigits: 1 }).format(count);
const cardCount = (count: AdCount | undefined) => (count === undefined ? '0' : typeof count === 'number' ? shortCount(count) : t(count));

/**
 * Real counts only. The business sees its own views and taps ("under 10" for few). Everyone else sees views once
 * there are 20 or more. Samples show none, because their counts would be made up.
 */
function CardCounts({ ad }: { ad: Ad }) {
  const text = ad.isMine
    ? ad.stats ? t('{views} views · {taps} taps', { views: cardCount(ad.stats.views), taps: cardCount(ad.stats.taps) })
      : ad.views !== undefined ? t('{views} views', { views: shortCount(ad.seen ?? 0) })
        // A post only for followers stays on this phone for now, so no one counts its views.
        : t('Views are counted on cards for everyone, not follower posts yet')
    : ad.seenBy ? t('{views} views', { views: shortCount(ad.seenBy) }) : undefined;
  if (!text) return null;
  return (
    <View style={[styles.row, { gap: 6 }]}>
      <Icon name="eye" size={13} color={color.muted} />
      <T size={12} tone={color.muted}>{text}</T>
    </View>
  );
}

/** What tapping a card's name opens, if the business has a page in Huddle. */
const pageOf = (ad: Ad): (() => void) | undefined => (ad.isMine ? () => app.set({ showsBusinessAccount: true })
  : ad.pageID ? () => app.set({ openPageID: ad.pageID })
  : app.businesses.some(({ info }) => info.id === ad.businessID) ? () => app.set({ businessID: ad.businessID, showsBusinessPage: true }) : undefined);

/** The same size as a video card's video: the business's photo, a sample's picture, or its kind's icon. */
export const cardAspect = 4 / 3;
function Media({ ad }: { ad: Ad }) {
  const source = ad.picture ? { uri: `data:image/jpeg;base64,${ad.picture}` } : !ad.isMine ? stillOf(ad.businessID) : undefined;
  return (
    <View aria-hidden style={[styles.center, { width: '100%', aspectRatio: cardAspect, borderRadius: 14, overflow: 'hidden', backgroundColor: color.field }]}>
      {source ? <Image source={source} resizeMode="cover" style={{ width: '100%', height: '100%' }} />
        : <Icon name={pictureOf[ad.interest] ?? 'store'} size={56} color={color.bright} />}
    </View>
  );
}

/** What a followed business, or the person's own, shows when it's tapped in the row on top of Status. */
export function BusinessPosts({ ads }: { ads: Ad[] }) {
  if (!ads.length) return <T tone={color.muted}>{t('Nothing new from this business.')}</T>;
  return ads.map((ad) => (
    <View key={ad.id} style={{ gap: 10, paddingVertical: 4 }}>
      <Body ad={ad} />
      <T size={12} tone={color.muted}>{ad.name} · {ad.isMine ? `${t(ad.video ? 'Huddle video' : ad.isPaid ? 'Paid ad' : 'Business card for followers')} · ${ad.views !== undefined ? t('{seen} of {views} views', { seen: ad.seen ?? 0, views: ad.views }) : t('Ends {date}', { date: dateText(ad.endsAt) })}` : t('You follow this business')}</T>
      <View style={styles.row}>
        {ad.isMine ? <Button small label="Remove" hint={t('Remove {title}', { title: ad.title })} finish="graphite" onPress={() => app.removeAd(ad.id)} style={{ flex: 1 }} /> : <><AskButton ad={ad} /><FollowButton id={ad.businessID} name={ad.name} /></>}
      </View>
    </View>
  ));
}

/** A paid ad among the updates, always marked, with why it's here and a way to hide it. */
export function SponsoredCard({ shown: { ad, because }, video }: { shown: ShownAd; video?: ReactNode }) {
  // Each time a paid ad shows on Status counts as one view. In the finished app the server counts them, across all phones.
  // Once per showing: counting a view gives the ad a new copy, so it must not count again for that copy.
  useEffect(() => { if (ad.isMine) app.sawAd(ad.id); else app.adEvent(ad, 'view'); }, [ad.id]);
  const [isOpen, setOpen] = useState(false);
  const [isReported, setReported] = useState(false);
  return (
    <View accessibilityLabel={`${t(ad.isPaid ? 'Sponsored' : 'Business card')}: ${ad.name}`} style={[styles.box, card]}>
      <View style={[styles.row, { gap: 10 }]}>
        {/* The name opens the business's page: one's own on the business account, a sample's in its chat. */}
        <Pressable role="button" disabled={!pageOf(ad)} accessibilityLabel={t('Open {name}’s page', { name: ad.name })} onPress={pageOf(ad)} style={[styles.row, { gap: 10, flex: 1 }]}>
        <Avatar name={ad.name} size={40} ring />
        <View style={{ flex: 1, gap: 3 }}>
          <T bold size={15}>{ad.name}</T>
          <View style={[styles.row, { gap: 6 }]}>
            {/* Paid cards always say Sponsored. A free one is a business's post to its followers. */}
            <View style={badge}><T bold size={11} tone={color.soft}>{t(ad.isPaid ? 'Sponsored' : 'For followers')}</T></View>
            {(ad.isMine || !ad.isReal) && <T size={12} tone={color.muted}>{ad.isMine ? t('Your ad') : t('Sample')}</T>}
          </View>
        </View>
        </Pressable>
        <PlainButton icon="more" label={t('About this ad from {name}', { name: ad.name })} tone={color.muted} onPress={() => setOpen(!isOpen)} />
      </View>
      {/* Every card has the same shape, so they line up as they're swiped: the picture or video, then the words. */}
      {video ?? <Media ad={ad} />}
      <Words ad={ad} />
      <CardCounts ad={ad} />
      {!ad.isMine && <View style={styles.row}><AskButton ad={ad} /><FollowButton id={ad.businessID} name={ad.name} pageID={ad.pageID} /></View>}
      {isOpen && (
        <View style={{ gap: 10, paddingTop: 10, borderTopWidth: 1, borderColor: color.line }}>
          <T bold size={14}>{t('Why you see this')}</T>
          <T size={13} tone={color.soft}>
            {ad.isMine ? t('This is your own ad, so you can see how it looks to others.')
              : because ? t('You like {interest}. Huddle works this out on your phone from your Status cards and posts, never from your chats.', { interest: t(because) })
                : t(ad.country || ad.language ? 'It isn’t based on your interests.' : 'It’s shown to everyone. It isn’t based on your interests.')}
          </T>
          {ad.area && ad.area.kind !== 'country' && <T size={13} tone={color.soft}>{t('It’s for people in {area}. Where you are is worked out on your phone.', { area: areaText(ad.area) })}</T>}
          <T size={13} tone={color.soft}>{t('Who it’s for: {audience}', { audience: audienceText(ad) })}</T>
          {isReported && <T aria-live="polite" size={13} tone={color.soft}>{t('Thanks. In the finished app, our team checks every report.')}</T>}
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
            {ad.isMine && !ad.isReal && <Button small label="Remove" hint={t('Remove {title}', { title: ad.title })} finish="graphite" onPress={() => app.removeAd(ad.id)} />}
            {!ad.isMine && <Button small label="Hide this business" finish="graphite" onPress={() => app.hideAdsOf(ad)} />}
            {!ad.isMine && <Button small label="Report ad" finish="graphite" disabled={isReported} onPress={() => setReported(true)} />}
            <Button small label="Ad choices" finish="graphite" onPress={() => app.set({ showsSettings: true })} />
          </View>
        </View>
      )}
    </View>
  );
}

const card = { gap: 14, padding: 16, borderRadius: 22 } as const;
const badge = { paddingHorizontal: 8, paddingVertical: 2, borderRadius: 8, backgroundColor: color.field, borderWidth: 1, borderColor: color.line } as const;

/** In Privacy and settings. */
export function AdChoicesBox() {
  const { adChoices, likes } = app;
  const toggle = (interest: Interest) => {
    const { added, removed } = adChoices;
    const without = (list: Interest[]) => list.filter((item) => item !== interest);
    app.chooseAds(likes.includes(interest) ? { added: without(added), removed: [...without(removed), interest] } : { added: [...without(added), interest], removed: without(removed) });
  };
  return (
    <View style={[styles.box, { gap: 10, paddingVertical: 4, paddingBottom: 12 }]}>
      <Choice label={t('Pick ads by my interests')} value={adChoices.usesInterests} onChange={(usesInterests) => app.chooseAds({ usesInterests })} />
      {adChoices.usesInterests && (
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
          {interests.map((interest) => {
            const isOn = likes.includes(interest);
            return (
              <Pressable key={interest} role="checkbox" aria-checked={isOn} onPress={() => toggle(interest)} style={[styles.chip, { minHeight: 44 }]}>
                {isOn && <Metal finish="silver" />}
                <T bold size={13} tone={isOn ? color.ink : color.soft}>{t(interest)}</T>
              </Pressable>
            );
          })}
        </View>
      )}
      <T size={13} tone={color.muted}>{t('Your interests come from your Status cards and posts, and stay on this phone. Chats, health and politics are never used for ads.')}</T>
      <T size={13} tone={color.muted}>{t('A business can also choose an area (a country, a state, or cities with a distance), hours and an app language. Whether you’re in its area is worked out on your phone. Huddle is told only roughly where you are, about 25 km, to count how many people an area has. A business never learns who saw its ad.')}</T>
      {adChoices.hidden.length > 0 && <Button small label="Show hidden businesses again" finish="graphite" onPress={() => app.chooseAds({ hidden: [] })} />}
    </View>
  );
}

const everywhere: string = 'Everywhere';
const anyLanguage: string = 'Any language';
const countryName = (id?: string) => t(countryPrices.find((item) => item.id === id)?.name ?? everywhere);
/** An ad's area in a few words, such as "Frisco + 10 km" or "Texas". */
export const areaText = (area: AdArea) => (area.kind === 'country' ? countryName(area.country) : area.kind === 'region' ? area.region
  : t('{places} + {km} km', { places: area.places.map((place) => place.name).join(', '), km: area.km }));
const audienceText = ({ interest, country, language, area }: Ad) => [
  t(interest), area ? areaText(area) : countryName(country), t(languages.find((item) => item.id === language)?.name ?? anyLanguage),
].join(' · ');

const audiences = [
  { id: 'people', name: 'Followers and new people', detail: 'Shows on Status to people near you who like your topic, marked “Sponsored”.' },
  { id: 'video', name: 'Huddle video', detail: 'Your video plays in the Huddle spot on Status, marked “Sponsored”.' },
] as const;

/**
 * Promoting a business on Status: a card or a video, for a time the business picks, starting now or later. It's always
 * paid and marked Sponsored. Free posts to followers are written in Customer chats. Nothing is paid without a yes here.
 */
export function CreateAd() {
  const insets = useSafeAreaInsets();
  const [title, setTitle] = useState('');
  const [text, setText] = useState('');
  const [interest, setInterest] = useState<Interest>();
  const [audienceID, setAudience] = useState<(typeof audiences)[number]['id']>(app.statusStart === 'huddle' ? 'video' : 'people');
  const [run, setRun] = useState<AdRun>(adRuns[1]);
  // Starts now, or at a day and time picked here: today and the next four weeks.
  const [opened] = useState(() => Date.now());
  const [startDayAt, setStartDay] = useState<number>();
  const [startMinutes, setStartMinutes] = useState(18 * 60);
  const startsAt = startDayAt === undefined ? undefined : startDayAt + startMinutes * 60_000;
  const isPastStart = startsAt !== undefined && startsAt <= opened;
  const [video, setVideo] = useState<string>();
  const [picture, setPicture] = useState<string>();
  const [problem, setProblem] = useState<string>();
  const [isPosting, setPosting] = useState(false);
  const isPaid = true;
  const isVideo = audienceID === 'video';
  const mine = app.prices;
  const [country, setCountry] = useState(everywhere);
  const [language, setLanguage] = useState(anyLanguage);
  const [isConfirming, setConfirming] = useState(false);
  const { name } = app.businessAccount!;
  const words = { title: title.trim(), text: text.trim(), isMine: true };
  // A paid card goes to Huddle's server, so it reaches other people, with its area, hours and button.
  const isReal = audienceID === 'people' && !!app.aiServer;
  const real = useRealAd(isReal, interest, languages.find((item) => item.name === language)?.id);
  const canPost = (!!words.title || !!picture || (isVideo && !!video)) && !!interest && (!isVideo || !!video) && (!isReal || real.isReady) && !isPastStart;
  const [rejected, setRejected] = useState<string>();
  /** Any change after the price was shown needs a new yes. */
  const change = <Value,>(set: (value: Value) => void) => (value: Value) => { set(value); setConfirming(false); };
  const post = async () => {
    setPosting(true);
    if (isReal) {
      try {
        const placed = await app.placeAd({ title: words.title, text: words.text, interest: interest!, ...real.ad(), language: languages.find((item) => item.name === language)?.id,
          run: run.id, ...(startsAt && { startsAt }), price: priceOf(run), ...(picture && { picture }) });
        if (placed.status === 'rejected') { setRejected(placed.reason ?? 'This ad can’t go live.'); setConfirming(false); setPosting(false); return; }
        app.set({ createsAd: false, showsBusinessAccount: true });
      } catch (error) {
        setPosting(false);
        setProblem(error instanceof Error ? error.message : 'Couldn’t place the ad. Try again.');
      }
      return;
    }
    try {
      await app.postAd({ title: words.title, text: words.text, interest: interest ?? interests[0], isPaid, video: isVideo ? video : undefined, picture: isVideo ? undefined : picture,
        country: isPaid ? countryPrices.find((item) => item.name === country)?.id : undefined, language: isPaid ? languages.find((item) => item.name === language)?.id : undefined, days: Math.max(1, Math.round(run.ms / 86_400_000)) });
    } catch {
      setPosting(false);
      setProblem('Couldn’t save that video. Check the space on your phone and try again.');
    }
  };
  const choosePicture = async () => {
    const picked = await pickAdPhoto();
    if (!picked) return;
    setConfirming(false);
    setProblem('problem' in picked ? picked.problem : undefined);
    if ('image' in picked) setPicture(picked.image);
  };
  const chooseVideo = async () => {
    const picked = await pickVideo();
    if (!picked) return;
    setConfirming(false);
    setProblem('problem' in picked ? picked.problem : undefined);
    if ('uri' in picked) setVideo(picked.uri);
  };

  return (
    <ScrollView keyboardDismissMode={dismissMode} keyboardShouldPersistTaps="handled" contentContainerStyle={{ padding: 20, paddingTop: 8, paddingBottom: insets.bottom + 24, gap: 14 }}>
      <View style={[styles.row, { gap: 12 }]}>
        <RoundButton icon="back" label="Back" onPress={() => app.set({ createsAd: false })} />
        <View style={{ flex: 1 }}>
          <Title size={22}>{t('Promote your business')}</Title>
          <T size={13} tone={color.muted}>{name}</T>
        </View>
      </View>
      <Chips options={['Card', 'Video'] as const} chosen={isVideo ? 'Video' : 'Card'} onChoose={(value) => change(setAudience)(value === 'Video' ? 'video' : 'people')} />
      <T size={12} tone={color.muted}>{t(isVideo ? 'A video of 30 seconds or less, in the Huddle spot on Status.' : 'A photo with a title, details and a button, on Status.')}</T>
      <View style={[styles.row, { gap: 8, alignItems: 'flex-start' }]}>
        <Field label={picture ? 'Title (optional)' : 'Title'} value={title} maxLength={adTitleLength} onChangeText={change(setTitle)} style={{ flex: 1 }} />
        {/* AI writes the title and the details together. */}
        <View style={{ paddingTop: 8 }}>
          <AIWriteButton kind="ad" business={{ name, kind: app.businessAccount?.kind }} value={[title, text].filter(Boolean).join('\n')}
            use={(written) => { const parts = adParts(written); setTitle(parts.title); setText(parts.text); setConfirming(false); }} />
        </View>
      </View>
      <Field label="Details (optional)" value={text} maxLength={adTextLength} multiline onChangeText={change(setText)} style={{ minHeight: 84, paddingTop: 14 }} />
      {!isVideo && (
        <View style={[styles.row, { gap: 12 }]}>
          {picture
            ? <Image source={{ uri: `data:image/jpeg;base64,${picture}` }} accessibilityLabel={t('Your ad’s photo')} style={{ width: 76, height: 76, borderRadius: 16, backgroundColor: color.field }} />
            : <Thumb icon={interest ? pictureOf[interest] : 'store'} />}
          <View style={{ flex: 1, gap: 6 }}>
            <Button small label={picture ? 'Change photo' : 'Add a photo'} icon="image" finish="graphite" onPress={() => void choosePicture()} />
            {picture ? <PlainButton label="Remove photo" onPress={() => { setPicture(undefined); setConfirming(false); }} />
              : <T size={12} tone={color.muted}>{t('Your product or shop. It shows beside your words, and Huddle checks it before it goes live.')}</T>}
          </View>
        </View>
      )}
      <T bold size={15}>{t('Who sees it')}</T>
      <View role="radiogroup" style={{ gap: 8 }}>
        {audiences.filter((audience) => (audience.id === 'video') === isVideo).map((audience) => {
          const isChosen = audience.id === audienceID;
          const price = t('From {price}', { price: priceOf(adRuns[0], audience.id === 'video') });
          return (
            <Pressable key={audience.name} role="radio" aria-checked={isChosen} accessibilityLabel={`${t(audience.name)}, ${price}`} onPress={() => change(setAudience)(audience.id)}
              style={[styles.row, { padding: 14, borderRadius: 16, borderWidth: 1.5, borderColor: isChosen ? color.bright : color.line, backgroundColor: color.field }]}>
              <View style={{ flex: 1, gap: 2 }}>
                <T bold size={16}>{t(audience.name)}</T>
                <T size={13} tone={color.muted}>{t(audience.detail)}</T>
              </View>
              <T bold size={15}>{price}</T>
            </Pressable>
          );
        })}
      </View>
      {isVideo && (
        <>
          <Button small label={video ? 'Change video' : 'Choose a video'} hint="Choose a video of 30 seconds or less" icon="video" finish="graphite" onPress={() => void chooseVideo()} />
          {!video && <T size={13} tone={color.muted}>{t('30 seconds or less. Tall videos look best.')}</T>}
        </>
      )}
      {!!problem && <T role="alert" size={13} tone={color.dangerText}>{t(problem)}</T>}
      {isPaid && (
        <>
          <T bold size={13} tone={color.muted}>{t('Show first to people who like')}</T>
          <Chips options={interests} chosen={interest} onChoose={change(setInterest)} />
          {isReal ? <RealAdChoices real={real} onChange={() => setConfirming(false)} /> : (
            <>
              <T bold size={13} tone={color.muted}>{t('Only in this country')}</T>
              <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ flexGrow: 0 }}>
                <Chips options={[everywhere, ...(mine ? [mine.name] : []), ...countryPrices.filter((item) => item !== mine).map((item) => item.name)]} chosen={country} onChoose={change(setCountry)} />
              </ScrollView>
            </>
          )}
          <T bold size={13} tone={color.muted}>{t('Only people who use this language')}</T>
          <Chips options={[anyLanguage, ...languages.map((item) => item.name)]} chosen={language} onChoose={change(setLanguage)} />
          <T bold size={15}>{t('How long it runs')}</T>
          <View role="radiogroup" style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
            {adRuns.map((item) => {
              const isChosen = item === run;
              return (
                <Pressable key={item.id} role="radio" aria-checked={isChosen} accessibilityLabel={`${t(item.name)}, ${priceOf(item, isVideo)}`} onPress={() => change(setRun)(item)}
                  style={[styles.center, { flexBasis: '47%', flexGrow: 1, padding: 12, gap: 2, borderRadius: 16, borderWidth: 1.5, borderColor: isChosen ? color.bright : color.line, backgroundColor: color.field }]}>
                  <T bold size={15}>{t(item.name)}</T>
                  <T size={13} tone={color.muted}>{priceOf(item, isVideo)}</T>
                </Pressable>
              );
            })}
          </View>
          <T bold size={15}>{t('When it starts')}</T>
          <Chips options={['Now', 'Pick a day and time'] as const} chosen={startDayAt === undefined ? 'Now' : 'Pick a day and time'}
            onChoose={(value) => { setConfirming(false); setStartDay(value === 'Now' ? undefined : nextDays(opened)[0]); if (value !== 'Now') setStartMinutes(dayTimes.find((minutes) => nextDays(opened)[0]! + minutes * 60_000 > opened) ?? dayTimes[0]!); }} />
          {startDayAt !== undefined && (
            <>
              <View style={styles.row}>
                <WheelDropdown label="Day" options={nextDays(opened).map((one) => ({ key: one, label: startDay(one) }))} chosen={startDayAt} onChoose={change(setStartDay)} style={{ flex: 1.3 }} />
                <WheelDropdown label="Time" chosen={startMinutes} onChoose={change(setStartMinutes)} style={{ flex: 1 }}
                  options={dayTimes.map((minutes) => ({ key: minutes, label: startClock(startDayAt + minutes * 60_000) }))} />
              </View>
              {isPastStart ? <T size={13} tone="#FF9F0A">{t('That time has passed. Pick a later time.')}</T>
                : <T size={13} tone={color.soft}>{runWhen(startsAt!, startsAt! + run.ms)}</T>}
            </>
          )}
          {isReal && <Reach text={real.reachText} />}
        </>
      )}
      {!!rejected && <View role="alert" style={[styles.box, { padding: 14, gap: 4, borderColor: color.dangerText, borderWidth: 1 }]}>
        <T bold size={14} tone={color.dangerText}>{t('This ad can’t go live yet')}</T>
        <T size={13} tone={color.soft}>{rejected}</T>
        <T size={12} tone={color.muted}>{t('Change it and try again. You haven’t been charged.')}</T>
      </View>}
      {(!!words.title || !!picture || (isVideo && !!video)) && (
        <View style={[styles.box, { padding: 14, gap: 8 }]}>
          <T size={12} tone={color.muted}>{t('How it looks')}</T>
          <View style={[styles.row, { gap: 10 }]}>
            <Avatar name={name} size={36} />
            <View style={{ flex: 1 }}><T bold size={15}>{name}</T>{isPaid && <T size={12} tone={color.muted}>{t('Sponsored')}</T>}</View>
          </View>
          {!!(isVideo && video) && <AdVideo key={video} ad={{ video, isMine: true }} />}
          {!isVideo && !!picture && <Image source={{ uri: `data:image/jpeg;base64,${picture}` }} accessibilityLabel={t('Your ad’s photo')} style={{ width: '100%', aspectRatio: 1.25, borderRadius: 14, backgroundColor: color.field }} />}
          <Words ad={words} />
          {isReal && !!real.label.trim() && <View style={[styles.center, { minHeight: 40, borderRadius: 20, backgroundColor: '#3B82F6' }]}><T bold size={14}>{real.label.trim()}</T></View>}
        </View>
      )}
      <T size={13} tone={color.muted}>{t('Ads must be honest and about your own business. Political ads and health claims aren’t allowed.')}</T>
      {isConfirming && canPost ? (
        <View style={[styles.box, { padding: 14, gap: 8 }]}>
          <T bold size={15}>{t('Promote for {time}: {price}?', { time: t(run.name), price: priceOf(run, isVideo) })}</T>
          <T size={13} tone={color.soft}>{startsAt ? runWhen(startsAt, startsAt + run.ms) : t('Starts when you confirm, and runs {time}.', { time: t(run.name) })}</T>
          <T size={13} tone={color.muted}>{t('You pay once. It stops by itself and never renews. A scheduled one can be cancelled before it starts, with a full refund.')}</T>
          {!!app.referral?.credit && <T size={13} tone={color.soft}>{t('Your Huddle credit ({amount}) pays first.', { amount: '$' + (app.referral.credit / 100).toFixed(2) })}</T>}
          <T size={13} tone={color.muted}>{t('Test version: no money is charged. Plans and prices are samples.')}</T>
          {isReal && <T size={13} tone={color.muted}>{t('AI checks the ad first, and your website is checked to show your business is real. In the finished app you pay on a secure web page.')}</T>}
          <View style={styles.row}>
            <Button small label="Confirm test purchase" disabled={isPosting} onPress={() => void post()} style={{ flex: 1 }} />
            <Button small label="Cancel" finish="graphite" onPress={() => setConfirming(false)} />
          </View>
        </View>
      ) : (
        <>
          {!canPost && <T size={13} tone={color.soft}>{t(isVideo ? 'Choose a video, add a title and pick who it’s for.' : isPaid ? 'Add a title and pick who it’s for.' : 'Add a title to go on.')}</T>}
          <Button label={isPaid ? 'Continue' : 'Post for free'} disabled={!canPost || isPosting} onPress={() => (isPaid ? setConfirming(true) : void post())} />
        </>
      )}
      <T size={12} tone={color.faint}>{t(isReal ? 'Paid ads go to Huddle’s server and reach people in your area. Free posts and videos show only on this phone for now.' : 'For now your posts show only on this phone. Reaching other people needs Huddle’s server and an ad check.')}</T>
    </ScrollView>
  );
}

const hourPresets = [
  { name: 'All day' }, { name: 'Mornings, 6–11', from: 6, to: 11 }, { name: 'Lunch, 11–3', from: 11, to: 15 }, { name: 'Evenings, 5–10', from: 17, to: 22 },
] as const;
const dayPresets = [{ name: 'Every day' }, { name: 'Weekdays', days: [1, 2, 3, 4, 5] }, { name: 'Weekends', days: [0, 6] }] as const;
const areaKinds = ['Whole country', 'A state or region', 'Cities near you'] as const;
const distances = [5, 10, 25, 50] as const;

/** Everything a real ad needs beyond its words: where, when, what its button does, and the reach that gives. */
function useRealAd(isOn: boolean, interest?: Interest, language?: string) {
  const country = app.prices.id;
  const [areaKind, setAreaKind] = useState<(typeof areaKinds)[number]>('Cities near you');
  const [region, setRegion] = useState('');
  const [places, setPlaces] = useState<{ name: string; lat: number; lon: number }[]>([]);
  const [km, setKm] = useState<(typeof distances)[number]>(10);
  const [hours, setHours] = useState<(typeof hourPresets)[number]['name']>('All day');
  const [days, setDays] = useState<(typeof dayPresets)[number]['name']>('Every day');
  // The button is optional: a promotion can be just a picture and words.
  const [kind, setKind] = useState<'website' | 'call' | 'none'>('none');
  const [value, setValue] = useState('');
  const [label, setLabel] = useState('');
  const [website, setWebsite] = useState('');
  const [reach, setReach] = useState<{ people?: number; few?: boolean }>();
  // Starts from where the business is: its state, and its city.
  useEffect(() => {
    if (!isOn) return;
    void roughPlace().then(async (place) => {
      if (!place) return;
      setRegion((now) => now || place.region || '');
      const [found] = await Location.geocodeAsync(`${place.city}, ${place.region ?? ''} ${place.country ?? ''}`).catch(() => []);
      if (found) setPlaces((now) => (now.length ? now : [{ name: place.city, lat: Math.round(found.latitude * 100) / 100, lon: Math.round(found.longitude * 100) / 100 }]));
    });
  }, [isOn]);
  const area: AdArea | undefined = areaKind === 'Whole country' ? { kind: 'country', country }
    : areaKind === 'A state or region' ? (region.trim() ? { kind: 'region', country, region: region.trim() } : undefined)
      : places.length ? { kind: 'cities', country, places, km } : undefined;
  const areaKey = JSON.stringify(area);
  useEffect(() => {
    if (!isOn || !area) return;
    const timer = setTimeout(() => void app.adReach(area, interest, language).then(setReach, () => setReach(undefined)), 700);
    return () => clearTimeout(timer);
    // The area is compared by its words, so a new object with the same area asks once.
  }, [isOn, areaKey, interest, language]); // eslint-disable-line react-hooks/exhaustive-deps
  const link = kind === 'website' ? (value.trim() && !/^https:\/\//.test(value.trim()) ? `https://${value.trim()}` : value.trim()) : value.replace(/[^\d+]/g, '');
  const isLinkOK = kind === 'none' ? true : kind === 'website' ? /^https:\/\/[^\s.]+\.[^\s]+$/.test(link) : link.replace(/\D/g, '').length >= 7;
  const addCity = async (name: string) => {
    const [found] = await Location.geocodeAsync(`${name}, ${countryPrices.find((item) => item.id === country)?.name ?? ''}`).catch(() => []);
    if (!found) return false;
    setPlaces((now) => [...now.filter((place) => place.name.toLowerCase() !== name.toLowerCase()), { name, lat: Math.round(found.latitude * 100) / 100, lon: Math.round(found.longitude * 100) / 100 }].slice(0, 5));
    return true;
  };
  const hour = hourPresets.find((item) => item.name === hours)!;
  const dayList = dayPresets.find((item) => item.name === days)!;
  const adHours: AdHours | undefined = 'from' in hour || 'days' in dayList ? { ...('from' in hour && { from: hour.from, to: hour.to }), ...('days' in dayList && { days: [...dayList.days] }) } : undefined;
  const reachText = !area ? t('Pick where it shows to see how many people that reaches.') : !reach ? t('Counting people in this area…')
    : reach.few ? t('Not enough people on Huddle here yet to estimate. Your ad still shows to everyone here who opens Status.')
      : t(interest ? 'About {count} people a day on Huddle here like {interest}.' : 'About {count} people a day on Huddle here.', { count: (reach.people ?? 0).toLocaleString(localeOf(app.language)), interest: interest ? t(interest) : '' });
  return {
    areaKind, setAreaKind, region, setRegion, places, setPlaces, km, setKm, hours, setHours, days, setDays, kind, setKind, value, setValue, label, setLabel, website, setWebsite, addCity, reachText,
    isReady: !!area && isLinkOK && (kind === 'none' || !!label.trim()),
    ad: () => ({ area: area!, hours: adHours, ...(kind !== 'none' && { action: { kind, label: label.trim(), value: link } }), website: kind === 'website' ? link : (website.trim() ? (website.trim().startsWith('https://') ? website.trim() : `https://${website.trim()}`) : undefined) }),
  };
}

function RealAdChoices({ real, onChange }: { real: ReturnType<typeof useRealAd>; onChange: () => void }) {
  const [city, setCity] = useState('');
  const [cityProblem, setCityProblem] = useState<string>();
  const changed = <Value,>(set: (value: Value) => void) => (value: Value) => { set(value); onChange(); };
  const add = async () => {
    const name = city.trim();
    if (!name) return;
    setCityProblem(undefined);
    if (await real.addCity(name)) { setCity(''); onChange(); } else setCityProblem(t('Couldn’t find {city}. Check the spelling.', { city: name }));
  };
  return (
    <>
      <T bold size={13} tone={color.muted}>{t('Where it shows')}</T>
      <Chips options={[...areaKinds]} chosen={real.areaKind} onChoose={changed(real.setAreaKind)} />
      {real.areaKind === 'Whole country' && <T size={13} tone={color.muted}>{t('Everyone in {country}: good for airlines, online stores and brands.', { country: countryPrices.find((item) => item.id === app.prices.id)?.name ?? '' })}</T>}
      {real.areaKind === 'A state or region' && <Field label="State or region" value={real.region} maxLength={60} onChangeText={changed(real.setRegion)} />}
      {real.areaKind === 'Cities near you' && (
        <View style={{ gap: 8 }}>
          {real.places.length > 0 && (
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
              {real.places.map((place) => (
                <Pressable key={place.name} role="button" accessibilityLabel={t('Remove {city}', { city: place.name })} onPress={() => { real.setPlaces(real.places.filter((one) => one !== place)); onChange(); }}
                  style={[styles.chip, styles.row, { gap: 6, minHeight: 40 }]}>
                  <T bold size={13}>{place.name}</T><T size={13} tone={color.muted}>✕</T>
                </Pressable>
              ))}
            </View>
          )}
          {real.places.length < 5 && (
            <View style={[styles.row, { gap: 8 }]}>
              <Field label="Add a city" value={city} maxLength={60} onChangeText={setCity} onSubmitEditing={() => void add()} style={{ flex: 1 }} />
              <Button small label="Add" finish="graphite" disabled={!city.trim()} onPress={() => void add()} />
            </View>
          )}
          {!!cityProblem && <T role="alert" size={13} tone={color.dangerText}>{cityProblem}</T>}
          <T bold size={13} tone={color.muted}>{t('And around each city')}</T>
          <Chips options={distances.map((item) => `${item} km`)} chosen={`${real.km} km`} onChoose={(name) => changed(real.setKm)(Number(name.split(' ')[0]) as (typeof distances)[number])} />
        </View>
      )}
      <T bold size={13} tone={color.muted}>{t('When it shows')}</T>
      <Chips options={hourPresets.map((item) => item.name)} chosen={real.hours} onChoose={changed(real.setHours)} />
      <Chips options={dayPresets.map((item) => item.name)} chosen={real.days} onChoose={changed(real.setDays)} />
      <T bold size={15}>{t('A button (optional)')}</T>
      <Chips options={['No button', 'Opens your website', 'Calls you']} chosen={real.kind === 'none' ? 'No button' : real.kind === 'website' ? 'Opens your website' : 'Calls you'}
        onChoose={(name) => changed(real.setKind)(name === 'Calls you' ? 'call' : name === 'No button' ? 'none' : 'website')} />
      {real.kind !== 'none' && <><Field label={real.kind === 'website' ? 'Website page (https://…)' : 'Phone number'} value={real.value} maxLength={real.kind === 'website' ? 300 : 20}
        keyboardType={real.kind === 'website' ? 'url' : 'phone-pad'} autoCapitalize="none" onChangeText={changed(real.setValue)} />
      <Field label="Button words, such as “Book a table”" value={real.label} maxLength={30} onChangeText={changed(real.setLabel)} /></>}
      {real.kind !== 'website' && <Field label="Your website, to check your business (optional)" value={real.website} maxLength={300} keyboardType="url" autoCapitalize="none" onChangeText={changed(real.setWebsite)} />}
    </>
  );
}

function Reach({ text }: { text: string }) {
  return (
    <View style={[styles.box, styles.row, { gap: 10, padding: 12 }]}>
      <T size={18}>👥</T>
      <T size={13} tone={color.soft} style={{ flex: 1 }}>{text}</T>
    </View>
  );
}

const countText = (count: AdCount) => (count === 'under 10' ? t('under 10') : count.toLocaleString(localeOf(app.language)));

/** The business's ads on Huddle's server and what each did: totals only, never who. */
export function AdResults() {
  useEffect(() => { void app.loadAds(true); }, []);
  // When this was opened: an ad past its end shows as finished.
  const [openedAt] = useState(() => Date.now());
  const ads = app.serverAds;
  if (!ads.length) return null;
  return (
    <View style={{ gap: 10 }}>
      {ads.map((ad) => {
        const stats = ad.stats;
        const taps = typeof stats?.taps === 'number' ? stats.taps : 0;
        const isScheduled = ad.status === 'live' && (ad.startsAt ?? 0) > openedAt;
        const status = ad.status === 'rejected' ? t('Turned down') : ad.status === 'stopped' ? t('Stopped') : isScheduled ? t('Scheduled')
          : ad.endsAt < openedAt || (typeof stats?.views === 'number' && ad.views !== undefined && stats.views >= ad.views) ? t('Finished') : t('Live');
        return (
          <View key={ad.id} style={[styles.box, { padding: 14, gap: 10 }]}>
            <View style={[styles.row, { gap: 8 }]}>
              <T bold size={15} style={{ flex: 1 }}>{ad.title}</T>
              <T bold size={12} tone={ad.status === 'rejected' ? color.dangerText : status === t('Live') ? '#30D158' : isScheduled ? color.accent : color.muted}>{status}</T>
            </View>
            {!!ad.reason && <T size={13} tone={color.soft}>{ad.reason}</T>}
            {!!ad.startsAt && ad.status !== 'rejected' && <T size={13} tone={color.soft}>{runWhen(ad.startsAt, ad.endsAt)}</T>}
            <T size={12} tone={color.muted}>{[ad.area && areaText(ad.area), ad.verified === 'website' ? t('Website checked') : t('Test check'), ad.views !== undefined && t('{count} views bought', { count: ad.views.toLocaleString(localeOf(app.language)) })].filter(Boolean).join(' · ')}</T>
            {stats && ad.status !== 'rejected' && (
              <>
                <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
                  {([['Views', stats.views], ['People reached', stats.reached], ['Taps', stats.taps], ['New followers', stats.follows], ['Hidden', stats.hides]] as const).map(([name, count]) => (
                    <View key={name} style={{ minWidth: '30%', flexGrow: 1, padding: 10, borderRadius: 12, backgroundColor: color.field, gap: 2 }}>
                      <T bold size={18}>{countText(count)}</T>
                      <T size={12} tone={color.muted}>{t(name)}</T>
                    </View>
                  ))}
                </View>
                {!!stats.price && taps > 0 && <T size={13} tone={color.soft}>{t('About {price} per tap so far ({total} paid).', { price: perTap(stats.price, taps), total: stats.price })}</T>}
                {stats.places.length > 0 && <T size={13} tone={color.soft}>{t('Best places: {places}', { places: stats.places.map((place) => `${place.name} (${place.views.toLocaleString(localeOf(app.language))})`).join(', ') })}</T>}
                {bestDay(stats) && <T size={13} tone={color.soft}>{t('Best day: {day}', { day: bestDay(stats)! })}</T>}
                <T size={11} tone={color.faint}>{t('Totals only. Each person counts as one view, however often they see it. Small numbers show as “under 10”, and no one’s name or details are ever shown.')}</T>
              </>
            )}
            {ad.status === 'live' && !isScheduled && <Button small label="Stop this ad" finish="graphite" onPress={() => void app.stopAd(ad.id)} />}
            {isScheduled && <Button small label="Cancel and refund" finish="graphite" onPress={() => void app.stopAd(ad.id)} />}
            {ad.status === 'rejected' && <Button small label="Remove" finish="graphite" onPress={() => void app.stopAd(ad.id)} />}
          </View>
        );
      })}
    </View>
  );
}

/** The price paid divided by taps, in the same money. */
function perTap(price: string, taps: number) {
  const amount = Number(price.replace(/[^\d.]/g, ''));
  if (!amount) return price;
  return price.replace(/[\d.,]+/, (amount / taps).toFixed(amount / taps < 10 ? 2 : 0));
}
function bestDay(stats: NonNullable<Ad['stats']>) {
  const counted = stats.days.filter((day) => typeof day.views === 'number' && day.views >= 10);
  if (!counted.length) return undefined;
  const best = counted.reduce((a, b) => ((b.views as number) > (a.views as number) ? b : a));
  return new Date(`${best.date}T12:00:00`).toLocaleDateString(localeOf(app.language), { weekday: 'long', month: 'short', day: 'numeric' });
}

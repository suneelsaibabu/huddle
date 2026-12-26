import { useEffect, useState, type ReactNode } from 'react';
import { Image, Pressable, ScrollView, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { app } from '../appModel.ts';
import { pickVideo, pictureOf as stillOf } from '../adVideos.ts';
import { adLengths, adTextLength, adTitleLength, followerPostDays, interests, type Ad, type AdLength, type Interest, type ShownAd, videoFactor } from '../core/ads.ts';
import { businessPrice } from '../core/directory.ts';
import { languages, localeOf, t } from '../core/language.ts';
import { countryOf, countryPrices } from '../core/aiLimit.ts';
import { Avatar, Button, Choice, Field, Metal, PlainButton, RoundButton, T, Thumb, Title, styles, dismissMode } from '../ui/kit.tsx';
import type { IconName } from '../ui/icons.tsx';
import { color } from '../ui/theme.ts';
import { AdVideo } from './HuddleVideos.tsx';
import { Chips } from './BusinessAccount.tsx';

export function FollowButton({ id, name }: { id: string; name: string }) {
  const follows = app.follows.includes(id);
  return <Button small label={follows ? 'Following' : 'Follow'} icon={follows ? 'check' : undefined} hint={t(follows ? 'Unfollow {name}' : 'Follow {name}', { name })} finish="graphite" onPress={() => app.follow(id, !follows)} style={{ flex: 1 }} />;
}

const daysText = (days: number) => (days === 1 ? t('1 day') : t('{count} days', { count: days }));
const viewsText = (views: number) => t('{count} views', { count: views.toLocaleString(localeOf(app.language)) });
const priceOf = (length: AdLength, hasVideo = false) => businessPrice({ factor: length.factor * (hasVideo ? videoFactor : 1) }, 'month', app.prices, localeOf(app.language));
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

const AskButton = ({ ad }: { ad: Ad }) => (ad.ask ? <Button small label={ad.ask} icon="chats" onPress={() => app.askFromAd(ad)} style={{ flex: 2 }} /> : null);

/** The picture beside an ad, from what the business offers. */
const pictureOf: Record<Interest, IconName> = { Travel: 'pin', Food: 'food', Shopping: 'store', Technology: 'phone', Movies: 'film', Music: 'music', Sports: 'ticket' };

/** The words of an ad with its picture beside them. */
function Body({ ad }: { ad: Ad }) {
  return (
    <View style={[styles.row, { gap: 14, alignItems: 'center' }]}>
      <View style={{ flex: 1 }}><Words ad={ad} /></View>
      {stillOf(ad.businessID) && !ad.isMine
        ? <Image source={stillOf(ad.businessID)} aria-hidden style={{ width: 76, height: 76, borderRadius: 16, backgroundColor: color.field }} />
        : <Thumb icon={pictureOf[ad.interest] ?? 'store'} />}
    </View>
  );
}

/** What a followed business, or the person's own, shows when it's tapped in the row on top of Status. */
export function BusinessPosts({ ads }: { ads: Ad[] }) {
  if (!ads.length) return <T tone={color.muted}>{t('Nothing new from this business.')}</T>;
  return ads.map((ad) => (
    <View key={ad.id} style={{ gap: 10, paddingVertical: 4 }}>
      <Body ad={ad} />
      <T size={12} tone={color.muted}>{ad.name} · {ad.isMine ? `${t(ad.video ? 'Huddle video' : ad.isPaid ? 'Paid ad' : 'For followers')} · ${ad.views !== undefined ? t('{seen} of {views} views', { seen: ad.seen ?? 0, views: ad.views }) : t('Ends {date}', { date: dateText(ad.endsAt) })}` : t('You follow this business')}</T>
      <View style={styles.row}>
        {ad.isMine ? <Button small label="Remove" hint={t('Remove {title}', { title: ad.title })} finish="graphite" onPress={() => app.removeAd(ad.id)} style={{ flex: 1 }} /> : <><AskButton ad={ad} /><FollowButton id={ad.businessID} name={ad.name} /></>}
      </View>
    </View>
  ));
}

/** A paid ad among the updates, always marked, with why it's here and a way to hide it. */
export function SponsoredCard({ shown: { ad, because }, video }: { shown: ShownAd; video?: ReactNode }) {
  // Each time a paid ad shows on Status counts as one view. In the finished app the server counts them, across all phones.
  useEffect(() => { if (ad.isMine) app.sawAd(ad.id); }, [ad.id, ad.isMine]);
  const [isOpen, setOpen] = useState(false);
  const [isReported, setReported] = useState(false);
  return (
    <View accessibilityLabel={`${t('Sponsored')}: ${ad.name}`} style={[styles.box, card]}>
      <View style={[styles.row, { gap: 10 }]}>
        <Avatar name={ad.name} size={40} ring />
        <View style={{ flex: 1, gap: 3 }}>
          <T bold size={15}>{ad.name}</T>
          <View style={[styles.row, { gap: 6 }]}>
            <View style={badge}><T bold size={11} tone={color.soft}>{t('Sponsored')}</T></View>
            <T size={12} tone={color.muted}>{ad.isMine ? t('Your ad') : t('Sample')}</T>
          </View>
        </View>
        <PlainButton icon="more" label={t('About this ad from {name}', { name: ad.name })} tone={color.muted} onPress={() => setOpen(!isOpen)} />
      </View>
      {video}
      {video ? <Words ad={ad} /> : <Body ad={ad} />}
      {!ad.isMine && <View style={styles.row}><AskButton ad={ad} /><FollowButton id={ad.businessID} name={ad.name} /></View>}
      {isOpen && (
        <View style={{ gap: 10, paddingTop: 10, borderTopWidth: 1, borderColor: color.line }}>
          <T bold size={14}>{t('Why you see this')}</T>
          <T size={13} tone={color.soft}>
            {ad.isMine ? t('This is your own ad, so you can see how it looks to others.')
              : because ? t('You like {interest}. Huddle works this out on your phone from your Status cards and posts, never from your chats.', { interest: t(because) })
                : t(ad.country || ad.language ? 'It isn’t based on your interests.' : 'It’s shown to everyone. It isn’t based on your interests.')}
          </T>
          <T size={13} tone={color.soft}>{t('Who it’s for: {audience}', { audience: audienceText(ad) })}</T>
          {isReported && <T aria-live="polite" size={13} tone={color.soft}>{t('Thanks. In the finished app, our team checks every report.')}</T>}
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
            {!ad.isMine && <Button small label="Hide this business" finish="graphite" onPress={() => app.chooseAds({ hidden: [...app.adChoices.hidden, ad.businessID] })} />}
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
      <T size={13} tone={color.muted}>{t('A business can also choose a country, from your phone number’s country code, and an app language. It never learns who saw its ad.')}</T>
      {adChoices.hidden.length > 0 && <Button small label="Show hidden businesses again" finish="graphite" onPress={() => app.chooseAds({ hidden: [] })} />}
    </View>
  );
}

const everywhere: string = 'Everywhere';
const anyLanguage: string = 'Any language';
const audienceText = ({ interest, country, language }: Ad) => [
  t(interest), t(countryPrices.find((item) => item.id === country)?.name ?? everywhere), t(languages.find((item) => item.id === language)?.name ?? anyLanguage),
].join(' · ');

const audiences = [
  { id: 'followers', name: 'My followers', detail: 'Shows for 1 day on their Status.' },
  { id: 'people', name: 'Followers and new people', detail: 'Also shows to people who like your topic, marked “Sponsored”.' },
  { id: 'video', name: 'Huddle video', detail: 'Your video plays in the Huddle spot on Status, marked “Sponsored”.' },
] as const;

/** Where a business writes a post for its followers or a paid ad. Nothing is paid without a yes here. */
export function CreateAd() {
  const insets = useSafeAreaInsets();
  const [title, setTitle] = useState('');
  const [text, setText] = useState('');
  const [interest, setInterest] = useState<Interest>();
  const [audienceID, setAudience] = useState<(typeof audiences)[number]['id']>(app.statusStart === 'huddle' ? 'video' : 'followers');
  const [video, setVideo] = useState<string>();
  const [problem, setProblem] = useState<string>();
  const [isPosting, setPosting] = useState(false);
  const isPaid = audienceID !== 'followers';
  const isVideo = audienceID === 'video';
  const mine = app.prices;
  const [country, setCountry] = useState(everywhere);
  const [language, setLanguage] = useState(anyLanguage);
  const [length, setLength] = useState<AdLength>(adLengths[0]);
  const [isConfirming, setConfirming] = useState(false);
  const { name } = app.businessAccount!;
  const words = { title: title.trim(), text: text.trim(), isMine: true };
  const canPost = !!words.title && (!isPaid || !!interest) && (!isVideo || !!video);
  /** Any change after the price was shown needs a new yes. */
  const change = <Value,>(set: (value: Value) => void) => (value: Value) => { set(value); setConfirming(false); };
  const post = async () => {
    setPosting(true);
    try {
      await app.postAd({ title: words.title, text: words.text, interest: interest ?? interests[0], isPaid, video: isVideo ? video : undefined,
        country: isPaid ? countryPrices.find((item) => item.name === country)?.id : undefined, language: isPaid ? languages.find((item) => item.name === language)?.id : undefined, days: isPaid ? length.days : followerPostDays, ...(isPaid && { views: length.views }) });
    } catch {
      setPosting(false);
      setProblem('Couldn’t save that video. Check the space on your phone and try again.');
    }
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
          <Title size={22}>{t('Post to Status')}</Title>
          <T size={13} tone={color.muted}>{name}</T>
        </View>
      </View>
      <Field label="Ad title" value={title} maxLength={adTitleLength} onChangeText={change(setTitle)} />
      <Field label="Details (optional)" value={text} maxLength={adTextLength} multiline onChangeText={change(setText)} style={{ minHeight: 84, paddingTop: 14 }} />
      <T bold size={13} tone={color.muted}>{t('Who sees it')}</T>
      <View role="radiogroup" style={{ gap: 8 }}>
        {audiences.map((audience) => {
          const isChosen = audience.id === audienceID;
          const price = audience.id !== 'followers' ? t('From {price}', { price: priceOf(adLengths[0], audience.id === 'video') }) : t('Free');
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
          <T bold size={13} tone={color.muted}>{t('Only in this country')}</T>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ flexGrow: 0 }}>
            <Chips options={[everywhere, ...(mine ? [mine.name] : []), ...countryPrices.filter((item) => item !== mine).map((item) => item.name)]} chosen={country} onChoose={change(setCountry)} />
          </ScrollView>
          <T bold size={13} tone={color.muted}>{t('Only people who use this language')}</T>
          <Chips options={[anyLanguage, ...languages.map((item) => item.name)]} chosen={language} onChoose={change(setLanguage)} />
          <T bold size={13} tone={color.muted}>{t('How many views')}</T>
          <View role="radiogroup" style={styles.row}>
            {adLengths.map((item) => {
              const isChosen = item === length;
              return (
                <Pressable key={item.views} role="radio" aria-checked={isChosen} accessibilityLabel={`${viewsText(item.views)}, ${priceOf(item, isVideo)}`} onPress={() => change(setLength)(item)}
                  style={[styles.center, { flex: 1, padding: 12, gap: 2, borderRadius: 16, borderWidth: 1.5, borderColor: isChosen ? color.bright : color.line, backgroundColor: color.field }]}>
                  <T bold size={15}>{viewsText(item.views)}</T>
                  <T size={13} tone={color.muted}>{priceOf(item, isVideo)}</T>
                </Pressable>
              );
            })}
          </View>
        </>
      )}
      {(!!words.title || (isVideo && !!video)) && (
        <View style={[styles.box, { padding: 14, gap: 8 }]}>
          <T size={12} tone={color.muted}>{t('How it looks')}</T>
          <View style={[styles.row, { gap: 10 }]}>
            <Avatar name={name} size={36} />
            <View style={{ flex: 1 }}><T bold size={15}>{name}</T>{isPaid && <T size={12} tone={color.muted}>{t('Sponsored')}</T>}</View>
          </View>
          {!!(isVideo && video) && <AdVideo key={video} ad={{ video, isMine: true }} />}
          <Words ad={words} />
        </View>
      )}
      <T size={13} tone={color.muted}>{t('Ads must be honest and about your own business. Political ads and health claims aren’t allowed.')}</T>
      {isConfirming && canPost ? (
        <View style={[styles.box, { padding: 14, gap: 8 }]}>
          <T bold size={15}>{t('Show this ad to {views}: {price}?', { views: viewsText(length.views), price: priceOf(length, isVideo) })}</T>
          <T size={13} tone={color.muted}>{t('You pay once. It stops by itself and never renews.')}</T>
          <T size={13} tone={color.muted}>{t('Test version: no money is charged. Plans and prices are samples.')}</T>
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
      <T size={12} tone={color.faint}>{t('For now your posts show only on this phone. Reaching other people needs Huddle’s server and an ad check.')}</T>
    </ScrollView>
  );
}

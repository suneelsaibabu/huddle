import { useScreenSize } from '../ui/screenSize.ts';
import { Fragment, useEffect, useRef, useState, type ComponentRef, type ReactNode } from 'react';
import { useFollowedLive } from './LiveFollow.tsx';
import { liveTagOf, openFollowedLive } from './Live.tsx';
import { Guard, markWhere } from '../crashes.tsx';
import { MovableWords, middle, type WordsAt } from '../ui/MovableWords.tsx';
import { Animated, Image, Keyboard, KeyboardAvoidingView, Linking, Platform, Pressable, ScrollView, StyleSheet, TextInput, View } from 'react-native';
import { Modal } from '../ui/Modal.tsx';
import type { LiveEvent } from '../core/events.ts';
import { hotToday, itemsIn, pollIn, reviewCategories, type ReviewCategory, type ReviewItem } from '../core/reviews.ts';
import { BuyChip, DealPrice, Picture, PollBox, categoryIcons, tintOf } from './Reviews.tsx';
import { app } from '../appModel.ts';
import { timeLabel } from '../core/catalog.ts';
import { cardFor, cautionFor, maxTopics, placeLabel, relatedFor, tidyTopics, topicIdeas, topicNameLength, type Story, type Topic } from '../core/news.ts';
import { findCountry } from '../core/countries.ts';
import { SwipeSheet } from '../ui/SwipeSheet.tsx';
import { AIWave } from '../ui/AIWave.tsx';
import { StatusBackdrop, backgroundOf, glowOn, inkOn, statusBackgrounds } from '../ui/statusBackgrounds.tsx';
import { SafeAreaProvider, useSafeAreaInsets } from 'react-native-safe-area-context';
import { makeID } from '../core/room.ts';
import { Avatar, Button, Choice, Field, Metal, Page, PlainButton, T, Thumb, Title, styles, useKeyboardShown } from '../ui/kit.tsx';
import type { IconName } from '../ui/icons.tsx';
import Svg, { Circle, Defs, LinearGradient, Stop } from 'react-native-svg';
import { mediaURI, pickMedia, type Media } from '../postMedia.ts';
import { localeOf, t } from '../core/language.ts';
import { AdVideo } from './HuddleVideos.tsx';
import type { ShownAd } from '../core/ads.ts';
import { StatusViewer, type StoryPerson } from './StatusViewer.tsx';
import { NewStatus } from './NewStatus.tsx';
import { fontStyle, statusFonts } from '../ui/statusFonts.ts';
import { StatusAI } from './StatusAI.tsx';
import { Icon } from '../ui/icons.tsx';
import { BusinessPosts, SponsoredCard } from './Ads.tsx';
import { adsRefreshMs } from '../core/ads.ts';
import { AppLink } from './HandOff.tsx';
import { useRefresh } from './useRefresh.ts';
import { Dots, Loop, Pager, type LoopHandle } from './Pager.tsx';
import { color } from '../ui/theme.ts';
import { useNow } from './useNow.ts';
import { Image as WebImage } from 'expo-image';
import { recall, remember } from '../ui/remember.ts';
import { hasTestData } from '../testData.ts';
import type { Song } from '../core/music.ts';
import { MusicPicker } from './MusicPicker.tsx';
import { DictateButton } from './Dictate.tsx';
import { BusinessPromo } from './BusinessPromo.tsx';
import { SongPartBar, SongLayer } from '../ui/SongSticker.tsx';
import { useSong } from '../ui/songPlayer.ts';

const friends = !hasTestData ? [] : [
  { name: 'Maya', time: '12 min ago', text: 'First snow of the year on my walk home' },
  { name: 'Alex', time: '38 min ago', text: 'Who is up for a movie this weekend?' },
  { name: 'Priya', time: '1 hour ago', text: 'Finally finished that book. Worth it.' },
];
const me = 'me';
const huddle = 'huddle';

/** How long a photo business card stays before the next one comes. */
const cardSeconds = 5;

export function Status() {
  const [text, setText] = useState('');
  const [shown, setShown] = useState<string | undefined>(app.statusStart);
  const [isEditing, setEditing] = useState(false);
  const [card, setCard] = useState(0);
  const [media, setMedia] = useState<Media>();
  const [mediaProblem, setMediaProblem] = useState<string>();
  const [font, setFont] = useState<string>();
  const [background, setBackground] = useState<string>();
  const [isPreviewing, setPreviewing] = useState(false);
  /** The + on My status: Text, or Photo or video. */
  const [isChoosing, setChoosing] = useState(false);
  /** A song picked from the Music button: it opens the words screen with the song on it. */
  const [song, setSong] = useState<Song>();
  const [textAt, setTextAt] = useState<WordsAt>();
  const [isPickingSong, setPickingSong] = useState(false);

  useEffect(() => { if (app.statusStart) app.set({ statusStart: undefined }); }, []);
  // Updates over 24 hours old go away, even while the page stays open.
  useRefresh(60_000);
  useEffect(() => { app.dropOldPosts(); });

  const post = (value: string, source?: string, url?: string) => app.post(value, source, undefined, url);
  const addMedia = async (fromCamera = false) => {
    setMediaProblem(undefined);
    const picked = await pickMedia(fromCamera);
    if (!picked) return;
    if ('problem' in picked) setMediaProblem(picked.problem);
    else setMedia(picked);
  };
  useRefresh(adsRefreshMs);
  // Business cards: photo cards and video cards, taking turns. Only the video on screen plays; when it ends the next card comes.
  const followedPosts = app.businesses.filter(({ info }) => app.follows.includes(info.id)).flatMap(({ info }) => app.adsBy(info.id)).filter((ad) => !ad.isPaid && !ad.video);
  const cards = mix([...app.runningAds.filter((ad) => !ad.isPaid && !ad.video), ...followedPosts].map((ad) => ({ ad })).concat(app.sponsored), app.videoAds);
  const [cardIndex, setCardIndex] = useState(0);
  const [cardTurns, setCardTurns] = useState(0);
  // A photo card moves on by itself after 5 seconds; a video card waits for its video to end. Swiping starts the 5 seconds again.
  const isVideoShown = !!cards[cardIndex]?.ad.video;
  useEffect(() => {
    if (cards.length < 2 || isVideoShown) return;
    const timer = setTimeout(() => setCardTurns((count) => count + 1), cardSeconds * 1000);
    return () => clearTimeout(timer);
  }, [cardIndex, cardTurns, cards.length, isVideoShown]);
  // Real businesses' ads for where the person is, looked up at most every half hour.
  useEffect(() => { void app.loadAds(); void app.loadMusic(); }, []);
  const topics = app.topics.filter((topic) => topic.isOn);

  return (
    <Page title="Status">
      <People shown={shown} show={setShown} create={() => setChoosing(true)} useSong={(picked) => { setSong(picked); setText(''); setPreviewing(true); }} />
      {/* The phone won't open its photo picker while the sheet is still sliding away, so Gallery and Camera wait for it. */}
      {isChoosing && <CreateChooser close={() => setChoosing(false)} text={() => { setChoosing(false); setPreviewing(true); }} media={(fromCamera) => { setChoosing(false); setTimeout(() => void addMedia(fromCamera), 500); }}
        music={app.music.on ? () => { setChoosing(false); setPickingSong(true); } : undefined} />}
      {isPickingSong && <MusicPicker close={() => setPickingSong(false)} pick={(picked) => { setPickingSong(false); setSong(picked); setText(''); setTimeout(() => setPreviewing(true), 450); }} />}
      {/* Post opens the status full screen, to pick a background and font and see it as friends will, then post it there. */}
      {isPreviewing && <TextStudio text={text} font={font} background={background} song={song} textAt={textAt} close={(next) => { setText(next.text); setFont(next.font); setBackground(next.background); setSong(next.song); setTextAt(next.textAt); setPreviewing(false); }}
        post={(next) => { app.post(next.text.trim(), undefined, undefined, undefined, next.font, next.background, next.song, undefined, next.text.trim() ? next.textAt ?? middle : undefined); setText(''); setFont(undefined); setBackground(undefined); setSong(undefined); setTextAt(undefined); setPreviewing(false); }} />}
      {!!mediaProblem && <T size={13} tone={color.dangerText}>{t(mediaProblem)}</T>}
      {/* Words typed in the box go with the photo or video as its caption, as one post. */}
      {media && <NewStatus media={media} caption={text.trim()} cancel={() => setMedia(undefined)} share={(caption, edited, picked, words) => { app.post(caption, undefined, edited, undefined, undefined, undefined, picked, words); setMedia(undefined); setText(''); setFont(undefined); }} />}
      <T bold size={20} style={{ marginTop: 4 }}>{t('Business cards')}</T>
      {/* Before any business posts, Huddle invites businesses here; it goes once real business cards show. */}
      {!cards.length && !app.adPosted && <BusinessPromo />}
      {!!app.adPosted && (
        <View role="alert" style={[styles.box, styles.row, { gap: 10, padding: 14, borderColor: '#30D158', borderWidth: 1 }]}>
          <Icon name="check" size={18} color="#30D158" />
          <View style={{ flex: 1, gap: 2 }}>
            <T bold size={15}>{t('Posted')}</T>
            <T size={13} tone={color.soft}>{app.adPosted === 'followers'
              ? t('Your business card is first here. Only your followers see it, for 1 day. To reach new people too, post again and pick “Followers and new people”.')
              : t('Your business card is first here, marked “Sponsored”.')}</T>
          </View>
          <Pressable role="button" accessibilityLabel={t('Dismiss')} hitSlop={8} onPress={() => app.set({ adPosted: undefined })}><Icon name="close" size={14} color={color.muted} /></Pressable>
        </View>
      )}
      {cards.length > 0 && <Pager onPage={setCardIndex} turns={cardTurns} names={cards.map((ad) => ad.ad.name)} pages={cards.map((shown, i) => ({
        id: shown.ad.id,
        content: <SponsoredCard shown={shown} video={shown.ad.video ? <AdVideo ad={shown.ad} isShown={i === cardIndex} onEnd={cards.length > 1 ? () => setCardTurns((count) => count + 1) : undefined} /> : undefined} />,
      }))} />}
      {isEditing ? <TopicEditor close={() => { setEditing(false); setCard(0); }} /> : (
        <Swiper names={['Reviews', ...topics.map((topic) => topic.name)]} edit={() => setEditing(true)} moved={setCard} tapFirst={() => app.openReviews()}>
          {[
            <Guard key="reviews" where="Status: reviews"><ReviewsCard /></Guard>,
            ...topics.map((topic, i) => <Guard key={topic.id} where="Status: news"><News topic={topic.name} post={post} isNear={Math.abs(i + 1 - card) <= 1} /></Guard>),
          ]}
        </Swiper>
      )}
      {hasTestData && <T size={13} tone={color.faint}>Friends' updates and ads marked Sample are samples. In version one your updates stay on this phone, so friends can't see them yet.</T>}
    </Page>
  );
}

/** Everyone's status in a row, then followed businesses. A person's updates open full screen; Huddle and businesses open below. */
function People({ shown, show, create, useSong: startWith }: { shown?: string; show: (id?: string) => void; create: () => void; useSong: (song: Song) => void }) {
  const [viewing, setViewing] = useState<number>();
  const followedLive = useFollowedLive();
  const followed = app.businesses.filter(({ info }) => app.follows.includes(info.id)).map(({ info: { id, name } }) => ({ id, name, label: name.split(' ')[0], ads: app.adsBy(id) }));
  // Businesses' posts are in Business cards below, not in this row.
  const businesses: typeof followed = [];
  const business = businesses.find((item) => item.id === shown);
  // Oldest first, as in other apps, so updates play in the order they were posted.
  const mine: StoryPerson = { id: me, name: app.profile?.name ?? '', isMe: true, items: [...app.posts].reverse().map((item) => ({
    id: item.id, kind: item.media?.kind ?? 'text', text: item.text, textAt: item.textAt, uri: item.media && mediaURI(item.media), edit: item.media?.edit, time: timeLabel(item.at), url: item.url, source: item.source, card: item.card, font: item.font, background: item.background, song: item.song, words: item.words,
  })) };
  // Huddle's own status: short tips about the app, full screen like everyone else's. Business videos are in Business cards.
  const huddleStory: StoryPerson = { id: huddle, name: 'Huddle', items: huddleTips.map((tip, i) => ({ id: `huddle-${i}`, kind: 'text' as const, text: t(tip.text), background: tip.background, time: t('Huddle') })) };
  const stories: StoryPerson[] = [mine, huddleStory, ...friends.map((friend) => ({ id: friend.name, name: friend.name, items: [{ id: friend.name, kind: 'text' as const, text: friend.text, time: friend.time }] }))]
    .filter((person) => person.items.length);
  const people = [{ id: me, name: app.profile?.name ?? '', label: 'You' }, { id: huddle, name: 'Huddle', label: 'Huddle' }, ...friends.map(({ name }) => ({ id: name, name, label: name })), ...businesses];
  const open = (id: string) => {
    const at = stories.findIndex((person) => person.id === id);
    if (at >= 0) { show(undefined); setViewing(at); } else if (id === me) create(); else show(shown === id ? undefined : id);
  };
  return (
    <View style={{ gap: 12 }}>
      <ScrollView horizontal style={{ flexGrow: 0 }} showsHorizontalScrollIndicator={false} contentContainerStyle={{ flexGrow: 1, justifyContent: people.length >= 5 ? 'space-between' : 'flex-start', gap: people.length >= 5 ? 10 : 18 }}>
        {people.map((person, index) => (
          <Fragment key={person.id}>
          {/* Right after You: people you follow who are live now. Tap to join: clear if you paid, blurred with Pay if not. */}
          {index === 1 && followedLive.filter((one) => one.mode === 'group').map((one) => (
            <Pressable key={`live-${one.id}`} role="button" accessibilityLabel={t('{name} is live', { name: one.name })} onPress={() => openFollowedLive(one)} style={[styles.center, { gap: 4, minWidth: 64 }]}>
              <View style={{ alignItems: 'center' }}>
                <View style={{ padding: 2.5, borderRadius: 30, backgroundColor: one.private ? '#8E7CFF' : '#E5484D' }}>
                  <View style={{ padding: 2, borderRadius: 28, backgroundColor: color.black }}><Avatar name={one.name} size={44} /></View>
                </View>
                <View style={{ marginTop: -10, borderRadius: 6, paddingHorizontal: 5, backgroundColor: one.private ? '#8E7CFF' : '#E5484D', borderWidth: 2, borderColor: color.black }}>
                  <T bold size={8} style={{ lineHeight: 12 }}>{liveTagOf(one)}</T>
                </View>
              </View>
              <T bold size={12} numberOfLines={1} tone={color.soft} style={{ maxWidth: 76 }}>{one.name.split(' ')[0]}</T>
            </Pressable>
          ))}
          <Pressable role="button" aria-selected={shown === person.id} accessibilityLabel={person.id === me ? t(app.posts.length ? 'My status' : 'Tap to add a status update') : `${person.name}'s status`}
            onPress={() => open(person.id)} style={[styles.center, { gap: 4, minWidth: 64 }]}>
            {person.id === huddle ? <HuddleMark /> : (
              <View>
                <Avatar name={person.name} isMe={person.id === me} size={50} ring={person.id !== me || app.posts.length > 0} />
                {/* The + always makes a new status, even when tapping the picture plays the ones already posted. */}
                {person.id === me && (
                  <Pressable role="button" accessibilityLabel={t('New status')} hitSlop={10} onPress={create}
                    style={[styles.center, { position: 'absolute', right: -4, bottom: -4, width: 26, height: 26, borderRadius: 13, backgroundColor: color.silverTop, borderWidth: 2, borderColor: color.black }]}>
                    <Icon name="plus" size={14} color={color.ink} />
                  </Pressable>
                )}
              </View>
            )}
            <T bold size={12} numberOfLines={1} tone={shown === person.id ? color.white : color.soft} style={{ maxWidth: 76 }}>{t(person.label)}</T>
          </Pressable>
          </Fragment>
        ))}
      </ScrollView>
      {business && <View style={[styles.box, { gap: 8, paddingHorizontal: 14 }]}><BusinessPosts ads={business.ads} /></View>}
      {viewing !== undefined && <StatusViewer people={stories} start={viewing} close={() => setViewing(undefined)} remove={(id) => app.deletePost(id)} useSong={startWith} />}
    </View>
  );
}


/** What the + on My status opens: one row of round buttons, Text, Gallery, Camera and Music. Drags down to close. */
function CreateChooser({ close, text, media, music }: { close: () => void; text: () => void; media: (fromCamera: boolean) => void; /** Missing while the server has no songs. */ music?: () => void }) {
  const insets = useSafeAreaInsets();
  const choices: { icon?: IconName; name: string; pick: () => void }[] = [
    { name: 'Text', pick: text },
    { icon: 'image', name: 'Gallery', pick: () => media(false) },
    { icon: 'camera', name: 'Camera', pick: () => media(true) },
    ...(music ? [{ icon: 'music' as const, name: 'Music', pick: music }] : []),
  ];
  return (
    <SwipeSheet close={close}>
      <View style={[styles.row, { justifyContent: 'space-evenly', paddingTop: 14, paddingBottom: insets.bottom + 22 }]}>
        {choices.map((one) => (
          <Pressable key={one.name} role="button" accessibilityLabel={t(one.name)} onPress={one.pick} style={{ alignItems: 'center', gap: 8 }}>
            {({ pressed }) => (
              <>
                <View style={[styles.center, { width: music ? 72 : 84, height: 64, borderRadius: 32, borderWidth: 1, borderColor: color.edge, backgroundColor: pressed ? '#2C2C2E' : color.surface }]}>
                  {one.icon ? <Icon name={one.icon} size={24} color={color.white} /> : <T bold size={22}>Aa</T>}
                </View>
                <T bold size={14}>{t(one.name)}</T>
              </>
            )}
          </Pressable>
        ))}
      </View>
    </SwipeSheet>
  );
}

/** What Huddle's own status shows: one tip a screen. */
const huddleTips = [
  { text: 'Welcome to Huddle. Chat, call and share your day with the people you care about.', background: 'navy' },
  { text: 'Find businesses near you in Chats → Businesses. Chat, book and follow them.', background: 'forest' },
  { text: 'Run a business? Make its page in You → Have a business?, and answer customers with your team.', background: 'plum' },
  { text: 'Ask Huddle AI anything: places, plans, movies and more. Tap AI at the bottom.', background: 'charcoal' },
];

/** Huddle's own status wears a rainbow ring, so it stands apart from friends and businesses. */
const rainbow = ['#FF5E7E', '#FFB547', '#FFE45C', '#5CF08A', '#5CCFFF', '#8B7CFF', '#E36BFF'];

function HuddleMark() {
  const size = 61;
  return (
    <View style={[styles.center, { width: size, height: size }]}>
      <Svg width={size} height={size} style={{ position: 'absolute' }} aria-hidden>
        <Defs>
          <LinearGradient id="huddleRainbow" x1="0" y1="0" x2="1" y2="1">
            {rainbow.map((stop, i) => <Stop key={stop} offset={i / (rainbow.length - 1)} stopColor={stop} />)}
          </LinearGradient>
        </Defs>
        <Circle cx={size / 2} cy={size / 2} r={size / 2 - 1.5} fill="none" stroke="url(#huddleRainbow)" strokeWidth={3} />
      </Svg>
      <View aria-hidden style={[styles.center, { width: 50, height: 50, borderRadius: 25, overflow: 'hidden' }]}><Metal finish="silver" /><Icon name="logo" size={26} color={color.ink} /></View>
    </View>
  );
}

/** Cards side by side: swipe, or tap a name to jump to it. */
function Swiper({ names, edit, moved: shows, children, tapFirst }: { names: string[]; edit: () => void; /** Tells which card is on screen. */ moved: (index: number) => void; children: ReactNode[]; /** The first chip opens its own screen. */ tapFirst?: () => void }) {
  const loop = useRef<LoopHandle>(null);
  const chips = useRef<ComponentRef<typeof ScrollView>>(null);
  const chipLeft = useRef<Record<number, number>>({});
  const [width, setWidth] = useState(0);
  // Back on Status, the same card is showing.
  const [index, setIndex] = useState(() => (recall('status:card') < names.length ? recall('status:card') : 0));

  const moved = (next: number) => {
    setIndex(next);
    remember('status:card', next);
    shows(next);
    chips.current?.scrollTo({ x: Math.max(0, (chipLeft.current[next] ?? 0) - 40), animated: true });
  };

  return (
    <View style={{ gap: 12 }} onLayout={(event) => setWidth(event.nativeEvent.layout.width)}>
      <View style={styles.row}>
        <ScrollView ref={chips} horizontal showsHorizontalScrollIndicator={false} style={{ flex: 1 }} contentContainerStyle={{ gap: 6 }}>
          {names.map((name, i) => (
            <Pressable key={name} role="button" aria-selected={i === index} onLayout={(event) => { chipLeft.current[i] = event.nativeEvent.layout.x; }}
              onPress={() => (i === 0 && tapFirst ? tapFirst() : loop.current?.go(i))} style={styles.chip}>
              {i === index && <Metal finish="silver" />}
              <T bold size={13} tone={i === index ? color.ink : color.soft}>{t(name)}</T>
            </Pressable>
          ))}
        </ScrollView>
        <PlainButton icon="moreVertical" label="Edit cards" tone={color.soft} onPress={edit} />
      </View>
      {/* Round and round: past the last card comes Reviews again. */}
      {width > 0 && <Loop ref={loop} width={width} onPage={moved} start={index} fitsShown pageStyle={{ paddingHorizontal: 1 }}
        pages={children.map((child, i) => ({ id: names[i]!, content: child }))} />}
      <Dots count={names.length} shown={index} names={names.map((name) => t(name))} go={(i) => loop.current?.go(i)} />
    </View>
  );
}

/** Changes are kept in a copy until Save. */
function TopicEditor({ close }: { close: () => void }) {
  const [topics, setTopics] = useState(app.topics);
  const [name, setName] = useState('');
  const isFull = topics.length >= maxTopics;
  const has = (value: string) => topics.some((topic) => topic.name.trim().toLowerCase() === value.trim().toLowerCase());
  const change = (id: string, values: Partial<Topic>) => setTopics(topics.map((topic) => (topic.id === id ? { ...topic, ...values } : topic)));
  const add = (value: string) => {
    if (!value.trim() || has(value) || isFull) return;
    setTopics([...topics, { id: makeID(), name: value.trim(), isOn: true }]);
    setName('');
  };

  return (
    <View style={[styles.box, { gap: 12, padding: 16 }]}>
      <Title size={20}>Edit cards</Title>
      <T size={14} tone={color.soft}>Name a card after anything you like and AI fills it with related items.</T>
      {topics.map((topic, i) => (
        <View key={topic.id} style={{ gap: 2 }}>
          <View style={styles.row}>
            <Field label={`Card ${i + 1} topic`} value={topic.name} onChangeText={(value) => change(topic.id, { name: value })} maxLength={topicNameLength} style={{ flex: 1, minWidth: 0 }} />
            <PlainButton icon="close" label={`Remove ${topic.name}`} tone={color.muted} onPress={() => setTopics(topics.filter((item) => item.id !== topic.id))} />
          </View>
          <Choice label="Show this card" name={`Show ${topic.name}`} value={topic.isOn} onChange={(isOn) => change(topic.id, { isOn })} />
        </View>
      ))}
      {isFull ? <T size={13} tone={color.muted}>That's the most cards you can have. Remove one to add another.</T> : (
        <>
          <View style={styles.row}>
            <Field label="New topic" placeholder="Add a topic, like Cricket" value={name} onChangeText={setName} maxLength={topicNameLength} onSubmitEditing={() => add(name)} style={{ flex: 1, minWidth: 0 }} />
            <Button label="Add" finish="graphite" disabled={!name.trim() || has(name)} onPress={() => add(name)} />
          </View>
          {!!name.trim() && has(name) && <T size={13} tone={color.soft}>You already have that card.</T>}
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
            {topicIdeas.filter((idea) => !has(idea)).map((idea) => (
              <Pressable key={idea} role="button" accessibilityLabel={`Add ${idea}`} onPress={() => add(idea)} style={styles.chip}><T bold size={13} tone={color.soft}>+ {idea}</T></Pressable>
            ))}
          </View>
        </>
      )}
      <View style={styles.row}>
        <Button label="Save cards" onPress={() => { app.setTopics(tidyTopics(topics)); close(); }} style={{ flex: 1 }} />
        <Button label="Cancel" finish="graphite" onPress={close} style={{ flex: 1 }} />
      </View>
    </View>
  );
}

/** What's trending in reviews, swiped to on Status. The Reviews chip opens the full screen. */
function ReviewsCard() {
  const now = useNow(false);
  useEffect(() => { markWhere('Status: reviews'); }, []);
  const { width } = useScreenSize();
  const hot = hotToday(app.reviews, now);
  useEffect(() => { void app.loadAllReviewItems('Deals'); void app.loadNearbyEvents(); }, []);
  // The newest from every category, taking turns, so one category doesn't fill the card.
  const latestOf = (category: ReviewCategory) => {
    const { trending, older } = itemsIn(app.reviews, category, now);
    return trending.length ? trending : [...older].sort((a, b) => (b.releaseDate ?? '').localeCompare(a.releaseDate ?? ''));
  };
  // Deals get their own row.
  const deals = latestOf('Deals').filter((item) => item.price || !item.isSample).slice(0, 8);
  const lists = reviewCategories.filter((category) => category !== 'Deals').map((category) => {
    const { trending, older } = itemsIn(app.reviews, category, now);
    return (trending.length ? trending : [...older].sort((a, b) => (b.releaseDate ?? '').localeCompare(a.releaseDate ?? ''))).slice(0, 4);
  });
  const mixed = [0, 1, 2, 3].flatMap((i) => lists.flatMap((list) => (list[i] ? [list[i]!] : [])));
  // The top picture plays the newest movies one by one; with no movies yet, the newest of anything.
  const movies = [...latestOf('Movies')].sort((a, b) => (b.releaseDate ?? '').localeCompare(a.releaseDate ?? ''));
  const heroes = (movies.length ? [...movies.filter((item) => item.image), ...movies.filter((item) => !item.image)] : mixed).slice(0, 6);
  const rest = mixed.filter((item) => !heroes.includes(item)).slice(0, 10);
  const soon = reviewCategories.flatMap((category) => itemsIn(app.reviews, category, now).upcoming).sort((a, b) => (a.releaseDate ?? '').localeCompare(b.releaseDate ?? '')).slice(0, 3);
  const heroWidth = width - 40 - 2;
  const poll = (['Deals', 'Movies', 'Music', 'Phones', 'Gifts'] as ReviewCategory[]).map((category) => pollIn(app.reviews, category, now)).find(Boolean);
  const gifts = latestOf('Gifts').filter((item) => !rest.includes(item) && !heroes.includes(item)).slice(0, 8);
  const rating = (item: ReviewItem) => item.ratingCount && Number.isFinite(item.avgRating) ? `★ ${item.avgRating.toFixed(1)}` : t('New');
  return (
    <View style={{ gap: 14 }}>
      <View style={[styles.row, { justifyContent: 'space-between' }]}>
        <Title size={22}>{t('Reviews')}</Title>
        <Pressable role="button" hitSlop={8} onPress={() => app.openReviews()} style={[styles.row, { gap: 2 }]}>
          <T bold size={15} tone={color.accent}>{t('See all')}</T>
          <Icon name="next" size={14} color={color.accent} />
        </Pressable>
      </View>
      {heroes.length > 0 && <HeroShow items={heroes} width={heroWidth} hot={hot} />}
      {rest.length > 0 && (
        <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ flexGrow: 0 }} contentContainerStyle={{ gap: 10 }}>
          {rest.map((item) => (
            <Pressable key={item.id} role="button" accessibilityLabel={item.title} onPress={() => app.openReviews(item.id)} style={({ pressed }) => ({ width: 112, gap: 5, opacity: pressed ? 0.75 : 1 })}>
              <Picture item={item} width={112} height={132} radius={14} whole />
              <T bold size={13} numberOfLines={2}>{item.title}</T>
              <T bold size={12} tone={item.ratingCount ? color.star : tintOf[item.category]}>{rating(item)}</T>
            </Pressable>
          ))}
        </ScrollView>
      )}
      {deals.length > 0 && (
        <View style={{ gap: 8 }}>
          <View style={[styles.row, { gap: 6 }]}>
            <Icon name="tag" size={15} color="#FF453A" />
            <T bold size={16} style={{ flex: 1 }}>{t('Latest deals')}</T>
          </View>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ flexGrow: 0 }} contentContainerStyle={{ gap: 10 }}>
            {deals.map((item) => (
              <Pressable key={item.id} role="button" accessibilityLabel={item.title} onPress={() => app.openReviews(item.id)}
                style={({ pressed }) => [styles.row, { width: 250, gap: 10, padding: 8, borderRadius: 16, backgroundColor: color.card2, opacity: pressed ? 0.75 : 1 }]}>
                <Picture item={item} width={64} radius={12} />
                <View style={{ flex: 1, gap: 2 }}>
                  <T bold size={13} numberOfLines={2}>{item.title}</T>
                  <DealPrice item={item} size={12} />
                  <BuyChip item={item} />
                </View>
              </Pressable>
            ))}
          </ScrollView>
        </View>
      )}
      {app.nearbyEvents.length > 0 && (
        <View style={{ gap: 8 }}>
          <View style={[styles.row, { gap: 6 }]}>
            <Icon name="ticket" size={15} color="#FF9F0A" />
            <T bold size={16} style={{ flex: 1 }}>{t('Events near you this week')}</T>
          </View>
          <View style={{ borderRadius: 18, backgroundColor: color.card2, overflow: 'hidden' }}>
            {app.nearbyEvents.slice(0, 4).map((event, i) => <EventRow key={event.id} event={event} isFirst={!i} />)}
          </View>
        </View>
      )}
      {soon.length > 0 && (
        <View style={{ borderRadius: 16, backgroundColor: color.card2, overflow: 'hidden' }}>
          <T bold size={13} tone={color.label2} style={{ paddingHorizontal: 14, paddingTop: 10 }}>{t('Coming soon')}</T>
          {soon.map((item, i) => (
            <Pressable key={item.id} role="button" onPress={() => app.openReviews(item.id)} style={({ pressed }) => [styles.row, { gap: 10, paddingHorizontal: 14, paddingVertical: 9, backgroundColor: pressed ? color.raised : undefined, borderTopWidth: i ? StyleSheet.hairlineWidth : 0, borderColor: color.hairline }]}>
              <Picture item={item} width={36} radius={9} />
              <T bold size={14} numberOfLines={1} style={{ flex: 1 }}>{item.title}</T>
              <T size={12} tone={tintOf[item.category]}>{new Date(`${item.releaseDate}T12:00:00`).toLocaleDateString(undefined, { month: 'short', year: 'numeric' })}</T>
            </Pressable>
          ))}
        </View>
      )}
      {poll && <PollBox poll={poll} />}
      {gifts.length > 0 && (
        <View style={{ gap: 8 }}>
          <View style={[styles.row, { gap: 6 }]}>
            <Icon name="gift" size={15} color={tintOf.Gifts} />
            <T bold size={16} style={{ flex: 1 }}>{t('Gift ideas')}</T>
          </View>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ flexGrow: 0 }} contentContainerStyle={{ gap: 10 }}>
            {gifts.map((item) => (
              <Pressable key={item.id} role="button" accessibilityLabel={item.title} onPress={() => app.openReviews(item.id)} style={({ pressed }) => ({ width: 130, gap: 5, opacity: pressed ? 0.75 : 1 })}>
                <Picture item={item} width={130} height={110} radius={14} whole />
                <T bold size={13} numberOfLines={2}>{item.title}</T>
                <BuyChip item={item} />
              </Pressable>
            ))}
          </ScrollView>
        </View>
      )}
      {/* Every category, always there: a tap opens Reviews on it. */}
      <View style={{ gap: 8 }}>
        <T bold size={16}>{t('Explore Reviews')}</T>
        <View style={[styles.row, { flexWrap: 'wrap', gap: 8 }]}>
          {reviewCategories.map((category) => (
            <Pressable key={category} role="button" accessibilityLabel={t(category)} onPress={() => app.openReviews(undefined, category)}
              style={({ pressed }) => ({ width: (heroWidth - 24) / 4, height: 72, borderRadius: 16, alignItems: 'center', justifyContent: 'center', gap: 5, backgroundColor: tintOf[category], opacity: pressed ? 0.75 : 1 })}>
              <Icon name={categoryIcons[category]} size={22} color={color.white} />
              <T bold size={12} tone={color.white} numberOfLines={1}>{t(category)}</T>
            </Pressable>
          ))}
        </View>
      </View>
      {!heroes.length && <T size={14} tone={color.label2}>{t('Huddle is searching for the newest releases…')}</T>}
    </View>
  );
}

function News({ topic, post, isNear }: { topic: string; post: (text: string, source: string, url?: string) => void; /** On screen or next to it. Others wait, so nobody pays for news that isn't read. */ isNear: boolean }) {
  const isReal = !!app.aiServer;
  const place = placeLabel(app.newsPlace);
  const all = app.newsOn(topic);
  // The filters: narrower parts of the topic, such as Fitness on Health. "All" is the whole topic.
  const filters = relatedFor(topic, all?.news?.related, app.newsCountry);
  const [picked, setPicked] = useState(() => recall(`status:focus:${topic}`));
  const focus = picked > 0 ? filters[picked - 1] ?? '' : '';
  const [isDigest, setDigest] = useState(false);
  const [reading, setReading] = useState<Story>();
  useEffect(() => { if (isNear) void app.loadNews(topic, false, focus); }, [topic, isNear, focus, place, app.language]);
  if (!isReal) return <SampleNews topic={topic} post={post} />;
  const loaded = app.newsOn(topic, focus);
  const { news, problem } = loaded ?? {};
  const caution = cautionFor(topic);
  const pick = (index: number) => { setPicked(index); remember(`status:focus:${topic}`, index); };
  return (
    <View style={[styles.box, { gap: 12, padding: 16 }]}>
      <View style={[styles.row, { gap: 8 }]}>
        <View style={{ flex: 1 }}><Title size={20}>{t(topic)}</Title></View>
        {/* The card's news as one short read, in the language picked at the top. */}
        {!!news?.stories.length && (
          <Pressable role="button" accessibilityLabel={t('Sum up today')} onPress={() => setDigest(true)}
            style={({ pressed }) => [styles.row, { gap: 5, height: 32, paddingHorizontal: 12, borderRadius: 16, borderWidth: 1, borderColor: color.lineStrong, backgroundColor: pressed ? '#FFFFFF1F' : '#FFFFFF0D' }]}>
            <Icon name="sparkle" size={13} color={color.white} /><T bold size={13}>{t('Sum up today')}</T>
          </Pressable>
        )}
      </View>
      {filters.length > 0 && (
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
          {['All', ...filters].map((name, i) => {
            const isOn = picked === i || (i === 0 && !focus);
            return (
              <Pressable key={name} role="radio" aria-checked={isOn} onPress={() => pick(i)}
                style={{ height: 30, paddingHorizontal: 12, borderRadius: 15, justifyContent: 'center', borderWidth: 1, borderColor: isOn ? '#F5F5F7' : color.lineStrong, backgroundColor: isOn ? '#F5F5F7' : 'transparent' }}>
                <T bold size={13} tone={isOn ? '#000000' : color.soft}>{t(name)}</T>
              </Pressable>
            );
          })}
        </View>
      )}
      {news && <T size={13} tone={color.muted}>{[t('Summarized by AI at {time}. It can make mistakes, so check the source.', { time: timeLabel(news.at) }), caution && t(caution)].filter(Boolean).join(' ')}</T>}
      <View aria-live="polite" style={{ gap: 10 }}>
        {!news && !problem && <View style={[styles.row, { gap: 10 }]}><AIWave size={6} /><T tone={color.soft}>{t('Getting the latest news…')}</T></View>}
        {/* With news already saved, it stays on the card; only a small line says it's from earlier. */}
        {!!problem && !!news?.stories.length && <T size={13} tone={color.muted}>{t('Showing earlier news. The latest comes back soon.')}</T>}
        {!!problem && !news?.stories.length && <T tone={color.soft}>{t(problem)}</T>}
        {!!problem && !news?.stories.length && <Button small label="Try again" finish="graphite" onPress={() => void app.loadNews(topic, true, focus)} />}
        {news && !news.stories.length && (
          <View style={{ gap: 10 }}>
            <T tone={color.soft}>{t('Nothing new on {topic} in the last month.', { topic: t(focus || topic) })}</T>
            <AppLink label={t('Search the web for {topic}', { topic: t(focus || topic) })} url={`https://www.google.com/search?tbm=nws&q=${encodeURIComponent(`${t(topic)} ${focus}`.trim())}`} />
            <Button small label="Try again" finish="graphite" onPress={() => void app.loadNews(topic, true, focus)} />
          </View>
        )}
      </View>
      {/* Up to 6 stories, all in the card; the card grows with them and Status scrolls, with no scrolling inside. */}
      <View style={{ gap: 12, paddingBottom: 4 }}>
        {news && [...news.stories].sort((a, b) => whereOrder.indexOf(a.where ?? 'national') - whereOrder.indexOf(b.where ?? 'national')).map((story) => <Item key={story.url} story={story} post={post} topic={topic} summarize={() => setReading(story)} />)}
      </View>
      {isDigest && <SummarySheet title={t('{topic} today', { topic: t(focus || topic) })} load={() => app.summarizeNews(topic, focus).then(({ lines }) => ({ lines }))} close={() => setDigest(false)} caution={caution} />}
      {reading && <SummarySheet title={reading.headline} story={reading} post={post} load={() => app.summarizeStory(reading.url!, topic)} close={() => setReading(undefined)} caution={caution} />}
    </View>
  );
}

type Summary = { points?: string[]; isUnreadable?: boolean; lines?: { text: string; source: string; url: string }[] };

/** A story in a few points, or a card's news in a few lines, by AI in the language picked at the top. Drag down to close. */
function SummarySheet({ title, story, post, load, close, caution }: { title: string; story?: Story; post?: (text: string, source: string, url?: string) => void; load: () => Promise<Summary>; close: () => void; caution?: string }) {
  const insets = useSafeAreaInsets();
  const [summary, setSummary] = useState<Summary>();
  const [problem, setProblem] = useState<string>();
  const [tries, setTries] = useState(0);
  const language = app.language;
  // Written again when the language at the top changes.
  useEffect(() => {
    let isDone = false;
    void load().then((value) => { if (!isDone) { setSummary(value); setProblem(undefined); } }, (error: Error) => { if (!isDone) setProblem(error.message); });
    return () => { isDone = true; setSummary(undefined); };
  }, [language, tries]); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <SwipeSheet close={close} header={
      <View style={{ paddingHorizontal: 18, paddingTop: 6, paddingBottom: 10, gap: 4 }}>
        <View style={[styles.row, { gap: 6 }]}><Icon name="sparkle" size={14} color={color.soft} /><T bold size={12} tone={color.soft}>{t('Summed up by AI')}</T></View>
        <T bold size={18} numberOfLines={3}>{title}</T>
        {!!story && <T size={12} tone={color.muted}>{[story.source, story.date].filter(Boolean).join(' · ')}</T>}
      </View>
    }>
      <View style={{ paddingHorizontal: 18, paddingBottom: insets.bottom + 16, gap: 12 }}>
        {!summary && !problem && <View style={[styles.row, { gap: 10, paddingVertical: 10 }]}><AIWave size={7} /><T tone={color.soft}>{t('AI is reading it…')}</T></View>}
        {!!problem && (
          <View style={{ gap: 10 }}>
            <T tone={color.soft}>{t(problem)}</T>
            <Button small label="Try again" finish="graphite" onPress={() => { setProblem(undefined); setTries((n) => n + 1); }} />
          </View>
        )}
        {summary?.isUnreadable && (
          <View style={{ gap: 8 }}>
            <T tone={color.soft}>{t('This site doesn’t let apps read the article, or it’s behind a paywall. Here’s the short summary:')}</T>
            {!!story?.summary && <T size={15} style={{ lineHeight: 21 }}>{story.summary}</T>}
          </View>
        )}
        {summary?.points?.map((point, i) => (
          <View key={i} style={[styles.row, { gap: 10, alignItems: 'flex-start' }]}>
            <View style={{ width: 6, height: 6, borderRadius: 3, marginTop: 8, backgroundColor: color.white }} />
            <T size={15} style={{ flex: 1, lineHeight: 21 }}>{point}</T>
          </View>
        ))}
        {summary?.lines?.map((line, i) => (
          <Pressable key={i} role="link" accessibilityLabel={`${line.text} ${line.source}`} onPress={() => void Linking.openURL(line.url).catch(() => {})}
            style={({ pressed }) => [{ gap: 3, paddingVertical: 8, borderTopWidth: i ? StyleSheet.hairlineWidth : 0, borderColor: color.line, opacity: pressed ? 0.7 : 1 }]}>
            <T size={15} style={{ lineHeight: 21 }}>{line.text}</T>
            <T size={12} tone={color.muted}>{`${line.source} ›`}</T>
          </Pressable>
        ))}
        {(summary || problem) && <T size={12} tone={color.faint}>{[t('AI can make mistakes, so check the source.'), caution && t(caution)].filter(Boolean).join(' ')}</T>}
        {!!story?.url && (
          <View style={[styles.row, { gap: 6 }]}>
            <AppLink isQuiet label={t('Read the article')} url={story.url} />
            {post && <Button small label="Post" finish="graphite" onPress={() => { post(story.headline, story.source, story.url); close(); }} />}
          </View>
        )}
      </View>
    </SwipeSheet>
  );
}

function SampleNews({ topic, post }: { topic: string; post: (text: string, source: string, url?: string) => void }) {
  const card = cardFor(topic);
  return (
    <View style={[styles.box, { gap: 12, padding: 16 }]}>
      <View style={[styles.row, { justifyContent: 'space-between' }]}>
        <View style={{ flex: 1 }}><Title size={20}>{t(topic)}</Title></View>
        <T size={12} tone={color.soft} style={{ borderWidth: 1, borderColor: color.lineStrong, borderRadius: 10, paddingHorizontal: 8 }}>Sample</T>
      </View>
      <T size={13} tone={color.muted}>{card.note}</T>
      {card.figures?.map((figure) => (
        <View key={figure.name} style={styles.row}>
          <T size={14} style={{ flex: 1 }}>{figure.name}</T>
          <T bold size={14} style={{ fontVariant: ['tabular-nums'] }}>{figure.value}</T>
          <T size={14} tone={color.soft} style={{ width: 54, textAlign: 'right', fontVariant: ['tabular-nums'] }}>{figure.change}</T>
        </View>
      ))}
      <T size={13} tone={color.soft}>{t('In the phone app with Huddle’s server, AI searches the web and sums up real stories here, with links.')}</T>
      {card.stories.map((story) => <Item key={story.headline} story={story} post={post} topic={topic} />)}
    </View>
  );
}

/** The picture beside a story, from its topic. */
const topicPictures: [RegExp, IconName][] = [
  [/health/i, 'heart'], [/politic/i, 'globe'], [/market|money|business/i, 'store'], [/sport/i, 'ticket'], [/tech/i, 'phone'],
  [/movie|film/i, 'film'], [/music/i, 'music'], [/food/i, 'food'], [/travel/i, 'pin'],
];
const pictureFor = (topic: string): IconName => topicPictures.find(([words]) => words.test(topic))?.[1] ?? 'globe';

/** Near you first, then the country, then the world. */
const whereOrder = ['near', 'national', 'world'];

/** Where a story is from: near the reader, their country, or the world. */
function WhereTag({ where }: { where: NonNullable<Story['where']> }) {
  // Each its own colour: green near you, blue for the country, violet for the world.
  const tint = where === 'near' ? '#30D158' : where === 'national' ? '#64D2FF' : '#BF5AF2';
  const name = where === 'near' ? t('Near you') : where === 'national' ? t(findCountry(app.newsCountry)?.name ?? 'National') : t('World');
  return (
    <View style={[styles.row, { gap: 4, height: 20, paddingHorizontal: 8, borderRadius: 10, borderWidth: 1, borderColor: `${tint}55`, backgroundColor: `${tint}26` }]}>
      <Icon name={where === 'near' ? 'pin' : where === 'national' ? 'flag' : 'globe'} size={10} color={tint} />
      <T bold size={11} tone={tint}>{name}</T>
    </View>
  );
}

function Item({ story, post, topic, summarize }: { story: Story; post: (text: string, source: string, url?: string) => void; topic: string; /** Opens AI's few points on it. */ summarize?: () => void }) {
  const isPosted = app.posts.some((item) => item.text === story.headline && item.source === story.source);
  const postIt = <Button small label={isPosted ? 'Posted' : 'Post'} hint={isPosted ? `Posted: ${story.headline}` : `Post to my status: ${story.headline}`} finish="graphite" disabled={isPosted} onPress={() => post(story.headline, story.source, story.url)} />;
  return (
    <View style={{ gap: 8, paddingTop: 10, borderTopWidth: 1, borderColor: color.line }}>
      <View style={[styles.row, { gap: 12, alignItems: 'flex-start' }]}>
        {story.image
          ? <Image source={{ uri: story.image }} accessibilityIgnoresInvertColors aria-hidden style={{ width: 76, height: 76, borderRadius: 14, backgroundColor: color.field }} />
          : <Thumb icon={pictureFor(topic)} size={52} />}
        <View style={{ flex: 1, gap: 2 }}>
          <T bold>{story.headline}</T>
          {!!story.summary && <T size={14} tone={color.soft}>{story.summary}</T>}
          <View style={[styles.row, { gap: 6, flexWrap: 'wrap' }]}>
            {story.where && <WhereTag where={story.where} />}
            <T size={12} tone={color.muted} style={{ flexShrink: 1 }}>{[story.source, story.date].filter(Boolean).join(' · ')}</T>
          </View>
        </View>
        {!story.url && postIt}
      </View>
      {!!story.url && (
        <View style={[styles.row, { gap: 6 }]}>
          <AppLink isQuiet label={t('Read the article')} url={story.url} />
          {summarize && (
            <Pressable role="button" accessibilityLabel={t('Summarize with AI: {headline}', { headline: story.headline })} onPress={summarize}
              style={({ pressed }) => [styles.row, { gap: 5, height: 40, paddingHorizontal: 12, borderRadius: 20, borderWidth: 1, borderColor: color.lineStrong, backgroundColor: pressed ? '#FFFFFF1F' : '#FFFFFF0D' }]}>
              <Icon name="sparkle" size={14} color={color.white} /><T bold size={14}>{t('Sum up')}</T>
            </Pressable>
          )}
          {postIt}
        </View>
      )}
    </View>
  );
}

const eventTints = ['#FF9F0A', '#BF5AF2', '#30B0C7', '#FF375F'];
/** One event: its date in a colored tile, the name, where and when, and a Tickets button. */
function EventRow({ event, isFirst }: { event: LiveEvent; isFirst: boolean }) {
  const date = new Date(`${event.day}T12:00:00`);
  const tint = eventTints[[...event.id].reduce((sum, letter) => sum + letter.charCodeAt(0), 0) % eventTints.length];
  const open = () => { if (event.url) void Linking.openURL(event.url); };
  return (
    <Pressable role={event.url ? 'link' : undefined} accessibilityLabel={event.name} onPress={open} disabled={!event.url}
      style={({ pressed }) => [styles.row, { gap: 12, paddingHorizontal: 12, paddingVertical: 10, backgroundColor: pressed ? color.raised : undefined, borderTopWidth: isFirst ? 0 : StyleSheet.hairlineWidth, borderColor: color.hairline }]}>
      <View style={{ width: 46, height: 50, borderRadius: 12, alignItems: 'center', justifyContent: 'center', backgroundColor: tint }}>
        <T bold size={11}>{date.toLocaleDateString(localeOf(app.language), { month: 'short' }).toUpperCase()}</T>
        <T bold size={19}>{date.getDate()}</T>
      </View>
      <View style={{ flex: 1, gap: 2 }}>
        <T bold size={15} numberOfLines={1}>{event.name}</T>
        <T size={13} tone={color.label2} numberOfLines={1}>{[date.toLocaleDateString(localeOf(app.language), { weekday: 'short' }), event.time, event.venue].filter(Boolean).join(' · ')}</T>
        {!!event.price && <T size={12} tone="#32D74B">{event.price}</T>}
      </View>
      {!!event.url && <View style={{ paddingHorizontal: 12, height: 30, borderRadius: 15, justifyContent: 'center', backgroundColor: color.accent }}><T bold size={13}>{t('Tickets')}</T></View>}
    </Pressable>
  );
}

/** The big picture on the Reviews card: one item at a time, fading to the next every few seconds, with dots to show where it is. */
function HeroShow({ items, width, hot }: { items: ReviewItem[]; width: number; hot: Set<string> }) {
  const [at, setAt] = useState(0);
  useEffect(() => { markWhere('Status: big poster'); }, []);
  const [fade] = useState(() => new Animated.Value(1));
  // Holding the dots and sliding goes back and forth through the posters, and stops the turning until a moment after letting go.
  const [isScrubbing, setScrubbing] = useState(false);
  const [restarts, setRestarts] = useState(0);
  const shown = items[at % Math.max(items.length, 1)];
  const key = items.map((item) => item.id).join(',');
  // Every poster is loaded ahead, so sliding along the dots shows each at once.
  // Only the next few, to disk, so a phone with less memory isn't loading every poster at once.
  useEffect(() => { void WebImage.prefetch(items.flatMap((item) => (item.image ? [item.image] : [])).slice(0, 4), 'disk').catch(() => {}); }, [key]);
  const hold = (isHeld: boolean) => {
    if (isHeld) { fade.stopAnimation(); fade.setValue(1); setHeldHeight(tall); }
    setScrubbing(isHeld);
    if (!isHeld) { setHeldHeight(undefined); setRestarts((count) => count + 1); }
  };
  useEffect(() => {
    if (items.length < 2 || isScrubbing) return;
    let timer: ReturnType<typeof setInterval> | undefined;
    // After letting go of the dots, the poster picked stays a few seconds before turning again.
    const wait = setTimeout(() => { timer = setInterval(turn, 4000); }, restarts ? 2000 : 0);
    function turn() {
      Animated.timing(fade, { toValue: 0, duration: 250, useNativeDriver: true }).start(() => {
        setAt((now) => (now + 1) % items.length);
        Animated.timing(fade, { toValue: 1, duration: 350, useNativeDriver: true }).start();
      });
    }
    return () => { clearTimeout(wait); if (timer) clearInterval(timer); };
  }, [key, fade, items.length, isScrubbing, restarts]);
  const rating = !shown ? '' : shown.ratingCount && Number.isFinite(shown.avgRating) ? `★ ${shown.avgRating.toFixed(1)}` : t('New');
  // The card takes each picture's own shape, so it fills the card with no empty sides: a tall poster makes a tall card.
  // Until a picture loads, movies are poster-shaped (2:3) and others a wide box. Past just over half the screen, the picture is trimmed a little.
  const [shapes, setShapes] = useState<Record<string, number>>({});
  const screenHeight = useScreenSize().height;
  const shape = (shown?.image && shapes[shown.image]) || (shown?.category === 'Movies' ? 2 / 3 : 16 / 10);
  // While sliding along the dots the card keeps its height, so nothing below it jumps up and down.
  const [heldHeight, setHeldHeight] = useState<number>();
  const tall = heldHeight ?? Math.round(Math.min(Math.max(width / shape, 180), screenHeight * 0.58));
  if (!shown) return null;
  return (
    <View style={{ gap: 8 }}>
      <Pressable role="button" accessibilityLabel={shown.title} onPress={() => app.openReviews(shown.id)} style={({ pressed }) => ({ borderRadius: 20, overflow: 'hidden', opacity: pressed ? 0.85 : 1 })}>
        <Animated.View style={{ opacity: fade }}>
          <Picture key={shown.id} item={shown} width={width} height={tall} radius={20}
            onShape={(next) => { if (shown.image && Math.abs((shapes[shown.image] ?? 0) - next) > 0.01) setShapes((all) => ({ ...all, [shown.image!]: next })); }} />
          {/* Words over the picture, on a dark fade so they read on any photo. */}
          <View style={{ position: 'absolute', left: 0, right: 0, bottom: 0, padding: 14, gap: 2, backgroundColor: 'rgba(0,0,0,0.55)' }}>
            <View style={[styles.row, { gap: 6 }]}>
              <View style={{ paddingHorizontal: 7, paddingVertical: 2, borderRadius: 7, backgroundColor: tintOf[shown.category] }}><T bold size={11} tone={color.white}>{t(shown.category)}</T></View>
              {hot.has(shown.id) && <T bold size={12} tone="#FF9F0A">🔥 {t('Hot today')}</T>}
            </View>
            <T bold size={19} numberOfLines={1}>{shown.title}</T>
            <T size={13} tone="#D1D1D6" numberOfLines={1}>{shown.update || shown.about || rating}</T>
          </View>
        </Animated.View>
      </Pressable>
      {items.length > 1 && <Dots count={items.length} shown={at % items.length} names={items.map((item) => item.title)} tone={color.accent} onHold={hold} go={(i) => setAt(i)} />}
    </View>
  );
}

type Styled = { text: string; font?: string; background?: string; /** A song on the status, as in Instagram. */ song?: Song; /** Where the words were dragged. */ textAt?: WordsAt };
/**
 * A text status full screen, as friends will see it: tap a background or a font below and it changes at once, so each
 * can be tried. Post posts it; ✕ goes back to the box, keeping what was picked.
 */
type StudioProps = Styled & { close: (picked: Styled) => void; post: (picked: Styled) => void };
function TextStudio(props: StudioProps) {
  // A modal covers the whole phone, so it measures the clock and notch itself, keeping the buttons clear of them.
  return (
    <Modal visible animationType="slide" presentationStyle="fullScreen" statusBarTranslucent onRequestClose={() => props.close(props)}>
      <SafeAreaProvider><StudioScreen {...props} /></SafeAreaProvider>
    </Modal>
  );
}

function StudioScreen({ text: startText, font: startFont, background: startBackground, song: startSong, textAt: startAt, close, post }: StudioProps) {
  const insets = useSafeAreaInsets();
  const [text, setText] = useState(startText);
  const [font, setFont] = useState(startFont);
  const [background, setBackground] = useState(startBackground);
  const [tab, setTab] = useState<'background' | 'font'>('background');
  const [song, setSong] = useState(startSong);
  const [isPickingSong, setPickingSong] = useState(false);
  const [textAt, setTextAt] = useState(startAt);
  // Typing opens the box; otherwise the words can be dragged anywhere, as in Instagram, and a tap opens them again.
  const [isWriting, setWriting] = useState(!startText && !startSong);
  const showsBox = isWriting || !text.trim();
  // The song plays here too, as friends will hear it. It waits while another song is being picked.
  useSong(song?.preview, isPickingSong, song?.start);
  const canPost = !!text.trim() || !!song;
  const ink = inkOn(background);
  // While typing the bar sits above the keyboard; otherwise it lies over the status so the words stay in the middle.
  const isTyping = useKeyboardShown();
  return (
      <View style={{ flex: 1, backgroundColor: '#000000' }}>
        <StatusBackdrop id={background} fallback={color.surface} />
        {/* The words, dragged anywhere on the status in the same frame friends see them in. A tap opens them to type. */}
        {!showsBox && (
          <View pointerEvents="box-none" style={[StyleSheet.absoluteFill, { top: insets.top + 64, bottom: 170, zIndex: 1 }]}>
            <MovableWords at={textAt} move={setTextAt} tap={() => setWriting(true)}>
              <T bold={!font || font === 'clean'} size={font && font !== 'clean' ? 30 : 26} tone={ink} style={[{ textAlign: 'center', lineHeight: font && font !== 'clean' ? 40 : 36 }, fontStyle(font), glowOn(background)]}>{text}</T>
            </MovableWords>
          </View>
        )}
        {/* The song's card, dragged anywhere on the status. */}
        {song && <View pointerEvents="box-none" style={[StyleSheet.absoluteFill, { top: insets.top + 64, bottom: 170, zIndex: 1 }]}><SongLayer song={song} change={setSong} pick={() => setPickingSong(true)} /></View>}
        <View style={[styles.row, { position: 'absolute', left: 16, right: 16, top: insets.top + 10, zIndex: 2 }]}>
          <PlainButton icon="close" label="Back" tone="#FFFFFF" onPress={() => close({ text, font, background, song, textAt })} style={{ width: 44, height: 44, borderRadius: 22, backgroundColor: '#00000066' }} />
          <View style={{ flex: 1 }} />
          {/* AI writes the status, or changes what's typed. Its words land here to edit or post; it never posts by itself. */}
          <DictateButton text={text} setText={setText} size={40} tone="glass" tipBelow style={{ marginRight: 8 }} />
          {/* With a song, the words can be cleared in one tap, keeping only the song. Up here so it never covers the song's card. */}
          {song && !!text.trim() && (
            <PlainButton icon="trash" label="Clear words" tone="#FFFFFF" onPress={() => { setText(''); setTextAt(undefined); }} style={{ width: 40, height: 40, borderRadius: 20, backgroundColor: '#00000066', marginRight: 8 }} />
          )}
          {(app.music.onPosts || song) && (
            <PlainButton icon="music" label={song ? 'Change song' : 'Add a song'} tone="#FFFFFF" onPress={() => { Keyboard.dismiss(); setPickingSong(true); }} style={{ width: 40, height: 40, borderRadius: 20, backgroundColor: '#00000066', marginRight: 8 }} />
          )}
          <StatusAI text={text} setText={setText} font={font} setFont={setFont} setNote={() => {}} openStudio={() => {}} />
          <View style={{ width: 8 }} />
          <Pressable role="button" accessibilityLabel={t('Post')} disabled={!canPost} onPress={() => { Keyboard.dismiss(); post({ text, font, background, song, textAt }); }}
            style={({ pressed }) => [styles.center, { height: 40, paddingHorizontal: 22, borderRadius: 20, backgroundColor: pressed ? '#C7C7CC' : '#F5F5F7', opacity: canPost ? 1 : 0.5 }]}>
            <T bold size={15} tone="#000000">{t('Post')}</T>
          </Pressable>
        </View>
        {/* The words, as they'll look. They can still be changed here. Tapping anywhere else puts the keyboard away. */}
        <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={{ flex: 1 }}>
        <Pressable accessible={false} onPress={Keyboard.dismiss} style={{ flex: 1, justifyContent: 'center', paddingHorizontal: 32, gap: 22 }}>
          {/* A song status on its own shows the big album picture; with words, the song is a sticker under them. */}
          {showsBox && <TextInput value={text} onChangeText={setText} multiline maxLength={140} keyboardAppearance="dark" accessibilityLabel={t('Post an update')} autoFocus={isWriting}
            onFocus={() => setWriting(true)} onBlur={() => setWriting(false)}
            placeholder={t(song ? 'Add words, if you like' : 'Type a status')} placeholderTextColor={ink === '#FFFFFF' ? '#FFFFFF80' : '#11111466'}
            style={[{ textAlign: 'center', fontSize: font && font !== 'clean' ? 30 : 26, lineHeight: font && font !== 'clean' ? 40 : 36, fontWeight: font && font !== 'clean' ? 'normal' : '700', color: ink }, fontStyle(font), glowOn(background)]} />}
        </Pressable>
        {isPickingSong && <MusicPicker close={() => setPickingSong(false)} pick={(picked) => { setSong(picked); setPickingSong(false); }} />}
        {/* The background and font bar rises above the keyboard, so a colour can be picked while typing. */}
        {/* Laid over the status, not under it, so the words sit in the middle of the whole screen, as friends will see them,
            and the song's card stays where it was put against them. */}
        <View style={{ ...(!isTyping && { position: 'absolute', left: 0, right: 0, bottom: 0 }), gap: 10, paddingTop: 12, paddingBottom: insets.bottom + 14, backgroundColor: '#000000B3' }}>
          {song && <SongPartBar song={song} change={setSong} />}
          <View style={[styles.row, { gap: 8, justifyContent: 'center' }]}>
            {(['background', 'font'] as const).map((one) => {
              const isOn = tab === one;
              return (
                <Pressable key={one} role="tab" aria-selected={isOn} onPress={() => setTab(one)}
                  style={{ height: 32, paddingHorizontal: 14, borderRadius: 16, justifyContent: 'center', borderWidth: 1, borderColor: isOn ? '#F5F5F7' : '#FFFFFF33', backgroundColor: isOn ? '#F5F5F7' : 'transparent' }}>
                  <T bold size={13} tone={isOn ? '#000000' : '#FFFFFF'}>{t(one === 'background' ? 'Background' : 'Font')}</T>
                </Pressable>
              );
            })}
          </View>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 10, paddingHorizontal: 16, alignItems: 'center' }}>
            {tab === 'background' ? (
              <>
                <Pressable role="radio" aria-checked={!background} accessibilityLabel={t('No background')} onPress={() => setBackground(undefined)}
                  style={[styles.center, { width: 46, height: 46, borderRadius: 23, borderWidth: 2, borderColor: !background ? '#F5F5F7' : '#FFFFFF33', backgroundColor: color.surface }]}>
                  <Icon name="close" size={16} color={color.muted} />
                </Pressable>
                {statusBackgrounds.map((one) => {
                  const isOn = background === one.id;
                  return (
                    <Pressable key={one.id} role="radio" aria-checked={isOn} accessibilityLabel={t(one.name)} onPress={() => setBackground(one.id)}
                      style={{ width: 46, height: 46, borderRadius: 23, padding: 3, borderWidth: 2, borderColor: isOn ? '#F5F5F7' : 'transparent' }}>
                      <View style={{ flex: 1, borderRadius: 18, overflow: 'hidden', borderWidth: StyleSheet.hairlineWidth, borderColor: '#FFFFFF33' }}><StatusBackdrop id={one.id} /></View>
                    </Pressable>
                  );
                })}
              </>
            ) : statusFonts.map((one) => {
              const isOn = (font ?? 'clean') === one.id;
              return (
                <Pressable key={one.id} role="radio" aria-checked={isOn} accessibilityLabel={t('{font} font', { font: t(one.name) })} onPress={() => setFont(one.id === 'clean' ? undefined : one.id)}
                  style={[styles.center, { width: 52, height: 52, borderRadius: 26, borderWidth: 1, borderColor: isOn ? '#F5F5F7' : '#FFFFFF33', backgroundColor: isOn ? '#F5F5F7' : 'transparent' }]}>
                  <T size={20} tone={isOn ? '#000000' : '#FFFFFF'} style={fontStyle(one.id)}>Aa</T>
                </Pressable>
              );
            })}
          </ScrollView>
          {tab === 'background' && <T size={12} tone="#FFFFFFB3" style={{ textAlign: 'center' }}>{background ? t(backgroundOf(background)?.name ?? '') : t('No background')}</T>}
        </View>
        </KeyboardAvoidingView>
      </View>
  );
}

/** Two lists taking turns, the first one's first. */
function mix(first: ShownAd[], second: ShownAd[]) {
  return Array.from({ length: Math.max(first.length, second.length) }, (_, i) => [first[i], second[i]]).flat().filter((item): item is ShownAd => !!item);
}

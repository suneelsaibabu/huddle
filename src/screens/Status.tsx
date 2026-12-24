import { useEffect, useRef, useState, type ComponentRef, type ReactNode } from 'react';
import { Image, Pressable, ScrollView, View } from 'react-native';
import { app } from '../appModel.ts';
import { dayLabel, findMovie, findShow, timeLabel } from '../core/catalog.ts';
import { cardFor, cautionFor, maxTopics, tidyTopics, topicIdeas, topicNameLength, type Story, type Topic } from '../core/news.ts';
import { makeID } from '../core/room.ts';
import { Avatar, Button, Choice, Field, Metal, Page, PlainButton, PrivateBox, RoundButton, T, Thumb, Title, styles } from '../ui/kit.tsx';
import type { IconName } from '../ui/icons.tsx';
import Svg, { Circle, Defs, LinearGradient, Stop } from 'react-native-svg';
import { mediaURI, pickMedia, type Media } from '../postMedia.ts';
import { t } from '../core/language.ts';
import { HuddleVideos } from './HuddleVideos.tsx';
import { StatusViewer, type StoryPerson } from './StatusViewer.tsx';
import { NewStatus } from './NewStatus.tsx';
import { Icon } from '../ui/icons.tsx';
import { BusinessPosts, SponsoredCard } from './Ads.tsx';
import { adsRefreshMs } from '../core/ads.ts';
import { AppLink } from './HandOff.tsx';
import { useRefresh } from './useRefresh.ts';
import { Pager } from './Pager.tsx';
import { color } from '../ui/theme.ts';

const friends = [
  { name: 'Maya', time: '12 min ago', text: 'First snow of the year on my walk home' },
  { name: 'Alex', time: '38 min ago', text: 'Who is up for a movie this weekend?' },
  { name: 'Priya', time: '1 hour ago', text: 'Finally finished that book. Worth it.' },
];
const me = 'me';
const myBusiness = 'my-business';
const huddle = 'huddle';

export function Status() {
  const [text, setText] = useState('');
  const [shown, setShown] = useState<string | undefined>(app.statusStart);
  const [isEditing, setEditing] = useState(false);
  const [card, setCard] = useState(0);
  const [media, setMedia] = useState<Media>();
  const [mediaProblem, setMediaProblem] = useState<string>();

  useEffect(() => { if (app.statusStart) app.set({ statusStart: undefined }); }, []);

  const post = (value: string, source?: string, url?: string) => app.post(value, source, undefined, url);
  const postText = () => {
    if (!text.trim()) return;
    app.post(text.trim());
    setText('');
  };
  const addMedia = async () => {
    setMediaProblem(undefined);
    const picked = await pickMedia();
    if (!picked) return;
    if ('problem' in picked) setMediaProblem(picked.problem);
    else setMedia(picked);
  };
  useRefresh(adsRefreshMs);
  const { sponsored } = app;
  const topics = app.topics.filter((topic) => topic.isOn);

  return (
    <Page title="Status">
      <People shown={shown} show={setShown} addMedia={() => void addMedia()} />
      <View style={styles.row}>
        <RoundButton icon="plus" label="Add a photo or video" onPress={() => void addMedia()} />
        <Field label="Post an update" placeholder="What's happening?" value={text} onChangeText={setText} maxLength={140} onSubmitEditing={postText} style={{ flex: 1, minWidth: 0 }} />
        <Button label="Post" disabled={!text.trim()} onPress={postText} />
      </View>
      {mediaProblem && <T size={13} tone={color.dangerText}>{t(mediaProblem)}</T>}
      {media && <NewStatus media={media} cancel={() => setMedia(undefined)} share={(caption) => { app.post(caption, undefined, media); setMedia(undefined); }} />}
      {sponsored.length > 0 && <Pager pages={sponsored.map((ad) => ({ id: ad.ad.id, content: <SponsoredCard shown={ad} /> }))} />}
      {isEditing ? <TopicEditor close={() => { setEditing(false); setCard(0); }} /> : (
        <Swiper names={['Your activity', ...topics.map((topic) => topic.name)]} edit={() => setEditing(true)} moved={setCard}>
          {[
            <Activity key={me} post={post} edit={setText} />,
            ...topics.map((topic, i) => <News key={topic.id} topic={topic.name} post={post} isNear={Math.abs(i + 1 - card) <= 1} />),
          ]}
        </Swiper>
      )}
      {app.businessAccount && <View style={[styles.box, { padding: 14, gap: 10 }]}>
        <T bold size={16}>{app.businessAccount.name}</T>
        <T size={13} tone={color.muted}>{t('Post to your followers for free, or pay to reach people who like what you offer.')}</T>
        <Button small label="Post to Status" finish="graphite" onPress={() => app.set({ createsAd: true })} />
      </View>}
      <T size={13} tone={color.faint}>Friends' updates and these ads are samples. In version one your updates stay on this phone, so friends can't see them yet.</T>
    </Page>
  );
}

/** Everyone's status in a row, then followed businesses. A person's updates open full screen; Huddle and businesses open below. */
function People({ shown, show, addMedia }: { shown?: string; show: (id?: string) => void; addMedia: () => void }) {
  const [viewing, setViewing] = useState<number>();
  const followed = app.businesses.filter(({ info }) => app.follows.includes(info.id)).map(({ info: { id, name } }) => ({ id, name, label: name.split(' ')[0], ads: app.adsBy(id) }));
  const businesses = [...(app.businessAccount && app.runningAds.length ? [{ id: myBusiness, name: app.businessAccount.name, label: app.businessAccount.name, ads: app.runningAds }] : []), ...followed];
  const business = businesses.find((item) => item.id === shown);
  // Oldest first, as in other apps, so updates play in the order they were posted.
  const mine: StoryPerson = { id: me, name: app.profile?.name ?? '', isMe: true, items: [...app.posts].reverse().map((item) => ({
    id: item.id, kind: item.media?.kind ?? 'text', text: item.text, uri: item.media && mediaURI(item.media), time: timeLabel(item.at), url: item.url, source: item.source,
  })) };
  const stories: StoryPerson[] = [mine, ...friends.map((friend) => ({ id: friend.name, name: friend.name, items: [{ id: friend.name, kind: 'text' as const, text: friend.text, time: friend.time }] }))]
    .filter((person) => person.items.length);
  const people = [{ id: me, name: app.profile?.name ?? '', label: 'You' }, { id: huddle, name: 'Huddle', label: 'Huddle' }, ...friends.map(({ name }) => ({ id: name, name, label: name })), ...businesses];
  const open = (id: string) => {
    const at = stories.findIndex((person) => person.id === id);
    if (at >= 0) { show(undefined); setViewing(at); } else if (id === me) addMedia(); else show(shown === id ? undefined : id);
  };
  return (
    <View style={{ gap: 12 }}>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ flexGrow: 1, justifyContent: 'space-between', gap: 10 }}>
        {people.map((person) => (
          <Pressable key={person.id} role="button" aria-selected={shown === person.id} accessibilityLabel={person.id === me ? t(app.posts.length ? 'My status' : 'Tap to add a status update') : `${person.name}'s status`}
            onPress={() => open(person.id)} style={[styles.center, { gap: 4, minWidth: 64 }]}>
            {person.id === huddle ? <HuddleMark /> : (
              <View>
                <Avatar name={person.name} isMe={person.id === me} size={50} ring={person.id !== me || app.posts.length > 0} />
                {person.id === me && !app.posts.length && (
                  <View style={[styles.center, { position: 'absolute', right: -2, bottom: -2, width: 22, height: 22, borderRadius: 11, backgroundColor: color.silverTop, borderWidth: 2, borderColor: color.black }]}>
                    <Icon name="plus" size={12} color={color.ink} />
                  </View>
                )}
              </View>
            )}
            <T bold size={12} numberOfLines={1} tone={shown === person.id ? color.white : color.soft} style={{ maxWidth: 76 }}>{t(person.label)}</T>
          </Pressable>
        ))}
      </ScrollView>
      {shown === huddle && <HuddleVideos />}
      {business && <View style={[styles.box, { gap: 8, paddingHorizontal: 14 }]}><BusinessPosts ads={business.ads} /></View>}
      {viewing !== undefined && <StatusViewer people={stories} start={viewing} close={() => setViewing(undefined)} remove={(id) => app.deletePost(id)} />}
    </View>
  );
}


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
function Swiper({ names, edit, moved: shows, children }: { names: string[]; edit: () => void; /** Tells which card is on screen. */ moved: (index: number) => void; children: ReactNode[] }) {
  const cards = useRef<ComponentRef<typeof ScrollView>>(null);
  const chips = useRef<ComponentRef<typeof ScrollView>>(null);
  const chipLeft = useRef<Record<number, number>>({});
  const [width, setWidth] = useState(0);
  const [index, setIndex] = useState(0);

  const moved = (x: number) => {
    const next = Math.min(names.length - 1, Math.max(0, Math.round(x / width)));
    if (next === index) return;
    setIndex(next);
    shows(next);
    chips.current?.scrollTo({ x: Math.max(0, (chipLeft.current[next] ?? 0) - 40), animated: true });
  };

  return (
    <View style={{ gap: 12 }} onLayout={(event) => setWidth(event.nativeEvent.layout.width)}>
      <View style={styles.row}>
        <ScrollView ref={chips} horizontal showsHorizontalScrollIndicator={false} style={{ flex: 1 }} contentContainerStyle={{ gap: 6 }}>
          {names.map((name, i) => (
            <Pressable key={name} role="button" aria-selected={i === index} onLayout={(event) => { chipLeft.current[i] = event.nativeEvent.layout.x; }}
              onPress={() => cards.current?.scrollTo({ x: i * width, animated: true })} style={styles.chip}>
              {i === index && <Metal finish="silver" />}
              <T bold size={13} tone={i === index ? color.ink : color.soft}>{t(name)}</T>
            </Pressable>
          ))}
        </ScrollView>
        <PlainButton icon="moreVertical" label="Edit cards" tone={color.soft} onPress={edit} />
      </View>
      {width > 0 && (
        <ScrollView ref={cards} horizontal pagingEnabled showsHorizontalScrollIndicator={false} scrollEventThrottle={32}
          onScroll={(event) => moved(event.nativeEvent.contentOffset.x)}>
          {children.map((child, i) => <View key={names[i]} style={{ width, paddingHorizontal: 1 }}>{child}</View>)}
        </ScrollView>
      )}
      <View accessibilityLabel={`Card ${index + 1} of ${names.length}: ${names[index]}`} style={{ flexDirection: 'row', justifyContent: 'center', gap: 6 }}>
        {names.map((name, i) => <View key={name} style={{ width: i === index ? 22 : 6, height: 6, borderRadius: 3, backgroundColor: i === index ? color.bright : color.lineStrong }} />)}
      </View>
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

/** Suggests a post about the latest booking. Nothing is posted until the person taps Post it. */
function Activity({ post, edit }: { post: (text: string) => void; edit: (text: string) => void }) {
  const booking = app.sessions.flatMap((session) => session.room.cards).flatMap((card) => (card.kind === 'movie' && card.booking ? [card.booking] : [])).pop();
  const found = booking && findShow(booking.quote.movieID, booking.quote.showID);
  const idea = booking && found && `Going to see ${findMovie(booking.quote.movieID)?.title}, ${dayLabel(booking.quote.day)} at ${found.show.time}`;
  const canSuggest = booking && idea && app.ai.privateIdeas && !app.handledIdeas.includes(booking.reference);

  if (!canSuggest) {
    return (
      <View style={[styles.box, { flex: 1, gap: 8, padding: 16 }]}>
        <Title size={20}>{t('Your activity')}</Title>
        <T tone={color.soft}>
          {!app.ai.privateIdeas ? 'AI ideas are off. You can turn them on in You › Privacy and settings.'
            : booking ? 'No new ideas right now. You can post anything you like above.'
              : 'When you book something with a friend, AI offers to post it here. You always choose.'}
        </T>
      </View>
    );
  }
  return (
    <View style={{ flex: 1 }}>
      <PrivateBox>
        <Title size={20}>{t('Your activity')}</Title>
        <T tone={color.soft}>Want to post your plans?</T>
        <T bold size={16}>“{idea}”</T>
        <Button label="Post it" onPress={() => { post(idea); app.handleIdea(booking.reference); }} />
        <View style={styles.row}>
          <Button small label="Edit first" finish="graphite" onPress={() => { edit(idea); app.handleIdea(booking.reference); }} style={{ flex: 1 }} />
          <Button small label="Not now" finish="graphite" onPress={() => app.handleIdea(booking.reference)} style={{ flex: 1 }} />
        </View>
      </PrivateBox>
    </View>
  );
}

function News({ topic, post, isNear }: { topic: string; post: (text: string, source: string, url?: string) => void; /** On screen or next to it. Others wait, so nobody pays for news that isn't read. */ isNear: boolean }) {
  const isReal = !!app.aiServer;
  useEffect(() => { if (isNear) void app.loadNews(topic); }, [topic, isNear, app.language]);
  if (!isReal) return <SampleNews topic={topic} post={post} />;
  const loaded = app.newsOn(topic);
  const { news, problem } = loaded ?? {};
  const caution = cautionFor(topic);
  return (
    <View style={[styles.box, { flex: 1, gap: 12, padding: 16 }]}>
      <Title size={20}>{t(topic)}</Title>
      {news && <T size={13} tone={color.muted}>{[t('Summarized by AI at {time}. It can make mistakes, so check the source.', { time: timeLabel(news.at) }), caution && t(caution)].filter(Boolean).join(' ')}</T>}
      <View aria-live="polite" style={{ gap: 10 }}>
        {!news && !problem && <T tone={color.soft}>{t('Getting the latest news…')}</T>}
        {problem && <T tone={color.soft}>{t(problem)}</T>}
        {problem && <Button small label="Try again" finish="graphite" onPress={() => void app.loadNews(topic, true)} />}
        {news && !news.stories.length && <T tone={color.soft}>{t('No recent news on this.')}</T>}
      </View>
      {news?.stories.map((story) => <Item key={story.url} story={story} post={post} topic={topic} />)}
    </View>
  );
}

function SampleNews({ topic, post }: { topic: string; post: (text: string, source: string, url?: string) => void }) {
  const card = cardFor(topic);
  return (
    <View style={[styles.box, { flex: 1, gap: 12, padding: 16 }]}>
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

function Item({ story, post, topic }: { story: Story; post: (text: string, source: string, url?: string) => void; topic: string }) {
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
          {story.summary && <T size={14} tone={color.soft}>{story.summary}</T>}
          <T size={12} tone={color.muted}>{[story.source, story.date].filter(Boolean).join(' · ')}</T>
        </View>
        {!story.url && postIt}
      </View>
      {story.url && (
        <View style={[styles.row, { gap: 6 }]}>
          <AppLink isQuiet label={t('Read the article')} url={story.url} />
          {postIt}
        </View>
      )}
    </View>
  );
}

// Star Live: verified stars live with their fans. Who's live comes from Huddle's server; a star gets their tick only
// after approval on the Mac review page, so nobody here is made up.
import { useContext, useEffect, useState } from 'react';
import { type StarField } from '../core/liveConnect.ts';
import { LiveFace, StarRow, useFollowing, useStarSearch } from './LiveStars.tsx';
import { Pressable, ScrollView, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { app, useApp } from '../appModel.ts';
import { t } from '../core/language.ts';
import { serverURL } from '../storage.ts';
import { Icon } from '../ui/icons.tsx';
import { T, TabBarSpace, styles } from '../ui/kit.tsx';
import { color } from '../ui/theme.ts';
import { VerifiedBadge } from '../ui/VerifiedBadge.tsx';
import { Dropdown } from '../ui/Dropdown.tsx';
import { talkFetch } from './MovieTalk.tsx';
import { FollowButton } from './LiveFollow.tsx';
import { LiveMenu, isShown, pastelOf, useHidden } from './LiveReels.tsx';

/** A star live now, as the server lists them. */
export type StarOnAir = { id: string; name: string; title: string; viewers: number; startedAt: number; isStar?: boolean; isOfficial?: boolean; isCharity?: boolean; topic?: string; country?: string; language?: string };

/** The stars live now, looked at every 15 seconds while shown. Empty without Huddle's server. */
export function useStarsLive() {
  const [live, setLive] = useState<StarOnAir[]>([]);
  useEffect(() => {
    if (!serverURL || !app.aiServer) return;
    let isDone = false;
    const look = async () => {
      try {
        const response = await talkFetch('stars/live');
        if (response.ok && !isDone) setLive(((await response.json()) as { live: StarOnAir[] }).live ?? []);
      } catch { /* tried again soon */ }
    };
    void look();
    const timer = setInterval(() => void look(), 15_000);
    return () => { isDone = true; clearInterval(timer); };
  }, []);
  return { live };
}

const fields: (StarField | undefined)[] = [undefined, 'actor', 'singer', 'player', 'creator'];
const fieldTabs: Record<string, string> = { all: 'All', actor: 'Actors', singer: 'Singers', player: 'Players', creator: 'Creators' };
const watch = (id: string, name: string, isStar?: boolean, topic?: string) => app.set({ livePage: 'call', liveCall: { kind: 'watch', id, name, isStar, topic } });

function Section({ title, action, onAction }: { title: string; action?: string; onAction?: () => void }) {
  return (
    <View style={[styles.row, { marginTop: 8 }]}>
      <T bold size={12} tone={color.muted} style={{ flex: 1, letterSpacing: 0.6 }}>{title.toUpperCase()}</T>
      {!!action && <Pressable role="button" hitSlop={8} onPress={onAction}><T bold size={13} tone={color.soft}>{action}</T></Pressable>}
    </View>
  );
}

/** One live, as a big card: the face in a red ring, the title, who's watching, and a heart for a charity live. */
export function LiveCard({ live, isFollowed, tag }: { live: StarOnAir; isFollowed?: boolean; /** Such as the live's language. */ tag?: string }) {
  return (
    <Pressable role="button" accessibilityLabel={t('Watch {name} live', { name: live.name })} onPress={() => watch(live.id, live.name, live.isStar, live.topic)}
      style={({ pressed }) => [{ gap: 12, padding: 14, borderRadius: 22, borderWidth: 1, borderColor: isFollowed ? '#E5484D55' : color.edge, backgroundColor: pressed ? '#1C1D21' : isFollowed ? '#1A0C0E' : color.card }]}>
      <View style={[styles.row, { gap: 12 }]}>
        <LiveFace name={live.name} size={52} isLive />
        <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
          <View style={[styles.row, { gap: 5 }]}>
            <T bold size={16} numberOfLines={1} style={{ flexShrink: 1, lineHeight: 21 }}>{live.name}</T>
            {live.isStar && <VerifiedBadge size={16} />}
            {live.isCharity && <T size={13}>❤️</T>}
          </View>
          {!!live.title && <T size={13} tone={color.soft} numberOfLines={2} style={{ lineHeight: 18 }}>{live.title}</T>}
          <T bold size={12} tone="#FF6961" style={{ lineHeight: 16 }}>{t('{count} watching', { count: live.viewers.toLocaleString() })}{tag ? <T size={12} tone={color.muted}>{`  ·  ${tag}`}</T> : null}</T>
        </View>
        <FollowButton id={live.id} name={live.name} />
      </View>
    </Pressable>
  );
}

export function StarLive() {
  useApp();
  const insets = useSafeAreaInsets();
  const { live } = useStarsLive();
  const stars = live.filter((one) => one.isStar);
  const following = useFollowing();
  const isConnected = !!serverURL && !!app.aiServer;
  return (
    <View style={{ flex: 1, backgroundColor: color.black }}>
      <View style={[styles.row, { gap: 6, paddingTop: insets.top + 6, paddingHorizontal: 10, paddingBottom: 8 }]}>
        <Pressable role="button" accessibilityLabel={t('Back')} hitSlop={8} onPress={() => app.set({ livePage: undefined })} style={[styles.center, { width: 44, height: 44 }]}>
          <Icon name="back" size={22} />
        </Pressable>
        <View style={{ flex: 1, minWidth: 0 }}>
          <T bold size={22} style={{ lineHeight: 27 }}>{t('Verified')}</T>
          <T size={12} tone={color.muted} numberOfLines={1} style={{ lineHeight: 16 }}>
            {isConnected ? t('{count} live now', { count: String(stars.length) }) : t('Star Live needs Huddle’s server, which isn’t connected right now.')}
          </T>
        </View>
        <Pressable role="button" accessibilityLabel={t('Following')} onPress={() => app.set({ livePage: 'following' })}
          style={({ pressed }) => [styles.row, { gap: 6, height: 34, paddingHorizontal: 12, borderRadius: 17, borderWidth: 1, borderColor: color.edge, backgroundColor: pressed ? '#262628' : color.surface }]}>
          <Icon name="person" size={14} color={color.white} />
          <T bold size={13}>{t('Following · {count}', { count: String(following?.length ?? 0) })}</T>
        </Pressable>
      </View>
      <StarsList live={stars} />
    </View>
  );
}

/** The Stars tab: blue-tick stars live now, search, who you follow and the stars to follow. */
export function StarsList({ live: all }: { live: StarOnAir[] }) {
  useHidden();
  const live = all.filter(isShown);
  const [menu, setMenu] = useState<StarOnAir>();
  const barSpace = useContext(TabBarSpace);
  const [words, setWords] = useState('');
  const [field, setField] = useState<StarField>();
  const isSearching = !!words.trim() || !!field;
  const stars = useStarSearch(words, field);
  const following = useFollowing();
  const followedIDs = new Set(following?.map((one) => one.id));
  const liveFollowed = live.filter((one) => followedIDs.has(one.id));
  const liveOthers = live.filter((one) => !followedIDs.has(one.id));
  const offFollowed = (following ?? []).filter((one) => !one.isLive);
  const toFollow = (stars ?? []).filter((one) => !followedIDs.has(one.id));
  return (
    <>
      <ScrollView style={{ flex: 1 }} keyboardShouldPersistTaps="handled" keyboardDismissMode="on-drag" contentContainerStyle={{ paddingHorizontal: 16, paddingTop: 6, paddingBottom: barSpace + 24, gap: 10 }}>
        <View style={[styles.row, { gap: 10, height: 46, paddingHorizontal: 16, borderRadius: 23, backgroundColor: '#1C1C1E' }]}>
          <Icon name="search" size={18} color={color.muted} />
          <TextInput value={words} onChangeText={setWords} placeholder={t('Search verified people')} placeholderTextColor={color.muted} keyboardAppearance="dark" accessibilityLabel={t('Search verified people')} returnKeyType="search"
            style={{ flex: 1, color: color.white, fontSize: 16 }} />
          {!!words && <Pressable role="button" accessibilityLabel={t('Clear')} hitSlop={8} onPress={() => setWords('')}><Icon name="close" size={16} color={color.muted} /></Pressable>}
        </View>
        <Dropdown compact icon="star" title={t('Kind of verified person')} value={t(fieldTabs[field ?? 'all'])} isOn={!!field}
          choices={fields.map((one) => ({ id: one ?? 'all', label: t(fieldTabs[one ?? 'all']) }))} picked={field ?? 'all'} pick={(id) => setField(id === 'all' ? undefined : (id as StarField))} />

        {isSearching ? (
          <>
            <Section title={field ? t(fieldTabs[field]) : t('Verified')} />
            {(stars ?? []).map((one, i, all) => <StarRow key={one.id} star={one} from="stars" isLast={i === all.length - 1} />)}
            {stars?.length === 0 && (
              <T size={14} tone={color.muted} style={{ textAlign: 'center', paddingVertical: 24, lineHeight: 20 }}>
                {words.trim() ? t('No star on Huddle matches “{words}”.', { words: words.trim() }) : t('No {field} on Huddle yet.', { field: t(fieldTabs[field ?? 'all']).toLowerCase() })}
              </T>
            )}
          </>
        ) : (
          <>
            {live.length > 0 && <Section title={t('Verified live now')} />}
            {/* Stars live now, two to a row, each a soft colour of its own; the ones you follow first. */}
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10 }}>
              {[...liveFollowed, ...liveOthers].map((one) => <StarTile key={one.id} live={one} openMenu={() => setMenu(one)} />)}
            </View>
            {live.length === 0 && (
              <View style={{ alignItems: 'center', gap: 8, paddingVertical: 26, paddingHorizontal: 20, borderRadius: 22, borderWidth: 1, borderColor: color.edge, backgroundColor: color.card }}>
                <View style={[styles.center, { width: 52, height: 52, borderRadius: 16, backgroundColor: color.surface, borderWidth: 1, borderColor: color.edge }]}><Icon name="live" size={24} color={color.bright} /></View>
                <T bold size={16} style={{ textAlign: 'center' }}>{t('No one verified is live right now')}</T>
                <T size={13} tone={color.muted} style={{ textAlign: 'center', lineHeight: 19 }}>{t('Follow verified people and tap the bell: Huddle tells you when they go live.')}</T>
              </View>
            )}
            {offFollowed.length > 0 && (
              <>
                <Section title={t('Who you follow')} action={t('See all')} onAction={() => app.set({ livePage: 'following' })} />
                <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 14, paddingVertical: 4 }}>
                  {offFollowed.slice(0, 20).map((one) => (
                    <Pressable key={one.id} role="button" accessibilityLabel={t('See {name}’s profile', { name: one.name })} onPress={() => app.set({ livePage: 'star', liveStar: { id: one.id, name: one.name, from: 'stars' } })}
                      style={{ width: 68, alignItems: 'center', gap: 6 }}>
                      <LiveFace name={one.name} size={56} isLive={false} />
                      <T size={12} numberOfLines={1} style={{ maxWidth: 68 }}>{one.name.split(' ')[0]}</T>
                    </Pressable>
                  ))}
                </ScrollView>
              </>
            )}
            <Section title={t('Verified on Huddle')} />
            {toFollow.map((one, i, all) => <StarRow key={one.id} star={one} from="stars" isLast={i === all.length - 1} />)}
            {stars !== undefined && toFollow.length === 0 && (
              <T size={13} tone={color.muted} style={{ lineHeight: 19 }}>
                {stars.length ? t('You follow everyone verified on Huddle.') : t('People appear here once Huddle checks who they are and gives them the blue tick.')}
              </T>
            )}
            <Pressable role="button" onPress={() => app.set({ livePage: 'apply-star' })} style={({ pressed }) => [styles.row, { gap: 10, marginTop: 6, padding: 14, borderRadius: 16, borderWidth: 1, borderColor: color.edge, backgroundColor: pressed ? '#1C1D21' : color.card }]}>
              <VerifiedBadge size={18} />
              <T bold size={14} style={{ flex: 1 }}>{t('Get verified: request the blue tick')}</T>
              <Icon name="next" size={15} color={color.soft} />
            </Pressable>
          </>
        )}
      </ScrollView>
      {menu && <LiveMenu live={menu} close={() => setMenu(undefined)} />}
    </>
  );
}

/** A star live now, as a small tinted card: their name and blue tick at the bottom, watching on top. */
function StarTile({ live, openMenu }: { live: StarOnAir; openMenu: () => void }) {
  const tint = pastelOf(live.id);
  return (
    <Pressable role="button" accessibilityLabel={t('Watch {name} live', { name: live.name })} onPress={() => watch(live.id, live.name, live.isStar, live.topic)}
      style={({ pressed }) => ({ width: '48.5%', height: 96, padding: 12, justifyContent: 'space-between', borderRadius: 22, overflow: 'hidden', backgroundColor: pressed ? `${tint}40` : `${tint}2E`, borderWidth: 1, borderColor: `${tint}66` })}>
      <View style={[styles.row, { gap: 5, alignSelf: 'flex-start', height: 22, paddingHorizontal: 8, borderRadius: 11, backgroundColor: '#E5484D' }]}>
        <View style={{ width: 5, height: 5, borderRadius: 3, backgroundColor: color.white }} />
        <T bold size={11}>{live.viewers >= 1000 ? `${(live.viewers / 1000).toFixed(1)}k` : String(live.viewers)}</T>
      </View>
      <Pressable role="button" accessibilityLabel={t('More')} hitSlop={10} onPress={openMenu} style={[styles.center, { position: 'absolute', top: 8, right: 8, width: 30, height: 30, borderRadius: 15, backgroundColor: '#00000040' }]}>
        <Icon name="moreVertical" size={16} color={color.white} />
      </Pressable>
      <View style={[styles.row, { gap: 5 }]}>
        <T bold size={15} numberOfLines={1} style={{ flexShrink: 1 }}>{live.name}</T>
        <VerifiedBadge size={15} />
      </View>
    </Pressable>
  );
}

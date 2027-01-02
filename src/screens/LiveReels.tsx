// Live Reels: everyone's lives, with "My country" and "World", and language chips. The order comes from
// core/liveReels.ts: language first, then region, then what this person likes, learned on this phone.
import * as Haptics from 'expo-haptics';
import { useContext, useEffect, useMemo, useRef, useState } from 'react';
import { FlatList, Pressable, ScrollView, Share, StyleSheet, View } from 'react-native';
import { FeedBottom, Spotlight, Watching } from './LiveCall.tsx';
import { app, useApp } from '../appModel.ts';
import { t } from '../core/language.ts';
import { languageChips, learn, liveLanguageName, liveLanguages, phoneLanguageCode, reelsOrder, type Interest } from '../core/liveReels.ts';
import { load, save } from '../storage.ts';
import { Icon, type IconName } from '../ui/icons.tsx';
import { SwipeSheet } from '../ui/SwipeSheet.tsx';
import { Dropdown, type Choice } from '../ui/Dropdown.tsx';
import { VerifiedBadge } from '../ui/VerifiedBadge.tsx';
import { liveReasons, useNow } from './LiveCall.tsx';
import { FollowButton } from './LiveFollow.tsx';
import { Gradient, talkFetch } from './MovieTalk.tsx';
import { T, TabBarSpace, styles } from '../ui/kit.tsx';
import { color } from '../ui/theme.ts';
import { homeCountry } from './LiveConnect.tsx';
import { type StarOnAir } from './StarLive.tsx';

// What this person likes, learned from what they watch, skip and follow. Kept on this phone only.
let interest: Interest = {};
void load<Interest>('liveInterest').then((kept) => { if (kept) interest = { ...kept, ...interest }; }).catch(() => {});
/** Watched a while, left quickly, or followed: Reels puts lives like it higher or lower next time. */
export function noteLive(topic: string | undefined, what: 'watch' | 'skip' | 'follow') {
  const next = learn(interest, topic, what);
  if (next === interest) return;
  interest = next;
  save('liveInterest', interest);
}

// Lives this person chose not to see ("Don't show this"), and hosts they just blocked, so both go at once.
let hiddenLives: string[] = [];
const justBlocked = new Set<string>();
const listeners = new Set<() => void>();
const tell = () => { for (const listener of listeners) listener(); };
void load<string[]>('hiddenLives').then((kept) => { if (kept) { hiddenLives = [...new Set([...kept, ...hiddenLives])].slice(-200); tell(); } }).catch(() => {});
const liveKey = (live: { id: string; startedAt: number }) => `${live.id}:${live.startedAt}`;
/** Whether a live shows in Reels and Stars: not hidden, and its host not just blocked. */
export const isShown = (live: { id: string; startedAt: number }) => !justBlocked.has(live.id) && !hiddenLives.includes(liveKey(live));
/** Redraws when a live is hidden or a host blocked. */
export function useHidden() {
  const [, redraw] = useState(0);
  useEffect(() => { const listener = () => redraw((n) => n + 1); listeners.add(listener); return () => { listeners.delete(listener); }; }, []);
}
export function hideLive(live: { id: string; startedAt: number }) { hiddenLives = [...hiddenLives, liveKey(live)].slice(-200); save('hiddenLives', hiddenLives); tell(); }
/** Blocks a host: their lives and reels leave the feed, and they can't reach this person. Undone from Settings. */
export async function blockHost(id: string, name: string) {
  justBlocked.add(id); tell();
  try { await talkFetch('block', { method: 'POST', body: JSON.stringify({ who: id, name }) }); } catch { /* tried when the feed is next looked at */ }
}
export function unblocked(id: string) { justBlocked.delete(id); tell(); }

/** The three-dots menu on a live: don't show it, block the host, or report it. */
export function LiveMenu({ live, close, onDone }: { live: StarOnAir; close: () => void; /** After hiding or blocking, such as leaving the live. */ onDone?: () => void }) {
  const [step, setStep] = useState<'menu' | 'report' | 'blocked'>('menu');
  const row = (icon: IconName, label: string, onPress: () => void, isRed?: boolean) => (
    <Pressable role="button" onPress={onPress} style={({ pressed }) => [styles.row, { gap: 14, paddingHorizontal: 18, minHeight: 54, backgroundColor: pressed ? '#2C2C2E' : 'transparent' }]}>
      <Icon name={icon} size={20} color={isRed ? '#FF6961' : color.white} />
      <T size={16} tone={isRed ? '#FF6961' : color.white} style={{ flex: 1 }}>{label}</T>
    </Pressable>
  );
  return (
    <SwipeSheet close={close} style={{ paddingBottom: 30 }} header={<T bold size={18} numberOfLines={1} style={{ paddingHorizontal: 18, paddingVertical: 12 }}>{step === 'report' ? t('Report {name}’s live', { name: live.name }) : live.name}</T>}>
      {step === 'menu' && (
        <>
          {row('eyeOff', t('Don’t show this'), () => { void Haptics.selectionAsync(); hideLive(live); close(); onDone?.(); })}
          {row('close', t('Block this host'), () => { void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning); void blockHost(live.id, live.name); setStep('blocked'); }, true)}
          {row('flag', t('Report'), () => setStep('report'), true)}
        </>
      )}
      {step === 'report' && liveReasons.map((reason) => (
        <Pressable key={reason} role="button" onPress={() => { void talkFetch(`live/report/${encodeURIComponent(live.id)}`, { method: 'POST', body: JSON.stringify({ why: reason }) }).catch(() => {}); close(); }}
          style={({ pressed }) => [{ paddingHorizontal: 18, paddingVertical: 15, backgroundColor: pressed ? '#2C2C2E' : 'transparent' }]}>
          <T size={16}>{t(reason)}</T>
        </Pressable>
      ))}
      {step === 'blocked' && (
        <View style={{ gap: 12, paddingHorizontal: 18, paddingBottom: 6 }}>
          <T size={15} tone={color.soft} style={{ lineHeight: 21 }}>{t('Blocked. You won’t see {name}’s lives or reels. Unblock anytime in Settings › Blocked.', { name: live.name })}</T>
          <Pressable role="button" onPress={() => { close(); onDone?.(); }} style={[styles.center, { height: 48, borderRadius: 24, backgroundColor: '#F5F5F7' }]}>
            <T bold size={16} tone="#000000">{t('Done')}</T>
          </Pressable>
        </View>
      )}
    </SwipeSheet>
  );
}

const phoneLanguage = () => { try { return phoneLanguageCode(Intl.DateTimeFormat().resolvedOptions().locale); } catch { return undefined; } };
/** This person's languages for Live, most wanted first: the phone's, then the app's, then their country's. */
export const myLiveLanguages = () => languageChips(homeCountry(), phoneLanguage(), app.language);

/** Soft colours for live and star cards, one per person, the same each time. */
export const pastels = ['#8E7CFF', '#FF7AC6', '#4FD1C5', '#5E9EFF', '#F5C451', '#FF9F6B', '#7ED957'];
export const pastelOf = (id: string) => pastels[[...id].reduce((sum, letter) => sum + letter.charCodeAt(0), 0) % pastels.length]!;
const shortNumber = (count: number) => (count >= 1000 ? `${(count / 1000).toFixed(count >= 10_000 ? 0 : 1)}k` : String(count));
const watch = (live: StarOnAir) => { void Haptics.selectionAsync(); app.set({ livePage: 'call', liveCall: { kind: 'watch', id: live.id, name: live.name, isStar: live.isStar, topic: live.topic } }); };

function SideButton({ icon, label, onPress }: { icon: IconName; label: string; onPress: () => void }) {
  return (
    <Pressable role="button" accessibilityLabel={label} hitSlop={6} onPress={onPress}
      style={({ pressed }) => [styles.center, { width: 40, height: 40, borderRadius: 20, backgroundColor: pressed ? '#00000099' : '#00000059', borderWidth: StyleSheet.hairlineWidth, borderColor: '#FFFFFF40' }]}>
      <Icon name={icon} size={18} color={color.white} />
    </Pressable>
  );
}

/** One live in Reels, as a big tinted card: who's watching and for how long, gift, share and report, and the host with Add. */
function ReelCard({ live, tag, now, openMenu }: { live: StarOnAir; tag?: string; now: number; openMenu: () => void }) {
  const tint = pastelOf(live.id);
  const minutes = Math.max(0, Math.floor((now - live.startedAt) / 60_000));
  return (
    <Pressable role="button" accessibilityLabel={t('Watch {name} live', { name: live.name })} onPress={() => watch(live)}
      style={({ pressed }) => ({ height: 250, borderRadius: 26, overflow: 'hidden', backgroundColor: `${tint}2E`, borderWidth: 1, borderColor: `${tint}66`, opacity: pressed ? 0.85 : 1 })}>
      <View pointerEvents="none" style={StyleSheet.absoluteFill}><Gradient vertical from={`${tint}55`} to="#00000000" radius={0} /></View>
      <View pointerEvents="none" style={[StyleSheet.absoluteFill, styles.center]}>
        <View style={[styles.center, { width: 96, height: 96, borderRadius: 48, backgroundColor: `${tint}66`, borderWidth: 3, borderColor: '#E5484D' }]}>
          <T bold size={38}>{live.name.trim()[0]?.toUpperCase() ?? '?'}</T>
        </View>
        {!!live.title && <T bold size={15} numberOfLines={2} style={{ marginTop: 12, paddingHorizontal: 64, textAlign: 'center', lineHeight: 20 }}>{live.title}</T>}
      </View>
      <View style={[styles.row, { gap: 6, position: 'absolute', top: 12, left: 12 }]}>
        <View style={[styles.row, { gap: 5, height: 26, paddingHorizontal: 10, borderRadius: 13, backgroundColor: '#E5484D' }]}>
          <View style={{ width: 6, height: 6, borderRadius: 3, backgroundColor: color.white }} />
          <T bold size={12}>{t('Live')} · {shortNumber(live.viewers)}</T>
        </View>
        {!!tag && <View style={{ height: 26, paddingHorizontal: 10, borderRadius: 13, justifyContent: 'center', backgroundColor: '#00000066' }}><T bold size={12}>{tag}</T></View>}
      </View>
      {/* How long the live has been on. */}
      <View style={{ position: 'absolute', top: 12, right: 12, height: 26, paddingHorizontal: 10, borderRadius: 13, justifyContent: 'center', backgroundColor: '#00000066' }}>
        <T bold size={12}>{minutes < 60 ? t('{count} min', { count: String(minutes) }) : `${Math.floor(minutes / 60)}:${String(minutes % 60).padStart(2, '0')}`}</T>
      </View>
      <View style={{ position: 'absolute', right: 12, top: 52, gap: 10 }}>
        <SideButton icon="gift" label={t('Send a gift')} onPress={() => watch(live)} />
        <SideButton icon="share" label={t('Share')} onPress={() => void Share.share({ message: t('{name} is live on Huddle: {title}', { name: live.name, title: live.title || t('Live') }) })} />
        <SideButton icon="moreVertical" label={t('More')} onPress={openMenu} />
      </View>
      <View style={[styles.row, { gap: 10, position: 'absolute', left: 0, right: 0, bottom: 0, paddingHorizontal: 12, paddingVertical: 10, backgroundColor: '#00000073' }]}>
        <View style={[styles.center, { width: 36, height: 36, borderRadius: 18, backgroundColor: tint }]}><T bold size={14} tone="#000000">{initials(live.name)}</T></View>
        <View style={[styles.row, { flex: 1, minWidth: 0, gap: 5 }]}>
          <T bold size={15} numberOfLines={1} style={{ flexShrink: 1 }}>{live.name}</T>
          {live.isStar && <VerifiedBadge size={15} />}
        </View>
        <FollowButton id={live.id} name={live.name} />
      </View>
    </Pressable>
  );
}
const initials = (name: string) => name.trim().split(/\s+/).slice(0, 2).map((part) => part[0]?.toUpperCase() ?? '').join('') || '?';

export function ReelsList({ live }: { live: StarOnAir[] }) {
  const barSpace = useContext(TabBarSpace);
  const [scope, setScope] = useState<'country' | 'world'>('country');
  const [language, setLanguage] = useState<string>();
  const [menu, setMenu] = useState<StarOnAir>();
  useHidden();
  const now = useNow(true);
  const country = homeCountry();
  const appLanguage = app.language;
  const languages = useMemo(() => languageChips(country, phoneLanguage(), appLanguage), [country, appLanguage]);
  const order = reelsOrder(live.filter(isShown).map((one) => ({ ...one, isStar: !!one.isStar })), { scope, language, country, languages, interest });
  const countryName = (() => { try { return country ? new Intl.DisplayNames([app.language], { type: 'region' }).of(country) : undefined; } catch { return country; } })();
  return (
    <>
    <ScrollView style={{ flex: 1 }} contentContainerStyle={{ paddingHorizontal: 16, paddingTop: 4, paddingBottom: barSpace + 24, gap: 12 }}>
      {/* My country or the whole world. */}
      <View style={[styles.row, { gap: 8 }]}>
        {(['country', 'world'] as const).map((one) => {
          const isOn = scope === one;
          return (
            <Pressable key={one} role="tab" aria-selected={isOn} onPress={() => { void Haptics.selectionAsync(); setScope(one); if (one === 'world') setLanguage(undefined); }}
              style={[styles.row, { gap: 6, height: 36, paddingHorizontal: 14, borderRadius: 18, backgroundColor: isOn ? '#8E7CFF33' : '#1C1C1E', borderWidth: 1, borderColor: isOn ? '#8E7CFF' : '#FFFFFF1F' }]}>
              <Icon name={one === 'world' ? 'globe' : 'pin'} size={14} color={isOn ? '#C9BFFF' : color.muted} />
              <T bold size={14} tone={isOn ? color.white : color.muted} numberOfLines={1}>{one === 'world' ? t('World') : t('My country')}</T>
            </Pressable>
          );
        })}
      </View>
      {/* Languages: the phone's first. With none picked, the whole country shows. */}
      {scope === 'country' && (
        <Dropdown compact icon="globe" title={t('Language')} value={language ? t(liveLanguageName(language) ?? language) : t('All languages')} isOn={!!language}
          choices={[{ id: 'all', label: t('All languages') }, ...languageChoices(languages)]} picked={language ?? 'all'} pick={(id) => setLanguage(id === 'all' ? undefined : id)} />
      )}
      {order.map((one) => (
        <ReelCard key={one.id} live={one} now={now} openMenu={() => setMenu(one)}
          tag={[liveLanguageName(one.language) && t(liveLanguageName(one.language)!), scope === 'world' && one.country && one.country !== country ? one.country : undefined].filter(Boolean).join(' · ') || undefined} />
      ))}
      {order.length === 0 && (
        <View style={{ alignItems: 'center', gap: 8, paddingVertical: 26, paddingHorizontal: 20, borderRadius: 26, backgroundColor: '#8E7CFF1F', borderWidth: 1, borderColor: '#8E7CFF55' }}>
          <View style={[styles.center, { width: 52, height: 52, borderRadius: 26, backgroundColor: '#8E7CFF33' }]}><Icon name="live" size={24} color="#C9BFFF" /></View>
          <T bold size={16} style={{ textAlign: 'center' }}>{t('No one is live here right now')}</T>
          <T size={13} tone={color.muted} style={{ textAlign: 'center', lineHeight: 19 }}>
            {scope === 'country' ? t('Try World, or go live yourself: people in {place} will see you here.', { place: countryName ?? t('your country') }) : t('Go live yourself: people will see you here.')}
          </T>
        </View>
      )}
    </ScrollView>
    {menu && <LiveMenu live={menu} close={() => setMenu(undefined)} />}
    </>
  );
}

/** Every language a live can be in, this person's first, for a dropdown. */
export const languageChoices = (mine: string[]): Choice[] => [...mine, ...liveLanguages.map((one) => one.id).filter((one) => !mine.includes(one))]
  .map((id) => ({ id, label: t(liveLanguageName(id) ?? id), also: liveLanguageName(id) }));

/** The live's language, as a dropdown with search. */
export function LanguageDropdown({ picked, pick }: { picked?: string; pick: (language: string) => void }) {
  return <Dropdown title={t('Language of your live')} label={t('Language')} icon="globe" value={t(liveLanguageName(picked) ?? 'English')} choices={languageChoices(myLiveLanguages())} picked={picked} pick={pick} />;
}

/**
 * Reels as a full-screen feed, like Instagram or YouTube: one live fills the screen, swipe up for the next. Only the
 * live on screen is joined (its video, song, chat and gifts); the others wait as a picture until they're reached.
 * My country, World and the language are in a sheet from the filter button, so nothing covers the live.
 */
export function ReelsFeed({ live, bottom }: { live: StarOnAir[]; /** Room the feed's own bar takes at the bottom. */ bottom: number }) {
  const [scope, setScope] = useState<'country' | 'world'>('country');
  const [language, setLanguage] = useState<string>();
  const [showsFilters, setShowsFilters] = useState(false);
  const [height, setHeight] = useState(0);
  const [onScreen, setOnScreen] = useState<string>();
  useHidden();
  const country = homeCountry();
  const appLanguage = app.language;
  const languages = useMemo(() => languageChips(country, phoneLanguage(), appLanguage), [country, appLanguage]);
  const order = reelsOrder(live.filter(isShown).map((one) => ({ ...one, isStar: !!one.isStar })), { scope, language, country, languages, interest });
  const countryName = (() => { try { return country ? new Intl.DisplayNames([app.language], { type: 'region' }).of(country) : undefined; } catch { return country; } })();
  const [seen] = useState(() => ({ onChange: ({ viewableItems }: { viewableItems: { item: StarOnAir | null }[] }) => { const first = viewableItems[0]?.item; if (first) setOnScreen(first.id); } }));
  // Only while Reels is really on screen: not under a live, a call or any page opened over it (or its song plays twice).
  useApp();
  const isOnScreen = app.tab === 'live' && !app.livePage && !app.liveCall;
  const shown = !isOnScreen ? undefined : onScreen && order.some((one) => one.id === onScreen) ? onScreen : order[0]?.id;
  const filterLabel = scope === 'world' ? t('World') : language ? t(liveLanguageName(language) ?? language) : t('My country');
  return (
    <View style={{ flex: 1, backgroundColor: '#000' }} onLayout={(event) => setHeight(event.nativeEvent.layout.height)}>
      <FeedBottom.Provider value={bottom}>
        {height > 0 && order.length > 0 && (
          <FlatList data={order} keyExtractor={(one) => one.id} pagingEnabled showsVerticalScrollIndicator={false} decelerationRate="fast"
            getItemLayout={(_data, index) => ({ length: height, offset: height * index, index })}
            onViewableItemsChanged={seen.onChange} viewabilityConfig={{ itemVisiblePercentThreshold: 60 }} windowSize={3}
            renderItem={({ item }) => (
              <View style={{ height }}>
                {item.id === shown
                  ? <Watching inFeed start={{ kind: 'watch', id: item.id, name: item.name, isStar: item.isStar, topic: item.topic }} />
                  : <View style={{ flex: 1, backgroundColor: '#14101C' }}><Spotlight name={item.name} /></View>}
              </View>
            )} />
        )}
      </FeedBottom.Provider>
      {order.length === 0 && (
        <View style={[styles.center, { flex: 1, gap: 10, paddingHorizontal: 30, paddingBottom: bottom }]}>
          <View style={[styles.center, { width: 64, height: 64, borderRadius: 32, backgroundColor: '#8E7CFF33' }]}><Icon name="live" size={28} color="#C9BFFF" /></View>
          <T bold size={18} style={{ textAlign: 'center' }}>{t('No one is live here right now')}</T>
          <T size={14} tone={color.muted} style={{ textAlign: 'center', lineHeight: 20 }}>
            {scope === 'country' ? t('Try World, or go live yourself: people in {place} will see you here.', { place: countryName ?? t('your country') }) : t('Go live yourself: people will see you here.')}
          </T>
        </View>
      )}
      {/* Where the lives come from: a small button, top right, under the live's own bar. */}
      <Pressable role="button" accessibilityLabel={t('Filter lives: {which}', { which: filterLabel })} onPress={() => { void Haptics.selectionAsync(); setShowsFilters(true); }}
        style={({ pressed }) => [styles.row, { position: 'absolute', right: 14, top: order.length ? 108 : 60, gap: 5, height: 32, paddingHorizontal: 12, borderRadius: 16, backgroundColor: pressed ? '#000000CC' : '#00000080', borderWidth: StyleSheet.hairlineWidth, borderColor: '#FFFFFF40' }]}>
        <Icon name={scope === 'world' ? 'globe' : 'pin'} size={13} color={color.white} />
        <T bold size={12}>{filterLabel}</T>
        <Icon name="down" size={12} color={color.soft} />
      </Pressable>
      {showsFilters && (
        <SwipeSheet close={() => setShowsFilters(false)} style={{ paddingBottom: 34 }} header={<T bold size={18} style={{ paddingHorizontal: 18, paddingVertical: 12 }}>{t('Which lives')}</T>}>
          <View style={{ paddingHorizontal: 18, gap: 12 }}>
            <View style={[styles.row, { gap: 8 }]}>
              {(['country', 'world'] as const).map((one) => {
                const isOn = scope === one;
                return (
                  <Pressable key={one} role="radio" aria-checked={isOn} onPress={() => { void Haptics.selectionAsync(); setScope(one); if (one === 'world') setLanguage(undefined); }}
                    style={[styles.row, { flex: 1, gap: 6, height: 44, borderRadius: 22, justifyContent: 'center', backgroundColor: isOn ? '#F5F5F7' : '#1C1C1E' }]}>
                    <Icon name={one === 'world' ? 'globe' : 'pin'} size={15} color={isOn ? '#000000' : color.white} />
                    <T bold size={15} tone={isOn ? '#000000' : color.white}>{one === 'world' ? t('World') : t('My country')}</T>
                  </Pressable>
                );
              })}
            </View>
            {scope === 'country' && (
              <Dropdown icon="globe" title={t('Language')} value={language ? t(liveLanguageName(language) ?? language) : t('All languages')} isOn={!!language}
                choices={[{ id: 'all', label: t('All languages') }, ...languageChoices(languages)]} picked={language ?? 'all'} pick={(id) => setLanguage(id === 'all' ? undefined : id)} />
            )}
          </View>
        </SwipeSheet>
      )}
    </View>
  );
}

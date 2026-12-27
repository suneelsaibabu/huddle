// Who someone is, when they're tapped on a live or a call: their picture, name and blue tick, what they're known for,
// their bio, topics and languages, what this live or call is about, and Follow, Report and Block. Drags down to close.
import { useEffect, useState } from 'react';
import { app, useApp } from '../appModel.ts';
import { Pressable, ScrollView, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { t } from '../core/language.ts';
import { connectTopics, liveFollowID } from '../core/liveConnect.ts';
import { talkFetch } from './MovieTalk.tsx';
import { flagOf } from '../core/movieTalk.ts';
import { Icon } from '../ui/icons.tsx';
import { Avatar, T, styles } from '../ui/kit.tsx';
import { SwipeSheet } from '../ui/SwipeSheet.tsx';
import { color } from '../ui/theme.ts';
import { VerifiedBadge } from '../ui/VerifiedBadge.tsx';
import { FollowButton } from './LiveFollow.tsx';

export type LivePerson = {
  id: string; name: string; isVerified?: boolean; country?: string; kind?: 'star' | 'connect' | 'creator';
  knownFor?: string; bio?: string; topics?: string[]; languages?: string[];
};
/** What they're doing now: a live (its title, topic, since when, how many watch), or a call in a topic. */
export type LiveNow = { kind: 'live'; title?: string; topic?: string; startedAt?: number; viewers?: number } | { kind: 'call'; topic?: string; startedAt?: number };

const topicTitle = (id?: string) => (id ? t(connectTopics.find((one) => one.id === id)?.title ?? id) : undefined);
const minutesSince = (since: number | undefined, now: number) => (since ? Math.max(1, Math.round((now - since) / 60_000)) : undefined);

export function LiveProfileSheet({ person, live, now, reasons, canFollow = true, close, onReport, onBlock }: {
  person: LivePerson; live?: LiveNow; now: number; reasons: readonly string[]; canFollow?: boolean;
  close: () => void; onReport: (why: string) => void; onBlock: () => void;
}) {
  const insets = useSafeAreaInsets();
  const [isReporting, setReporting] = useState(false);
  const what = person.knownFor || (person.kind === 'star' ? t('Star') : person.kind === 'connect' ? t('Live Connect host') : t('Creator'));
  const minutes = minutesSince(live?.startedAt, now);
  useApp();
  // Followers, from the server; it counts again when this phone follows or unfollows.
  const isFollowing = app.follows.includes(liveFollowID(person.id));
  const [followers, setFollowers] = useState<number>();
  useEffect(() => {
    let isDone = false;
    const timer = setTimeout(() => void (async () => {
      try {
        const response = await talkFetch(`live/followers/${encodeURIComponent(person.id)}`);
        if (response.ok && !isDone) setFollowers(((await response.json()) as { followers: number }).followers);
      } catch { /* shows no count */ }
    })(), 400);
    return () => { isDone = true; clearTimeout(timer); };
  }, [person.id, isFollowing]);

  if (isReporting) {
    return (
      <SwipeSheet close={close} header={
        <View style={{ paddingHorizontal: 18, paddingTop: 6, paddingBottom: 10, gap: 4 }}>
          <T bold size={18}>{t('Report {name}', { name: person.name })}</T>
          <T size={13} tone={color.muted}>{live?.kind === 'live' ? t('You leave the live and won’t see them again. Huddle looks at every report.') : t('The call ends and you won’t meet them again. Huddle looks at every report.')}</T>
        </View>
      }>
        <View style={{ paddingHorizontal: 14, paddingBottom: insets.bottom + 16, gap: 8 }}>
          {reasons.map((reason) => (
            <Pressable key={reason} role="button" onPress={() => { close(); onReport(reason); }}
              style={({ pressed }) => [styles.row, { gap: 12, minHeight: 52, paddingHorizontal: 14, borderRadius: 16, borderWidth: 1, borderColor: color.edge, backgroundColor: pressed ? '#1C1D21' : color.card }]}>
              <Icon name="flag" size={16} color={color.dangerText} />
              <T bold size={15} style={{ flex: 1 }}>{t(reason)}</T>
              <Icon name="next" size={16} color={color.faint} />
            </Pressable>
          ))}
          <Pressable role="button" onPress={() => setReporting(false)} style={[styles.center, { height: 48 }]}>
            <T bold size={15} tone={color.soft}>{t('Back')}</T>
          </Pressable>
        </View>
      </SwipeSheet>
    );
  }

  return (
    <SwipeSheet close={close} style={{ maxHeight: '86%' }}>
      <ScrollView contentContainerStyle={{ paddingHorizontal: 20, paddingTop: 4, paddingBottom: insets.bottom + 20, gap: 16 }}>
        <View style={{ alignItems: 'center', gap: 8 }}>
          <Avatar name={person.name} size={84} />
          <View style={[styles.row, { gap: 6, maxWidth: '100%' }]}>
            <T bold size={22} numberOfLines={1} style={{ flexShrink: 1, lineHeight: 28 }}>{person.name}</T>
            {person.isVerified && <VerifiedBadge size={20} />}
            {!!person.country && <T size={18}>{flagOf(person.country)}</T>}
          </View>
          <T size={14} tone={color.muted} numberOfLines={1}>
            {followers === undefined ? what : `${what} · ${followers === 1 ? t('1 follower') : t('{count} followers', { count: followers.toLocaleString() })}`}
          </T>
          {canFollow && <FollowButton id={person.id} name={person.name} />}
        </View>

        {!!person.bio && <T size={15} tone="#FFFFFFD9" style={{ lineHeight: 21, textAlign: 'center' }}>{person.bio}</T>}

        {/* What they're doing now. */}
        {live && (
          <View style={{ borderRadius: 18, padding: 14, gap: 4, backgroundColor: '#FF3B3014', borderWidth: 1, borderColor: '#FF3B3040' }}>
            <View style={[styles.row, { gap: 6 }]}>
              <View style={{ width: 7, height: 7, borderRadius: 4, backgroundColor: '#FF3B30' }} />
              <T bold size={12} tone="#FF6961" style={{ letterSpacing: 0.6 }}>{live.kind === 'live' ? t('ABOUT THIS LIVE') : t('THIS CALL')}</T>
            </View>
            {live.kind === 'live' && !!live.title && <T bold size={16} style={{ lineHeight: 22 }}>{live.title}</T>}
            <T size={13} tone={color.muted}>
              {[topicTitle(live.topic) ?? (live.kind === 'live' ? t('No topic') : undefined),
                minutes ? t('{count} min', { count: String(minutes) }) : undefined,
                live.kind === 'live' && live.viewers ? t('{count} watching', { count: String(live.viewers) }) : undefined].filter(Boolean).join(' · ')}
            </T>
          </View>
        )}

        {!!person.topics?.length && <Group title={t('Talks about')} items={person.topics.map((id) => topicTitle(id) ?? id)} />}
        {!!person.languages?.length && <Group title={t('Languages')} items={person.languages.map((language) => t(language))} />}

        <View style={{ borderTopWidth: 0.5, borderColor: '#FFFFFF1F' }}>
          <Pressable role="button" onPress={() => setReporting(true)} style={({ pressed }) => [styles.row, { gap: 12, height: 52, opacity: pressed ? 0.6 : 1 }]}>
            <Icon name="flag" size={18} color={color.dangerText} />
            <T bold size={15} tone={color.dangerText} style={{ flex: 1 }}>{t('Report {name}', { name: person.name })}</T>
          </Pressable>
          <Pressable role="button" onPress={() => { close(); onBlock(); }} style={({ pressed }) => [styles.row, { gap: 12, height: 52, borderTopWidth: 0.5, borderColor: '#FFFFFF1F', opacity: pressed ? 0.6 : 1 }]}>
            <Icon name="eyeOff" size={18} color={color.soft} />
            <T bold size={15} tone={color.soft} style={{ flex: 1 }}>{t('Block {name}', { name: person.name })}</T>
          </Pressable>
        </View>
      </ScrollView>
    </SwipeSheet>
  );
}

function Group({ title, items }: { title: string; items: string[] }) {
  return (
    <View style={{ gap: 8 }}>
      <T bold size={12} tone={color.muted} style={{ letterSpacing: 1 }}>{title.toUpperCase()}</T>
      <View style={[styles.row, { gap: 8, flexWrap: 'wrap' }]}>
        {items.map((item) => (
          <View key={item} style={{ height: 32, paddingHorizontal: 12, borderRadius: 16, justifyContent: 'center', borderWidth: 1, borderColor: '#FFFFFF33' }}>
            <T bold size={13}>{item}</T>
          </View>
        ))}
      </View>
    </View>
  );
}

// Star Live: verified stars live with their fans. Who's live comes from Huddle's server; a star gets their tick only
// after approval on the Mac review page, so nobody here is made up.
import { useContext, useEffect, useState } from 'react';
import { Pressable, ScrollView, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { app, useApp } from '../appModel.ts';
import { t } from '../core/language.ts';
import { serverURL } from '../storage.ts';
import { Icon } from '../ui/icons.tsx';
import { Avatar, T, TabBarSpace, styles } from '../ui/kit.tsx';
import { color } from '../ui/theme.ts';
import { talkFetch } from './MovieTalk.tsx';
import { FollowButton } from './LiveFollow.tsx';

/** A star live now, as the server lists them. */
export type StarOnAir = { id: string; name: string; title: string; viewers: number; startedAt: number; isStar?: boolean; isOfficial?: boolean };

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

export function StarLive() {
  useApp();
  const insets = useSafeAreaInsets();
  const barSpace = useContext(TabBarSpace);
  const { live } = useStarsLive();
  const isConnected = !!serverURL && !!app.aiServer;
  return (
    <View style={{ flex: 1, backgroundColor: color.black }}>
      <View style={[styles.row, { gap: 6, paddingTop: insets.top + 6, paddingHorizontal: 10, paddingBottom: 8 }]}>
        <Pressable role="button" accessibilityLabel={t('Back')} hitSlop={8} onPress={() => app.set({ livePage: undefined })} style={[styles.center, { width: 44, height: 44 }]}>
          <Icon name="back" size={22} />
        </Pressable>
        <View style={{ flex: 1, minWidth: 0 }}>
          <T bold size={22} style={{ lineHeight: 27 }}>{t('Live now')}</T>
          <T size={12} tone={color.muted} numberOfLines={1} style={{ lineHeight: 16 }}>
            {isConnected ? t('{count} live now', { count: String(live.length) }) : t('Star Live needs Huddle’s server, which isn’t connected right now.')}
          </T>
        </View>
      </View>
      <ScrollView style={{ flex: 1 }} contentContainerStyle={{ paddingHorizontal: 16, paddingTop: 6, paddingBottom: barSpace + 24, gap: 10 }}>
        <T bold size={12} tone={color.muted} style={{ letterSpacing: 0.6 }}>{t('Live now').toUpperCase()}</T>
        {live.map((star) => (
          <Pressable key={star.id} role="button" accessibilityLabel={t('Watch {name} live', { name: star.name })} onPress={() => app.set({ livePage: 'call', liveCall: { kind: 'watch', id: star.id, name: star.name, isStar: star.isStar } })}
            style={({ pressed }) => [styles.row, { gap: 12, padding: 12, borderRadius: 20, borderWidth: 1, borderColor: color.edge, backgroundColor: pressed ? '#1C1D21' : color.card }]}>
            <View style={{ padding: 2, borderRadius: 30, backgroundColor: '#E5484D' }}><Avatar name={star.name} size={52} /></View>
            <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
              <View style={[styles.row, { gap: 5 }]}>
                <T bold size={16} numberOfLines={1} style={{ flexShrink: 1, lineHeight: 21 }}>{star.name}</T>
                {star.isStar && <View style={[styles.center, { width: 16, height: 16, borderRadius: 8, backgroundColor: '#1D9BF0' }]}><Icon name="check" size={10} color={color.white} /></View>}
              </View>
              {!!star.title && <T size={13} tone={color.muted} numberOfLines={2} style={{ lineHeight: 18 }}>{star.title}</T>}
              <T bold size={12} tone="#FF6961" style={{ lineHeight: 16 }}>{t('{count} watching', { count: star.viewers.toLocaleString() })}</T>
            </View>
            <FollowButton id={star.id} name={star.name} />
          </Pressable>
        ))}
        {live.length === 0 && (
          <View style={{ alignItems: 'center', gap: 10, paddingVertical: 36, paddingHorizontal: 20, borderRadius: 24, borderWidth: 1, borderColor: color.edge, backgroundColor: color.card }}>
            <View style={[styles.center, { width: 60, height: 60, borderRadius: 18, backgroundColor: color.surface, borderWidth: 1, borderColor: color.edge }]}>
              <Icon name="star" size={28} color={color.bright} />
            </View>
            <T bold size={17} style={{ textAlign: 'center' }}>{t('No one is live right now')}</T>
            <T size={13} tone={color.muted} style={{ textAlign: 'center', lineHeight: 19 }}>
              {t('Anyone can go live with Go live on the Live screen. Stars Huddle has checked have the blue tick.')}
            </T>
          </View>
        )}
      </ScrollView>
    </View>
  );
}

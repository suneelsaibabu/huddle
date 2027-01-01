// Settings › Blocked: everyone this person blocked, on Live, in CineChat or from a profile, with Unblock for each.
import * as Haptics from 'expo-haptics';
import { useEffect, useState } from 'react';
import { FlatList, Pressable, View } from 'react-native';
import { t } from '../core/language.ts';
import { AIWave } from '../ui/AIWave.tsx';
import { Avatar, T, styles } from '../ui/kit.tsx';
import { SwipeSheet } from '../ui/SwipeSheet.tsx';
import { color } from '../ui/theme.ts';
import { unblocked } from './LiveReels.tsx';
import { talkFetch } from './MovieTalk.tsx';

type Blocked = { id: string; name: string };

export function BlockedList({ close }: { close: () => void }) {
  const [list, setList] = useState<Blocked[]>();
  const [problem, setProblem] = useState<string>();
  useEffect(() => {
    let isDone = false;
    void (async () => {
      try {
        const response = await talkFetch('blocks');
        const answer = (await response.json()) as { blocked?: Blocked[] };
        if (!isDone) setList(answer.blocked ?? []);
      } catch { if (!isDone) setProblem(t('Couldn’t load your blocked list. Try again.')); }
    })();
    return () => { isDone = true; };
  }, []);
  const unblock = async (one: Blocked) => {
    void Haptics.selectionAsync();
    setList((before) => before?.filter((other) => other.id !== one.id));
    unblocked(one.id);
    try { await talkFetch('unblock', { method: 'POST', body: JSON.stringify({ who: one.id }) }); } catch { setProblem(t('Couldn’t unblock {name}. Try again.', { name: one.name })); setList((before) => [one, ...(before ?? [])]); }
  };
  return (
    <SwipeSheet close={close} style={{ height: '70%' }} header={
      <View style={{ gap: 4, paddingHorizontal: 18, paddingTop: 6, paddingBottom: 12 }}>
        <T bold size={18}>{t('Blocked')}</T>
        <T size={13} tone={color.muted} style={{ lineHeight: 18 }}>{t('You don’t see their lives or reels, and they can’t reach you. Unblock anytime.')}</T>
      </View>
    }>
      {!!problem && <T size={13} tone="#FF6961" style={{ paddingHorizontal: 18, paddingBottom: 8 }}>{problem}</T>}
      {list === undefined && !problem ? <View style={[styles.center, { paddingVertical: 30 }]}><AIWave size={6} /></View> : (
        <FlatList data={list ?? []} keyExtractor={(one) => one.id} contentContainerStyle={{ paddingBottom: 30 }}
          ListEmptyComponent={<T size={14} tone={color.muted} style={{ textAlign: 'center', paddingVertical: 28 }}>{t('You haven’t blocked anyone.')}</T>}
          renderItem={({ item }) => (
            <View style={[styles.row, { gap: 12, paddingHorizontal: 18, minHeight: 60 }]}>
              <Avatar name={item.name} size={40} />
              <T bold size={16} numberOfLines={1} style={{ flex: 1 }}>{item.name}</T>
              <Pressable role="button" accessibilityLabel={t('Unblock {name}', { name: item.name })} onPress={() => void unblock(item)}
                style={({ pressed }) => [styles.center, { height: 34, paddingHorizontal: 16, borderRadius: 17, backgroundColor: pressed ? '#D8D8DC' : '#F5F5F7' }]}>
                <T bold size={14} tone="#000000">{t('Unblock')}</T>
              </Pressable>
            </View>
          )} />
      )}
    </SwipeSheet>
  );
}

import { useEffect, useState } from 'react';
import { Pressable, View } from 'react-native';
import { app } from '../appModel.ts';
import { businessPages, cardsRefreshMs, type AnyBusinessChat } from '../core/directory.ts';
import { t } from '../core/language.ts';
import { Avatar, T, styles } from '../ui/kit.tsx';
import { color } from '../ui/theme.ts';
import { Pager } from './Pager.tsx';

/** Businesses to discover, four to a page. Swipe for more. Every five minutes other ones come first. */
export function BusinessCards() {
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    const timer = setTimeout(() => setNow(Date.now()), cardsRefreshMs - (now % cardsRefreshMs) + 50);
    return () => clearTimeout(timer);
  }, [now]);
  return (
    <View style={{ paddingVertical: 12, gap: 10 }}>
      <Pager pages={businessPages(app.businesses, now).map((page, i) => ({
        id: String(i),
        content: <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>{page.map((chat) => <Card key={chat.info.id} chat={chat} />)}</View>,
      }))} />
      <T size={12} tone={color.faint} style={{ textAlign: 'center' }}>{t('Sample businesses. New ones come first every 5 minutes.')}</T>
    </View>
  );
}

function Card({ chat: { info } }: { chat: AnyBusinessChat }) {
  return (
    <Pressable role="button" onPress={() => app.set({ businessID: info.id })}
      style={({ pressed }) => [styles.box, { flexGrow: 1, flexBasis: '46%', maxWidth: '50%', minHeight: 132, gap: 6, borderWidth: 1, borderColor: color.line, opacity: pressed ? 0.7 : 1 }]}>
      <View style={styles.row}>
        <Avatar name={info.name} size={36} />
        <T size={12} tone={color.muted} numberOfLines={1} style={{ flex: 1 }}>{t(info.kind)}</T>
      </View>
      <T bold size={14} numberOfLines={2}>{info.name}</T>
      <T size={12} tone={color.soft} numberOfLines={2}>{t(info.about, info.aboutValues)}</T>
    </Pressable>
  );
}

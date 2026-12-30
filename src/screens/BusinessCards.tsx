import { useEffect, type ReactNode } from 'react';
import { Image, Pressable, View } from 'react-native';
import { app } from '../appModel.ts';
import { businessPages, cardsRefreshMs, type AnyBusinessChat } from '../core/directory.ts';
import type { PublicPage } from '../core/pages.ts';
import { t } from '../core/language.ts';
import { Avatar, T, styles } from '../ui/kit.tsx';
import { color } from '../ui/theme.ts';
import { Pager } from './Pager.tsx';
import { useRefresh } from './useRefresh.ts';
import { hasTestData } from '../testData.ts';

/** Businesses to discover, four to a page. Swipe for more. Every five minutes other ones come first. */
export function BusinessCards() {
  const now = useRefresh(cardsRefreshMs);
  // Real businesses on Huddle, nearest first, then the samples.
  useEffect(() => { void app.searchPages('').catch(() => {}); }, []);
  const cards: { id: string; view: ReactNode }[] = [
    ...app.foundPages.map((page) => ({ id: page.id, view: <RealCard key={page.id} page={page} /> })),
    ...businessPages(app.businesses, now).flat().map((chat) => ({ id: chat.info.id, view: <Card key={chat.info.id} chat={chat} /> })),
  ];
  const pages = Array.from({ length: Math.ceil(cards.length / 4) }, (_, i) => cards.slice(i * 4, i * 4 + 4));
  // No businesses near yet: say so plainly instead of an empty space.
  if (!cards.length) return (
    <View style={[styles.box, { marginVertical: 12, paddingVertical: 20, alignItems: 'center', gap: 4 }]}>
      <T bold size={15}>{t('No businesses here yet')}</T>
      <T size={13} tone={color.muted} style={{ textAlign: 'center' }}>{t('When shops and restaurants near you join Huddle, they show up here.')}</T>
    </View>
  );
  return (
    <View style={{ paddingVertical: 12, gap: 10 }}>
      <Pager pages={pages.map((page, i) => ({
        id: String(i),
        content: <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>{page.map((card) => card.view)}</View>,
      }))} />
      {hasTestData && <T size={12} tone={color.faint} style={{ textAlign: 'center' }}>{t(app.foundPages.length ? 'Businesses on Huddle first, then samples.' : 'Sample businesses. New ones come first every 5 minutes.')}</T>}
    </View>
  );
}

const cardStyle = { flexGrow: 1, flexBasis: '46%', maxWidth: '50%', minHeight: 132, gap: 6, borderWidth: 1, borderColor: color.line } as const;

/** A real business: tapping opens a chat with its people; your own opens your page. */
function RealCard({ page }: { page: PublicPage }) {
  return (
    <Pressable role="button" onPress={() => app.set({ openPageID: page.id })}
      style={({ pressed }) => [styles.box, cardStyle, { opacity: pressed ? 0.7 : 1 }]}>
      <View style={styles.row}>
        {page.logo ? <Image source={{ uri: `data:image/jpeg;base64,${page.logo}` }} style={{ width: 36, height: 36, borderRadius: 18 }} /> : <Avatar name={page.name} size={36} />}
        <T size={12} tone={color.muted} numberOfLines={1} style={{ flex: 1 }}>{t(page.kind)}</T>
      </View>
      <T bold size={14} numberOfLines={2}>{page.name}</T>
      <T size={12} tone={color.soft} numberOfLines={2}>{page.about}</T>
      <T size={11} tone={color.faint}>{t(page.isMine ? 'Your business' : page.checked ? 'Checked by its website' : 'New on Huddle')}</T>
    </Pressable>
  );
}

function Card({ chat: { info } }: { chat: AnyBusinessChat }) {
  return (
    <Pressable role="button" onPress={() => app.set({ businessID: info.id })}
      style={({ pressed }) => [styles.box, cardStyle, { opacity: pressed ? 0.7 : 1 }]}>
      <View style={styles.row}>
        <Avatar name={info.name} size={36} />
        <T size={12} tone={color.muted} numberOfLines={1} style={{ flex: 1 }}>{t(info.kind)}</T>
      </View>
      <T bold size={14} numberOfLines={2}>{info.name}</T>
      <T size={12} tone={color.soft} numberOfLines={2}>{t(info.about, info.aboutValues)}</T>
    </Pressable>
  );
}

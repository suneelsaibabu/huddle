import { stickerOf } from '../core/stickers.ts';
import { useContext, useEffect, useRef, useState, type ComponentRef } from 'react';
import { Image, Pressable, ScrollView, StyleSheet, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { plainLine } from '../core/richText.ts';
import { WishesToSend } from './SavedDates.tsx';
import { app } from '../appModel.ts';
import { t } from '../core/language.ts';
import { languageRequestIn } from '../core/languageRequest.ts';
import { commandIn } from '../core/understand.ts';
import { findIn } from '../core/groups.ts';
import { timeLabel } from '../core/catalog.ts';
import { clockOf } from '../core/room.ts';
import type { ChatSession } from '../core/session.ts';
import { BusinessCards } from './BusinessCards.tsx';
import { MyBusinessRow, PageChatRows } from './RealBusiness.tsx';
import type { Update } from '../core/pages.ts';
import { BusinessRow } from './Business.tsx';
import { newsFeed } from '../core/listing.ts';
import { GroupRow } from './Groups.tsx';
import { isBusinessMatch } from './FindBusinesses.tsx';
import { AINote, ChatOptions } from './ChatOptions.tsx';
import { NotificationsOffNote } from './Calls.tsx';
import { Icon, type IconName } from '../ui/icons.tsx';
import { Avatar, Button, Metal, PlainButton, PrivateBox, RoundButton, SwipePages, T, TabBarSpace, Title, styles, dismissMode, useScrollToTop } from '../ui/kit.tsx';
import { color } from '../ui/theme.ts';

const filters = {
  All: () => true,
  Unread: (session: ChatSession) => session.unread > 0,
};
type ChatFilter = keyof typeof filters;
/** Businesses and groups have their own boxes in place of the chats. */
type Filter = ChatFilter | 'Updates' | 'Businesses' | 'Groups';
// Groups sit in All with every other chat, so they need no filter of their own.
const filterNames: Filter[] = ['All', 'Unread', 'Updates', 'Businesses'];

// Chats are a plain list, as in the design and other chat apps: no box around them, a thin line between rows.
const box = { marginHorizontal: 0 } as const;
const tallBox = { flexGrow: 1, minHeight: 240 } as const;

export function Chats() {
  const insets = useSafeAreaInsets();
  const barSpace = useContext(TabBarSpace);
  const listScroll = useRef<ComponentRef<typeof ScrollView>>(null);
  useScrollToTop('Chats', listScroll);
  const [filter, setFilter] = useState<Filter>('All');
  // Real posts from businesses this phone follows, from Huddle's server, when Updates is open.
  const [updates, setUpdates] = useState<Update[]>([]);
  // Friend chats, groups and friend requests, fresh each time Chats opens.
  useEffect(() => { void app.loadGroups(); void app.loadFriends(); }, []);
  useEffect(() => { if (filter === 'Updates') void app.aiServer?.updates().then(setUpdates).catch(() => {}); }, [filter]);
  const [search, setSearch] = useState('');
  const [optionsFor, setOptionsFor] = useState<ChatSession>();
  const query = search.trim().toLowerCase();
  const command = commandIn(search, app.language) ?? languageRequestIn(search);
  const archived = app.sessions.filter((session) => app.isArchived(session.id));
  // A search looks everywhere, so an archived chat can always be found.
  const chipRow = useRef<ComponentRef<typeof ScrollView>>(null);
  const chipLeft = useRef<Partial<Record<Filter, number>>>({});
  // A swipe can pick a filter that's off screen, so the row follows it.
  useEffect(() => { chipRow.current?.scrollTo({ x: Math.max(0, (chipLeft.current[filter] ?? 0) - 60), animated: true }); }, [filter]);
  const visible = query ? app.sessions.filter((session) => session.friendName.toLowerCase().includes(query))
    : app.showsArchived ? archived : app.sessions.filter((session) => !app.isArchived(session.id)).filter(filter === 'Businesses' || filter === 'Groups' || filter === 'Updates' ? filters.All : filters[filter]);
  const showsBox = !app.showsArchived && !query && (filter === 'Businesses' || filter === 'Groups' || filter === 'Updates');
  const findBusinesses = <LinkRow icon="search" title={t('Find businesses')} detail={t('Airlines, hotels, restaurants, stores')} onPress={() => app.set({ findsBusinesses: true })} />;
  const communityGroups = <LinkRow icon="together" title={t('Find groups')} detail={t('Travel, students, neighbors, jobs, hobbies and more')} onPress={() => app.openGroupPage({ name: 'find' })} />;
  const askAI = () => { if (app.runChatCommand(search)) setSearch(''); };

  return (
    <View style={{ flex: 1 }}>
      {/* The chat list stays plain: matte black like the other tabs, no drawings. The drawings are only inside a chat. */}
      <View aria-hidden style={[StyleSheet.absoluteFill, { backgroundColor: color.black, pointerEvents: 'none' }]} />
      <ScrollView ref={listScroll} keyboardDismissMode={dismissMode} keyboardShouldPersistTaps="handled" contentContainerStyle={{ flexGrow: 1, paddingTop: insets.top + 16, paddingBottom: barSpace + 24, paddingHorizontal: 20, gap: 14 }}>
        <View style={[styles.row, { justifyContent: 'space-between' }]}>
          {app.showsArchived ? (
            <View style={[styles.row, { gap: 12 }]}>
              <RoundButton icon="back" label="Back to all chats" onPress={() => app.set({ showsArchived: false, note: undefined })} />
              <Title size={24}>{t('Archived')}</Title>
            </View>
          ) : <Title tone={color.white}>Huddle</Title>}
          <View style={[styles.row, { gap: 10 }]}>
          <RoundButton icon="together" label="Create a group" onPress={() => app.openGroupPage({ name: 'create' })} />
          <View>
            <RoundButton icon="compose" label="New chat" finish="silver" onPress={() => app.openGroupPage({ name: 'new-chat' })} />
            {!!app.friends?.incoming.length && <View pointerEvents="none" style={[styles.center, { position: 'absolute', top: -2, right: -2, minWidth: 20, height: 20, borderRadius: 10, paddingHorizontal: 5, backgroundColor: color.danger }]}><T bold size={11}>{String(app.friends.incoming.length)}</T></View>}
          </View>
          </View>
        </View>
        <View style={[styles.row, { height: 46, paddingHorizontal: 14, borderRadius: 14, borderWidth: 1, borderColor: color.line, backgroundColor: color.field }]}>
          <Icon name="search" size={18} color={color.muted} />
          <TextInput accessibilityLabel={t('Search chats')} placeholder={t('Search, or ask where a chat is')} placeholderTextColor={color.faint} value={search} onChangeText={setSearch} onSubmitEditing={askAI}
            keyboardAppearance="dark" style={{ flex: 1, minWidth: 0, height: 44, color: color.white, fontSize: 16 }} />
        </View>
        {command && (
          <PrivateBox>
            <View style={styles.row}>
              <T size={14} tone={color.soft} style={{ flex: 1 }}>{t('AI can help with that.')}</T>
              <Button small label="Ask AI" onPress={askAI} />
            </View>
          </PrivateBox>
        )}
        <AINote />
        <NotificationsOffNote />
        {/* One row that scrolls sideways, as in other chat apps, instead of wrapping onto a second line. */}
        {!app.showsArchived && !query && (
          <ScrollView ref={chipRow} horizontal showsHorizontalScrollIndicator={false} style={{ marginHorizontal: -20, flexGrow: 0 }} contentContainerStyle={{ gap: 8, paddingHorizontal: 20 }}>
            {filterNames.map((name) => (
              <Pressable key={name} role="button" aria-selected={filter === name} onPress={() => setFilter(name)} onLayout={(event) => { chipLeft.current[name] = event.nativeEvent.layout.x; }}
                style={[styles.chip, filter === name && { borderColor: color.silverLine }]}>
                {filter === name && <Metal finish="silver" />}
                <T bold size={13} tone={filter === name ? color.ink : color.soft}>{t(name)}</T>
              </Pressable>
            ))}
          </ScrollView>
        )}
        {!app.showsArchived && <View style={{ marginHorizontal: -16 }}><WishesToSend /></View>}
        {/* Swiping sideways anywhere below the filters, edge to edge, slides to the next or previous filter. */}
        <SwipePages enabled={!app.showsArchived && !query} style={{ flexGrow: 1, gap: 14, marginHorizontal: -20, paddingHorizontal: 20 }} onSwipe={(by) => {
          // Right to left goes on to the next filter; after the last it comes back round to All, and left to right goes back.
          const count = filterNames.length;
          setFilter(filterNames[(filterNames.indexOf(filter) + by + count) % count]!);
        }}>
        {!showsBox && <View style={[box, tallBox]}>
          {archived.length > 0 && !app.showsArchived && !query && (
            <Pressable role="button" onPress={() => app.set({ showsArchived: true, note: undefined })} style={[styles.row, { gap: 12, minHeight: 48 }]}>
              <View style={[styles.center, { width: 52 }]}><Icon name="archive" color={color.muted} /></View>
              <T bold size={15} tone={color.soft} style={{ flex: 1 }}>{t('Archived')}</T>
              <T size={13} tone={color.muted}>{archived.length}</T>
            </Pressable>
          )}
          {!app.showsArchived && filter === 'All' && (!query || t('Message yourself').toLowerCase().includes(query.toLowerCase()) || 'you'.startsWith(query.toLowerCase())) && <SelfRow />}
          {!app.showsArchived && (filter === 'All' || filter === 'Unread') && <PageChatRows query={query} onlyUnread={filter === 'Unread'} />}
          {/* Chats with friends and groups together, newest first, as in other chat apps. Groups also have their own filter. */}
          {!app.showsArchived && (filter === 'All' || filter === 'Unread') && app.myGroups.filter((group) => !group.isSelf && (filter === 'All' || !!group.unread) && (!query || group.name.toLowerCase().includes(query.toLowerCase())))
            .map((group) => <GroupRow key={group.id} group={group} />)}
          {visible.map((session) => <Row key={session.id} session={session} showOptions={() => setOptionsFor(session)} />)}
          {!visible.length && !app.pageChats.length && !app.myGroups.some((group) => group.isDirect) && !app.aiServer && !command && <T tone={color.muted} style={{ textAlign: 'center', paddingVertical: 32 }}>{t('No chats here')}</T>}
        </View>}
        {!app.showsArchived && !!query && (
          <>
            <T bold size={13} tone={color.muted} style={{ alignSelf: 'flex-start', backgroundColor: color.wallpaper, paddingHorizontal: 6 }}>{t('Businesses and groups')}</T>
            <View style={[box, { marginTop: -6, marginBottom: 16, paddingVertical: 0 }]}>
              {app.businesses.filter((chat) => isBusinessMatch(chat.info, query)).map((chat) => <BusinessRow key={chat.info.id} chat={chat} />)}
              {query.length > 1 && findIn(app.myGroups, query).slice(0, 4).map((group) => <GroupRow key={group.id} group={group} />)}
              {findBusinesses}
              {communityGroups}
            </View>
          </>
        )}
        {showsBox && filter === 'Businesses' && (
          <View style={[box, tallBox]}>
            <BusinessCards />
            <MyBusinessRow />
            <PageChatRows />
            {app.businesses.filter((chat) => chat.hasStarted || app.follows.includes(chat.info.id)).map((chat) => <BusinessRow key={chat.info.id} chat={chat} />)}
            {findBusinesses}
          </View>
        )}
        {/* Notices from businesses, such as a new menu item or an offer. They're only to read, so there's no reply box. */}
        {showsBox && filter === 'Updates' && (
          <View style={[box, tallBox]}>
            {updates.map((update) => (
              <Pressable key={update.id} role="button" accessibilityHint={t('Opens the business’s page')} onPress={() => app.set({ openPageID: update.page })}
                style={({ pressed }) => [styles.row, styles.divider, { gap: 12, paddingVertical: 12, alignItems: 'flex-start', opacity: pressed ? 0.7 : 1 }]}>
                {update.logo ? <Image source={{ uri: update.logo.startsWith('data:') ? update.logo : `data:image/jpeg;base64,${update.logo}` }} accessibilityIgnoresInvertColors style={{ width: 52, height: 52, borderRadius: 26 }} />
                  : <Avatar name={update.name} size={52} />}
                <View style={{ flex: 1, gap: 4 }}>
                  <View style={styles.row}>
                    <T bold size={16} style={{ flex: 1 }} numberOfLines={1}>{update.name}</T>
                    <T size={12} tone={color.faint}>{timeLabel(update.at)}</T>
                  </View>
                  <T size={14} tone={color.soft}>{update.text}</T>
                  {update.picture && <Image source={{ uri: `data:image/jpeg;base64,${update.picture}` }} accessibilityLabel={t('Post photo')} style={{ width: '100%', aspectRatio: 1.6, borderRadius: 12 }} />}
                </View>
              </Pressable>
            ))}
            {newsFeed(app.listings).map(({ news, listing, chatID }) => (
              <Pressable key={`${listing.id}-${news.id}`} role="button" accessibilityHint={t('Opens the business’s page')} onPress={() => app.set({ businessID: chatID, showsBusinessPage: true })}
                style={({ pressed }) => [styles.row, styles.divider, { gap: 12, paddingVertical: 12, alignItems: 'flex-start', opacity: pressed ? 0.7 : 1 }]}>
                <View style={[styles.center, { width: 52, height: 52, borderRadius: 26, borderWidth: 1, borderColor: color.graphiteLine, backgroundColor: color.surface }]}>
                  <Icon name={news.kind === 'Offer' ? 'sparkle' : 'status'} size={20} color={color.bright} />
                </View>
                <View style={{ flex: 1, gap: 2 }}>
                  <View style={styles.row}>
                    <T bold size={16} style={{ flex: 1 }} numberOfLines={1}>{listing.name}</T>
                    <T size={12} tone={color.faint}>{timeLabel(news.at)}</T>
                  </View>
                  <T bold size={12} tone={color.soft}>{t(news.kind)}{app.follows.includes(chatID) ? '' : ` · ${t('Sample')}`}</T>
                  <T size={14} tone={color.muted} numberOfLines={2}>{news.text}</T>
                </View>
              </Pressable>
            ))}
            {!newsFeed(app.listings).length && !updates.length && <T tone={color.muted} style={{ textAlign: 'center', paddingVertical: 32 }}>{t('Follow businesses to get their updates here.')}</T>}
            <T size={12} tone={color.faint} style={{ textAlign: 'center', paddingVertical: 12 }}>{t('Updates from businesses you follow: new menu items, offers and news. There’s nothing to reply to.')}</T>
          </View>
        )}
        {showsBox && filter === 'Groups' && (
          <View style={[box, tallBox, { gap: 4 }]}>
            <View style={{ gap: 8, paddingTop: 10, paddingBottom: 4 }}>
              <Button small label="Find groups" icon="search" onPress={() => app.openGroupPage({ name: 'find' })} />
              <View style={[styles.row, { gap: 8 }]}>
                <Button small label="Create a group" icon="plus" finish="graphite" onPress={() => app.openGroupPage({ name: 'create' })} style={{ flex: 1 }} />
                <Button small label="Join with a code" finish="graphite" onPress={() => app.openGroupPage({ name: 'join' })} style={{ flex: 1 }} />
              </View>
            </View>
            {app.myGroups.some((group) => !group.isDirect) ? app.myGroups.filter((group) => !group.isDirect).map((group) => <GroupRow key={group.id} group={group} />) : (
              <View style={{ alignItems: 'center', gap: 8, paddingVertical: 28 }}>
                <Icon name="together" size={30} color={color.soft} />
                <T bold size={16}>{t('Find a group or start one')}</T>
                <T size={14} tone={color.muted} style={{ textAlign: 'center' }}>{t('Chat with people who share what you care about: travel, students, neighbors, jobs, hobbies and more.')}</T>
              </View>
            )}
          </View>
        )}
        </SwipePages>
      </ScrollView>
      {optionsFor && <ChatOptions session={optionsFor} close={() => setOptionsFor(undefined)} />}
    </View>
  );
}

function LinkRow({ icon, title, detail, onPress }: { icon: IconName; title: string; detail: string; onPress: () => void }) {
  return (
    <Pressable role="button" onPress={onPress} style={[styles.row, { gap: 12, minHeight: 56 }]}>
      <View style={[styles.center, { width: 52 }]}><Icon name={icon} color={color.muted} /></View>
      <View style={{ flex: 1 }}>
        <T bold size={15}>{title}</T>
        <T size={13} tone={color.muted}>{detail}</T>
      </View>
      <Icon name="next" size={16} color={color.faint} />
    </Pressable>
  );
}

function preview(session: ChatSession): string {
  if (app.hidesPreviews) return t('Message hidden');
  const body = session.room.messages[session.room.messages.length - 1]?.body;
  if (!body) return 'Live room';
  if (body.kind === 'doc') return t('Shared a doc');
  if (body.kind === 'docUpdate') return t(body.byAI ? 'Saved AI’s changes to a doc' : 'Edited a doc');
  if (body.kind === 'place') return body.place.name;
  if (body.kind === 'event') return body.event.name;
  if (body.kind === 'voice') return `${t('Voice message')} · ${clockOf(body.seconds)}`;
  if (body.kind === 'location') return `📍 ${t(body.liveUntil ? 'Live location' : 'Location')}`;
  if (body.kind === 'photo') return t('Photo');
  if (body.kind === 'file') return `📄 ${body.name}`;
  if (body.kind === 'sticker') return `${stickerOf(body.sticker)?.emoji ?? ''} ${t('Sticker')}`;
  if (body.kind === 'gif') return t('GIF');
  if (body.kind === 'poll') return `${t('Poll')}: ${session.room.polls?.find((poll) => poll.id === body.pollID)?.question ?? ''}`;
  if (body.kind === 'text' || body.kind === 'sharedAnswer') {
    const line = plainLine(body.text);
    return line === 'Code' || line === 'Table' ? t(line) : line;
  }
  return body.kind === 'notice' ? t(body.text) : '';
}

function Row({ session, showOptions }: { session: ChatSession; showOptions: () => void }) {
  const isMuted = app.isMuted(session.id);
  const last = session.room.messages[session.room.messages.length - 1];
  return (
    <View style={[styles.row, styles.divider]}>
    <Pressable role="button" onPress={() => app.openChat(session)} onLongPress={showOptions} style={({ pressed }) => [styles.row, { flex: 1, minWidth: 0, gap: 12, paddingVertical: 10, opacity: pressed ? 0.7 : 1 }]}>
      <Avatar name={session.friendName} />
      <View style={{ flex: 1, gap: 2 }}>
        <View style={styles.row}>
          <T bold size={16}>{session.friendName}</T>
          {session.isDemo && <T size={11} tone={color.soft} style={{ borderWidth: 1, borderColor: color.lineStrong, borderRadius: 10, paddingHorizontal: 7 }}>Demo</T>}
          {isMuted && <View accessibilityLabel="Muted"><Icon name="muted" size={14} color={color.muted} /></View>}
          {app.isArchived(session.id) && !app.showsArchived && <T size={12} tone={color.muted}>{t('Archived')}</T>}
          <T size={12} tone={color.faint} style={{ marginLeft: 'auto' }}>{last && timeLabel(last.sentAt)}</T>
        </View>
        <View style={styles.row}>
          <T size={14} tone={color.muted} numberOfLines={1} style={{ flex: 1 }}>{preview(session)}</T>
          {session.unread > 0 && (
            <View accessibilityLabel={`${session.unread} unread`} style={[styles.center, { minWidth: 22, height: 22, paddingHorizontal: 6, borderRadius: 11, overflow: 'hidden' }]}>
              <Metal finish={isMuted ? 'graphite' : 'silver'} />
              <T bold size={12} tone={isMuted ? color.soft : color.ink}>{session.unread}</T>
            </View>
          )}
        </View>
      </View>
    </Pressable>
    <PlainButton icon="more" label={`Options for ${session.friendName}`} tone={color.muted} onPress={showOptions} style={{ marginRight: -10 }} />
    </View>
  );
}

/** Message yourself, pinned at the top of Chats: notes, documents, photos and links that only you see. */
function SelfRow() {
  const [problem, setProblem] = useState<string>();
  if (!app.aiServer || !app.profile) return null;
  const chat = app.selfChat;
  const last = chat?.last;
  return (
    <Pressable role="button" accessibilityLabel={t('Message yourself')} onPress={() => void app.openSelfChat().then(setProblem)}
      style={({ pressed }) => [styles.row, styles.divider, { gap: 12, paddingVertical: 10, opacity: pressed ? 0.7 : 1 }]}>
      <Avatar name={app.profile.name} isMe size={52} />
      <View style={{ flex: 1, gap: 2, minWidth: 0 }}>
        <T bold size={16} numberOfLines={1}>{t('You')}</T>
        <T size={14} tone={problem ? color.dangerText : color.muted} numberOfLines={1}>{problem ? t(problem) : last ? last.text : t('Notes, documents and links, only for you')}</T>
      </View>
    </Pressable>
  );
}

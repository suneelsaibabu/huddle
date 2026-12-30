// A friend's page, opened by tapping their name at the top of a chat, as in WhatsApp: their name and calls, a search of the
// chat, AI's summary of it, and the photos, documents and links shared in it.
import { useState } from 'react';
import { Image, Linking, Pressable, ScrollView, TextInput, View } from 'react-native';
import { Modal } from '../ui/Modal.tsx';
import { SafeAreaProvider, useSafeAreaInsets } from 'react-native-safe-area-context';
import { app } from '../appModel.ts';
import { timeLabel } from '../core/catalog.ts';
import { t } from '../core/language.ts';
import { linksIn, searchMessages, type ChatMessage } from '../core/room.ts';
import type { ChatSession } from '../core/session.ts';
import { Icon, type IconName } from '../ui/icons.tsx';
import { Avatar, Choice, PlainButton, T, styles } from '../ui/kit.tsx';
import { RichText } from '../ui/RichText.tsx';
import { color } from '../ui/theme.ts';
import { FullPhoto } from './MediaBubbles.tsx';

const card = { borderRadius: 14, backgroundColor: '#1C1C1E', overflow: 'hidden' } as const;
const dayOf = (at: number) => new Date(at).toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
type Shelf = 'media' | 'docs' | 'links';

export function ChatInfo({ session, close }: { session: ChatSession; close: () => void }) {
  const insets = useSafeAreaInsets();
  const [query, setQuery] = useState('');
  const [shelf, setShelf] = useState<Shelf>('media');
  const [photo, setPhoto] = useState<string>();
  const photos = session.room.messages.flatMap((message) => (message.body.kind === 'photo' ? [{ id: message.id, uri: `data:image/jpeg;base64,${message.body.image}` }] : [])).reverse();
  const docs = [...(session.room.docs ?? [])].sort((a, b) => b.updatedAt - a.updatedAt);
  const links = linksIn(session.room);
  const found = searchMessages(session.room, query, session.voiceTexts);
  const { summary } = session;
  const who = (id: string) => (id === session.me ? t('You') : session.friendName);
  // A message picked in search: back to the chat, at that message.
  const jump = (message: ChatMessage) => { session.jumpTo(message.id); close(); };
  const call = (isVideo: boolean) => { close(); app.set({ call: { session, name: session.friendName, isVideo } }); };
  const shelves: [Shelf, string, number][] = [['media', 'Media', photos.length], ['docs', 'Docs', docs.length], ['links', 'Links', links.length]];

  return (
    <View style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, backgroundColor: color.black }}>
      <View style={[styles.row, { paddingTop: insets.top + 4, paddingHorizontal: 4, paddingBottom: 6 }]}>
        <PlainButton icon="back" label="Back to the chat" onPress={close} />
        <T bold size={17} style={{ flex: 1, textAlign: 'center', marginRight: 40 }}>{t('Contact info')}</T>
      </View>
      <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ padding: 16, paddingBottom: insets.bottom + 30, gap: 18 }}>
        <View style={{ alignItems: 'center', gap: 6 }}>
          <Avatar name={session.friendName} size={96} />
          <T bold size={24} numberOfLines={1}>{session.friendName}</T>
          <T size={14} tone={color.muted}>{session.offline ? t('not connected') : session.friend ? t('online') : t('waiting to join')}</T>
        </View>
        <View style={[styles.row, { gap: 10 }]}>
          <Action icon="phone" label="Audio" onPress={() => call(false)} />
          <Action icon="video" label="Video" onPress={() => call(true)} />
          <Action icon="sparkle" label="Summary" onPress={() => void session.summarizeChat()} />
        </View>

        {/* Search the chat: every word typed must be in the message. */}
        <View style={[styles.row, { gap: 8, height: 42, paddingHorizontal: 12, borderRadius: 12, backgroundColor: '#1C1C1E' }]}>
          <Icon name="search" size={16} color={color.muted} />
          <TextInput value={query} onChangeText={setQuery} placeholder={t('Search this chat')} placeholderTextColor={color.faint} accessibilityLabel={t('Search this chat')}
            returnKeyType="search" keyboardAppearance="dark" style={{ flex: 1, fontSize: 16, color: color.white, paddingVertical: 0 }} />
          {!!query && <Pressable role="button" accessibilityLabel={t('Clear search')} hitSlop={10} onPress={() => setQuery('')}><Icon name="close" size={15} color={color.muted} /></Pressable>}
        </View>
        {!!query.trim() && (
          <View style={card}>
            {found.length ? found.slice(0, 40).map((message, i) => {
              const body = message.body;
              const text = body.kind === 'text' || body.kind === 'sharedAnswer' ? body.text : session.voiceTexts[message.id]?.text ?? '';
              return (
                <Pressable key={message.id} role="button" onPress={() => jump(message)}
                  style={({ pressed }) => ({ padding: 12, gap: 3, backgroundColor: pressed ? '#2C2C2E' : undefined, borderTopWidth: i ? 1 : 0, borderColor: '#2C2C2E' })}>
                  <View style={[styles.row, { gap: 6 }]}>
                    <T bold size={13} tone={color.soft} style={{ flex: 1 }} numberOfLines={1}>{who(message.sender)}</T>
                    <T size={12} tone={color.muted}>{`${dayOf(message.sentAt)} · ${timeLabel(message.sentAt)}`}</T>
                  </View>
                  <T size={15} numberOfLines={2}>{text}</T>
                </Pressable>
              );
            }) : <T size={14} tone={color.muted} style={{ padding: 12 }}>{t('No messages with “{query}”.', { query: query.trim() })}</T>}
          </View>
        )}

        {/* AI's summary of the chat, after a tap on Summary. */}
        {!!(summary.text || summary.isLoading || summary.problem) && (
          <View style={[card, { padding: 14, gap: 8 }]}>
            <View style={[styles.row, { gap: 6 }]}><Icon name="sparkle" size={14} color={color.accent} /><T bold size={13} tone={color.accent}>{t('AI summary')}</T></View>
            {summary.isLoading ? <T size={14} tone={color.muted}>{t('Summing up the chat…')}</T>
              : summary.problem ? <T size={14} tone={color.muted}>{summary.problem}</T>
              : <RichText text={summary.text ?? ''} size={15} />}
          </View>
        )}

        {/* Media, docs and links shared here, as in WhatsApp. */}
        <View style={{ gap: 10 }}>
          <View style={[styles.row, { gap: 6 }]}>
            {shelves.map(([key, label, count]) => (
              <Pressable key={key} role="tab" aria-selected={shelf === key} onPress={() => setShelf(key)}
                style={{ flex: 1, height: 34, borderRadius: 17, alignItems: 'center', justifyContent: 'center', backgroundColor: shelf === key ? '#3A3A3C' : '#1C1C1E' }}>
                <T bold size={13} tone={shelf === key ? color.white : color.muted}>{`${t(label)} ${count}`}</T>
              </Pressable>
            ))}
          </View>
          {shelf === 'media' && (photos.length ? (
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 3 }}>
              {photos.map((item) => (
                <Pressable key={item.id} role="button" accessibilityLabel={t('Photo')} onPress={() => setPhoto(item.uri)} style={{ width: '32.6%', aspectRatio: 1 }}>
                  <Image source={{ uri: item.uri }} style={{ width: '100%', height: '100%', borderRadius: 4 }} resizeMode="cover" />
                </Pressable>
              ))}
            </View>
          ) : <Empty text="No photos shared yet." />)}
          {shelf === 'docs' && (docs.length ? (
            <View style={card}>
              {docs.map((doc, i) => (
                <Pressable key={doc.id} role="button" onPress={() => { close(); session.showDoc(doc.id); }}
                  style={({ pressed }) => [styles.row, { gap: 12, padding: 12, backgroundColor: pressed ? '#2C2C2E' : undefined, borderTopWidth: i ? 1 : 0, borderColor: '#2C2C2E' }]}>
                  <Icon name={doc.kind === 'sheet' ? 'sheet' : 'doc'} size={22} color={color.soft} />
                  <View style={{ flex: 1, gap: 2 }}>
                    <T bold size={15} numberOfLines={1}>{doc.title || doc.fileName || t('Document')}</T>
                    <T size={12} tone={color.muted}>{`${who(doc.sharedBy)} · ${dayOf(doc.updatedAt)}`}</T>
                  </View>
                  <Icon name="next" size={14} color={color.muted} />
                </Pressable>
              ))}
            </View>
          ) : <Empty text="No documents shared yet." />)}
          {shelf === 'links' && (links.length ? (
            <View style={card}>
              {links.map((link, i) => (
                <Pressable key={link.url} role="link" onPress={() => void Linking.openURL(link.url)}
                  style={({ pressed }) => [styles.row, { gap: 12, padding: 12, backgroundColor: pressed ? '#2C2C2E' : undefined, borderTopWidth: i ? 1 : 0, borderColor: '#2C2C2E' }]}>
                  <Icon name="globe" size={20} color={color.soft} />
                  <View style={{ flex: 1, gap: 2 }}>
                    <T size={15} tone={color.accent} numberOfLines={1}>{link.url.replace(/^https?:\/\/(www\.)?/, '')}</T>
                    <T size={12} tone={color.muted}>{dayOf(link.sentAt)}</T>
                  </View>
                </Pressable>
              ))}
            </View>
          ) : <Empty text="No links shared yet." />)}
        </View>

        <View style={[card, { paddingHorizontal: 16 }]}>
          <Choice label={t('Mute this chat')} value={app.isMuted(session.id)} onChange={(isOn) => app.mute(session.id, isOn ? 'always' : undefined)} />
          <Choice isLast label={t('My messages on the left')} value={app.myMessagesLeft} onChange={(isOn) => app.setMyMessagesLeft(isOn)} />
        </View>
      </ScrollView>
      {!!photo && (
        <Modal visible animationType="fade" presentationStyle="fullScreen" onRequestClose={() => setPhoto(undefined)} statusBarTranslucent>
          <SafeAreaProvider><FullPhoto uri={photo} close={() => setPhoto(undefined)} /></SafeAreaProvider>
        </Modal>
      )}
    </View>
  );
}

function Action({ icon, label, onPress }: { icon: IconName; label: string; onPress: () => void }) {
  return (
    <Pressable role="button" accessibilityLabel={t(label)} onPress={onPress}
      style={({ pressed }) => ({ flex: 1, alignItems: 'center', gap: 6, paddingVertical: 12, borderRadius: 14, backgroundColor: pressed ? '#2C2C2E' : '#1C1C1E' })}>
      <Icon name={icon} size={20} color={color.white} />
      <T bold size={13}>{t(label)}</T>
    </Pressable>
  );
}

const Empty = ({ text }: { text: string }) => <T size={14} tone={color.muted} style={{ padding: 12 }}>{t(text)}</T>;

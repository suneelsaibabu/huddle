import { useScreenSize } from '../ui/screenSize.ts';
import { sizeText } from '../groupFiles.ts';
import { FileBadge, openFile } from './FileViewer';
import { StickerArt, GifView } from './StickerPicker.tsx';
import { stickerOf } from '../core/stickers.ts';
import { DictateButton } from './Dictate.tsx';
import { localeOf, nameOf, t, translate, type Values } from '../core/language.ts';
import { languageOf } from '../core/understand.ts';
import { useEffect, useRef, useState, type ComponentRef } from 'react';
import { Keyboard, Pressable, ScrollView, TextInput, View } from 'react-native';
import { Modal } from '../ui/Modal.tsx';
import { columnWidths, segmentsOf, textOf, type Segment } from '../core/richText.ts';
import * as Clipboard from 'expo-clipboard';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { linked, MessageText, RichText } from '../ui/RichText.tsx';

import { PollCard } from './Polls.tsx';
import { LiveMoviesCard } from './LiveMoviesCard.tsx';
import { hasShape, isLong, isWide } from '../core/richText.ts';
import { ChangeAnswer } from '../ui/ChangeAnswer.tsx';
import { app } from '../appModel.ts';
import { spellingFix } from '../core/assistant.ts';
import { timeLabel } from '../core/catalog.ts';
import { pickupLabel, uberLink } from '../core/rides.ts';
import { editableMs, findDoc, isSeen, shortName, type ChatMessage } from '../core/room.ts';
import { sizeLabel } from '../core/docs.ts';
import type { ChatSession } from '../core/session.ts';
import { Icon } from '../ui/icons.tsx';
import { keyboardHold, Avatar, Button, Metal, PlainButton, PrivateBox, T, Wallpaper, styles, KeyboardScreen, dismissMode, useKeyboardShown } from '../ui/kit.tsx';
import { color } from '../ui/theme.ts';
import { AIWave } from '../ui/AIWave.tsx';
import { AILeft } from '../ui/AIMeter.tsx';
import { Composer } from './Composer.tsx';
import { ChatInfo } from './ChatInfo.tsx';
import { LocationBubble, ShareLocation } from './LocationBubble.tsx';
import { AINote } from './ChatOptions.tsx';
import { AppLink } from './HandOff.tsx';
import { EventDetails } from './EventCard.tsx';
import { PlaceDetails, placesOver } from './PlaceCard.tsx';
import { DocView } from './DocView.tsx';
import { PhotoBubble, VoiceNoteBubble } from './MediaBubbles.tsx';

const isSameDay = (a: number, b: number) => new Date(a).toDateString() === new Date(b).toDateString();
const chatDay = (at: number) => (isSameDay(at, Date.now()) ? t('Today')
  : new Date(at).toLocaleDateString(localeOf(app.language), { weekday: 'short', month: 'short', day: 'numeric', ...(new Date(at).getFullYear() !== new Date().getFullYear() && { year: 'numeric' }) }));

/** The chat, with private AI just above the message box. */
export function Chat({ session }: { session: ChatSession }) {
  const insets = useSafeAreaInsets();
  const scroll = useRef<ComponentRef<typeof ScrollView>>(null);
  const [, setTyping] = useState(false);
  const { width } = useScreenSize();

  useEffect(() => {
    session.setOpen(true);
    return () => session.setOpen(false);
  }, [session]);

  const [showsInfo, setShowsInfo] = useState(false);
  // Where each message sits in the list, so a reply's quote or a search result can scroll straight to it, and flash it.
  const tops = useRef<Record<string, number>>({});
  // The message jumped to stays lit for a moment.
  const flashID = session.jumpToID;
  useEffect(() => {
    if (!flashID) return;
    const y = tops.current[flashID];
    if (y !== undefined) scroll.current?.scrollTo({ y: Math.max(0, y - 80), animated: true });
    const timer = setTimeout(() => session.jumpTo(undefined), 1200);
    return () => clearTimeout(timer);
  }, [flashID, session]);
  // The person's newest message, for the line at the bottom saying whether the friend has seen it.
  const newestMine = [...session.room.messages].reverse().find((message) => message.sender === session.me);
  return (
    <KeyboardScreen>
      <Wallpaper doodles={app.chatDoodles} />
      {/* The top bar: the back arrow, then the friend's picture, name, video and call in one rounded bar, the same shape as the message box. */}
      <View style={{ paddingTop: insets.top + 6, paddingLeft: 4, paddingRight: 10, paddingBottom: 8, gap: 4, flexDirection: 'row', alignItems: 'center' }}>
        <PlainButton icon="back" label="Back to chats" onPress={() => app.set({ openChatID: undefined })} style={{ minWidth: 36 }} />
        <View style={{ flex: 1, minWidth: 0, height: 54, flexDirection: 'row', alignItems: 'center', paddingLeft: 6, paddingRight: 4, borderRadius: 27,
          backgroundColor: color.surface, borderWidth: 1, borderColor: color.edge }}>
          {/* Tapping the friend's picture or name opens their page: search, summary, and what's been shared. */}
          <Pressable role="button" accessibilityLabel={t('Contact info for {who}', { who: session.friendName })} onPress={() => setShowsInfo(true)}
            style={({ pressed }) => ({ flex: 1, minWidth: 0, height: '100%', flexDirection: 'row', alignItems: 'center', opacity: pressed ? 0.7 : 1 })}>
            {width >= 340 && <Avatar name={session.friendName} size={40} />}
            <View style={{ flex: 1, minWidth: 0, marginLeft: 10, gap: 1 }}>
              <View style={[styles.row, { gap: 5 }]}>
                <T bold size={16} numberOfLines={1} style={{ flexShrink: 1 }}>{shortName(session.friendName, 14)}</T>
                {app.isMuted(session.id) && <View accessibilityLabel={t('Muted')}><Icon name="muted" size={14} color={color.muted} /></View>}
              </View>
              <T size={12} tone={color.muted} numberOfLines={1}>{session.offline ? t('not connected') : session.friend ? t('online') : t('waiting to join')}</T>
            </View>
          </Pressable>
          <PlainButton icon="video" label="Video call" onPress={() => app.set({ call: { session, name: session.friendName, isVideo: true } })} style={{ minWidth: 42 }} />
          <PlainButton icon="phone" label="Voice call" onPress={() => app.set({ call: { session, name: session.friendName, isVideo: false } })} style={{ minWidth: 42 }} />
        </View>
      </View>
      {!!session.offline && <Banner text={`Not connected: ${session.offline}`} />}
      {!!session.sendProblem && <Banner text={`Not sent: ${session.sendProblem}`} onClose={() => session.clearProblem()} />}

      {session.missed >= catchUpAfter && !session.hasPanel && (
        <Pressable role="button" onPress={() => void session.catchUp()} style={[styles.chip, { alignSelf: 'center', marginTop: 8, flexDirection: 'row', alignItems: 'center', gap: 6 }]}>
          <Icon name="sparkle" size={14} color={color.bright} />
          <T bold size={13}>{t('Catch me up · {count} new', { count: session.missed })}</T>
        </Pressable>
      )}

      <ScrollView keyboardDismissMode={session.editingID ? 'none' : dismissMode} ref={scroll} style={{ flex: 1, minHeight: 76 }} contentContainerStyle={{ padding: 14, gap: 8, flexGrow: 1, justifyContent: 'flex-end' }}
        keyboardShouldPersistTaps="handled" onContentSizeChange={() => { if (!session.editingID) scroll.current?.scrollToEnd({ animated: true }); }}
        onLayout={() => scroll.current?.scrollToEnd({ animated: false })}>
        {!session.friend && <T size={13} tone={color.muted} style={{ textAlign: 'center' }}>Ask your friend to join with the same room code.</T>}
        {session.room.messages.flatMap((message, i, all) => [
          ...(!i || !isSameDay(all[i - 1].sentAt, message.sentAt) ? [<T key={`day-${message.id}`} size={12} tone={color.muted} style={{ alignSelf: 'center', paddingHorizontal: 12, paddingVertical: 4, borderRadius: 999, overflow: 'hidden', backgroundColor: color.surface }}>{chatDay(message.sentAt)}</T>] : []),
          <View key={message.id} onLayout={(event) => { tops.current[message.id] = event.nativeEvent.layout.y; }}
            style={flashID === message.id ? { borderRadius: 18, backgroundColor: '#FFFFFF14' } : undefined}>
            <Bubble session={session} message={message} isMine={message.sender === session.me} scrollTo={(y) => scroll.current?.scrollTo({ y, animated: true })} />
          </View>,
          // Right under the person's own newest message: when the friend saw it.
          ...(message.id === newestMine?.id ? [<SeenLine key={`seen-${message.id}`} session={session} message={message} />] : []),
        ])}
      </ScrollView>

      {!!app.note && <View style={{ paddingHorizontal: 12, paddingBottom: 8 }}><AINote /></View>}
      {/* While a message is edited in its bubble, the bubble gets the room. */}
      {!session.editingID && <AIPanel session={session} />}
      {!session.editingID && <Composer key={session.id} session={session} setTyping={setTyping} />}
      <DocView session={session} />
      {showsInfo && <ChatInfo session={session} close={() => setShowsInfo(false)} />}
      {session.isSharingLocation && <ShareLocation session={session} />}
    </KeyboardScreen>
  );
}

function Banner({ text, onClose }: { text: string; onClose?: () => void }) {
  return (
    <View role="alert" style={[styles.row, { paddingHorizontal: 14, paddingVertical: 6, backgroundColor: color.surface }]}>
      <T size={13} tone={color.soft} style={{ flex: 1 }}>{text}</T>
      {onClose && <PlainButton icon="close" label="Dismiss" onPress={onClose} />}
    </View>
  );
}

/** A friend's message in another language, shown in this person's own language too: by itself when they turned that on, or on a tap. */
function Translation({ session, id, text }: { session: ChatSession; id: string; text: string }) {
  const isOther = languageOf(text, app.language) !== app.language;
  const found = session.translations[id];
  useEffect(() => { if (isOther && app.translatesChats && !found) void session.translate(id, nameOf(app.language)); }, [id, isOther, found, session]);
  if (!isOther) return null;
  if (!found) return <PlainButton text={t('Translate')} label={t('Translate this message')} tone={color.muted} onPress={() => void session.translate(id, nameOf(app.language))} />;
  return (
    <View style={{ gap: 2, borderTopWidth: 1, borderColor: color.line, paddingTop: 4, marginTop: 2 }}>
      <T size={11} tone={color.muted}>{t(found.isLoading ? 'Translating…' : found.problem ?? 'Translated')}</T>
      {!!found.text && <T selectable size={14} tone={color.soft}>{found.text}</T>}
    </View>
  );
}

/** What was said in a voice message, in any language, with a translation into this person's language when it's another. */
function VoiceText({ session, id, isMine }: { session: ChatSession; id: string; isMine: boolean }) {
  const heard = session.voiceTexts[id];
  useEffect(() => { if (!isMine && app.translatesChats && !heard) void session.hearVoice(id); }, [id, isMine, heard, session]);
  if (!heard) return <PlainButton text={t('Show text')} label={t('Write out this voice message')} tone={color.muted} onPress={() => void session.hearVoice(id)} />;
  if (!heard.text) return <T size={12} tone={color.muted}>{t(heard.isLoading ? 'Writing it out…' : heard.problem ?? '')}</T>;
  return (
    <View style={{ gap: 2 }}>
      <T selectable size={14}>{heard.text}</T>
      {!isMine && <Translation session={session} id={id} text={heard.text} />}
    </View>
  );
}

/** Catch me up shows once this many messages were missed. */
const catchUpAfter = 3;

function Bubble({ session, message, isMine, scrollTo }: { session: ChatSession; message: ChatMessage; isMine: boolean; scrollTo: (y: number) => void }) {
  const { body } = message;
  const [showsMenu, setMenu] = useState(false);
  const [isForwarding, setForwarding] = useState(false);
  if (body.kind === 'notice') {
    return <T size={12} tone={color.muted} style={{ alignSelf: 'center', maxWidth: '90%', textAlign: 'center', paddingHorizontal: 12, paddingVertical: 5, borderRadius: 999, overflow: 'hidden', backgroundColor: color.surface }}>{noticeText(body.text)}</T>;
  }
  if (body.kind === 'docUpdate') {
    const doc = findDoc(session.room, body.docID);
    const who = isMine ? t('You') : session.nameOf(message.sender);
    const text = body.byAI ? t('{who} saved AI’s changes to {title}', { who, title: doc?.title ?? '' }) : t('{who} edited {title}', { who, title: doc?.title ?? '' });
    return (
      <Pressable role="button" accessibilityHint={t('Opens it')} onPress={() => session.showDoc(body.docID)} style={{ alignSelf: 'center', maxWidth: '90%', paddingHorizontal: 12, paddingVertical: 4, borderRadius: 12, backgroundColor: color.surface }}>
        <T size={12} tone={color.muted} style={{ textAlign: 'center' }}>{text}{body.summary ? `: ${body.summary}` : ''}</T>
      </Pressable>
    );
  }
  const isText = body.kind === 'text' || body.kind === 'sharedAnswer';
  const shaped = isText && hasShape(body.text);
  const wide = isText && isWide(body.text);
  // The time sits at the end of a message's words, with two ticks on the person's own.
  // Two ticks on the person's own: gray once delivered, blue once the friend has seen it.
  const seen = isMine && isSeen(session.room, message);
  // The person's own messages sit on the side they chose; the friend's on the other.
  const onRight = isMine !== app.myMessagesLeft;
  const ticks = isMine ? <T size={11} bold={seen} tone={seen ? seenBlue : '#AEAEB2'} accessibilityLabel={t(seen ? 'Seen' : 'Delivered')}>{' ✓✓'}</T> : null;
  const time = <T size={11} tone={isMine ? '#C7C7CC' : color.label2}>{`  ${message.editedAt ? `${t('Edited')} · ` : ''}${timeLabel(message.sentAt).replace(/ /g, '\u00A0')}`}{ticks}</T>;
  // A sticker or GIF stands on its own, with no bubble, as in WhatsApp.
  if (body.kind === 'sticker' || body.kind === 'gif') return (
    <View style={{ alignSelf: onRight ? 'flex-end' : 'flex-start', alignItems: onRight ? 'flex-end' : 'flex-start', gap: 3 }}>
      {!!message.replyTo && <View style={{ maxWidth: 240 }}><Quote session={session} id={message.replyTo} /></View>}
      {body.kind === 'sticker' ? <StickerArt id={body.sticker} size={128} /> : <GifView gif={body} />}
      <View style={{ paddingHorizontal: 8, paddingVertical: 2, borderRadius: 9, backgroundColor: '#00000099' }}>
        <T size={11} tone="#C7C7CC">{timeLabel(message.sentAt)}{ticks}</T>
      </View>
    </View>
  );
  const content = (
    <View style={{
      alignSelf: onRight ? 'flex-end' : 'flex-start', maxWidth: wide ? '92%' : '78%', width: wide ? '92%' : body.kind === 'place' || body.kind === 'event' || body.kind === 'doc' || body.kind === 'location' ? 274 : undefined, paddingHorizontal: body.kind === 'photo' ? 4 : 12, paddingVertical: body.kind === 'photo' ? 4 : 8, borderRadius: 16, borderWidth: 1,
      borderBottomRightRadius: onRight ? 4 : 16, borderBottomLeftRadius: onRight ? 16 : 4, overflow: 'hidden',
      borderColor: isMine ? color.mineLine : color.theirsLine, backgroundColor: isMine ? color.mine : color.theirs, gap: 2,
    }}>
      <Metal finish={isMine ? 'bubble' : 'theirs'} />
      {message.forwarded && <T size={12} tone={color.muted} style={{ fontStyle: 'italic' }}>{`↪ ${t('Forwarded')}`}</T>}
      {!!message.replyTo && <Quote session={session} id={message.replyTo} />}
      {/* Something AI wrote and the person sent reads as their own message. Only an @AI answer, asked in the chat, says so. */}
      {!!(body.kind === 'sharedAnswer' && body.question) && <T bold size={12} tone={color.soft}>✦ {t('@AI · {question}', { question: body.question })}</T>}
      {/* Lists, tables and code keep their shape, whether shared from AI or pasted in. Long ones fold. */}
      {isText && (shaped || isLong(body.text) ? <><MessageText text={body.text} /><T>{time}</T></> : <T style={{ lineHeight: 20 }}>{linked(body.text)}{time}</T>)}
      {body.kind === 'voice' && <VoiceNoteBubble id={message.id} audio={body.audio} seconds={body.seconds} bars={body.bars} isMine={isMine} />}
      {body.kind === 'voice' && <VoiceText session={session} id={message.id} isMine={isMine} />}
      {!isMine && body.kind === 'text' && <Translation session={session} id={message.id} text={body.text} />}
      {body.kind === 'poll' && (() => { const poll = session.room.polls?.find((item) => item.id === body.pollID); return poll ? <PollCard session={session} poll={poll} /> : null; })()}
      {body.kind === 'photo' && <PhotoBubble image={body.image} width={body.width} height={body.height} />}
      {body.kind === 'location' && <LocationBubble session={session} message={message} isMine={isMine} />}
      {body.kind === 'place' && <PlaceDetails place={body.place} />}
      {body.kind === 'doc' && <DocDetails session={session} docID={body.docID} />}
      {body.kind === 'file' && <FileBubble fileID={body.fileID} name={body.name} size={body.size} />}
      {body.kind === 'event' && <EventDetails event={body.event} />}
      {!isText && <T size={11} tone={isMine ? color.soft : color.faint} style={{ alignSelf: 'flex-end', paddingRight: body.kind === 'photo' ? 6 : 0 }}>{timeLabel(message.sentAt)}{ticks}</T>}
    </View>
  );
  if (body.kind === 'doc') return <Pressable role="button" accessibilityHint={t('Opens it')} onPress={() => session.showDoc(body.docID)}>{content}</Pressable>;
  // Hold a message to copy it, or to change one's own words.
  if (isText && session.editingID === message.id) return <EditInPlace text={body.text} scrollTo={scrollTo} save={(text) => void session.saveEdit(text)} cancel={() => session.stopEditing()}
    rewrite={(text, how) => session.rewriteText(text, how)} />;
  const words = isText ? body.text : body.kind === 'voice' ? session.voiceTexts[message.id]?.text : undefined;
  if (!words) return content;
  const canEdit = isMine && isText && isStillEditable(message.sentAt);
  return (
    <>
      <Pressable onPress={() => Keyboard.dismiss()} onLongPress={() => setMenu(true)} delayLongPress={350} accessibilityHint={t('Hold to reply, forward, copy or edit')}>{content}</Pressable>
      {showsMenu && <MessageMenu words={words} canEdit={canEdit} close={() => setMenu(false)} edit={() => { setMenu(false); session.startEditing(message.id); }}
        reply={() => { setMenu(false); session.startReply(message.id); }} forward={() => { setMenu(false); setForwarding(true); }} />}
      {isForwarding && <ForwardTo session={session} words={words} close={() => setForwarding(false)} />}
    </>
  );
}

/** The message a reply answers, quoted at its top: who wrote it and its first line. Tapping it goes to that message. */
function Quote({ session, id }: { session: ChatSession; id: string }) {
  const quoted = session.room.messages.find((message) => message.id === id);
  if (!quoted) return null;
  const body = quoted.body;
  const words = body.kind === 'text' || body.kind === 'sharedAnswer' ? body.text : body.kind === 'voice' ? `🎤 ${t('Voice message')}` : body.kind === 'photo' ? `📷 ${t('Photo')}` : body.kind === 'location' ? `📍 ${t('Location')}` : body.kind === 'sticker' ? `${stickerOf(body.sticker)?.emoji ?? ''} ${t('Sticker')}` : body.kind === 'gif' ? t('GIF') : body.kind === 'file' ? `📄 ${body.name}` : t('Message');
  return (
    <Pressable role="button" accessibilityLabel={t('Go to the message this answers')} onPress={() => session.jumpTo(id)}
      style={{ marginTop: 2, marginBottom: 4, paddingVertical: 6, paddingHorizontal: 10, borderRadius: 8, borderLeftWidth: 3, borderLeftColor: '#AEAEB2', backgroundColor: '#FFFFFF12' }}>
      <T bold size={12} tone={color.soft}>{quoted.sender === session.me ? t('You') : shortName(session.friendName)}</T>
      <T size={13} tone={color.soft} numberOfLines={2}>{words}</T>
    </Pressable>
  );
}

/** Sends these words on to another chat, marked Forwarded. */
function ForwardTo({ session, words, close }: { session: ChatSession; words: string; close: () => void }) {
  const others = app.sessions.filter((other) => other !== session && other.friend);
  const [sentTo, setSentTo] = useState<string>();
  return (
    <Modal transparent animationType="fade" onRequestClose={close}>
      <Pressable aria-hidden onPress={close} style={{ flex: 1, backgroundColor: '#000000AA', justifyContent: 'center', padding: 28 }}>
        <View style={[styles.box, { padding: 8, gap: 2 }]}>
          <T bold size={15} style={{ padding: 10 }}>{sentTo ? t('Sent to {who}', { who: sentTo }) : t('Forward to…')}</T>
          {!others.length && <T size={14} tone={color.muted} style={{ padding: 10 }}>{t('No other chats yet.')}</T>}
          {!sentTo && others.map((other) => (
            <Pressable key={other.id} role="button" onPress={() => { void other.forward(words); setSentTo(shortName(other.friendName)); setTimeout(close, 700); }}
              style={({ pressed }) => [styles.row, { gap: 12, minHeight: 52, paddingHorizontal: 10, borderRadius: 12, backgroundColor: pressed ? color.line : undefined }]}>
              <Avatar name={other.friendName} size={34} />
              <T bold size={15} style={{ flex: 1 }} numberOfLines={1}>{other.friendName}</T>
              <Icon name="forward" size={16} color={color.muted} />
            </Pressable>
          ))}
        </View>
      </Pressable>
    </Modal>
  );
}

/** Under the newest of the person's own messages, on their side: ✓✓ Seen by Alex · 11:04 in blue, or ✓✓ Delivered in gray. */
function SeenLine({ session, message }: { session: ChatSession; message: ChatMessage }) {
  const seen = isSeen(session.room, message);
  const friend = session.friend;
  const at = friend ? session.room.readAt?.[friend.id] : undefined;
  const onRight = !app.myMessagesLeft;
  return (
    <View aria-live="polite" style={[styles.row, { gap: 4, alignSelf: onRight ? 'flex-end' : 'flex-start', marginTop: -4, paddingHorizontal: 4 }]}>
      <T size={12} bold tone={seen ? seenBlue : '#AEAEB2'}>✓✓</T>
      <T size={12} tone={seen ? seenBlue : '#AEAEB2'}>{seen ? `${t('Seen by {who}', { who: shortName(session.friendName) })}${at ? ` · ${timeLabel(at).replace(/ /g, '\u00A0')}` : ''}` : t('Delivered')}</T>
    </View>
  );
}

/** A light blue that reads on the gray bubble, as seen ticks do in other chat apps. */
const seenBlue = '#53BDFF';

/** One's own message edited right in the chat: its words in a big box, and each table cell in its own box. */
/** A message can be edited for a while after it's sent. */
const isStillEditable = (sentAt: number) => Date.now() - sentAt < editableMs;

export function EditInPlace({ text, save, cancel, scrollTo, rewrite, onWords, hasBar }: { text: string; save: (text: string) => void; cancel: () => void; scrollTo: (y: number) => void;
  /** The words as they are now, for a Save bar outside the card. */ onWords?: (words: string, isBusy: boolean) => void; /** Cancel and Save are in a bar at the bottom instead. */ hasBar?: boolean;
  rewrite: (text: string, how?: string) => Promise<string | undefined> }) {
  const [parts, setParts] = useState(() => segmentsOf(text));
  // AI can fix the words, or change them as asked; Undo puts back what was there.
  const [how, setHow] = useState('');
  const [isRewriting, setRewriting] = useState(false);
  const [before, setBefore] = useState<Segment[]>();
  const askAI = async (asked?: string) => {
    if (isRewriting) return;
    setRewriting(true);
    const now = parts;
    const changed = await rewrite(textOf(now), asked);
    setRewriting(false);
    if (changed && changed !== textOf(now)) { setBefore(now); setParts(segmentsOf(changed)); setHow(''); }
  };
  const top = useRef(0);
  // The chat moves to the message once, when editing starts; tapping a cell or the words later leaves it where it is.
  const placed = useRef(false);
  // The keyboard stays up while editing: dragging the chat doesn't put it away.
  useEffect(() => {
    keyboardHold.count += 1;
    return () => { keyboardHold.count -= 1; };
  }, []);
  const change = (index: number, part: Segment) => setParts(parts.map((item, i) => (i === index ? part : item)));
  // Matte black, the same as Write with AI on Status: a black card, slightly raised boxes, and hairlines between.
  const raised = '#151517';
  const line = '#FFFFFF17';
  const box = { borderWidth: 1, borderColor: line, backgroundColor: raised, color: color.white, borderRadius: 10, fontSize: 14, padding: 8 } as const;
  const words = textOf(parts);
  useEffect(() => { onWords?.(words, isRewriting); }, [words, isRewriting]); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <View onStartShouldSetResponder={() => true} onLayout={(event) => { top.current = event.nativeEvent.layout.y; if (!placed.current) { placed.current = true; scrollTo(Math.max(0, top.current - 8)); } }}
      style={{ alignSelf: 'stretch', gap: 16, padding: 14, borderRadius: 24, borderWidth: 1, borderColor: '#FFFFFF1F', backgroundColor: '#0A0A0B' }}>
      <View style={[styles.row, { gap: 10 }]}>
        <View style={[styles.center, { width: 32, height: 32, borderRadius: 10, backgroundColor: raised, borderWidth: 1, borderColor: line }]}>
          <Icon name="compose" size={15} color={color.white} />
        </View>
        <T bold size={18} style={{ flex: 1, lineHeight: 24 }}>{t('Edit message')}</T>
        {!isRewriting && before && (
          <Pressable role="button" hitSlop={8} onPress={() => { setParts(before); setBefore(undefined); }}
            style={({ pressed }) => [styles.center, { height: 30, paddingHorizontal: 12, borderRadius: 15, borderWidth: 1, borderColor: line, backgroundColor: pressed ? '#262628' : undefined }]}>
            <T bold size={13} tone={color.soft} style={{ lineHeight: 16 }}>{t('Undo')}</T>
          </Pressable>
        )}
      </View>
      {parts.map((part, index) => part.kind === 'words' ? (
        // The words in a card, as on Status: all of them show, with a line under them saying what's happening.
        <View key={index} style={{ borderRadius: 20, borderWidth: 1, borderColor: line, backgroundColor: raised, overflow: 'hidden' }}>
          <TextInput multiline value={part.text} autoFocus={index === 0} accessibilityLabel={t('Message')} editable={!isRewriting}
            onChangeText={(value) => change(index, { kind: 'words', text: value })}
            style={{ minHeight: 110, paddingHorizontal: 16, paddingTop: 14, paddingBottom: 8, textAlignVertical: 'top', fontSize: 17, lineHeight: 25, color: color.white, opacity: isRewriting ? 0.45 : 1 }} />
          <View style={[styles.row, { justifyContent: 'space-between', paddingHorizontal: 16, paddingVertical: 10, borderTopWidth: 1, borderColor: line }]}>
            <View style={[styles.row, { gap: 6, flex: 1 }]}>
              {isRewriting ? <AIWave size={4} tint={color.muted} /> : <Icon name={before ? 'sparkle' : 'compose'} size={13} color={color.faint} />}
              <T size={12} tone={color.faint} numberOfLines={1} style={{ flex: 1 }}>{isRewriting ? t('Huddle AI is rewriting…') : before ? t('Changed by AI. Save to send the new words.') : t('Tap the words to edit them')}</T>
            </View>
            <T size={12} tone={color.faint}>{[...words].length}</T>
          </View>
        </View>
      ) : (
        <View key={index} style={{ gap: 6 }}>
          <ScrollView horizontal style={{ flexGrow: 0 }} keyboardShouldPersistTaps="always">
            <View style={{ gap: 4 }}>
              {part.rows.map((row, r) => (
                <View key={r} style={{ flexDirection: 'row', gap: 4 }}>
                  {columnWidths(part.rows, 14, 260).map((width, c) => (
                    <TextInput key={c} multiline value={row[c] ?? ''} accessibilityLabel={t('Row {row}, column {column}', { row: r + 1, column: c + 1 })}
                      onChangeText={(value) => change(index, { kind: 'table', rows: part.rows.map((cells, i) => (i === r ? Array.from({ length: Math.max(cells.length, c + 1) }, (_, k) => (k === c ? value : cells[k] ?? '')) : cells)) })}
                      style={[box, { width, fontWeight: r === 0 ? '700' : '400' }]} />
                  ))}
                </View>
              ))}
            </View>
          </ScrollView>
          <View style={[styles.row, { gap: 16 }]}>
            <PlainButton icon="plus" label="Add row" text="Add row" tone={color.soft} onPress={() => change(index, { kind: 'table', rows: [...part.rows, part.rows[0]!.map(() => '')] })} />
            {part.rows.length > 2 && <PlainButton icon="close" label="Remove last row" text="Remove last row" tone={color.soft} onPress={() => change(index, { kind: 'table', rows: part.rows.slice(0, -1) })} />}
          </View>
        </View>
      ))}
      {/* Change it with AI: a quick fix, a one-tap change, or the person's own words. */}
      <View style={{ gap: 10 }}>
        <T bold size={12} tone={color.muted} style={{ letterSpacing: 0.6 }}>{t('Change it').toUpperCase()}</T>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} keyboardShouldPersistTaps="always" style={{ flexGrow: 0, marginHorizontal: -14 }} contentContainerStyle={{ gap: 8, paddingHorizontal: 14 }}>
          {([['Fix', undefined, 'sparkle'], ['Shorter', 'make it shorter', 'minus'], ['Friendlier', 'make it friendlier and warmer', 'smile'], ['More formal', 'make it more formal and polite', 'person'], ['Add emoji', 'add a fitting emoji or two', 'heart']] as const).map(([label, asked, icon]) => (
            <Pressable key={label} role="button" disabled={isRewriting} onPress={() => void askAI(asked)}
              style={({ pressed }) => [styles.row, { gap: 6, height: 38, paddingHorizontal: 14, borderRadius: 19, borderWidth: 1, borderColor: line, backgroundColor: pressed ? '#262628' : raised, opacity: isRewriting ? 0.45 : 1 }]}>
              <Icon name={icon} size={14} color={color.soft} />
              <T bold size={14} style={{ lineHeight: 18 }}>{t(label)}</T>
            </Pressable>
          ))}
        </ScrollView>
        <View style={[styles.row, { gap: 6, paddingLeft: 16, paddingRight: 6, height: 50, borderRadius: 25, borderWidth: 1, borderColor: line, backgroundColor: raised }]}>
          <TextInput value={how} onChangeText={setHow} placeholder={t('Tell AI what to change')} placeholderTextColor={color.faint} keyboardAppearance="dark"
            accessibilityLabel={t('Tell Huddle AI how to change it')} returnKeyType="send" editable={!isRewriting} onSubmitEditing={() => { if (how.trim()) void askAI(how); }}
            style={{ flex: 1, fontSize: 16, color: color.white }} />
          {/* Say how to change it, in any language. */}
          <DictateButton text={how} setText={setHow} size={38} />
          <Pressable role="button" accessibilityLabel={t('Change it with AI')} disabled={!how.trim() || isRewriting} onPress={() => void askAI(how)}
            style={[styles.center, { width: 38, height: 38, borderRadius: 19, backgroundColor: how.trim() ? '#F5F5F7' : '#262628' }]}>
            <Icon name="send" size={15} color={how.trim() ? '#000000' : color.faint} />
          </Pressable>
        </View>
      </View>
      {/* Cancel or Save, side by side and big enough to hit, as on Status. */}
      {!hasBar && <View style={[styles.row, { gap: 10, paddingTop: 12, borderTopWidth: 1, borderColor: line }]}>
        <Pressable role="button" onPress={cancel}
          style={({ pressed }) => [styles.center, { flex: 1, height: 48, borderRadius: 24, borderWidth: 1, borderColor: '#FFFFFF33', backgroundColor: pressed ? '#262628' : undefined }]}>
          <T bold size={16} style={{ lineHeight: 20 }}>{t('Cancel')}</T>
        </Pressable>
        <Pressable role="button" disabled={isRewriting || !words.trim()} onPress={() => save(words)}
          style={({ pressed }) => [styles.row, { flex: 1, justifyContent: 'center', gap: 8, height: 48, borderRadius: 24, backgroundColor: pressed ? '#C7C7CC' : '#F5F5F7', opacity: isRewriting ? 0.5 : 1 }]}>
          <Icon name="send" size={15} color="#000000" />
          <T bold size={16} tone="#000000" style={{ lineHeight: 20 }}>{t('Save')}</T>
        </Pressable>
      </View>}
    </View>
  );
}

/** Copy, and Edit for one's own words, from holding a message. */
function MessageMenu({ words, canEdit, close, edit, reply, forward }: { words: string; canEdit: boolean; close: () => void; edit: () => void; reply: () => void; forward: () => void }) {
  const [copied, setCopied] = useState(false);
  return (
    <Modal transparent animationType="fade" onRequestClose={close}>
      <Pressable aria-hidden onPress={close} style={{ flex: 1, backgroundColor: '#000000B8', justifyContent: 'center', padding: 28, gap: 10 }}>
        {/* Matte black, as the rest of the app: the message on top, then each choice with a thin line between. */}
        <View onStartShouldSetResponder={() => true} style={{ borderRadius: 24, borderWidth: 1, borderColor: '#FFFFFF1F', backgroundColor: '#0A0A0B', overflow: 'hidden' }}>
          <View style={{ margin: 12, marginBottom: 6, paddingHorizontal: 14, paddingVertical: 12, borderRadius: 16, borderWidth: 1, borderColor: '#FFFFFF17', backgroundColor: '#151517' }}>
            <T size={15} tone={color.soft} numberOfLines={3} style={{ lineHeight: 21 }}>{words}</T>
          </View>
          <MenuRow icon="reply" label="Reply" onPress={reply} />
          <MenuRow icon="forward" label="Forward" onPress={forward} />
          <MenuRow icon={copied ? 'check' : 'doc'} label={copied ? 'Copied' : 'Copy'} onPress={() => { void Clipboard.setStringAsync(words).then(() => { setCopied(true); setTimeout(close, 600); }); }} />
          {canEdit && <MenuRow icon="compose" label="Edit" onPress={edit} last />}
        </View>
        {/* Cancel on its own, as in the phone's own menus. */}
        <Pressable role="button" onPress={close}
          style={({ pressed }) => [styles.center, { height: 54, borderRadius: 20, borderWidth: 1, borderColor: '#FFFFFF1F', backgroundColor: pressed ? '#1C1C1E' : '#0A0A0B' }]}>
          <T bold size={16} style={{ lineHeight: 20 }}>{t('Cancel')}</T>
        </Pressable>
      </Pressable>
    </Modal>
  );
}

const MenuRow = ({ icon, label, onPress, last }: { icon: 'doc' | 'compose' | 'close' | 'reply' | 'forward' | 'sparkle' | 'check'; label: string; onPress: () => void; last?: boolean }) => (
  <Pressable role="button" onPress={onPress}
    style={({ pressed }) => [styles.row, { gap: 14, minHeight: 56, paddingHorizontal: 18, borderTopWidth: 1, borderColor: '#FFFFFF12', backgroundColor: pressed ? '#1C1C1E' : undefined, ...(last && { paddingBottom: 2 }) }]}>
    <View style={[styles.center, { width: 34, height: 34, borderRadius: 11, borderWidth: 1, borderColor: '#FFFFFF17', backgroundColor: '#151517' }]}>
      <Icon name={icon} size={17} color={color.white} />
    </View>
    <T bold size={16} style={{ flex: 1, lineHeight: 20 }}>{t(label)}</T>
  </Pressable>
);

/** A shared doc in the chat. It always shows the newest version. */
function DocDetails({ session, docID }: { session: ChatSession; docID: string }) {
  const doc = findDoc(session.room, docID);
  if (!doc) return null;
  const first = doc.rows.map((row) => row.filter(Boolean).join(' · ')).filter(Boolean).slice(0, 2);
  return (
    <View style={{ gap: 4 }}>
      <View style={styles.row}>
        <Icon name={doc.kind === 'sheet' ? 'sheet' : 'doc'} size={18} color={color.bright} />
        <T bold numberOfLines={1} style={{ flex: 1 }}>{doc.title}</T>
      </View>
      <T size={12} tone={color.muted}>{doc.fileName ?? t(doc.kind === 'sheet' ? 'Sheet' : 'Doc')} · {sizeLabel(doc)}</T>
      {first.map((line, index) => <T key={index} size={13} tone={color.soft} numberOfLines={1}>{line}</T>)}
      <T size={12} tone={color.muted}>{t(doc.version > 1 ? 'Tap to open · edited by {who}' : 'Tap to open, edit or ask AI', { who: session.nameOf(doc.updatedBy) })}</T>
    </View>
  );
}

/** Notices are saved in English, so each phone shows them in its own language. */
function noticeText(text: string): string {
  const found = text.match(/^(.+) (arrived|stopped sharing)( the ride)?$/);
  return found ? t(`{who} ${found[2]}`, { who: found[1] }) : t(text);
}

/** Everything here stays on this phone until the person taps Share or Send. */
/** One small suggestion in the row over the message box. */
function SlimChip({ label, hint, icon, onPress }: { label: string; hint?: string; icon?: 'check' | 'close' | 'share'; onPress: () => void }) {
  return (
    <Pressable role="button" accessibilityHint={hint} onPress={onPress}
      style={({ pressed }) => [styles.row, { gap: 5, height: 32, paddingHorizontal: 12, borderRadius: 16, borderWidth: 1, borderColor: '#3A3A3C', backgroundColor: pressed ? '#3A3A3C' : '#1C1C1E' }]}>
      {icon && <Icon name={icon} size={12} color={color.soft} />}
      <T size={13} numberOfLines={1} style={{ maxWidth: 220 }}>{label}</T>
    </Pressable>
  );
}

function AIPanel({ session }: { session: ChatSession }) {
  const { panel } = session;
  // With the keyboard open, the answer gets shorter, so the box being typed in stays above the keyboard.
  const isTyping = useKeyboardShown();
  const tall = isTyping ? 90 : 260;
  // An answer uses the language of its question.
  const say = (text: string, values?: Values) => translate(panel.language ?? app.language, text, values);
  const fix = app.ai.privateIdeas && languageOf(session.draft, app.language) === 'en' ? spellingFix(session.draft) : undefined;
  const canUndo = session.polishedFrom !== undefined;
  if (!fix && !session.hasPanel && !canUndo) return null;
  // Only suggestions, with nothing asked: one slim row of chips over the message box, not a big box.
  const isSlim = !panel.question && !panel.isThinking && !panel.answer && !panel.problem && !panel.places && !panel.placesLink
    && !panel.events && !panel.trip && !panel.liveMovies;
  if (isSlim) return (
    <ScrollView horizontal style={{ flexGrow: 0 }} showsHorizontalScrollIndicator={false} keyboardShouldPersistTaps="always"
      contentContainerStyle={{ gap: 6, paddingHorizontal: 12, paddingTop: 8, alignItems: 'center' }}>
      <View aria-hidden style={[styles.center, { width: 26, height: 26, borderRadius: 13, backgroundColor: '#2C2C2E' }]}><Icon name="sparkle" size={13} color={color.soft} /></View>
      {canUndo && <SlimChip icon="close" label="Undo AI fix" onPress={() => session.undoPolish()} />}
      {fix && <SlimChip icon="check" label={fix.right} hint={t('Fix spelling: {word}', { word: fix.right })} onPress={() => session.setDraft(fix.corrected)} />}
      {panel.replies.map((reply) => <SlimChip key={reply} label={reply} hint={t('Put in the message box')} onPress={() => session.useReply(reply)} />)}
      {session.hasPanel && <PlainButton icon="close" label="Dismiss" tone={color.muted} onPress={() => session.clearPanel()} />}
    </ScrollView>
  );

  return (
    <View style={{ paddingHorizontal: 12, paddingTop: 10 }}>
      <PrivateBox onClose={session.hasPanel ? () => session.clearPanel() : undefined}>
        {fix && (
          <View style={styles.row}>
            <T size={14} tone={color.soft} style={{ flex: 1 }}>
              Spelling: <T size={14} tone={color.faint} style={{ textDecorationLine: 'line-through' }}>{fix.wrong}</T> → <T bold size={14}>{fix.right}</T>
            </T>
            <Button small label="Fix" onPress={() => session.setDraft(fix.corrected)} />
          </View>
        )}
        {panel.question !== '' && <T size={12} tone={color.muted} numberOfLines={2}>{say('You asked: {text}', { text: panel.question })}</T>}
        {panel.question !== '' && !panel.isThinking && <AILeft />}
        {panel.isThinking && <View style={[styles.row, { gap: 10 }]}><AIWave size={6} tint={color.soft} /><T size={14} tone={color.soft}>{say(app.aiStep ?? 'Looking…')}</T></View>}
        {!!panel.problem && <T size={14} tone={color.soft}>{panel.problem}</T>}
        {!!panel.answer && (
          <>
            {/* The answer in a raised card, as on Status. */}
            <View style={{ borderRadius: 18, borderWidth: 1, borderColor: '#FFFFFF17', backgroundColor: '#151517', paddingHorizontal: 14, paddingVertical: 12 }}>
              <ScrollView keyboardDismissMode={dismissMode} style={{ maxHeight: tall, flexGrow: 0 }}><RichText text={panel.answer} size={15} /></ScrollView>
            </View>
            <ChangeAnswer changing={panel.changing} change={(instruction) => void session.refineAnswer(instruction)} typeChange={() => session.setChangingAnswer(true)} />
            {!isTyping && (
              <Pressable role="button" accessibilityLabel={t('Share in chat')} onPress={() => session.shareAnswer()}
                style={({ pressed }) => [styles.row, { justifyContent: 'center', gap: 8, height: 46, borderRadius: 23, backgroundColor: pressed ? '#C7C7CC' : '#F5F5F7' }]}>
                <Icon name="share" size={15} color="#000000" />
                <T bold size={15} tone="#000000" style={{ lineHeight: 19 }}>{t('Share in chat')}</T>
              </Pressable>
            )}
          </>
        )}
        {panel.replies.length > 0 && (
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
            {panel.replies.map((reply) => (
              <Pressable key={reply} role="button" onPress={() => session.useReply(reply)} style={styles.chip}><T size={13}>{reply}</T></Pressable>
            ))}
          </View>
        )}
        {!!panel.placesLink && <><T size={14}>{say(placesOver)}</T><AppLink label={say('Open in Google Maps')} url={panel.placesLink} /></>}
        {panel.places && !panel.places.length && <T size={14}>{say('No places found. Try another area or word.')}</T>}
        {!!panel.places?.length && (
          <ScrollView keyboardDismissMode={dismissMode} style={{ maxHeight: tall, flexGrow: 0 }} contentContainerStyle={{ gap: 8 }}>
            {panel.places.slice(0, 3).map((place) => (
              <View key={place.id} style={[styles.box, { padding: 10, gap: 8 }]}>
                <PlaceDetails place={place} />
                <Button small label="Send details" icon="send" hint={place.name} onPress={() => { session.sharePlace(place); session.clearPanel(); }} />
              </View>
            ))}
          </ScrollView>
        )}
        {panel.events && !panel.events.length && <T size={14}>{say('No events found. Try another city or date. Ticketmaster doesn’t cover every country.')}</T>}
        {!!panel.events?.length && (
          <ScrollView style={{ maxHeight: tall, flexGrow: 0 }} contentContainerStyle={{ gap: 8 }}>
            {panel.events.slice(0, 3).map((event) => (
              <View key={event.id} style={[styles.box, { padding: 10, gap: 8 }]}>
                <EventDetails event={event} />
                <Button small label="Send details" icon="send" hint={event.name} onPress={() => { session.shareEvent(event); session.clearPanel(); }} />
              </View>
            ))}
          </ScrollView>
        )}
        {/* Huddle can't book a ride: it gives Uber's own link, to open or to send. */}
        {panel.trip && (
          <View style={[styles.box, { padding: 10, gap: 8 }]}>
            <View>
              <T bold size={14}>{panel.trip.dropoff ? say('Uber to {place}', { place: panel.trip.dropoff }) : say('Uber ride')}</T>
              <T size={12} tone={color.muted}>{say('From {place}', { place: say(pickupLabel(panel.trip)) })}</T>
            </View>
            <View style={[styles.row, { gap: 8 }]}>
              <AppLink label={say('Open in Uber')} url={uberLink(panel.trip)} isQuiet />
              <Button small label="Send link" icon="send" onPress={() => { void session.perform({ type: 'message', text: `${say('Uber')}${panel.trip!.dropoff ? ` · ${panel.trip!.dropoff}` : ''}: ${uberLink(panel.trip!)}` }); session.clearPanel(); }} />
            </View>
          </View>
        )}
        {panel.liveMovies && (
          <ScrollView keyboardDismissMode={dismissMode} style={{ maxHeight: tall + 60, flexGrow: 0 }}>
            <LiveMoviesCard found={panel.liveMovies} share={(text) => { void session.perform({ type: 'sharedAnswer', text }); session.clearPanel(); }} />
          </ScrollView>
        )}
      </PrivateBox>
    </View>
  );
}

/** A document someone sent: its name and size. Tapping it opens it on the phone, to view, save or send on. */
function FileBubble({ fileID, name, size }: { fileID: string; name: string; size: number }) {
  const [problem, setProblem] = useState<string>();
  const [isOpening, setOpening] = useState(false);
  const open = async () => {
    if (!app.aiServer) { setProblem('Documents need Huddle’s server.'); return; }
    setOpening(true); setProblem(undefined);
    const server = app.aiServer;
    try { setProblem(await openFile(fileID, name, async () => (await server.getFile(fileID)).data)); } finally { setOpening(false); }
  };
  return (
    <Pressable role="button" accessibilityLabel={t('Open {name}', { name })} onPress={() => void open()}
      style={({ pressed }) => [styles.row, { gap: 10, padding: 10, borderRadius: 12, backgroundColor: '#00000044', opacity: pressed || isOpening ? 0.7 : 1, minWidth: 210 }]}>
      <FileBadge name={name} />
      <View style={{ flex: 1, minWidth: 0 }}>
        <T bold size={14} numberOfLines={2}>{name}</T>
        <T size={12} tone={problem ? color.dangerText : color.soft}>{problem ? t(problem) : `${sizeText(size)} · ${t(isOpening ? 'Opening…' : 'Tap to open')}`}</T>
      </View>
    </Pressable>
  );
}

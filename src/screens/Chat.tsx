import { localeOf, nameOf, t, translate, type Values } from '../core/language.ts';
import { languageOf } from '../core/understand.ts';
import { useEffect, useRef, useState, type ComponentRef } from 'react';
import { Keyboard, Modal, Pressable, ScrollView, TextInput, View, useWindowDimensions } from 'react-native';
import { columnWidths, segmentsOf, textOf, type Segment } from '../core/richText.ts';
import * as Clipboard from 'expo-clipboard';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { linked, MessageText, RichText } from '../ui/RichText.tsx';
import { LivePlanCard } from './LivePlanCard.tsx';
import { usualSlots } from '../core/livePlans.ts';

/** Today on this phone, as YYYY-MM-DD. */
const localDay = () => { const now = new Date(); return `${now.getFullYear()}-${`${now.getMonth() + 1}`.padStart(2, '0')}-${`${now.getDate()}`.padStart(2, '0')}`; };
import { PollCard } from './Polls.tsx';
import { LiveMoviesCard } from './LiveMoviesCard.tsx';
import { hasShape, isLong, isWide } from '../core/richText.ts';
import { ChangeAnswer } from '../ui/ChangeAnswer.tsx';
import { app } from '../appModel.ts';
import { spellingFix } from '../core/assistant.ts';
import { dayLabel, findMovie, findShow, timeLabel } from '../core/catalog.ts';
import { findRestaurant } from '../core/food.ts';
import { pickupLabel, priceLabel, ridesFor } from '../core/rides.ts';
import { cardSummary, editableMs, findDoc, isSeen, shortName, type Booking, type ChatMessage } from '../core/room.ts';
import { sizeLabel } from '../core/docs.ts';
import type { ChatSession } from '../core/session.ts';
import { Icon } from '../ui/icons.tsx';
import { keyboardHold, Avatar, Button, Metal, PlainButton, PrivateBox, T, Wallpaper, styles, KeyboardScreen, dismissMode, useKeyboardShown } from '../ui/kit.tsx';
import { color } from '../ui/theme.ts';
import { Composer } from './Composer.tsx';
import { ChatInfo } from './ChatInfo.tsx';
import { LocationBubble, ShareLocation } from './LocationBubble.tsx';
import { AINote } from './ChatOptions.tsx';
import { AppLink } from './HandOff.tsx';
import { EventDetails } from './EventCard.tsx';
import { PlaceDetails, placesOver } from './PlaceCard.tsx';
import { LiveTrip } from './LiveTrip.tsx';
import { TogetherPanel } from './Together.tsx';
import { DocView } from './DocView.tsx';
import { Picture } from '../ui/Picture.tsx';
import { posterFor } from '../core/pictures.ts';
import { PhotoBubble, VoiceNoteBubble } from './MediaBubbles.tsx';

const isSameDay = (a: number, b: number) => new Date(a).toDateString() === new Date(b).toDateString();
const chatDay = (at: number) => (isSameDay(at, Date.now()) ? t('Today')
  : new Date(at).toLocaleDateString(localeOf(app.language), { weekday: 'short', month: 'short', day: 'numeric', ...(new Date(at).getFullYear() !== new Date().getFullYear() && { year: 'numeric' }) }));

/** Together Tab on top, chat below, private AI just above the message box. */
export function Chat({ session }: { session: ChatSession }) {
  const insets = useSafeAreaInsets();
  const scroll = useRef<ComponentRef<typeof ScrollView>>(null);
  const [isTyping, setTyping] = useState(false);
  const { width } = useWindowDimensions();

  useEffect(() => {
    session.setOpen(true);
    return () => session.setOpen(false);
  }, [session]);

  // Opening or maximizing the Together Tab, or a new card, puts the keyboard away so it can be seen.
  const myCardID = session.card?.openedBy === session.me ? session.card.id : undefined;
  const isTogetherFull = session.showTogether && !session.isTogetherMinimized;
  useEffect(() => { if (isTogetherFull) Keyboard.dismiss(); }, [isTogetherFull, myCardID]);

  // On a phone the keyboard needs the room, so the Together Tab steps aside while typing, unless it's only a bar.
  const showsTogether = session.showTogether && (session.isTogetherMinimized || !isTyping);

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
      <View style={{ paddingTop: insets.top + 4, paddingLeft: 4, paddingRight: 2, paddingBottom: 8, gap: 4, backgroundColor: color.black, borderBottomWidth: 1, borderColor: '#1F2024', flexDirection: 'row', alignItems: 'center' }}>
        <PlainButton icon="back" label="Back to chats" onPress={() => app.set({ openChatID: undefined })} style={{ minWidth: 36 }} />
        {/* Tapping the friend's picture or name opens their page: search, summary, and what's been shared. */}
        <Pressable role="button" accessibilityLabel={t('Contact info for {who}', { who: session.friendName })} onPress={() => setShowsInfo(true)}
          style={{ flex: 1, minWidth: 0, flexDirection: 'row', alignItems: 'center' }}>
        {width >= 340 && <Avatar name={session.friendName} size={38} />}
        <View style={{ flex: 1, minWidth: 0, marginLeft: 6, gap: 1 }}>
          <View style={[styles.row, { gap: 5 }]}>
            <T bold size={16} numberOfLines={1} style={{ flexShrink: 1 }}>{shortName(session.friendName, 14)}</T>
            {app.isMuted(session.id) && <View accessibilityLabel={t('Muted')}><Icon name="muted" size={14} color={color.muted} /></View>}
          </View>
          {session.showTogether ? (
            <View style={[styles.row, { gap: 5 }]}>
              <View style={{ width: 7, height: 7, borderRadius: 4, backgroundColor: color.white }} />
              <T bold size={12} tone={color.soft} numberOfLines={1}>{t('Together Tab is live')}</T>
            </View>
          ) : <T size={12} tone={color.muted} numberOfLines={1}>{session.offline ? t('not connected') : session.friend ? t('online') : t('waiting to join')}</T>}
        </View>
        </Pressable>
        <Pressable role="button" aria-expanded={session.showTogether} accessibilityLabel={session.showTogether ? 'Hide Together Tab' : 'Open Together Tab'}
          onPress={() => session.setTogether(!session.showTogether)}
          style={[styles.chip, styles.row, { gap: 5, minHeight: 34, paddingHorizontal: 10, borderRadius: 17, borderColor: color.graphiteLine }]}>
          <Metal finish={session.showTogether ? 'silver' : 'graphite'} />
          <Icon name="together" size={14} color={session.showTogether ? color.ink : color.white} />
          <T bold size={12} tone={session.showTogether ? color.ink : color.white}>{t('Together')}</T>
        </Pressable>
        <PlainButton icon="video" label="Video call" onPress={() => app.set({ call: { session, name: session.friendName, isVideo: true } })} style={{ minWidth: 40 }} />
        <PlainButton icon="phone" label="Voice call" onPress={() => app.set({ call: { session, name: session.friendName, isVideo: false } })} style={{ minWidth: 40, marginLeft: -4 }} />
      </View>
      {session.offline && <Banner text={`Not connected: ${session.offline}`} />}
      {session.sendProblem && <Banner text={`Not sent: ${session.sendProblem}`} onClose={() => session.clearProblem()} />}

      {showsTogether && <TogetherPanel session={session} />}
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
            <Bubble session={session} message={message} isMine={message.sender === session.me}
              openTogether={() => { Keyboard.dismiss(); session.setTogether(true); }} scrollTo={(y) => scroll.current?.scrollTo({ y, animated: true })} />
          </View>,
          // Right under the person's own newest message: when the friend saw it.
          ...(message.id === newestMine?.id ? [<SeenLine key={`seen-${message.id}`} session={session} message={message} />] : []),
        ])}
      </ScrollView>

      {app.note && <View style={{ paddingHorizontal: 12, paddingBottom: 8 }}><AINote /></View>}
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
      {found.text && <T selectable size={14} tone={color.soft}>{found.text}</T>}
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

function Bubble({ session, message, isMine, openTogether, scrollTo }: { session: ChatSession; message: ChatMessage; isMine: boolean; openTogether: () => void; scrollTo: (y: number) => void }) {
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
  const ride = body.kind === 'trip' ? session.room.cards.find((card) => card.id === body.cardID) : undefined;
  const request = body.kind === 'payRequest' ? session.room.cards.find((card) => card.id === body.cardID) : undefined;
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
  const content = (
    <View style={{
      alignSelf: onRight ? 'flex-end' : 'flex-start', maxWidth: wide ? '92%' : '78%', width: wide ? '92%' : ride || body.kind === 'place' || body.kind === 'event' || body.kind === 'doc' || body.kind === 'location' ? 274 : undefined, paddingHorizontal: body.kind === 'photo' ? 4 : 12, paddingVertical: body.kind === 'photo' ? 4 : 8, borderRadius: 16, borderWidth: 1,
      borderBottomRightRadius: onRight ? 4 : 16, borderBottomLeftRadius: onRight ? 16 : 4, overflow: 'hidden',
      borderColor: isMine ? color.mineLine : color.theirsLine, backgroundColor: isMine ? color.mine : color.theirs, gap: 2,
    }}>
      <Metal finish={isMine ? 'bubble' : 'theirs'} />
      {message.forwarded && <T size={12} tone={color.muted} style={{ fontStyle: 'italic' }}>{`↪ ${t('Forwarded')}`}</T>}
      {message.replyTo && <Quote session={session} id={message.replyTo} />}
      {/* Something AI wrote and the person sent reads as their own message. Only an @AI answer, asked in the chat, says so. */}
      {body.kind === 'sharedAnswer' && body.question && <T bold size={12} tone={color.soft}>✦ {t('@AI · {question}', { question: body.question })}</T>}
      {/* Lists, tables and code keep their shape, whether shared from AI or pasted in. Long ones fold. */}
      {isText && (shaped || isLong(body.text) ? <><MessageText text={body.text} /><T>{time}</T></> : <T style={{ lineHeight: 20 }}>{linked(body.text)}{time}</T>)}
      {body.kind === 'voice' && <VoiceNoteBubble id={message.id} audio={body.audio} seconds={body.seconds} bars={body.bars} isMine={isMine} />}
      {body.kind === 'voice' && <VoiceText session={session} id={message.id} isMine={isMine} />}
      {!isMine && body.kind === 'text' && <Translation session={session} id={message.id} text={body.text} />}
      {body.kind === 'livePlan' && (() => { const plan = session.room.plans?.find((item) => item.id === body.planID); return plan ? <LivePlanCard session={session} plan={plan} /> : null; })()}
      {body.kind === 'poll' && (() => { const poll = session.room.polls?.find((item) => item.id === body.pollID); return poll ? <PollCard session={session} poll={poll} /> : null; })()}
      {body.kind === 'photo' && <PhotoBubble image={body.image} width={body.width} height={body.height} />}
      {body.kind === 'location' && <LocationBubble session={session} message={message} isMine={isMine} />}
      {body.kind === 'place' && <PlaceDetails place={body.place} />}
      {body.kind === 'doc' && <DocDetails session={session} docID={body.docID} />}
      {body.kind === 'event' && <EventDetails event={body.event} />}
      {ride?.kind === 'ride' && <LiveTrip session={session} card={ride} />}
      {request?.kind === 'ride' && (
        <Ticket title={isMine ? t('You asked {who} to pay', { who: session.friendName }) : t('{who} asked you to pay', { who: session.friendName })} detail={cardSummary(request)}
          footer={request.approval ? t(request.bookedAt !== undefined ? 'Ride booked' : 'Uber ride approved') : t(request.payer === session.me ? 'Tap to check and pay' : 'Waiting for {who} to approve.', { who: session.friendName })} />
      )}
      {request?.kind === 'food' && (
        <Ticket title={isMine ? t('You asked {who} to pay', { who: session.friendName }) : t('{who} asked you to pay', { who: session.friendName })} detail={cardSummary(request)}
          footer={request.approval ? t('Order placed') : request.isChanging ? t('The food order is being changed') : t(request.payer === session.me ? 'Tap to check and pay' : 'Waiting for {who} to approve.', { who: session.friendName })} />
      )}
      {body.kind === 'card' && <Ticket title={t(body.title)} detail={body.detail} footer={t('Open in Together Tab')} />}
      {body.kind === 'ticket' && (
        <View style={[styles.row, { gap: 10 }]}>
          <Picture picture={posterFor(body.booking.quote.movieID)} size={30} tall label={t('Poster for {title}', { title: findMovie(body.booking.quote.movieID)?.title ?? '' })} />
          <View style={{ flex: 1, gap: 2 }}><Ticket title={`${t('Tickets')} · ${findMovie(body.booking.quote.movieID)?.title}`} detail={ticketDetail(body.booking)} footer={`${t('Sample tickets')} · ${body.booking.reference}`} /></View>
        </View>
      )}
      {!isText && <T size={11} tone={isMine ? color.soft : color.faint} style={{ alignSelf: 'flex-end', paddingRight: body.kind === 'photo' ? 6 : 0 }}>{timeLabel(message.sentAt)}{ticks}</T>}
    </View>
  );
  if (body.kind === 'doc') return <Pressable role="button" accessibilityHint={t('Opens it')} onPress={() => session.showDoc(body.docID)}>{content}</Pressable>;
  if (body.kind === 'card' || body.kind === 'ticket' || request) return <Pressable role="button" onPress={() => { if (request) session.showCard(request.id); openTogether(); }}>{content}</Pressable>;
  // Hold a message to copy it, or to change one's own words.
  if (isText && session.editingID === message.id) return <EditInPlace text={body.text} scrollTo={scrollTo} save={(text) => void session.saveEdit(text)} cancel={() => session.stopEditing()}
    rewrite={(text, how) => session.rewriteText(text, how)} />;
  const words = isText ? body.text : body.kind === 'voice' ? session.voiceTexts[message.id]?.text : undefined;
  if (!words) return content;
  const canEdit = isMine && isText && Date.now() - message.sentAt < editableMs;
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
  const words = body.kind === 'text' || body.kind === 'sharedAnswer' ? body.text : body.kind === 'voice' ? `🎤 ${t('Voice message')}` : body.kind === 'photo' ? `📷 ${t('Photo')}` : body.kind === 'location' ? `📍 ${t('Location')}` : t('Message');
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
function EditInPlace({ text, save, cancel, scrollTo, rewrite }: { text: string; save: (text: string) => void; cancel: () => void; scrollTo: (y: number) => void;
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
  // Matte black, as in the newest apps: a black card, near-black fields, and a thin line around it.
  const box = { borderWidth: 1, borderColor: '#1F1F21', backgroundColor: '#111112', color: color.white, borderRadius: 10, fontSize: 14, padding: 8 } as const;
  return (
    <View onStartShouldSetResponder={() => true} onLayout={(event) => { top.current = event.nativeEvent.layout.y; if (!placed.current) { placed.current = true; scrollTo(Math.max(0, top.current - 8)); } }}
      style={{ alignSelf: 'stretch', gap: 10, padding: 12, borderRadius: 18, borderWidth: 1, borderColor: '#2C2C2E', backgroundColor: '#050505' }}>
      <T bold size={13} tone={color.soft}>{t('Editing')}</T>
      {parts.map((part, index) => part.kind === 'words' ? (
        <TextInput key={index} multiline value={part.text} autoFocus={index === 0} accessibilityLabel={t('Message')}
          onChangeText={(value) => change(index, { kind: 'words', text: value })} style={[box, { minHeight: 120, textAlignVertical: 'top', fontSize: 16 }]} />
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
      <View style={{ gap: 8, paddingTop: 4, borderTopWidth: 1, borderColor: '#1F1F21' }}>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} keyboardShouldPersistTaps="always" style={{ flexGrow: 0 }} contentContainerStyle={{ gap: 6, paddingTop: 6 }}>
          {([['✦ Fix', undefined], ['Shorter', 'make it shorter'], ['Friendlier', 'make it friendlier and warmer'], ['More formal', 'make it more formal and polite'], ['Add emoji', 'add a fitting emoji or two']] as const).map(([label, asked]) => (
            <Pressable key={label} role="button" disabled={isRewriting} onPress={() => void askAI(asked)}
              style={({ pressed }) => ({ height: 32, paddingHorizontal: 12, borderRadius: 16, justifyContent: 'center', borderWidth: 1, borderColor: '#2C2C2E', backgroundColor: pressed ? '#2C2C2E' : '#151516', opacity: isRewriting ? 0.5 : 1 })}>
              <T bold size={13} tone="#F5F5F7">{t(label)}</T>
            </Pressable>
          ))}
        </ScrollView>
        <View style={[styles.row, { gap: 8 }]}>
          <TextInput value={how} onChangeText={setHow} placeholder={t('Tell Huddle AI how to change it…')} placeholderTextColor={color.faint}
            accessibilityLabel={t('Tell Huddle AI how to change it')} returnKeyType="send" onSubmitEditing={() => { if (how.trim()) void askAI(how); }}
            style={[box, { flex: 1, fontSize: 15, paddingVertical: 8 }]} />
          <Pressable role="button" accessibilityLabel={t('Change it with AI')} disabled={!how.trim() || isRewriting} onPress={() => void askAI(how)}
            style={{ width: 38, height: 38, borderRadius: 19, alignItems: 'center', justifyContent: 'center', backgroundColor: how.trim() ? '#F5F5F7' : '#151516', borderWidth: 1, borderColor: '#2C2C2E' }}>
            <Icon name="sparkle" size={16} color={how.trim() ? '#000000' : color.muted} />
          </Pressable>
        </View>
        {(isRewriting || before) && (
          <View style={[styles.row, { gap: 10 }]} aria-live="polite">
            <T size={13} tone={color.muted} style={{ flex: 1 }}>{isRewriting ? t('Huddle AI is rewriting…') : t('Changed by AI. Save to send the new words.')}</T>
            {!isRewriting && before && <PlainButton icon="back" label="Undo" text="Undo" tone={color.soft} onPress={() => { setParts(before); setBefore(undefined); }} />}
          </View>
        )}
      </View>
      <View style={[styles.row, { gap: 8, justifyContent: 'flex-end' }]}>
        <Button small label="Cancel" icon="close" finish="graphite" onPress={cancel} />
        <Button small label="Save" icon="send" finish="silver" onPress={() => save(textOf(parts))} />
      </View>
    </View>
  );
}

/** Copy, and Edit for one's own words, from holding a message. */
function MessageMenu({ words, canEdit, close, edit, reply, forward }: { words: string; canEdit: boolean; close: () => void; edit: () => void; reply: () => void; forward: () => void }) {
  const [copied, setCopied] = useState(false);
  return (
    <Modal transparent animationType="fade" onRequestClose={close}>
      <Pressable aria-hidden onPress={close} style={{ flex: 1, backgroundColor: '#000000AA', justifyContent: 'center', padding: 32 }}>
        <View style={[styles.box, { padding: 8, gap: 2 }]}>
          <T size={13} tone={color.muted} numberOfLines={3} style={{ padding: 10 }}>{words}</T>
          <MenuRow icon="reply" label="Reply" onPress={reply} />
          <MenuRow icon="forward" label="Forward" onPress={forward} />
          <MenuRow icon="doc" label={copied ? 'Copied' : 'Copy'} onPress={() => { void Clipboard.setStringAsync(words).then(() => { setCopied(true); setTimeout(close, 600); }); }} />
          {canEdit && <MenuRow icon="compose" label="Edit" onPress={edit} />}
          <MenuRow icon="close" label="Cancel" onPress={close} />
        </View>
      </Pressable>
    </Modal>
  );
}

const MenuRow = ({ icon, label, onPress }: { icon: 'doc' | 'compose' | 'close' | 'reply' | 'forward' | 'sparkle'; label: string; onPress: () => void }) => (
  <Pressable role="button" onPress={onPress} style={({ pressed }) => [styles.row, { gap: 12, minHeight: 48, paddingHorizontal: 10, borderRadius: 12, backgroundColor: pressed ? color.line : undefined }]}>
    <Icon name={icon} size={18} /><T bold size={15}>{t(label)}</T>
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

function Ticket({ title, detail, footer }: { title: string; detail: string; footer: string }) {
  return (
    <>
      <T bold size={14}>{title}</T>
      <T size={13} tone={color.soft}>{detail}</T>
      <T size={12} tone={color.muted}>{footer}</T>
    </>
  );
}

function ticketDetail({ quote }: Booking): string {
  const found = findShow(quote.movieID, quote.showID);
  return found ? `${found.theater.name}, ${dayLabel(quote.day)} ${found.show.time} · ${quote.seats.join(', ')}` : '';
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
  // A plain suggestion stays small; asking brings the full list.
  const movies = panel.movies?.movies.slice(0, panel.question ? 3 : 1) ?? [];
  // Only suggestions, with nothing asked: one slim row of chips over the message box, not a big box.
  const isSlim = !panel.question && !panel.isThinking && !panel.answer && !panel.problem && !panel.places && !panel.placesLink
    && !panel.events && !panel.trip && !panel.food && !panel.liveMovies;
  if (isSlim) return (
    <ScrollView horizontal style={{ flexGrow: 0 }} showsHorizontalScrollIndicator={false} keyboardShouldPersistTaps="always"
      contentContainerStyle={{ gap: 6, paddingHorizontal: 12, paddingTop: 8, alignItems: 'center' }}>
      <View aria-hidden style={[styles.center, { width: 26, height: 26, borderRadius: 13, backgroundColor: '#2C2C2E' }]}><Icon name="sparkle" size={13} color={color.soft} /></View>
      {canUndo && <SlimChip icon="close" label="Undo AI fix" onPress={() => session.undoPolish()} />}
      {fix && <SlimChip icon="check" label={fix.right} hint={t('Fix spelling: {word}', { word: fix.right })} onPress={() => session.setDraft(fix.corrected)} />}
      {panel.replies.map((reply) => <SlimChip key={reply} label={reply} hint={t('Put in the message box')} onPress={() => session.useReply(reply)} />)}
      {panel.movies && movies.map((movie) => <SlimChip key={movie.id} icon="share" label={movie.title} hint={`Share ${movie.title} to the Together Tab`} onPress={() => session.share(movie)} />)}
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
        {panel.isThinking && <T size={14} tone={color.soft}>{say(app.aiStep ?? 'Looking…')}</T>}
        {panel.problem && <T size={14} tone={color.soft}>{panel.problem}</T>}
        {panel.answer && (
          <>
            <ScrollView keyboardDismissMode={dismissMode} style={{ maxHeight: tall, flexGrow: 0 }}><RichText text={panel.answer} size={14} /></ScrollView>
            <ChangeAnswer changing={panel.changing} change={(instruction) => void session.refineAnswer(instruction)} typeChange={() => session.setChangingAnswer(true)} />
            {!isTyping && <Button small finish="white" label="Share in chat" icon="share" onPress={() => session.shareAnswer()} />}
          </>
        )}
        {panel.replies.length > 0 && (
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
            {panel.replies.map((reply) => (
              <Pressable key={reply} role="button" onPress={() => session.useReply(reply)} style={styles.chip}><T size={13}>{reply}</T></Pressable>
            ))}
          </View>
        )}
        {panel.placesLink && <><T size={14}>{say(placesOver)}</T><AppLink label={say('Open in Google Maps')} url={panel.placesLink} /></>}
        {panel.places && !panel.places.length && <T size={14}>{say('No places found. Try another area or word.')}</T>}
        {!!panel.places?.length && (
          <ScrollView keyboardDismissMode={dismissMode} style={{ maxHeight: tall, flexGrow: 0 }} contentContainerStyle={{ gap: 8 }}>
            {panel.places.slice(0, 3).map((place) => (
              <View key={place.id} style={[styles.box, { padding: 10, gap: 8 }]}>
                <PlaceDetails place={place} />
                <View style={[styles.row, { gap: 8 }]}>
                  <Button small label="Send details" icon="send" hint={place.name} onPress={() => { session.sharePlace(place); session.clearPanel(); }} />
                  <Button small finish="silver" label="Plan together" icon="ticket" hint={place.name}
                    onPress={() => session.openPlan('place', place.name, localDay(), [{ name: place.name, address: place.address ?? '', times: usualSlots, tickets: place.website ?? '' }])} />
                </View>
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
                <View style={[styles.row, { gap: 8 }]}>
                  <Button small label="Send details" icon="send" hint={event.name} onPress={() => { session.shareEvent(event); session.clearPanel(); }} />
                  {!event.isSample && <Button small finish="silver" label="Plan together" icon="ticket" hint={event.name}
                    onPress={() => session.openPlan('event', event.name, event.day, [{ name: event.venue, address: event.city, times: [event.time ?? 'Any time'], tickets: event.url ?? '' }])} />}
                </View>
              </View>
            ))}
          </ScrollView>
        )}
        {panel.trip && (
          <View style={[styles.box, styles.row, { padding: 10 }]}>
            <View style={{ flex: 1 }}>
              <T bold size={14}>{panel.trip.dropoff ? say('Uber to {place}', { place: panel.trip.dropoff }) : say('Uber ride')}</T>
              <T size={12} tone={color.muted}>
                {say('From {place}', { place: say(pickupLabel(panel.trip)) })} · {panel.trip.dropoff ? say('sample {price}', { price: priceLabel(ridesFor(panel.trip)[0]) }) : say('add the drop-off next')}
              </T>
            </View>
            <Button small label="Share" icon="share" hint="Share Uber ride to the Together Tab" onPress={() => session.shareRide()} />
          </View>
        )}
        {panel.food && (
          <View style={[styles.box, styles.row, { padding: 10 }]}>
            <View style={{ flex: 1 }}>
              <T bold size={14}>{say('Uber Eats order')}</T>
              <T size={12} tone={color.muted}>{findRestaurant(panel.food.restaurantID)?.name ?? say('Pick a place together')} · {say('sample menus')}</T>
            </View>
            <Button small label="Share" icon="share" hint="Share Uber Eats order to the Together Tab" onPress={() => session.shareFood()} />
          </View>
        )}
        {panel.liveMovies && (
          <ScrollView keyboardDismissMode={dismissMode} style={{ maxHeight: tall + 60, flexGrow: 0 }}>
            <LiveMoviesCard found={panel.liveMovies} share={(text) => { void session.perform({ type: 'sharedAnswer', text }); session.clearPanel(); }}
              planTogether={(movie) => session.openPlan('movie', movie.title, panel.liveMovies!.day, movie.theaters)} />
          </ScrollView>
        )}
        {panel.movies && movies.map((movie) => (
          <View key={movie.id} style={[styles.box, styles.row, { padding: 10 }]}>
            <View style={{ flex: 1 }}>
              <T bold size={14}>{movie.title}</T>
              <T size={12} tone={color.muted}>{say('{count} sample shows', { count: movie.starline.length + movie.grand.length })} · {dayLabel(panel.movies!.day)}</T>
            </View>
            <Button small label="Share" icon="share" hint={`Share ${movie.title} to the Together Tab`} onPress={() => session.share(movie)} />
          </View>
        ))}
      </PrivateBox>
    </View>
  );
}

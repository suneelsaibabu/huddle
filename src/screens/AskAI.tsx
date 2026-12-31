import { useRef, useState, type ComponentRef } from 'react';
import { Pressable, ScrollView, View } from 'react-native';
import { MessageText } from '../ui/RichText.tsx';
import { LiveMoviesCard } from './LiveMoviesCard.tsx';
import { liveMoviesText } from '../core/liveMovies.ts';
import * as Clipboard from 'expo-clipboard';
import { ChangeAnswer } from '../ui/ChangeAnswer.tsx';
import { app } from '../appModel.ts';
import type { AITurn } from '../core/aiChat.ts';
import { answersLeft, leftText } from '../core/aiLimit.ts';
import { t, translate, type Values } from '../core/language.ts';
import { isTripReady, pickupLabel, uberLink, type Trip } from '../core/rides.ts';
import { AppLink } from './HandOff.tsx';
import { Icon, type IconName } from '../ui/icons.tsx';
import { Button, PlainButton, T, Title, Wallpaper, styles, KeyboardScreen, dismissMode } from '../ui/kit.tsx';
import { color } from '../ui/theme.ts';
import { AIWave } from '../ui/AIWave.tsx';
import { isSampleVoice } from '../voice';
import { SendTo } from './SendTo.tsx';
import { ProposalCard } from './BookingParts.tsx';
import { Row as BookingRow } from './MyBookings.tsx';
import { Events } from './EventCard.tsx';
import { Places } from './PlaceCard.tsx';
import { AskBox } from './AskBox.tsx';
import { useVoice } from './useVoice.ts';
import { TalkView } from './TalkView.tsx';
import { LocationCard } from './Business.tsx';
import type { ListingReply } from '../core/listing.ts';

/** The person's own chat with AI, apart from every friend's chat. */
export function AskAI() {
  const { aiChat } = app;
  const scroll = useRef<ComponentRef<typeof ScrollView>>(null);
  // Moves down for something new at the end, not while an order is being filled in.
  const last = aiChat.turns[aiChat.turns.length - 1];
  // Open on a new chat; folded once there's a conversation, unless the person chose.
  const newest = `${last?.id} ${!!(last?.answer || last?.problem)}`;
  const shown = useRef('');
  const showNewest = () => {
    if (shown.current === newest) return;
    shown.current = newest;
    scroll.current?.scrollToEnd({ animated: true });
  };
  const submit = (text: string) => {
    if (!text.trim()) return;
    const editing = aiChat.editingID;
    if (editing) { aiChat.editingID = undefined; aiChat.setDraft(''); return void aiChat.editQuestion(editing, text); }
    aiChat.setDraft('');
    app.askAnywhere(text.trim());
  };
  // Speaking only types: what's heard stays in the box to check and send. Nothing is spoken back.
  // What's already in the box stays; new words are added after it.
  const before = useRef('');
  const [showsVoiceTip, setShowsVoiceTip] = useState(false);
  const voice = useVoice({
    begin: () => {
      before.current = aiChat.draft.trim();
      // For 5 seconds: the mic uses today's clear voice time, so stop it when done.
      setShowsVoiceTip(true);
      setTimeout(() => setShowsVoiceTip(false), 5000);
    },
    heard: (text) => aiChat.setDraft(before.current ? `${before.current} ${text}` : text),
    submit: () => {},
  });
  if (app.talk && app.showsTalkView) return <TalkView talk={app.talk} />;

  return (
    <KeyboardScreen>
      <Wallpaper />
      <View style={[styles.row, { paddingHorizontal: 20, paddingVertical: 8, backgroundColor: color.black, borderBottomWidth: 1, borderColor: '#1F2024' }]}>
        <Icon name="sparkle" size={20} color={color.bright} />
        <View style={{ flex: 1 }}><Title size={20}>Huddle AI</Title></View>
        <T size={12} tone={color.muted}>{t(leftText(app.aiUse), { count: answersLeft(app.aiUse) })}</T>
      </View>
      <ScrollView keyboardDismissMode={dismissMode} ref={scroll} style={{ flex: 1 }} contentContainerStyle={{ padding: 14, gap: 8, flexGrow: 1, justifyContent: 'flex-end' }} keyboardShouldPersistTaps="handled"
        onContentSizeChange={showNewest} onLayout={() => scroll.current?.scrollToEnd({ animated: false })}>
        {!aiChat.turns.length && (
          <View style={answerBox}><T>{t('Try “find a dentist near me”, “order dinner” or “change language”. Only you see this.')}</T></View>
        )}
        {!aiChat.turns.length && app.aiServer && (
          <T size={12} tone={color.muted}>{t('Questions Huddle can’t answer on this phone go to Claude, made by Anthropic.')}</T>
        )}
        {aiChat.turns.map((turn, i) => <Turn key={turn.id} turn={turn} isLast={i === aiChat.turns.length - 1} />)}
      </ScrollView>
      <View style={{ paddingHorizontal: 12, paddingVertical: 10, gap: 6, backgroundColor: color.black, borderTopWidth: 1, borderColor: '#1F2024' }}>
        {/* Only while listening, or when the mic had a problem: AI is always only for you, so no note otherwise. */}
        {(voice.isListening || !!voice.problem) && (
          <View style={styles.row} aria-live="polite">
            {voice.isListening ? <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: '#FF3B30' }} /> : <Icon name="lock" size={13} color={color.soft} />}
            <T bold size={12} tone={color.soft} style={{ flex: 1 }}>
              {voice.isListening && showsVoiceTip ? t('Listening… Tap the red button when you’re done.')
                : voice.isListening ? `${t('Listening…')}${isSampleVoice ? ` (${t('sample voice in this preview')})` : ''}` : t(voice.problem ?? '')}
            </T>
          </View>
        )}
        {!!aiChat.editingID && (
          <View style={[styles.row, { gap: 8 }]}>
            <Icon name="compose" size={13} color={color.soft} />
            <T bold size={12} tone={color.soft} style={{ flex: 1 }}>{t('Editing your question. Send asks it again.')}</T>
            <PlainButton label="Cancel" onPress={() => aiChat.cancelEdit()} />
          </View>
        )}
        <AskBox text={aiChat.draft} setText={(text) => aiChat.typeDraft(text)} submit={submit} voice={voice} />
      </View>
    </KeyboardScreen>
  );
}

// Like Claude: the question in a soft bubble on the right, the answer as plain text across the whole page.
const bubble = { maxWidth: '82%', paddingHorizontal: 14, paddingVertical: 10, borderRadius: 20, gap: 8 } as const;
const answerBox = { alignSelf: 'stretch', width: '100%', gap: 12, paddingHorizontal: 2, paddingTop: 4 } as const;

function Turn({ turn, isLast }: { turn: AITurn; isLast: boolean }) {
  const { id, question, language, answer, problem, changing } = turn;
  const { aiChat } = app;
  // An answer uses the language of its question.
  const say = (text: string, values?: Values) => translate(language, text, values);
  return (
    <>
      <Pressable onLongPress={() => app.aiChat.startEdit(id)} accessibilityHint={t('Hold to edit your question')}
        style={{ ...bubble, alignSelf: 'flex-end', marginTop: 10, backgroundColor: aiChat.editingID === id ? '#3A3C42' : '#232428' }}><T size={16} style={{ lineHeight: 23 }}>{question}</T></Pressable>
      <View aria-live="polite" style={answerBox}>
        {!answer && (problem ? <T tone={color.soft}>{say(problem)}</T> : <View style={[styles.row, { gap: 10 }]}><AIWave size={6} tint={color.soft} /><T tone={color.soft}>{app.aiStep ? say(app.aiStep) : say('Looking…')}</T></View>)}
        {/* A long answer folds, with Show all, so it never fills the whole chat. */}
        {answer?.kind === 'text' && <MessageText text={answer.text} size={16} fold={1200} />}
        {/* What it found in the chats, to open: each doc in its chat, and the chat itself. */}
        {answer?.kind === 'text' && 'links' in answer && !!answer.links?.length && (
          <View style={{ gap: 6 }}>
            {answer.links.map((link) => (
              <Pressable key={`${link.chatID}-${link.docID ?? 'chat'}`} role="button" onPress={() => app.openFromAnswer(link)}
                style={({ pressed }) => [styles.row, { gap: 10, minHeight: 46, paddingHorizontal: 12, borderRadius: 14, borderWidth: 1, borderColor: color.edge, backgroundColor: pressed ? '#2C2C2E' : '#111214' }]}>
                <Icon name={link.docID ? 'doc' : 'chats'} size={17} color={color.white} />
                <T bold size={14} numberOfLines={1} style={{ flex: 1 }}>{link.docID ? link.label : say('Open chat with {name}', { name: link.label.replace(/^Open chat with /, '') })}</T>
                <Icon name="next" size={14} color={color.faint} />
              </Pressable>
            ))}
          </View>
        )}
        {answer?.kind === 'text' && (
          <>
            {/* Under the answer, like Claude: copy and send, then the ways to change it. */}
            <View style={[styles.row, { gap: 4, marginLeft: -6 }]}>
              <AnswerAction icon="copy" label="Copy" onPress={() => void Clipboard.setStringAsync(answer.text)} />
              <SendTo label="Send to a friend" icon="forward" isRound isQuiet message={() => answer.text}
                pick={(session) => { void session.perform({ type: 'sharedAnswer', text: answer.text }); app.openChat(session); }} />
            </View>
            {/* The ways to change it sit only under the newest answer; older ones keep Copy and Send. */}
            {(isLast || !!changing) && <ChangeAnswer changing={changing} change={(instruction) => void app.aiChat.refine(id, instruction)} editQuestion={() => app.aiChat.startEdit(id)} />}
          </>
        )}
        {answer?.kind === 'liveMovies' && <LiveMoviesCard found={answer.found} />}
        {answer?.kind === 'places' && <Places answer={answer} say={say} />}
        {answer?.kind === 'events' && <Events answer={answer} say={say} />}
        {answer?.kind === 'listings' && <Listings reply={answer.reply} say={say} />}
        {answer?.kind === 'booking' && (
          <View style={{ gap: 8 }}>
            {!!answer.text && <T>{t(answer.text, answer.values)}</T>}
            {!!answer.proposalID && <ProposalCard id={answer.proposalID} />}
            {answer.showsList && app.bookings.all.slice(0, 4).map((booking) => <BookingRow key={booking.code} booking={booking} isPast={booking.status === 'cancelled' || booking.startsAt < Date.now()} />)}
            <Button small label="Open My bookings" icon="ticket" finish="graphite" onPress={() => app.openBookings()} />
          </View>
        )}
        {/* Huddle can't book a ride, so it gives Uber's own link, set to where they're going. */}
        {answer?.kind === 'ride' && (
          <View style={{ gap: 8, paddingVertical: 4 }}>
            <View>
              <T bold size={14}>{answer.trip.dropoff ? say('Uber to {place}', { place: answer.trip.dropoff }) : say('Uber ride')}</T>
              <T size={12} tone={color.muted}>{say('From {place}', { place: say(pickupLabel(answer.trip)) })}{answer.trip.dropoff ? '' : ` · ${say('Choose where to in Uber')}`}</T>
            </View>
            <AppLink label={say('Open in Uber')} url={uberLink(answer.trip)} />
            <SendTo label="Send to a friend" icon="forward" isRound message={() => rideMessage(answer.trip)} isQuiet
              pick={(session) => { void session.perform({ type: 'message', text: rideMessage(answer.trip) }); app.openChat(session); }} />
          </View>
        )}
      </View>
      {/* Forward sits outside the answer, at its bottom right, like forwarding a message. */}
      {answer?.kind === 'liveMovies' && (
        <View style={{ marginTop: -4, marginBottom: 2, marginLeft: 4 }}>
          <SendTo label="Send to a friend" icon="forward" isRound isQuiet
            message={() => liveMoviesText(answer.found)}
            pick={(session) => { void session.perform({ type: 'sharedAnswer', text: liveMoviesText(answer.found) }); app.openChat(session); }} />
        </View>
      )}
    </>
  );
}

/** Uber's own link, which works for anyone. */
const rideMessage = (trip: Trip) => (isTripReady(trip) ? `${t('Uber to {place}', { place: trip.dropoff })}: ${uberLink(trip)}` : t('Shall we take an Uber?'));

/** An answer from what businesses listed, with each place to chat with or call. Only this person sees it. */
function Listings({ reply, say }: { reply: ListingReply; say: (text: string, values?: Values) => string }) {
  const shown = reply.handoff ? [reply.handoff] : reply.matches;
  return (
    <View style={{ gap: 4 }}>
      <T selectable>{reply.parts.map(({ text, values }) => say(text, values)).join(' ')}</T>
      {shown.map((match) => <LocationCard key={`${match.listingID}-${match.location.id}`} match={match} />)}
      <T size={12} tone={color.muted}>{say(app.hereIsSample ? 'From businesses’ own listed data. Sample businesses, measured from a spot in Austin.' : 'From businesses’ own listed data.')}</T>
    </View>
  );
}

/** A small round action under an answer, such as Copy; it shows a tick for a moment once done. */
function AnswerAction({ icon, label, onPress }: { icon: IconName; label: string; onPress: () => void }) {
  const [isDone, setDone] = useState(false);
  return (
    <Pressable role="button" accessibilityLabel={t(label)} hitSlop={6} onPress={() => { onPress(); setDone(true); setTimeout(() => setDone(false), 1400); }}
      style={({ pressed }) => [styles.center, { width: 40, height: 40, borderRadius: 20, backgroundColor: pressed ? '#2C2C2E' : 'transparent' }]}>
      <Icon name={isDone ? 'check' : icon} size={17} color={color.soft} />
    </Pressable>
  );
}

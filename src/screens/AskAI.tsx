import { useRef, type ComponentRef } from 'react';
import { KeyboardAvoidingView, Platform, ScrollView, View } from 'react-native';
import { app } from '../appModel.ts';
import type { AITurn } from '../core/aiChat.ts';
import { answersLeft } from '../core/aiLimit.ts';
import { dayLabel } from '../core/catalog.ts';
import { findRestaurant } from '../core/food.ts';
import { t, translate, type Values } from '../core/language.ts';
import { pickupLabel, priceLabel, ridesFor } from '../core/rides.ts';
import { orderFor } from '../core/room.ts';
import type { ChatSession } from '../core/session.ts';
import { Icon } from '../ui/icons.tsx';
import { Button, PlainButton, T, Title, Wallpaper, styles } from '../ui/kit.tsx';
import { color } from '../ui/theme.ts';
import { isSampleVoice } from '../voice';
import { FriendButtons } from './FriendButtons.tsx';
import { FoodCard } from './FoodCard.tsx';
import { AskBox } from './AskBox.tsx';
import { useVoice } from './useVoice.ts';

/** The person's own chat with AI, apart from every friend's chat. */
export function AskAI() {
  const { aiChat } = app;
  const scroll = useRef<ComponentRef<typeof ScrollView>>(null);
  // Moves down for something new at the end, not while an order is being filled in.
  const last = aiChat.turns[aiChat.turns.length - 1];
  const newest = `${last?.id} ${!!(last?.answer || last?.problem)} ${!!last?.solo}`;
  const shown = useRef('');
  const showNewest = () => {
    if (shown.current === newest) return;
    shown.current = newest;
    scroll.current?.scrollToEnd({ animated: true });
  };
  const submit = (text: string) => {
    if (!text.trim()) return;
    aiChat.setDraft('');
    app.askAnywhere(text.trim());
  };
  const voice = useVoice({ begin: () => {}, heard: (text) => aiChat.setDraft(text), submit });

  return (
    <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'web' ? undefined : 'padding'}>
      <Wallpaper />
      <View style={[styles.row, { paddingHorizontal: 20, paddingVertical: 8, backgroundColor: color.black, borderBottomWidth: 1, borderColor: '#1F2024' }]}>
        <Icon name="sparkle" size={20} color={color.bright} />
        <View style={{ flex: 1 }}><Title size={20}>Huddle AI</Title></View>
        {!app.usesOwnAI && <T size={12} tone={color.muted}>{t('{count} left today', { count: answersLeft(app.aiUse) })}</T>}
      </View>
      <ScrollView ref={scroll} style={{ flex: 1 }} contentContainerStyle={{ padding: 14, gap: 8, flexGrow: 1, justifyContent: 'flex-end' }} keyboardShouldPersistTaps="handled"
        onContentSizeChange={showNewest} onLayout={() => scroll.current?.scrollToEnd({ animated: false })}>
        {!aiChat.turns.length && (
          <View style={answerBox}><T>{t('Try “change language”, “where’s my chat with Alex?” or “order dinner”. Only you see this.')}</T></View>
        )}
        {aiChat.turns.map((turn) => <Turn key={turn.id} turn={turn} />)}
      </ScrollView>
      <View style={{ paddingHorizontal: 12, paddingVertical: 10, gap: 6, backgroundColor: color.black, borderTopWidth: 1, borderColor: '#1F2024' }}>
        <View style={styles.row} aria-live="polite">
          <Icon name={voice.isListening ? 'mic' : 'lock'} size={13} color={color.soft} />
          <T bold size={12} tone={color.soft} style={{ flex: 1 }}>
            {voice.isListening ? `${t('Listening…')}${isSampleVoice ? ` (${t('sample voice in this preview')})` : ''}` : t(voice.problem ?? 'Only you see this')}
          </T>
        </View>
        <AskBox text={aiChat.draft} setText={(text) => aiChat.setDraft(text)} submit={submit} voice={voice} />
      </View>
    </KeyboardAvoidingView>
  );
}

const bubble = { maxWidth: '86%', paddingHorizontal: 12, paddingVertical: 8, borderRadius: 16, borderWidth: 1, gap: 8 } as const;
const answerBox = { ...bubble, alignSelf: 'flex-start', borderBottomLeftRadius: 4, borderColor: color.line, backgroundColor: color.surface } as const;

function Turn({ turn }: { turn: AITurn }) {
  const { id, question, language, answer, problem } = turn;
  const order = app.aiChat.orderIn(turn);
  const total = order && orderFor(order.card);
  const askToPay = (session: ChatSession) => {
    if (!total) return;
    const who = session.friendName;
    // The chat opens right away, so the request can't be sent twice.
    void session.requestPayment(total).then((isSent) => { if (isSent) app.aiChat.orderSent(id, say('I asked {who} to pay for your order. Follow it in your chat with {who}.', { who })); });
    app.openChat(session, true);
  };
  // An answer uses the language of its question.
  const say = (text: string, values?: Values) => translate(language, text, values);
  return (
    <>
      <View style={{ ...bubble, alignSelf: 'flex-end', borderBottomRightRadius: 4, borderColor: color.lineStrong, backgroundColor: '#32353B' }}><T>{question}</T></View>
      <View aria-live="polite" style={[answerBox, answer && answer.kind !== 'text' && { width: '86%' }, order && { width: '100%', maxWidth: '100%' }]}>
        {!answer && <T tone={color.soft}>{problem ?? say('Looking…')}</T>}
        {answer?.kind === 'text' && <T selectable>{answer.text}</T>}
        {answer?.kind === 'movies' && answer.result.movies.slice(0, 3).map((movie) => (
          <Result key={movie.id} title={movie.title} detail={`${say('{count} sample shows', { count: movie.starline.length + movie.grand.length })} · ${dayLabel(answer.result.day)}`}
            share={(session) => session.openCard(movie, answer.result.day)} />
        ))}
        {answer?.kind === 'ride' && (
          <Result title={answer.trip.dropoff ? say('Uber to {place}', { place: answer.trip.dropoff }) : say('Uber ride')}
            detail={`${say('From {place}', { place: say(pickupLabel(answer.trip)) })} · ${answer.trip.dropoff ? say('sample {price}', { price: priceLabel(ridesFor(answer.trip)[0]) }) : say('add the drop-off next')}`}
            share={(session) => session.openRide(answer.trip)} />
        )}
        {order && (
          <>
            <FoodCard session={order.person} card={order.card} isSolo orderMore={() => app.aiChat.orderMore(t('Order more'), order.card.restaurantID)} />
            {total && !order.card.approval && <FriendButtons label="Ask someone to pay" friendLabel="Ask {who} to pay" icon="send" isQuiet pick={askToPay} />}
            {!order.card.approval && <PlainButton icon="share" label="Share it instead" text="Share it instead" tone={color.soft} onPress={() => app.aiChat.dropOrder(id)} style={{ marginVertical: -4 }} />}
          </>
        )}
        {answer?.kind === 'food' && !order && (
          <Result title={say('Uber Eats order')} detail={`${findRestaurant(answer.restaurantID)?.name ?? say('Pick a place to eat')} · ${say('sample menus')}`}
            question={say('Is this just for you, or do you want to share it with someone?')} forMe={() => app.aiChat.orderForMe(id)}
            share={(session) => session.openFood(answer.restaurantID)} />
        )}
      </View>
    </>
  );
}

/** Something to plan with a friend. It goes to a friend's Together Tab only after the person taps that friend. */
function Result({ title, detail, question, forMe, share }: { title: string; detail: string; /** Asks who it's for, when it can also be for this person alone. */ question?: string; forMe?: () => void; share: (session: ChatSession) => void }) {
  return (
    <View style={{ gap: 8, paddingVertical: 4 }}>
      <View>
        <T bold size={14}>{title}</T>
        <T size={12} tone={color.muted}>{detail}</T>
      </View>
      {question && <T size={14}>{question}</T>}
      {forMe && <Button small label="Just for me" icon="person" onPress={forMe} />}
      <FriendButtons label="Share" friendLabel="Share with {who}" icon="share" isQuiet={!!forMe} pick={(session) => { share(session); app.openChat(session, true); }} />
    </View>
  );
}

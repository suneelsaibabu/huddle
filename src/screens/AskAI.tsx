import { useRef, useState, type ComponentRef } from 'react';
import { Pressable, ScrollView, TextInput, View } from 'react-native';
import { MessageText } from '../ui/RichText.tsx';
import { blocksOf } from '../core/richText.ts';
import { LiveMoviesCard } from './LiveMoviesCard.tsx';
import { liveMoviesText, type LiveMovie } from '../core/liveMovies.ts';
import { ChangeAnswer } from '../ui/ChangeAnswer.tsx';
import { app } from '../appModel.ts';
import type { AITurn } from '../core/aiChat.ts';
import { answersLeft, leftText } from '../core/aiLimit.ts';
import { dayLabel } from '../core/catalog.ts';
import { findRestaurant } from '../core/food.ts';
import { t, translate, type Values } from '../core/language.ts';
import { isTripReady, pickupLabel, priceLabel, ridesFor, uberLink, type Trip } from '../core/rides.ts';
import { moneyIn } from '../core/countries.ts';
import { needsAddress, orderFor, rideQuoteFor, type FoodOrder, type RideQuote } from '../core/room.ts';
import type { ChatSession } from '../core/session.ts';
import { Icon } from '../ui/icons.tsx';
import { Button, PlainButton, Shortcut, T, Title, Wallpaper, styles, KeyboardScreen, dismissMode } from '../ui/kit.tsx';
import { color } from '../ui/theme.ts';
import { isSampleVoice } from '../voice';
import { FoodCard } from './FoodCard.tsx';
import { pickupFirst, RideCard } from './RideCard.tsx';
import { SendTo } from './SendTo.tsx';
import { ForSomeone } from './ForSomeone.tsx';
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
  const showsShortcuts = app.showsAIShortcuts ?? !aiChat.turns.length;
  const newest = `${last?.id} ${!!(last?.answer || last?.problem)} ${!!last?.solo}`;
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
  const [forSomeone, setForSomeone] = useState<'ride' | 'food'>();
  // Speaking only types: what's heard stays in the box to check and send. Nothing is spoken back.
  const voice = useVoice({ begin: () => {}, heard: (text) => aiChat.setDraft(text), submit: () => {} });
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
        {aiChat.turns.map((turn) => <Turn key={turn.id} turn={turn} />)}
      </ScrollView>
      <View style={{ paddingHorizontal: 12, paddingVertical: 10, gap: 6, backgroundColor: color.black, borderTopWidth: 1, borderColor: '#1F2024' }}>
        <View style={styles.row} aria-live="polite">
          <Icon name={voice.isListening ? 'mic' : 'lock'} size={13} color={color.soft} />
          <T bold size={12} tone={color.soft} style={{ flex: 1 }}>
            {voice.isListening ? `${t('Listening…')}${isSampleVoice ? ` (${t('sample voice in this preview')})` : ''}` : t(voice.problem ?? 'Only you see this')}
          </T>
          {/* The shortcuts fold away so the chat has the room; tap to open or close them. */}
          <Pressable role="button" aria-expanded={showsShortcuts} accessibilityLabel={t(showsShortcuts ? 'Hide shortcuts' : 'Show shortcuts')} hitSlop={10}
            onPress={() => app.setShowsAIShortcuts(!showsShortcuts)} style={[styles.row, { gap: 4, paddingHorizontal: 10, height: 26, borderRadius: 13, backgroundColor: color.raised }]}>
            <T bold size={12} tone={color.soft}>{t('Shortcuts')}</T>
            <Icon name={showsShortcuts ? 'down' : 'up'} size={13} color={color.soft} />
          </Pressable>
        </View>
        {showsShortcuts && (
          <View style={{ flexDirection: 'row', gap: 4 }}>
            <Shortcut icon="car" label="Ride for someone" onPress={() => setForSomeone('ride')} />
            <Shortcut icon="food" label="Food for someone" onPress={() => setForSomeone('food')} />
            <Shortcut icon="ticket" label="Book something" hint={t('Starts a booking question to AI')} onPress={() => aiChat.setDraft(`${t('Book')} `)} />
          </View>
        )}
        {aiChat.editingID && (
          <View style={[styles.row, { gap: 8 }]}>
            <Icon name="compose" size={13} color={color.soft} />
            <T bold size={12} tone={color.soft} style={{ flex: 1 }}>{t('Editing your question. Send asks it again.')}</T>
            <PlainButton label="Cancel" onPress={() => aiChat.cancelEdit()} />
          </View>
        )}
        <AskBox text={aiChat.draft} setText={(text) => aiChat.typeDraft(text)} submit={submit} voice={voice} />
      </View>
      {forSomeone && <ForSomeone kind={forSomeone} close={() => setForSomeone(undefined)} />}
    </KeyboardScreen>
  );
}

/** Tables and code read better across the whole width. */
const hasWideParts = (text: string) => blocksOf(text).some((block) => block.kind === 'table' || block.kind === 'code');
const bubble = { maxWidth: '86%', paddingHorizontal: 12, paddingVertical: 8, borderRadius: 16, borderWidth: 1, gap: 8 } as const;
const answerBox = { ...bubble, alignSelf: 'flex-start', borderBottomLeftRadius: 4, borderColor: color.line, backgroundColor: color.surface } as const;

function Turn({ turn }: { turn: AITurn }) {
  const { id, question, language, answer, problem, changing } = turn;
  const { aiChat } = app;
  const order = app.aiChat.orderIn(turn);
  const food = order?.card.kind === 'food' ? order.card : undefined;
  const total = food && orderFor(food);
  /** An order that's already being made can't go to someone else, even while more is added. */
  const canHandOver = !!order && !order.card.approval && !food?.before;
  const ride = order?.card.kind === 'ride' && !order.card.approval ? rideQuoteFor(order.card) : undefined;
  const askToPay = (session: ChatSession) => {
    if (!total && !ride) return;
    const who = session.friendName;
    // The chat opens right away, so the request can't be sent twice.
    void (total ? session.requestPayment(total, food?.to) : session.requestRide(ride!)).then((isSent) => {
      if (isSent) app.aiChat.orderSent(id, say(total ? 'I asked {who} to pay for your order. Follow it in your chat with {who}.' : 'I asked {who} to pay for your ride. Follow it in your chat with {who}.', { who }));
    });
    app.openChat(session, true);
  };
  // An answer uses the language of its question.
  const say = (text: string, values?: Values) => translate(language, text, values);
  const [planMovie, setPlanMovie] = useState<LiveMovie>();
  return (
    <>
      <Pressable onLongPress={() => app.aiChat.startEdit(id)} accessibilityHint={t('Hold to edit your question')}
        style={{ ...bubble, alignSelf: 'flex-end', borderBottomRightRadius: 4, borderColor: color.lineStrong, backgroundColor: aiChat.editingID === id ? '#45484F' : '#32353B' }}><T>{question}</T></Pressable>
      <View aria-live="polite" style={[answerBox, answer && answer.kind !== 'text' && { width: '86%' }, answer?.kind === 'text' && hasWideParts(answer.text) && { width: '100%', maxWidth: '100%' }, answer?.kind === 'liveMovies' && { width: '100%', maxWidth: '100%' }, order && { width: '100%', maxWidth: '100%' }]}>
        {!answer && <T tone={color.soft}>{problem ? say(problem) : app.aiStep ? say(app.aiStep) : say('Looking…')}</T>}
        {/* A long answer folds, with Show all, so it never fills the whole chat. */}
        {answer?.kind === 'text' && <MessageText text={answer.text} fold={380} />}
        {answer?.kind === 'text' && (
          <SendTo label="Send to a friend" icon="share" message={() => answer.text} isQuiet
            pick={(session) => { void session.perform({ type: 'sharedAnswer', text: answer.text }); app.openChat(session, true); }} />
        )}
        {answer?.kind === 'text' && (
          <ChangeAnswer changing={changing} change={(instruction) => void app.aiChat.refine(id, instruction)} editQuestion={() => app.aiChat.startEdit(id)} />
        )}
        {answer?.kind === 'movies' && answer.result.movies.slice(0, 3).map((movie) => (
          <Result key={movie.id} title={movie.title} detail={`${say('{count} sample shows', { count: movie.starline.length + movie.grand.length })} · ${dayLabel(answer.result.day)}`}
            message={() => t('Want to see {movie}? {day}', { movie: movie.title, day: dayLabel(answer.result.day) })}
            share={(session) => session.openCard(movie, answer.result.day)} />
        ))}
        {answer?.kind === 'liveMovies' && <LiveMoviesCard found={answer.found} planTogether={setPlanMovie} />}
        {answer?.kind === 'liveMovies' && planMovie && (
          <SendTo label={say('Pick a friend to book {movie} with', { movie: planMovie.title })} icon="ticket" message={() => liveMoviesText({ ...answer.found, movies: [planMovie] })}
            pick={(session) => { session.openPlan('movie', planMovie.title, answer.found.day, planMovie.theaters); setPlanMovie(undefined); app.openChat(session, true); }} />
        )}
        {answer?.kind === 'liveMovies' && (
          <SendTo label="Send to a friend" icon="share" message={() => liveMoviesText(answer.found)} isQuiet
            pick={(session) => { void session.perform({ type: 'sharedAnswer', text: liveMoviesText(answer.found) }); app.openChat(session, true); }} />
        )}
        {answer?.kind === 'places' && <Places answer={answer} say={say} />}
        {answer?.kind === 'events' && <Events answer={answer} say={say} />}
        {answer?.kind === 'listings' && <Listings reply={answer.reply} say={say} />}
        {answer?.kind === 'booking' && (
          <View style={{ gap: 8 }}>
            {answer.text && <T>{t(answer.text, answer.values)}</T>}
            {answer.proposalID && <ProposalCard id={answer.proposalID} />}
            {answer.showsList && app.bookings.all.slice(0, 4).map((booking) => <BookingRow key={booking.code} booking={booking} isPast={booking.status === 'cancelled' || booking.startsAt < Date.now()} />)}
            <Button small label="Open My bookings" icon="ticket" finish="graphite" onPress={() => app.openBookings()} />
          </View>
        )}
        {answer?.kind === 'ride' && !order && (
          <Result title={answer.trip.dropoff ? say('Uber to {place}', { place: answer.trip.dropoff }) : say('Uber ride')}
            detail={`${say('From {place}', { place: say(pickupLabel(answer.trip)) })} · ${answer.trip.dropoff ? say('sample {price}', { price: priceLabel(ridesFor(answer.trip)[0]) }) : say('add the drop-off next')}`}
            question={say('Is this just for you, or do you want to share it with someone?')} forMe={() => app.aiChat.orderForMe(id)}
            message={() => rideMessage(answer.trip)} share={(session) => session.openRide(answer.trip)} />
        )}
        {order && (
          <>
            {order.card.kind === 'ride' ? <RideCard session={order.person} card={order.card} />
              : <FoodCard session={order.person} card={order.card} isSolo orderMore={() => app.aiChat.orderMore(t('Order more'), food?.restaurantID, food?.to)} />}
            {total && canHandOver && food && !needsAddress(food) && <SendTo label="Ask someone to pay" icon="send" isQuiet pick={askToPay} message={() => payMessage(total)} />}
            {ride && (ride.pickup ? <SendTo label="Ask someone to pay" icon="send" isQuiet pick={askToPay} message={() => payRideMessage(ride)} /> : <T size={13} tone={color.muted}>{say(pickupFirst)}</T>)}
            {canHandOver && <PlainButton icon="share" label="Share it instead" text="Share it instead" tone={color.soft} onPress={() => app.aiChat.dropOrder(id)} style={{ marginVertical: -4 }} />}
          </>
        )}
        {answer?.kind === 'food' && !order && (
          <Result title={say('Uber Eats order')} detail={`${findRestaurant(answer.restaurantID)?.name ?? say('Pick a place to eat')} · ${say('sample menus')}`}
            question={say('Is this just for you, or do you want to share it with someone?')} forMe={() => app.aiChat.orderForMe(id)}
            message={() => t('Want to order food together? {place}', { place: findRestaurant(answer.restaurantID)?.name ?? '' }).trim()} share={(session) => session.openFood(answer.restaurantID, answer.to)} />
        )}
      </View>
    </>
  );
}

/** For people outside Huddle. A pay link needs a server, so this only tells them what the order is. */
function payMessage(order: FoodOrder): string {
  const restaurant = findRestaurant(order.restaurantID);
  const dishes = order.lines.map((line) => `${line.count} × ${restaurant?.menu.find((dish) => dish.id === line.dishID)?.name}`).join(', ');
  return t('Could you pay for my order? {place}: {dishes}. Total {total}. This is a test order in Huddle, so please don’t send money.', { place: restaurant?.name ?? '', dishes, total: moneyIn(order.totalCents, order.region) });
}

/** Whoever opens the link books and pays in their own Uber. */
const payRideMessage = (ride: RideQuote) =>
  t('Could you book and pay for this {ride}? From {pickup} to {place}, for {who}. In Uber, set the rider to {who}: {link}', { ride: ride.name, pickup: ride.pickup, place: ride.dropoff, who: ride.rider || (app.profile?.name ?? ''), link: uberLink(ride) });

/** Uber's own link, which works for anyone. */
const rideMessage = (trip: Trip) => (isTripReady(trip) ? `${t('Uber to {place}', { place: trip.dropoff })}: ${uberLink(trip)}` : t('Shall we take an Uber together?'));

/** Something to plan with a friend. It goes to a friend's Together Tab only after the person taps that friend. */
function Result({ title, detail, message, question, forMe, share }: { message: () => string; title: string; detail: string; /** Asks who it's for, when it can also be for this person alone. */ question?: string; forMe?: () => void; share: (session: ChatSession) => void }) {
  return (
    <View style={{ gap: 8, paddingVertical: 4 }}>
      <View>
        <T bold size={14}>{title}</T>
        <T size={12} tone={color.muted}>{detail}</T>
      </View>
      {question && <T size={14}>{question}</T>}
      {forMe && <Button small label="Just for me" icon="person" onPress={forMe} />}
      <SendTo label="Share with someone" icon="share" message={message} isQuiet={!!forMe} pick={(session) => { share(session); app.openChat(session, true); }} />
    </View>
  );
}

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

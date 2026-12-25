import { t } from '../core/language.ts';
import { useState } from 'react';
import { Pressable, ScrollView, View } from 'react-native';
import { app } from '../appModel.ts';
import { movieSavingsCents } from '../core/aiLimit.ts';
import { dayLabel, findMovie, findShow, money, mostTickets, movies, theatersFor, type Show } from '../core/catalog.ts';
import { agreedShowID, cardSummary, ticketsOf, cardTitle, isFinal, quoteFor, stageOf, totalCents, type Booking, type MovieCard, type Quote } from '../core/room.ts';
import { FoodCard } from './FoodCard.tsx';
import { RideCard } from './RideCard.tsx';
import type { ChatSession } from '../core/session.ts';
import { Icon } from '../ui/icons.tsx';
import { Avatar, Button, Metal, NeonFrame, Page, PlainButton, RoundButton, T, Title, styles, dismissMode } from '../ui/kit.tsx';
import { color } from '../ui/theme.ts';
import { Picture } from '../ui/Picture.tsx';
import { posterFor } from '../core/pictures.ts';
import { menus } from '../core/bookings.ts';
import { ExtrasPicker } from './BookingParts.tsx';
import { SeatPicker, SeatPreview } from './SeatPicker.tsx';
import { layouts } from '../core/bookings.ts';

type CardProps = { session: ChatSession; card: MovieCard };

/** The shared workspace. Every tap here is an event that both friends see. */
export function TogetherPanel({ session }: { session: ChatSession }) {
  const { card, isTogetherMinimized: isMinimized } = session;
  const { cards } = session.room;
  return (
    <View style={{ marginHorizontal: 12, marginTop: 10, paddingBottom: isMinimized ? 0 : 12, gap: 2, borderRadius: 20, borderWidth: 1, borderColor: color.lineStrong, backgroundColor: color.panel, flexShrink: 1 }}>
      <Pressable role="button" aria-expanded={!isMinimized} accessibilityLabel={`${t('Together Tab')}: ${t(isMinimized ? 'Maximize' : 'Minimize')}`}
        onPress={() => session.minimizeTogether(!isMinimized)} style={({ pressed }) => [styles.row, { minHeight: 44, paddingHorizontal: 12, opacity: pressed ? 0.7 : 1 }]}>
        <Icon name="together" size={17} />
        <T bold size={12} style={{ letterSpacing: 1, flexShrink: 0 }}>{t('Together Tab').toUpperCase()}</T>
        <View style={{ flex: 1 }} />
        {!isMinimized && session.friend && (
          <View aria-hidden style={{ flexDirection: 'row' }}>
            <View style={{ borderRadius: 13, borderWidth: 2, borderColor: color.panel }}><Avatar name={session.friendName} size={22} /></View>
            <View style={{ borderRadius: 13, borderWidth: 2, borderColor: color.panel, marginLeft: -7 }}><Avatar name={app.profile?.name ?? 'You'} isMe size={22} /></View>
          </View>
        )}
        <T size={12} tone={color.muted} numberOfLines={1} style={{ flexShrink: 1, textAlign: 'right' }}>
          {isMinimized && card ? t(cardTitle(card)) : session.friend && t('Shared with {who}', { who: session.friendName })}
        </T>
        <Icon name={isMinimized ? 'down' : 'up'} size={20} color={color.bright} />
      </Pressable>
      {isMinimized ? null : card ? (
        <ScrollView keyboardDismissMode={dismissMode} style={{ flexGrow: 0, flexShrink: 1 }} contentContainerStyle={{ paddingHorizontal: 12, gap: 12 }}>
          {cards.length > 1 && (
            <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ flexGrow: 0 }} contentContainerStyle={{ gap: 6 }}>
              {[...cards].reverse().map((item) => (
                <Pressable key={item.id} role="button" aria-selected={item.id === card.id} accessibilityLabel={`Show card: ${cardTitle(item)}`} onPress={() => session.showCard(item.id)} style={styles.chip}>
                  {item.id === card.id && <Metal finish="silver" />}
                  <T bold size={12} tone={item.id === card.id ? color.ink : color.soft}>{t(cardTitle(item))}</T>
                </Pressable>
              ))}
            </ScrollView>
          )}
          {card.kind === 'movie' ? <Movie session={session} card={card} />
            : card.kind === 'food' ? <FoodCard session={session} card={card} orderMore={() => session.openFood(card.restaurantID, card.to)} />
            : <RideCard key={card.id} session={session} card={card} chat={session} />}
          <PlainButton icon="share" label={card.kind === 'movie' && card.booking ? 'Send tickets to chat again' : 'Send card to chat'} text={card.kind === 'movie' && card.booking ? 'Send tickets to chat again' : 'Send card to chat'}
            tone={color.soft} onPress={() => void session.perform({ type: 'sendCardToChat', cardID: card.id })} style={{ marginVertical: -6 }} />
        </ScrollView>
      ) : (
        <T size={14} tone={color.muted} style={{ paddingHorizontal: 12 }}>{t('Nothing open yet. Tap ✦ and ask for movie tickets, an Uber or dinner, then share it here.')}</T>
      )}
    </View>
  );
}

function Movie({ session, card }: CardProps) {
  const movie = findMovie(card.movieID)!;
  const showID = agreedShowID(card);
  return (
    <>
      <View style={[styles.box, { flexDirection: 'row', gap: 12, padding: 10 }]}>
        <Picture picture={posterFor(movie.id)} size={54} tall label={t('Poster for {title}', { title: movie.title })} />
        <View style={{ flex: 1, gap: 1 }}>
          <Title size={18}>{movie.title}</Title>
          <T size={12} tone={color.muted}>{movie.rating} · {movie.runtime} · {movie.genre}</T>
          <T size={12} tone={color.muted}>{dayLabel(card.day)} · sample listings</T>
          <T bold size={12} tone={color.soft}>{card.openedBy === session.me ? t('Opened by you with AI') : t('Opened by {who} with AI', { who: session.nameOf(card.openedBy) })}</T>
        </View>
      </View>
      {!card.booking && (
        <>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ flexGrow: 0 }} contentContainerStyle={{ gap: 6 }}>
            {movies.map((item) => {
              const isChosen = item.id === card.movieID;
              return (
                <Pressable key={item.id} role="button" aria-selected={isChosen} style={[styles.chip, { borderColor: isChosen ? color.bright : color.line }]}
                  onPress={() => void session.perform({ type: 'chooseMovie', cardID: card.id, movieID: item.id })}>
                  <T bold size={12} tone={isChosen ? color.white : color.muted}>{item.title}</T>
                </Pressable>
              );
            })}
          </ScrollView>
          {theatersFor(movie).map((theater) => (
            <View key={theater.id} style={{ gap: 6 }}>
              <View style={[styles.row, { justifyContent: 'space-between' }]}>
                <T bold size={14}>{theater.name}</T>
                <T size={12} tone={color.muted}>{theater.detail} · {money(theater.ticketCents)}</T>
              </View>
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
                {theater.shows.map((show) => <Time key={show.id} session={session} card={card} show={show} />)}
              </View>
            </View>
          ))}
          {showID && <Seats session={session} card={card} showID={showID} />}
          {showID && <ExtrasPicker menu={menus.cinema} lines={card.snacks ?? []} title="Add snacks (optional)"
            change={(snackID, by) => void session.perform({ type: 'changeSnack', cardID: card.id, snackID, by: by > 0 ? 1 : -1 })} />}
        </>
      )}
      <Approval session={session} card={card} />
      {card.booking && (
        <Button small icon="car" label="Get an Uber there" finish="graphite"
          onPress={() => session.openRide({ pickup: '', dropoff: findShow(card.booking!.quote.movieID, card.booking!.quote.showID)?.theater.name ?? '' })} />
      )}
    </>
  );
}

function Time({ session, card, show }: CardProps & { show: Show }) {
  const pickers = session.room.participants.filter((person) => card.picks[person.id] === show.id);
  const isMine = card.picks[session.me] === show.id;
  const names = pickers.map((person) => session.nameOf(person.id)).join(' and ');
  return (
    <Pressable role="button" aria-selected={isMine} accessibilityLabel={names ? `${show.time}, picked by ${names}` : show.time}
      onPress={() => void session.perform({ type: 'pickShow', cardID: card.id, showID: show.id })}
      style={[styles.row, {
        gap: 5, minHeight: 38, paddingHorizontal: 9, borderRadius: 10, borderWidth: 1.5,
        borderColor: isMine ? color.bright : pickers.length ? '#6B6E75' : color.fieldLine, backgroundColor: pickers.length ? '#2B2D33' : color.surface,
      }]}>
      <T bold size={13}>{show.time}</T>
      {pickers.map((person, i) => (
        <View key={person.id} style={{ marginLeft: i ? -11 : 0 }}><Avatar name={person.name} isMe={person.id === session.me} size={18} /></View>
      ))}
    </Pressable>
  );
}

/** A small map on the card. Tapping it opens the hall full screen, where either friend picks the seats. */
function Seats({ session, card, showID }: CardProps & { showID: string }) {
  const [isOpen, setOpen] = useState(false);
  const found = findShow(card.movieID, showID);
  const quote = quoteFor(card);
  const tap = (seat: string) => void session.perform({ type: 'toggleSeat', cardID: card.id, seat });
  const count = ticketsOf(card);
  const setCount = (next: number) => void session.perform({ type: 'setTickets', cardID: card.id, count: next });
  const left = count - card.seats.length;
  const label = card.seats.length ? (left > 0 ? t('Seats {seats} · pick {count} more', { seats: [...card.seats].sort().join(', '), count: left }) : t('Seats {seats} · either of you can change them', { seats: [...card.seats].sort().join(', ') })) : t('Pick {count} seats', { count });
  return (
    <>
      {!card.booking && (
        <View style={[styles.row, { gap: 12 }]}>
          <T bold size={14} style={{ flex: 1 }}>{t('How many tickets?')}</T>
          <RoundButton icon="minus" label={t('Fewer tickets')} size={36} disabled={count <= 1} onPress={() => setCount(count - 1)} />
          <T bold size={18} aria-live="polite" style={{ minWidth: 24, textAlign: 'center' }}>{count}</T>
          <RoundButton icon="plus" label={t('More tickets')} size={36} disabled={count >= mostTickets} onPress={() => setCount(count + 1)} />
        </View>
      )}
      <SeatPreview layout={layouts.cinema} seatKey={showID} picked={card.seats} label={label} onOpen={() => setOpen(true)} />
      {isOpen && (
        <SeatPicker layout={layouts.cinema} seatKey={showID} picked={card.seats} onTap={tap} count={count} picture={posterFor(card.movieID)}
          title={findMovie(card.movieID)?.title ?? ''} subtitle={found ? `${found.theater.name} · ${dayLabel(card.day)} ${found.show.time}` : undefined} close={() => setOpen(false)}
          footer={<T size={12} tone={color.muted}>{quote ? t('Total {total} · {who} sees your picks', { total: money(totalCents(quote)), who: session.friendName }) : t('{who} sees your picks as you tap', { who: session.friendName })}</T>} />
      )}
    </>
  );
}

/** Two yeses before any booking: the friend agrees to the choice, then the payer agrees to the total. */
function Approval({ session, card }: CardProps) {
  const quote = quoteFor(card);
  if (card.booking) return <Booked card={card} booking={card.booking} />;
  if (quote) return <Ask key={JSON.stringify(quote)} session={session} card={card} quote={quote} />;

  let text = t('Each of you picks a show. When you agree, the total appears here.');
  const friendPick = session.friend && card.picks[session.friend.id];
  const found = friendPick && findShow(card.movieID, friendPick);
  if (agreedShowID(card)) text = t('Pick {count} seats to see the total.', { count: ticketsOf(card) });
  else if (found) text = t('{who} picked {time} at {theater}. Pick the same show to see the total.', { who: session.friendName, time: found.show.time, theater: found.theater.name });
  return (
    <NeonFrame radius={14} style={{ padding: 12, backgroundColor: color.panel }}>
      <T size={13} tone={color.soft}>{text}</T>
    </NeonFrame>
  );
}

function Ask({ session, card, quote }: CardProps & { quote: Quote }) {
  const [saidNotYet, setSaidNotYet] = useState(false);
  const isPayer = card.payer === session.me;
  const total = money(totalCents(quote));
  const canPay = isPayer && stageOf(card) === 'payment';
  return (
    <View style={[styles.box, { gap: 8, borderWidth: 1, borderColor: color.dashed }]}>
      <View style={[styles.row, { justifyContent: 'space-between' }]}>
        {session.room.participants.map((person) => {
          const approved = card.approvals.includes(person.id);
          return <T key={person.id} bold size={12} tone={approved ? color.white : color.muted}>{t(session.nameOf(person.id))}: {t(approved ? 'approved' : 'waiting')}</T>;
        })}
      </View>
      <View style={[styles.row, { justifyContent: 'space-between' }]}>
        <T bold size={16}>{t('Total {total}', { total })}</T>
        <T size={12} tone={color.muted}>{quote.seats.length} × {money(quote.ticketCents)} + {money(quote.feeCents)} fees{quote.snackCents ? ` + ${money(quote.snackCents)} ${t('snacks')}` : ''}</T>
      </View>
      <T size={12} tone={color.muted}>{isPayer ? t("You're paying.") : t('{who} is paying.', { who: session.nameOf(card.payer) })}</T>
      {/* Only the payer's own plan counts, and only they see it. */}
      {isPayer && movieSavingsCents(app.aiUse, quote) > 0 && (
        <T size={13} tone={color.soft}>{t('Huddle Plus yearly saves you {amount}. You pay {total}.', { amount: money(movieSavingsCents(app.aiUse, quote)), total: money(totalCents(quote) - movieSavingsCents(app.aiUse, quote)) })}</T>
      )}
      {canPay ? (
        <>
          <T size={14} tone={color.soft}>{t('AI: Seats {seats} for {total}. Should I book it?', { seats: quote.seats.join(', '), total })}</T>
          <View style={styles.row}>
            <Button small label="Approve and book" style={{ flex: 1 }} onPress={() => void session.perform({ type: 'approvePayment', cardID: card.id, quote })} />
            <Button small label="Not yet" finish="graphite" onPress={() => setSaidNotYet(true)} />
          </View>
          {saidNotYet && <T size={12} tone={color.muted}>{t('Okay, nothing is booked.')}</T>}
        </>
      ) : card.approvals.includes(session.me) ? (
        <T size={13} tone={color.soft}>{t('Waiting for {who} to approve. Nothing is booked yet.', { who: session.friendName })}</T>
      ) : (
        <Button small label="Approve this choice" onPress={() => void session.perform({ type: 'approveChoice', cardID: card.id, quote })} />
      )}
      {!isPayer && <PlainButton label="I'll pay instead" text="I'll pay instead" tone={color.soft} onPress={() => void session.perform({ type: 'offerToPay', cardID: card.id })} />}
    </View>
  );
}

function Booked({ card, booking }: { card: MovieCard; booking: Booking }) {
  return (
    <View style={[styles.box, styles.row, { gap: 10, borderRadius: 14, borderWidth: 1, borderColor: color.soft }]}>
      <View style={[styles.center, { width: 34, height: 34, borderRadius: 17, overflow: 'hidden' }]}>
        <Metal finish="silver" />
        <Icon name="check" size={18} color={color.ink} />
      </View>
      <View style={{ flex: 1, gap: 2 }}>
        <T bold size={14}>{booking.cancelled ? t('Cancelled') : t('Booked after you both approved')}</T>
        <T size={12} tone={color.soft}>{cardSummary(card)} · {booking.quote.seats.join(', ')}</T>
        {!!booking.quote.snacks?.length && <T size={12} tone={color.soft}>{booking.quote.snacks.map((line) => `${line.count} × ${t(menus.cinema.find((extra) => extra.id === line.id)?.name ?? '')}`).join(', ')}</T>}
        <T size={12} tone={color.muted}>{t('{total} paid · tickets sent to the chat', { total: money(booking.paidCents ?? totalCents(booking.quote)) })}</T>
        <T size={11} tone={color.faint}>{t('Test booking {code}. No money was charged.', { code: booking.reference })}</T>
        <PlainButton icon="ticket" label="Seats, snacks or cancel" text="Seats, snacks or cancel" tone={color.soft} onPress={() => app.openBookings(booking.reference)} style={{ justifyContent: 'flex-start' }} />
      </View>
    </View>
  );
}

const cardIcons = { movie: 'film', ride: 'car', food: 'food' } as const;

export function TogetherList() {
  const entries = app.sessions.flatMap((session) => [...session.room.cards].reverse().map((card) => ({ session, card })));
  return (
    <Page title="Together">
      {!entries.length && <T tone={color.muted}>{t('Nothing open yet. Tap ✦ and ask for movie tickets, an Uber or dinner, then share it here.')}</T>}
      {entries.map(({ session, card }) => (
        <Pressable key={card.id} role="button" onPress={() => { session.showCard(card.id); app.openChat(session, true); }} style={[styles.box, styles.row, { gap: 12 }]}>
          {card.kind === 'movie' ? <Picture picture={posterFor(card.movieID)} size={28} tall label={t('Poster for {title}', { title: cardTitle(card) })} /> : <Icon name={cardIcons[card.kind]} color={color.bright} />}
          <View style={{ flex: 1 }}>
            <T bold size={16}>{t(cardTitle(card))}</T>
            <T size={13} tone={color.muted}>{cardSummary(card)}</T>
            <T size={12} tone={color.faint}>With {session.friendName}</T>
          </View>
          <T bold size={12} tone={color.soft}>{!isFinal(card) ? 'Live' : card.kind === 'movie' ? 'Booked' : card.kind === 'food' ? 'Ordered' : 'Approved'}</T>
        </Pressable>
      ))}
    </Page>
  );
}

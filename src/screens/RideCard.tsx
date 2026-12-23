import { t } from '../core/language.ts';
import { useState } from 'react';
import { Linking, Platform, Pressable, View } from 'react-native';
import { canEditRide, rideQuoteFor, type RideCard as Card, type RideQuote } from '../core/room.ts';
import { isTripReady, pickupLabel, placeLength, priceLabel, ridesFor, uberLink } from '../core/rides.ts';
import { end, startTracking } from '../rideTracker.ts';
import { CountryPicker } from './CountryPicker.tsx';
import { HandOff, PayerAsk, type CardPerson } from './HandOff.tsx';
import { RealRideDetails, RideStatus } from './RideStatus.tsx';
import { regionIn } from '../core/countries.ts';
import { LiveTrip } from './LiveTrip.tsx';
import type { ChatSession } from '../core/session.ts';
import { Icon } from '../ui/icons.tsx';
import { Button, Field, PlainButton, T, Title, styles } from '../ui/kit.tsx';
import { color } from '../ui/theme.ts';

type Props = { session: CardPerson; card: Card };

/** Someone else's phone doesn't know where this person is. */
export const pickupFirst = 'Want someone else to pay? Tap Edit and add your pickup address first.';

/** An Uber ride both friends can see and change. Only the payer can approve it. */
export function RideCard({ session, card, chat }: Props & { /** Missing when no friend is in it. */ chat?: ChatSession }) {
  const [isEditing, setEditing] = useState(false);
  const shown = card.approval ?? rideQuoteFor(card);
  const canEdit = canEditRide(card, session.me);
  /** This person was asked to pay for someone else's ride. */
  const isAsked = card.isRequest && card.payer === session.me && card.openedBy !== session.me;
  /** Uber opens only once the shared room has this person's yes. A web page can't open it by itself, so there it's a link. */
  const openUber = async (quote: RideQuote) => {
    if (await session.perform({ type: 'approveRide', cardID: card.id, quote }) && Platform.OS !== 'web') await Linking.openURL(uberLink(quote)).catch(() => {});
  };
  return (
    <>
      <View style={[styles.box, { gap: 8 }]}>
        <View style={styles.row}>
          <Icon name="car" color={color.bright} />
          <View style={{ flex: 1 }}><Title size={18}>{t('Uber ride')}</Title></View>
          {canEdit && !isEditing && isTripReady(card) && <PlainButton label="Edit trip" text="Edit" tone={color.soft} onPress={() => setEditing(true)} style={{ marginVertical: -10 }} />}
        </View>
        {canEdit && (isEditing || !isTripReady(card))
          ? <TripEditor session={session} card={card} close={() => setEditing(false)} />
          : (
            <>
              {card.rider && <Place label="Rider" value={card.rider} />}
              <Place label="Pickup" value={t(pickupLabel(card))} />
              <Place label="Drop-off" value={card.dropoff} />
            </>
          )}
        <T bold size={12} tone={color.soft}>{!chat ? t(card.rider ? 'Booking for someone else' : 'Just for you') : card.openedBy === session.me ? t('Opened by you with AI') : card.isCopy ? t('Booked by {who}', { who: session.nameOf(card.openedBy) }) : t('Opened by {who} with AI', { who: session.nameOf(card.openedBy) })}</T>
      </View>

      {canEdit && isTripReady(card) && (
        <View style={{ gap: 6 }}>
          <T size={12} tone={color.muted}>{t('Sample prices and times, not from Uber yet')}</T>
          {ridesFor(card).map((ride) => {
            const isChosen = ride.id === card.productID;
            return (
              <Pressable key={ride.id} role="button" aria-selected={isChosen}
                accessibilityLabel={`${ride.name}, ${priceLabel(ride)}, pickup in ${ride.minutesAway} minutes, up to ${ride.people} people`}
                onPress={() => void session.perform({ type: 'chooseRide', cardID: card.id, productID: ride.id })}
                style={[styles.row, { minHeight: 52, paddingHorizontal: 12, borderRadius: 12, borderWidth: 1.5, borderColor: isChosen ? color.bright : color.line, backgroundColor: isChosen ? '#2B2D33' : color.surface }]}>
                <View style={{ flex: 1 }}>
                  <T bold size={14}>{ride.name}</T>
                  <T size={12} tone={color.muted}>{t('Pickup in {minutes} min · up to {people}', { minutes: ride.minutesAway, people: ride.people })}</T>
                </View>
                <T bold size={15}>{priceLabel(ride)}</T>
              </Pressable>
            );
          })}
        </View>
      )}
      {!canEdit && !card.approval && (shown ? <T size={12} tone={color.muted}>{t('Sample prices and times, not from Uber yet')}</T>
        : <T size={13} tone={color.soft}>{t('{who} is changing the ride. You can pay when it’s ready.', { who: session.nameOf(card.openedBy) })}</T>)}
      {card.bookedAt !== undefined ? <RideStatus session={session} card={card} /> : card.approval ? (
        <>
          <HandOff session={session} card={card} appName="Uber" url={uberLink(card.approval)} summary={`${card.approval.name} ${priceLabel(card.approval)}`}
            nextStep={[t('Not booked yet. Check the addresses, choose {ride}, then confirm and pay in Uber.', { ride: card.approval.name }),
              card.rider && t('In Uber, set the rider to {who} and add their phone number, so the driver can reach them.', { who: card.rider })].filter(Boolean).join(' ')} />
          {card.payer === session.me && <RealRideDetails card={card} />}
        </>
      ) : shown && (
        <PayerAsk session={session} card={card} summary={`${shown.name} ${priceLabel(shown)}`} approveLabel="Book in Uber"
          question={isAsked ? t('AI: {who} asked you to pay. Book this ride in your own Uber? You see the real price and pay there.', { who: session.nameOf(card.openedBy) }) : t('AI: Open Uber for this ride? You confirm the real price there.')}
          approve={() => void openUber(shown)} other={{ label: 'Try a test ride in Huddle', approve: () => void session.perform({ type: 'bookRide', cardID: card.id, quote: shown }) }} />
      )}
      {shown && chat && canEdit && !card.isRequest && card.payer === session.me && card.openedBy === session.me && (card.pickup
        ? <Button small icon="send" finish="graphite" label={t('Ask {who} to pay', { who: chat.friendName })} onPress={() => void chat.requestRide(shown, card.id)} />
        : <T size={13} tone={color.muted}>{t(pickupFirst)}</T>)}
      {card.approval && card.bookedAt === undefined && chat && (card.isForAsker ? card.openedBy === session.me || !!card.tracking : !card.rider) && <ShareRide session={chat} card={card} canStart={!card.isForAsker || card.openedBy === session.me} />}
    </>
  );
}

function Place({ label, value }: { label: string; value: string }) {
  return (
    <View style={[styles.row, { alignItems: 'flex-start' }]}>
      <T size={13} tone={color.muted} style={{ width: 72 }}>{t(label)}</T>
      <T size={14} selectable style={{ flex: 1 }}>{value}</T>
    </View>
  );
}

function TripEditor({ session, card, close }: Props & { close: () => void }) {
  const [pickup, setPickup] = useState(card.pickup);
  const [dropoff, setDropoff] = useState(card.dropoff);
  const [rider, setRider] = useState(card.rider ?? '');
  const isReady = isTripReady({ pickup: pickup.trim(), dropoff: dropoff.trim(), rider: rider.trim() }) && (!card.isRequest || !!pickup.trim());
  const [chosen, setRegion] = useState(card.region);
  const region = chosen ?? regionIn(`${pickup} ${dropoff}`);
  const save = () => {
    if (!isReady) return;
    void session.perform({ type: 'setTrip', cardID: card.id, pickup, dropoff, rider, region });
    close();
  };
  return (
    <>
      {rider.trim() !== '' && !isReady && <T size={13} tone={color.soft}>{t('Where should the driver pick up {who}, and where are they going?', { who: rider.trim() })}</T>}
      <Field label="Who is riding?" placeholder={card.isRequest ? 'Who is riding?' : 'Who is riding? (blank: the payer)'} value={rider} onChangeText={setRider} maxLength={40} />
      <Field label="Pickup address" placeholder={rider.trim() || card.isRequest ? 'Pickup address' : "Pickup (blank: payer's location)"} value={pickup} onChangeText={setPickup} maxLength={placeLength} />
      <Field label="Drop-off address" placeholder="Where to?" value={dropoff} onChangeText={setDropoff} maxLength={placeLength} onSubmitEditing={save} />
      <CountryPicker value={region} onChange={setRegion} />
      <Button small label="Show rides" disabled={!isReady} onPress={save} />
    </>
  );
}

/** Live tracking. It starts only when the person in the car taps Share. */
function ShareRide({ session, card, canStart }: { session: ChatSession; card: Card; canStart: boolean }) {
  const [isStarting, setStarting] = useState(false);
  const [problem, setProblem] = useState<string>();
  const { tracking } = card;
  const start = async () => {
    setStarting(true);
    setProblem(await startTracking(session, card));
    setStarting(false);
  };
  return (
    <View style={[styles.box, { gap: 8 }]}>
      <LiveTrip session={session} card={card} />
      {tracking?.state === 'live' && tracking.by === session.me && (
        <>
          {!session.isDemo && <T size={12} tone={color.muted}>Keep Huddle open. Updates pause while you use another app.</T>}
          <Button small label="Stop sharing" finish="graphite" onPress={() => end(session, card.id, false)} />
        </>
      )}
      {canStart && (!tracking || tracking.state === 'stopped') && (
        <>
          <T size={13} tone={color.soft}>{t('In the car? {who} can follow your ride until you arrive. They see the distance and time left, not your exact location.', { who: session.friendName })}</T>
          <Button small label={isStarting ? 'Starting…' : 'Share my ride live'} finish="graphite" disabled={isStarting} onPress={() => void start()} />
          {problem && <T size={13} tone={color.dangerText}>{problem}</T>}
        </>
      )}
    </View>
  );
}

import { useState } from 'react';
import { View } from 'react-native';
import { sampleDriver } from '../core/food.ts';
import { t } from '../core/language.ts';
import { pickupLabel, priceLabel, rideAt, rideSteps } from '../core/rides.ts';
import type { RideCard } from '../core/room.ts';
import { Field, T, styles } from '../ui/kit.tsx';
import { color } from '../ui/theme.ts';
import { DriverInfo } from './Driver.tsx';
import type { CardPerson } from './HandOff.tsx';
import { RouteMap } from './LiveTrip.tsx';
import { SendDetails } from './SendDetails.tsx';
import { useNow } from './useNow.ts';

/** A ride booked in Huddle. Everyone who has it works out the same place from the time it was booked. */
export function RideStatus({ session, card }: { session: CardPerson; card: RideCard }) {
  const [isDone, setDone] = useState(false);
  const { step, progress, minutesLeft } = rideAt(card.bookedAt ?? 0, useNow(!isDone));
  if (isDone !== (step === 'done')) setDone(step === 'done');
  const ride = card.approval!;
  const title = step === 'finding' ? t('Finding a driver')
    : step === 'coming' ? t('The driver is about {minutes} min away', { minutes: minutesLeft })
      : step === 'riding' ? t('On the way, about {minutes} min left', { minutes: minutesLeft }) : t('Arrived');
  const message = () => t('TEST from Huddle, no car is coming. {ride} for {who}, from {pickup} to {place}. Driver: {driver}, {car}, plate {plate}. Code for the driver: {code}', {
    ride: ride.name, who: card.rider ?? t('you'), pickup: t(pickupLabel(card)), place: card.dropoff, driver: sampleDriver.name, car: sampleDriver.car, plate: sampleDriver.plate, code: card.code ?? '',
  });
  return (
    <View style={[styles.box, { gap: 8, borderWidth: 1, borderColor: color.soft }]}>
      <T bold aria-live="polite">{title}</T>
      <View aria-hidden style={{ flexDirection: 'row', gap: 4 }}>
        {rideSteps.map((item, i) => (
          <View key={item} style={{ flex: 1, height: 4, borderRadius: 2, backgroundColor: i <= rideSteps.indexOf(step) ? color.bright : color.lineStrong }} />
        ))}
      </View>
      {step !== 'finding' && (
        <>
          <RouteMap progress={progress} label={title} />
          <DriverInfo canCall={!isDone} region={card.region} />
        </>
      )}
      {step === 'coming' && (
        <View style={{ gap: 2 }}>
          <T size={13} tone={color.soft}>{card.rider ? t('{who} gives the driver this code', { who: card.rider }) : t('Give the driver this code')}</T>
          <T bold size={28} selectable style={{ letterSpacing: 6 }}>{card.code}</T>
        </View>
      )}
      {(step === 'coming' || step === 'riding') && !card.isCopy && (
        <SendDetails to={card.rider} label="Send ride details" send={(friend) => void friend.shareBooking(card)} message={message} />
      )}
      <T size={13} tone={color.soft}>{`${ride.name} ${priceLabel(ride)} · ${card.payer === session.me ? t("You're paying.") : t('{who} is paying.', { who: session.nameOf(card.payer) })}`}</T>
      <T size={12} tone={color.muted}>{t('Test ride: no money was charged and no car will come.')}</T>
    </View>
  );
}

/** Uber doesn't tell Huddle about a ride booked in its own app, so the person who booked copies what the rider needs. */
export function RealRideDetails({ card }: { card: RideCard }) {
  const [car, setCar] = useState('');
  const [plate, setPlate] = useState('');
  const [code, setCode] = useState('');
  const [link, setLink] = useState('');
  const isUberLink = /^https:\/\/([a-z0-9-]+\.)*uber\.com\/\S*$/i.test(link.trim());
  const isReady = !!car.trim() && !!plate.trim() && (!link.trim() || isUberLink);
  const message = () => [
    t('Your Uber is booked. From {pickup} to {place}. Look for {car}, plate {plate}.', { pickup: t(pickupLabel(card)), place: card.dropoff, car: car.trim(), plate: plate.trim() }),
    code.trim() && t('Code for the driver: {code}', { code: code.trim() }),
    link.trim() && t('Follow the ride live: {link}', { link: link.trim() }),
  ].filter(Boolean).join('\n');
  return (
    <View style={[styles.box, { gap: 8 }]}>
      <T bold size={15}>{card.rider ? t('Booked it? Send {who} the details', { who: card.rider }) : t('Booked it? Send the details')}</T>
      <T size={13} tone={color.soft}>{t('Copy these from the Uber app once a driver accepts.')}</T>
      <Field label="Driver and car" placeholder="Driver and car, like Sam, white Honda" value={car} onChangeText={setCar} maxLength={60} />
      <View style={styles.row}>
        <Field label="License plate" value={plate} onChangeText={setPlate} maxLength={15} autoCapitalize="characters" autoCorrect={false} style={{ flex: 1, minWidth: 0 }} />
        <Field label="Code, if any" value={code} onChangeText={setCode} maxLength={8} keyboardType="number-pad" style={{ flex: 1, minWidth: 0 }} />
      </View>
      <Field label="Live trip link, if any" placeholder="Live link from “Share trip” in Uber" value={link} onChangeText={setLink} maxLength={300} autoCapitalize="none" autoCorrect={false} />
      {!!link.trim() && !isUberLink && <T size={13} tone={color.dangerText}>{t('That isn’t a link from Uber.')}</T>}
      {isReady && <SendDetails to={card.rider} label="Send ride details" send={(friend) => void friend.perform({ type: 'message', text: message() })} message={message} />}
    </View>
  );
}

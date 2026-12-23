import { useState } from 'react';
import { View } from 'react-native';
import { money } from '../core/catalog.ts';
import { deliveryAt, deliverySteps, findRestaurant } from '../core/food.ts';
import { t } from '../core/language.ts';
import type { FoodCard } from '../core/room.ts';
import { DriverInfo, DriverNote } from './Driver.tsx';
import { useNow } from './useNow.ts';
import { Button, T, styles } from '../ui/kit.tsx';
import { color } from '../ui/theme.ts';
import type { CardPerson } from './HandOff.tsx';
import { RouteMap } from './LiveTrip.tsx';

/** Where a placed order is. Both friends work it out from the time it was placed, so they see the same thing. */
export function Delivery({ session, card, orderMore }: { session: CardPerson; card: FoodCard; orderMore: () => void }) {
  const [isDone, setDone] = useState(false);
  const { step, progress, minutesLeft } = deliveryAt(card.placedAt ?? 0, useNow(!isDone));
  if (isDone !== (step === 'delivered')) setDone(step === 'delivered');
  const isWithDriver = step === 'driving' || isDone;

  const title = step === 'placed' ? t('Order placed')
    : step === 'cooking' ? t('{place} is making the food', { place: findRestaurant(card.restaurantID)?.name ?? '' })
      : step === 'driving' ? t('The driver is about {minutes} min away', { minutes: minutesLeft }) : t('Delivered. Enjoy!');
  const isSomeoneElses = card.isRequest && card.openedBy !== session.me;
  const total = money(card.approval?.totalCents ?? 0);
  return (
    <View style={[styles.box, { gap: 8, borderWidth: 1, borderColor: color.soft }]}>
      <T bold aria-live="polite">{title}</T>
      <View aria-hidden style={{ flexDirection: 'row', gap: 4 }}>
        {deliverySteps.map((item, i) => (
          <View key={item} style={{ flex: 1, height: 4, borderRadius: 2, backgroundColor: i <= deliverySteps.indexOf(step) ? color.bright : color.lineStrong }} />
        ))}
      </View>
      {isWithDriver && (
        <>
          <RouteMap progress={progress} label={`Delivery ${Math.round(progress * 100)}% done`} />
          <DriverInfo canCall={!isDone} />
        </>
      )}
      {!isDone && (isSomeoneElses ? !!card.driverNote && <T size={13} tone={color.soft}>{t('Instructions: {note}', { note: card.driverNote })}</T>
        : <DriverNote note={card.driverNote ?? ''} isWithDriver={isWithDriver} save={(note) => void session.perform({ type: 'tellDriver', cardID: card.id, note })} />)}
      <T size={13} tone={color.soft}>{card.payer === session.me ? t('You paid {total}', { total }) : t('{who} paid {total}', { who: session.nameOf(card.payer), total })}</T>
      {!isSomeoneElses && (
        <>
          {!isDone && <T size={13} tone={color.soft}>{t(step === 'placed' ? 'You can change this order now, and add to it until the driver picks it up.' : step === 'cooking' ? 'You can still add to this order until the driver picks it up.' : 'The driver has your food, so nothing can be added. You can place a new order.')}</T>}
          {!isWithDriver
            ? <Button small label={step === 'placed' ? 'Change order' : 'Add to order'} finish="graphite" onPress={() => void session.perform({ type: 'changeOrder', cardID: card.id })} />
            : <Button small label="New order" icon="plus" finish="graphite" onPress={orderMore} />}
        </>
      )}
      <T size={12} tone={color.muted}>{t('Test order: no money was charged and no food will come. Tracking is a sped-up sample.')}</T>
    </View>
  );
}

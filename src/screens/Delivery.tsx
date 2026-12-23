import { useEffect, useState } from 'react';
import { View } from 'react-native';
import { money } from '../core/catalog.ts';
import { deliveryAt, deliverySteps, findRestaurant, sampleDriver } from '../core/food.ts';
import { t } from '../core/language.ts';
import type { FoodCard } from '../core/room.ts';
import { Icon } from '../ui/icons.tsx';
import { Button, T, styles } from '../ui/kit.tsx';
import { color } from '../ui/theme.ts';
import type { CardPerson } from './HandOff.tsx';
import { RouteMap } from './LiveTrip.tsx';

/** Where a placed order is. Both friends work it out from the time it was placed, so they see the same thing. */
export function Delivery({ session, card, orderMore }: { session: CardPerson; card: FoodCard; orderMore: () => void }) {
  const [now, setNow] = useState(Date.now);
  const { step, progress, minutesLeft } = deliveryAt(card.placedAt ?? 0, now);
  const isDone = step === 'delivered';
  useEffect(() => {
    if (isDone) return;
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, [isDone]);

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
      {(step === 'driving' || isDone) && (
        <>
          <RouteMap progress={progress} label={`Delivery ${Math.round(progress * 100)}% done`} />
          <View style={styles.row}>
            <Icon name="car" size={18} color={color.soft} />
            <T size={13} tone={color.soft} style={{ flex: 1 }}>{sampleDriver.name} · {sampleDriver.car}</T>
          </View>
        </>
      )}
      <T size={13} tone={color.soft}>{card.payer === session.me ? t('You paid {total}', { total }) : t('{who} paid {total}', { who: session.nameOf(card.payer), total })}</T>
      {!isSomeoneElses && (
        <>
          {!isDone && <T size={13} tone={color.soft}>{t(step === 'placed' ? 'You can change this order until the restaurant starts.' : 'The restaurant has started, so this order can’t change. You can order more.')}</T>}
          {step === 'placed'
            ? <Button small label="Change order" finish="graphite" onPress={() => void session.perform({ type: 'changeOrder', cardID: card.id })} />
            : <Button small label="Order more" icon="plus" finish="graphite" onPress={orderMore} />}
        </>
      )}
      <T size={12} tone={color.muted}>{t('Test order: no money was charged and no food will come. Tracking is a sped-up sample.')}</T>
    </View>
  );
}

import { t } from '../core/language.ts';
import { Pressable, ScrollView, View } from 'react-native';
import { localCents, moneyIn } from '../core/countries.ts';
import { DeliverTo } from './DeliverTo.tsx';
import { dishLimit, findRestaurant, restaurants, type Dish } from '../core/food.ts';
import { beingMade, canEditFood, isTooLate, needsAddress, orderFor, type FoodCard as Card } from '../core/room.ts';
import { useNow } from './useNow.ts';
import { Delivery } from './Delivery.tsx';
import { PayerAsk, type CardPerson } from './HandOff.tsx';
import { Icon } from '../ui/icons.tsx';
import { Button, RoundButton, T, Title, styles } from '../ui/kit.tsx';
import { color } from '../ui/theme.ts';

type Props = { session: CardPerson; card: Card; /** For one person, with no friend in it. */ isSolo?: boolean };
type OrderProps = Props & { /** Starts another order from the same place. */ orderMore: () => void };

/** A food order both friends fill in. Each person changes only their own dishes, and only the payer can approve it. */
export function FoodCard({ session, card, isSolo, orderMore }: OrderProps) {
  const restaurant = findRestaurant(card.restaurantID);
  const order = card.approval ?? orderFor(card);
  const now = useNow(!!card.before);
  const isLate = isTooLate(card, now);
  const money = (cents: number) => moneyIn(cents, card.to?.region);
  const canEdit = canEditFood(card, session.me) && !isLate;
  /** What adding to a paid order costs on top. */
  const extra = (order?.totalCents ?? 0) - (card.before?.order.totalCents ?? 0);
  const isMyRequest = !!card.isRequest && card.openedBy === session.me;
  const menu = restaurant?.menu.filter((dish) => canEdit || order?.lines.some((line) => line.dishID === dish.id)) ?? [];
  return (
    <>
      <View style={[styles.box, { gap: 4 }]}>
        <View style={styles.row}>
          <Icon name="food" color={color.bright} />
          <View style={{ flex: 1 }}><Title size={18}>{card.to?.region === 'IN' ? t('Food order') : 'Uber Eats'}</Title></View>
        </View>
        <T size={13} tone={color.muted}>{restaurant ? `${restaurant.name} · ${restaurant.kind} · ${restaurant.minutes} min` : t('Pick a place to eat')}</T>
        <T size={12} tone={color.muted}>{t('Sample restaurants and prices, not from Uber Eats yet')}</T>
        <T bold size={12} tone={color.soft}>{isSolo ? t(card.to?.name ? 'Ordering for someone else' : 'Just for you') : card.isRequest ? card.openedBy === session.me ? t('Your order') : t('{who} asked you to pay', { who: session.nameOf(card.openedBy) }) : card.isCopy && card.openedBy !== session.me ? t('Ordered by {who}', { who: session.nameOf(card.openedBy) }) : card.openedBy === session.me ? t('Opened by you with AI') : t('Opened by {who} with AI', { who: session.nameOf(card.openedBy) })}</T>
      </View>

      <DeliverTo key={JSON.stringify(card.to)} session={session} card={card} canEdit={canEdit && !card.before} />
      {canEdit && !card.before && (
        <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ flexGrow: 0 }} contentContainerStyle={{ gap: 6 }}>
          {restaurants.map((item) => {
            const isChosen = item.id === card.restaurantID;
            return (
              <Pressable key={item.id} role="button" aria-selected={isChosen} style={[styles.chip, { borderColor: isChosen ? color.bright : color.line }]}
                onPress={() => void session.perform({ type: 'chooseRestaurant', cardID: card.id, restaurantID: item.id })}>
                <T bold size={12} tone={isChosen ? color.white : color.muted}>{item.name}</T>
              </Pressable>
            );
          })}
        </ScrollView>
      )}
      {menu.map((dish) => <DishRow key={dish.id} session={session} card={card} isSolo={isSolo} dish={dish} canEdit={canEdit} />)}
      {card.before && !card.approval && (
        <View style={[styles.box, { gap: 8 }]}>
          <T size={13} tone={color.soft} aria-live="polite">{t(isLate ? 'The driver just picked up the food, so nothing more can be added. Your first order is on its way.' : 'The restaurant is already making your first order. You can add dishes until the driver picks it up.')}</T>
          {(isLate || !card.isRequest || isMyRequest) && <Button small label={isLate ? 'See my order' : 'Don’t add anything'} finish="graphite" onPress={() => void session.perform({ type: 'keepOrder', cardID: card.id })} />}
        </View>
      )}

      {isLate ? null : card.approval ? <Delivery session={session} card={card} orderMore={orderMore} />
        : card.isChanging && card.payer !== card.openedBy ? (
          isMyRequest ? (
            <View style={[styles.box, { gap: 8, borderWidth: 1, borderColor: color.dashed }]}>
              <T bold size={16}>{t('Total {total}', { total: money(order?.totalCents ?? 0) })}</T>
              <Button small icon="send" label={t('Ask {who} again', { who: session.nameOf(card.payer) })} disabled={!order || (!!card.before && extra <= 0)} onPress={() => void session.perform({ type: 'askAgain', cardID: card.id })} />
            </View>
          ) : <T size={13} tone={color.soft}>{t('{who} is changing the order. You can pay when it’s ready.', { who: session.nameOf(card.openedBy) })}</T>
        ) : order && !needsAddress(card) && !(card.before && extra <= 0) && (
          <>
            <PayerAsk key={JSON.stringify(order)} session={session} card={card} summary={t('Total {total}', { total: money(order.totalCents) })}
              question={card.before ? t('AI: Add {extra} to this order? {paid} is already paid. This is a test, so nobody is charged and no food will come.', { extra: money(extra), paid: money(card.before.order.totalCents) }) : t('AI: Place this order for {total}? This is a test, so nobody is charged and no food will come.', { total: money(order.totalCents) })}
              approveLabel={card.before ? 'Add to order' : card.isRequest && !isMyRequest ? 'Pay and place order' : 'Place order'}
              approve={() => void session.perform({ type: 'approveOrder', cardID: card.id, order })} />
            {isMyRequest && !canEdit && <Button small label="Change order" finish="graphite" onPress={() => void session.perform({ type: 'changeOrder', cardID: card.id })} />}
          </>
        )}
    </>
  );
}

function DishRow({ session, card, isSolo, dish, canEdit }: Props & { dish: Dish; canEdit: boolean }) {
  const mine = card.dishes[session.me]?.[dish.id] ?? 0;
  const people = Object.entries(card.dishes).filter(([, dishes]) => dishes[dish.id]);
  const change = (by: 1 | -1) => () => void session.perform({ type: 'changeDish', cardID: card.id, dishID: dish.id, by });
  return (
    <View style={[styles.row, { minHeight: 52 }]}>
      <View style={{ flex: 1 }}>
        <T bold size={14}>{dish.name}</T>
        <T size={12} tone={color.muted}>
          {[moneyIn(localCents(dish.cents, card.to?.region), card.to?.region), ...(isSolo ? [] : people).map(([id, dishes]) => `${t(session.nameOf(id))} ${dishes[dish.id]}`)].join(' · ')}
        </T>
      </View>
      {!canEdit ? <T bold size={15}>× {people.reduce((sum, [, dishes]) => sum + dishes[dish.id], 0)}</T> : (
        <>
          {mine > beingMade(card, session.me, dish.id) && <RoundButton icon="minus" label={`Remove one ${dish.name}`} onPress={change(-1)} />}
          {mine > 0 && <T bold size={15} style={{ minWidth: 16, textAlign: 'center' }}>{mine}</T>}
          <RoundButton icon="plus" label={`Add one ${dish.name}`} disabled={mine >= dishLimit} onPress={change(1)} />
        </>
      )}
    </View>
  );
}

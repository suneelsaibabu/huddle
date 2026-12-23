import { t } from '../core/language.ts';
import { Pressable, ScrollView, View } from 'react-native';
import { money } from '../core/catalog.ts';
import { dishLimit, findRestaurant, restaurants, uberEatsLink, type Dish } from '../core/food.ts';
import { orderFor, type FoodCard as Card } from '../core/room.ts';
import type { ChatSession } from '../core/session.ts';
import { HandOff } from './HandOff.tsx';
import { Icon } from '../ui/icons.tsx';
import { RoundButton, T, Title, styles } from '../ui/kit.tsx';
import { color } from '../ui/theme.ts';

type Props = { session: ChatSession; card: Card };

/** A food order both friends fill in. Each person changes only their own dishes, and only the payer can approve it. */
export function FoodCard({ session, card }: Props) {
  const restaurant = findRestaurant(card.restaurantID);
  const order = card.approval ?? orderFor(card);
  const menu = restaurant?.menu.filter((dish) => !card.approval || order?.lines.some((line) => line.dishID === dish.id)) ?? [];
  return (
    <>
      <View style={[styles.box, { gap: 4 }]}>
        <View style={styles.row}>
          <Icon name="food" color={color.bright} />
          <View style={{ flex: 1 }}><Title size={18}>Uber Eats</Title></View>
        </View>
        <T size={13} tone={color.muted}>{restaurant ? `${restaurant.name} · ${restaurant.kind} · ${restaurant.minutes} min` : t('Pick a place to eat')}</T>
        <T size={12} tone={color.muted}>{t('Sample restaurants and prices, not from Uber Eats yet')}</T>
        <T bold size={12} tone={color.soft}>{card.openedBy === session.me ? t('Opened by you with AI') : t('Opened by {who} with AI', { who: session.nameOf(card.openedBy) })}</T>
      </View>

      {!card.approval && (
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
      {menu.map((dish) => <DishRow key={dish.id} session={session} card={card} dish={dish} />)}

      {order && (
        <HandOff session={session} card={card} appName="Uber Eats" url={uberEatsLink} isApproved={!!card.approval}
          summary={t('{total} food total', { total: money(order.totalCents) })} approveLabel="Approve order"
          question={t('AI: Open Uber Eats for this order? Delivery, fees, tax and tip are extra, and you see the real total there.')}
          nextStep={t("Not ordered yet. Huddle can't fill in Uber Eats, so add the dishes above there, then check the total and pay.")}
          approve={() => void session.perform({ type: 'approveOrder', cardID: card.id, order })} />
      )}
    </>
  );
}

function DishRow({ session, card, dish }: Props & { dish: Dish }) {
  const mine = card.dishes[session.me]?.[dish.id] ?? 0;
  const people = Object.entries(card.dishes).filter(([, dishes]) => dishes[dish.id]);
  const change = (by: 1 | -1) => () => void session.perform({ type: 'changeDish', cardID: card.id, dishID: dish.id, by });
  return (
    <View style={[styles.row, { minHeight: 52 }]}>
      <View style={{ flex: 1 }}>
        <T bold size={14}>{dish.name}</T>
        <T size={12} tone={color.muted}>
          {[money(dish.cents), ...people.map(([id, dishes]) => `${t(session.nameOf(id))} ${dishes[dish.id]}`)].join(' · ')}
        </T>
      </View>
      {card.approval ? <T bold size={15}>× {people.reduce((sum, [, dishes]) => sum + dishes[dish.id], 0)}</T> : (
        <>
          {mine > 0 && <RoundButton icon="minus" label={`Remove one ${dish.name}`} onPress={change(-1)} />}
          {mine > 0 && <T bold size={15} style={{ minWidth: 16, textAlign: 'center' }}>{mine}</T>}
          <RoundButton icon="plus" label={`Add one ${dish.name}`} disabled={mine >= dishLimit} onPress={change(1)} />
        </>
      )}
    </View>
  );
}

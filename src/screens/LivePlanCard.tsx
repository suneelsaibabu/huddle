// A real movie, restaurant or event friends plan together in a chat: each picks a place and time, they agree how many,
// and one of them books on the place's own site, then marks it booked so it's in both people's My bookings.
import { useState } from 'react';
import { Linking, Platform, Pressable, View } from 'react-native';
import { t } from '../core/language.ts';
import { mapLink } from '../core/liveMovies.ts';
import { agreedPick, planLimits, planWords, type LivePlan } from '../core/livePlans.ts';
import type { ChatSession } from '../core/session.ts';
import { Icon } from '../ui/icons.tsx';
import { Button, Field, T, styles } from '../ui/kit.tsx';
import { color } from '../ui/theme.ts';

export function LivePlanCard({ session, plan }: { session: ChatSession; plan: LivePlan }) {
  const people = session.room.participants.map((person) => person.id);
  const agreed = agreedPick(plan, people);
  const words = planWords[plan.kind];
  const mine = plan.picks[session.me];
  const [code, setCode] = useState('');
  const [total, setTotal] = useState('');
  const [isMarking, setMarking] = useState(false);
  const act = (event: Parameters<ChatSession['perform']>[0]) => void session.perform(event);
  const place = agreed && plan.theaters[agreed.theater];

  if (plan.bought && place) {
    return (
      <View style={{ gap: 6, minWidth: 240 }}>
        <View style={[styles.row, { gap: 6 }]}><Icon name="ticket" size={14} color={color.soft} /><T bold size={12} tone={color.soft}>{t('Booked together')}</T></View>
        <T bold size={16}>{plan.title}</T>
        <T size={13} tone={color.muted}>{place.name} · {plan.day} · {agreed.time} · {t('{count} people', { count: plan.tickets })}</T>
        <T size={12} tone={color.soft}>{plan.bought.by === session.me ? t('You booked it on their site') : t('{who} booked it on their site', { who: session.nameOf(plan.bought.by) })}{plan.bought.code ? ` · ${plan.bought.code}` : ''}</T>
        <Pressable role="link" onPress={() => void Linking.openURL(mapLink(place.name, place.address, Platform.OS === 'ios'))} style={[styles.row, { gap: 6 }]}>
          <Icon name="pin" size={14} color={color.soft} /><T size={13} tone={color.soft}>{t('Directions')}</T>
        </Pressable>
      </View>
    );
  }

  return (
    <View style={{ gap: 8, minWidth: 250 }}>
      <View style={[styles.row, { gap: 6 }]}><Icon name="ticket" size={14} color={color.soft} /><T bold size={12} tone={color.soft}>{t('Plan together')}</T></View>
      <T bold size={16}>{plan.title}</T>
      <T size={12} tone={color.muted}>{plan.day} · {t('Each of you taps a time. When you both pick the same one, one of you books.')}</T>
      {plan.theaters.map((option, index) => (
        <View key={option.name} style={{ gap: 6, borderTopWidth: 1, borderColor: color.line, paddingTop: 8 }}>
          <View style={[styles.row, { gap: 8 }]}>
            <View style={{ flex: 1 }}>
              <T bold size={14}>{option.name}</T>
              {!!option.address && <T size={12} tone={color.muted}>{option.address}</T>}
            </View>
            <Pressable role="link" accessibilityLabel={t('Map for {place}', { place: option.name })} hitSlop={8}
              onPress={() => void Linking.openURL(mapLink(option.name, option.address, Platform.OS === 'ios'))}>
              <Icon name="pin" size={18} color={color.soft} />
            </Pressable>
          </View>
          <View style={[styles.row, { flexWrap: 'wrap', gap: 6 }]}>
            {option.times.map((time) => {
              const isMine = mine?.theater === index && mine.time === time;
              const others = people.filter((person) => person !== session.me && plan.picks[person]?.theater === index && plan.picks[person]?.time === time);
              return (
                <Pressable key={time} role="radio" aria-checked={isMine} onPress={() => act({ type: 'pickPlanTime', planID: plan.id, theater: index, time })}
                  style={[styles.chip, { borderColor: isMine ? color.bright : others.length ? color.soft : color.line }]}>
                  <T bold size={12} tone={isMine ? color.white : color.muted}>{time}{others.length ? ` · ${others.map((person) => session.nameOf(person)).join(', ')}` : ''}</T>
                </Pressable>
              );
            })}
          </View>
        </View>
      ))}
      <View style={[styles.row, { gap: 10, justifyContent: 'space-between' }]}>
        <T size={13}>{t(words.people)}</T>
        <View style={[styles.row, { gap: 12 }]}>
          <Pressable role="button" accessibilityLabel={t('Fewer')} hitSlop={8} disabled={plan.tickets <= 1} onPress={() => act({ type: 'setPlanTickets', planID: plan.id, count: plan.tickets - 1 })}><T bold size={18}>−</T></Pressable>
          <T bold size={15}>{plan.tickets}</T>
          <Pressable role="button" accessibilityLabel={t('More')} hitSlop={8} disabled={plan.tickets >= planLimits.tickets} onPress={() => act({ type: 'setPlanTickets', planID: plan.id, count: plan.tickets + 1 })}><T bold size={18}>+</T></Pressable>
        </View>
      </View>
      {!agreed && <T size={12} tone={color.faint}>{t('Waiting for everyone to pick the same time.')}</T>}
      {place && (
        <View style={{ gap: 8 }}>
          <T bold size={13} tone={color.soft}>{t('You both picked {time} at {place}', { time: agreed.time, place: place.name })}</T>
          <Button small label={t(words.book, { count: plan.tickets })} icon="globe"
            onPress={() => void Linking.openURL(place.tickets || `https://www.google.com/search?q=${encodeURIComponent(`${place.name} ${plan.title} ${plan.day} ${agreed.time} tickets`)}`)} />
          {isMarking ? (
            <View style={{ gap: 6 }}>
              <Field label="Confirmation code (optional)" value={code} onChangeText={setCode} />
              <Field label="Total paid, such as 32.50 (optional)" value={total} onChangeText={setTotal} keyboardType="decimal-pad" />
              <Button small label="Save booking for both of us" icon="ticket" finish="silver"
                onPress={() => act({ type: 'markPlanBought', planID: plan.id, code: code.trim() || undefined, totalCents: total ? Math.round(Number(total.replace(/[^\d.]/g, '')) * 100) : undefined })} />
            </View>
          ) : <Button small label="I booked it" icon="ticket" finish="graphite" onPress={() => setMarking(true)} />}
        </View>
      )}
    </View>
  );
}

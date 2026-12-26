import { View } from 'react-native';
import { app } from '../appModel.ts';
import type { Answer } from '../core/assistant.ts';
import { dayLabel } from '../core/catalog.ts';
import { clockLabel, eventsLink, type LiveEvent } from '../core/events.ts';
import { t, type Values } from '../core/language.ts';
import { T, styles } from '../ui/kit.tsx';
import { color } from '../ui/theme.ts';
import { AppLink } from './HandOff.tsx';
import { SendTo } from './SendTo.tsx';

const whenOf = ({ day, time }: LiveEvent) => [dayLabel(day), time && clockLabel(time)].filter(Boolean).join(' · ');
const whereOf = ({ venue, city }: LiveEvent) => [venue, city].filter(Boolean).join(', ');

/** One event, with a link to buy its tickets. It looks the same to whoever gets it. */
export function EventDetails({ event }: { event: LiveEvent }) {
  const { name, price, isMoved, url, isSample } = event;
  return (
    <View style={{ gap: 4 }}>
      <T bold size={15}>{name}</T>
      <T size={13} tone={color.soft}>{whenOf(event)}</T>
      {!!whereOf(event) && <T size={13} tone={color.soft} selectable>{whereOf(event)}</T>}
      {!!price && <T size={13} tone={color.soft}>{t('Tickets from {price}', { price })}</T>}
      {isMoved && <T bold size={13}>{t('The date was changed. Check it before you buy.')}</T>}
      {isSample ? <T size={12} tone={color.muted}>{t('Sample, not a real event')}</T> : (
        <>
          <View style={[styles.row, { marginTop: 4 }]}><AppLink label={t('Buy tickets')} url={url ?? eventsLink({ what: name, near: '' })} /></View>
          <T size={12} tone={color.muted}>{t('From Ticketmaster. You pay on its site, not in Huddle.')}</T>
        </>
      )}
    </View>
  );
}

const messageFor = (event: LiveEvent) => (event.isSample
  ? t('TEST from Huddle, not a real event: {event}', { event: event.name })
  : [event.name, whenOf(event), whereOf(event), event.url].filter(Boolean).join('\n'));

/** The events AI found. Each can go to anyone as a card. */
export function Events({ answer, say }: { answer: Extract<Answer, { kind: 'events' }>; say: (text: string, values?: Values) => string }) {
  const { ask, events = [] } = answer;
  const days = ask.from && (ask.to && ask.to !== ask.from ? `${dayLabel(ask.from)} – ${dayLabel(ask.to)}` : dayLabel(ask.from));
  const title = ask.near ? say('{what} near {place}', { what: ask.what, place: ask.near }) : ask.what;
  return (
    <View style={{ gap: 10 }}>
      <T>{!events.length ? say('No events found. Try another city or date. Ticketmaster doesn’t cover every country.') : title.charAt(0).toUpperCase() + title.slice(1)}</T>
      {!!days && <T size={13} tone={color.soft}>{days}</T>}
      {events.slice(0, 5).map((event) => (
        <View key={event.id} style={[styles.box, { padding: 12, gap: 8 }]}>
          <EventDetails event={event} />
          <SendTo label="Send details" icon="send" isQuiet message={() => messageFor(event)} pick={(session) => { session.shareEvent(event); app.openChat(session); }} />
        </View>
      ))}
      {events[0]?.isSample && <T size={13} tone={color.soft}>{say('These are samples. See the real ones on Ticketmaster:')}</T>}
      <AppLink isQuiet label={say('Search Ticketmaster')} url={eventsLink(ask)} />
    </View>
  );
}

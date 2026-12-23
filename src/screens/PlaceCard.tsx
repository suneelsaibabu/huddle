import { View } from 'react-native';
import { app } from '../appModel.ts';
import type { Answer } from '../core/assistant.ts';
import { t, type Values } from '../core/language.ts';
import { placeLink, searchLink, type Place } from '../core/places.ts';
import { T, styles } from '../ui/kit.tsx';
import { color } from '../ui/theme.ts';
import { AppLink } from './HandOff.tsx';
import { SendTo } from './SendTo.tsx';

/** What someone needs to call or go to a place. It looks the same to whoever gets it. */
export function PlaceDetails({ place }: { place: Place }) {
  const { name, address, phone, rating, ratings, isOpen, isSample } = place;
  const facts = [rating !== undefined && `★ ${rating.toFixed(1)}${ratings ? ` (${ratings})` : ''}`, isOpen !== undefined && t(isOpen ? 'Open now' : 'Closed now')].filter(Boolean).join(' · ');
  return (
    <View style={{ gap: 4 }}>
      <T bold size={15}>{name}</T>
      {!!facts && <T size={13} tone={color.soft}>{facts}</T>}
      {!!address && <T size={13} tone={color.soft} selectable>{address}</T>}
      {phone && <T size={13} tone={color.soft} selectable>{phone}</T>}
      {isSample ? <T size={12} tone={color.muted}>{t('Sample, not a real place')}</T> : (
        <>
          <View style={[styles.row, { gap: 6, marginTop: 4 }]}>
            {phone && <AppLink isQuiet label={t('Call')} url={`tel:${phone.replace(/[^\d+]/g, '')}`} />}
            <AppLink isQuiet label={t('Directions')} url={placeLink(place)} />
          </View>
          <T size={12} tone={color.muted}>{t('From Google Maps. Check the details before you go.')}</T>
        </>
      )}
    </View>
  );
}

const messageFor = (place: Place) => (place.isSample
  ? t('TEST from Huddle, not a real place: {place}', { place: place.name })
  : [place.name, place.address, place.phone, placeLink(place)].filter(Boolean).join('\n'));

export const placesOver = 'You’ve used this month’s place searches. Google Maps has them for free:';

/** The places AI found. Each can go to anyone as a details card. */
export function Places({ answer, say }: { answer: Extract<Answer, { kind: 'places' }>; say: (text: string, values?: Values) => string }) {
  const places = answer.places ?? [];
  const isSample = !!places[0]?.isSample;
  return (
    <View style={{ gap: 10 }}>
      <T>{answer.isOver ? say(placesOver) : !places.length ? say('No places found. Try another area or word.') : answer.ask.near ? say('{what} near {place}', { what: answer.ask.what, place: answer.ask.near }) : say('{what} near you', { what: answer.ask.what })}</T>
      {places.slice(0, 5).map((place) => (
        <View key={place.id} style={[styles.box, { padding: 12, gap: 8 }]}>
          <PlaceDetails place={place} />
          <SendTo label="Send details" icon="send" isQuiet message={() => messageFor(place)} pick={(session) => { session.sharePlace(place); app.openChat(session); }} />
        </View>
      ))}
      {isSample && <T size={13} tone={color.soft}>{say('These are samples. See the real ones in Google Maps:')}</T>}
      <AppLink label={say('Open in Google Maps')} url={searchLink(answer.ask)} />
    </View>
  );
}

import { useState, type ReactNode } from 'react';
import { Image, Pressable, View } from 'react-native';
import { app } from '../appModel.ts';
import type { Answer } from '../core/assistant.ts';
import { t, type Values } from '../core/language.ts';
import { placeLink, searchLink, type Place } from '../core/places.ts';
import type { IconName } from '../ui/icons.tsx';
import { Icon } from '../ui/icons.tsx';
import { Button, T, Thumb, styles } from '../ui/kit.tsx';
import { color } from '../ui/theme.ts';
import { AppLink } from './HandOff.tsx';
import { SendTo } from './SendTo.tsx';

/** A picture for a place without its own photo, from what kind of place it is. */
const pictures: [RegExp, IconName][] = [
  [/dent|doctor|clinic|hospital|pharm|health|medical|care|vet/i, 'heart'], [/restaurant|caf|food|bak|coffee/i, 'food'],
  [/store|shop|market|grocer/i, 'store'], [/gym|park|sport/i, 'ticket'], [/movie|cinema|theat/i, 'film'],
];
const pictureOf = (place: Place): IconName => pictures.find(([words]) => words.test(`${place.kind ?? ''} ${place.name}`))?.[1] ?? 'pin';

/** What someone needs to call or go to a place: photo, kind, rating, hours, address and phone. It looks the same to whoever gets it. */
export function PlaceDetails({ place }: { place: Place }) {
  const { name, address, phone, rating, ratings, isOpen, isSample, kind, photo } = place;
  const facts = [kind, rating !== undefined && `★ ${rating.toFixed(1)}${ratings ? ` (${ratings})` : ''}`].filter(Boolean).join(' · ');
  return (
    <View style={{ gap: 10 }}>
      <View style={[styles.row, { gap: 12, alignItems: 'flex-start' }]}>
        {photo
          ? <Image source={{ uri: photo }} aria-hidden style={{ width: 84, height: 84, borderRadius: 16, backgroundColor: color.field }} />
          : <Thumb icon={pictureOf(place)} size={64} />}
        <View style={{ flex: 1, gap: 3 }}>
          <T bold size={16}>{name}</T>
          {!!facts && <T size={13} tone={color.soft}>{facts}</T>}
          {isOpen !== undefined && <T bold size={13} tone={isOpen ? color.bright : color.dangerText}>{t(isOpen ? 'Open now' : 'Closed now')}</T>}
          {!!address && <T size={13} tone={color.soft} selectable>{address}</T>}
          {!!phone && <T size={13} tone={color.soft} selectable>{phone}</T>}
        </View>
      </View>
      {isSample ? <T size={12} tone={color.muted}>{t('Sample, not a real place')}</T> : (
        <View style={[styles.row, { gap: 6, flexWrap: 'wrap' }]}>
          {!!phone && <AppLink isQuiet label={t('Call')} url={`tel:${phone.replace(/[^\d+]/g, '')}`} />}
          <AppLink isQuiet label={t('Directions')} url={placeLink(place)} />
          {!!place.website && <AppLink isQuiet label={t('Website')} url={place.website} />}
        </View>
      )}
    </View>
  );
}

/** Opening hours and reviews fold away, so a list of places stays short. */
function More({ label, children }: { label: string; children: ReactNode }) {
  const [isOpen, setOpen] = useState(false);
  return (
    <View style={{ gap: 8 }}>
      <Pressable role="button" aria-expanded={isOpen} onPress={() => setOpen(!isOpen)} style={[styles.row, { minHeight: 36, gap: 6 }]}>
        <T bold size={14} style={{ flex: 1 }}>{label}</T>
        <Icon name={isOpen ? 'up' : 'down'} size={16} color={color.soft} />
      </Pressable>
      {isOpen && children}
    </View>
  );
}

function PlaceCard({ place }: { place: Place }) {
  const reviews = place.reviews ?? [];
  // AI sums up what reviewers say, from the reviews Google gave, so it doesn't make any up.
  const askReviews = () => app.askAnywhere(
    `Sum up in two sentences what these reviews say about ${place.name}: ${reviews.map((review) => review.text).join(' | ')}`.slice(0, 1000),
  );
  return (
    <View style={[styles.box, { padding: 14, gap: 10, borderRadius: 20 }]}>
      <PlaceDetails place={place} />
      {!!place.about && <T size={14} tone={color.soft}>{place.about}</T>}
      {!!place.hours?.length && (
        <More label={t('Opening hours')}>
          {place.hours.map((line) => <T key={line} size={13} tone={color.soft}>{line}</T>)}
        </More>
      )}
      {reviews.length > 0 && (
        <More label={`${t('Reviews')} (${reviews.length})`}>
          {reviews.map((review, i) => (
            <View key={i} style={{ gap: 2, paddingVertical: 6, borderTopWidth: 1, borderColor: color.line }}>
              <T bold size={13}>{[review.author, review.rating !== undefined && `★ ${review.rating}`, review.when].filter(Boolean).join(' · ')}</T>
              <T size={13} tone={color.soft}>{review.text}</T>
            </View>
          ))}
          <Button small label="Ask AI to sum up reviews" icon="sparkle" onPress={askReviews} />
        </More>
      )}
      <SendTo label="Send to a friend" icon="send" isQuiet message={() => messageFor(place)} pick={(session) => { session.sharePlace(place); app.openChat(session); }} />
    </View>
  );
}

const messageFor = (place: Place) => (place.isSample
  ? t('TEST from Huddle, not a real place: {place}', { place: place.name })
  : [place.name, place.address, place.phone, place.website, placeLink(place)].filter(Boolean).join('\n'));

export const placesOver = 'You’ve used this month’s place searches. Google Maps has them for free:';

/** The places AI found, each as a card with its photo, details, hours and reviews. Each can go to anyone. */
export function Places({ answer, say }: { answer: Extract<Answer, { kind: 'places' }>; say: (text: string, values?: Values) => string }) {
  const places = answer.places ?? [];
  const isSample = !!places[0]?.isSample;
  return (
    <View style={{ gap: 10 }}>
      <T>{answer.isOver ? say(placesOver) : !places.length ? say('No places found. Try another area or word.') : answer.ask.near ? say('{what} near {place}', { what: answer.ask.what, place: answer.ask.near }) : say('{what} near you', { what: answer.ask.what })}</T>
      {places.slice(0, 5).map((place) => <PlaceCard key={place.id} place={place} />)}
      {isSample && <T size={13} tone={color.soft}>{say('These are samples. See the real ones in Google Maps:')}</T>}
      <AppLink label={say('Open in Google Maps')} url={searchLink(answer.ask)} />
    </View>
  );
}

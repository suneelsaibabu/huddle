// Where Local news is from: the city the phone is in, or one the person types, as in "News from Austin, Texas".
import { useState } from 'react';
import { Pressable, View } from 'react-native';
import { app } from '../appModel.ts';
import { findCountry } from '../core/countries.ts';
import { t } from '../core/language.ts';
import { placeLabel } from '../core/news.ts';
import { AIWave } from '../ui/AIWave.tsx';
import { Icon } from '../ui/icons.tsx';
import { Button, Field, T, styles } from '../ui/kit.tsx';
import { color } from '../ui/theme.ts';

/** The place, with Use my location and Change. Only the city and state leave the phone. */
export function NewsPlacePicker({ isCompact }: { /** Inside a news card, with no title line. */ isCompact?: boolean }) {
  const [isTyping, setTyping] = useState(false);
  const [city, setCity] = useState(app.newsPlace?.isPicked ? app.newsPlace.city : '');
  const [region, setRegion] = useState(app.newsPlace?.isPicked ? app.newsPlace.region ?? '' : '');
  const place = placeLabel(app.newsPlace);
  const country = findCountry(app.newsCountry)?.name;
  const countryName = country && t(country);
  const keep = () => { app.pickNewsPlace(city, region); setTyping(false); };
  return (
    <View style={[isCompact ? undefined : styles.box, { gap: 10, paddingVertical: isCompact ? 0 : 12 }]}>
      {!isCompact && (
        <View style={[styles.row, { gap: 10 }]}>
          <Icon name="pin" size={18} color={color.soft} />
          <View style={{ flex: 1 }}>
            <T bold size={14}>{t('News from')}</T>
            <T size={13} tone={color.muted}>{[place ?? t('No city yet'), countryName].filter(Boolean).join(' · ')}</T>
          </View>
        </View>
      )}
      {isCompact && <T tone={color.soft}>{t('Local news needs your city. Only the city and state are sent, never your exact spot.')}</T>}
      {!!app.newsPlaceProblem && <T size={13} tone={color.soft}>{t(app.newsPlaceProblem)}</T>}
      {isTyping ? (
        <View style={{ gap: 8 }}>
          <Field label="City" value={city} onChangeText={setCity} maxLength={60} autoFocus returnKeyType="next" />
          <Field label="State or region" value={region} onChangeText={setRegion} maxLength={60} returnKeyType="done" onSubmitEditing={keep} />
          <View style={[styles.row, { gap: 8 }]}>
            <View style={{ flex: 1 }}><Button small label="Cancel" finish="graphite" onPress={() => setTyping(false)} /></View>
            <View style={{ flex: 1 }}><Button small label="Save" disabled={!city.trim()} onPress={keep} /></View>
          </View>
        </View>
      ) : (
        <View style={[styles.row, { gap: 8 }]}>
          <Pressable role="button" disabled={app.isFindingNewsPlace} onPress={() => void app.findNewsPlace()}
            style={({ pressed }) => [styles.row, { flex: 1, justifyContent: 'center', gap: 6, height: 40, borderRadius: 20, borderWidth: 1, borderColor: color.lineStrong, backgroundColor: pressed ? '#FFFFFF1F' : 'transparent' }]}>
            {app.isFindingNewsPlace ? <AIWave size={5} /> : <Icon name="pin" size={14} color={color.white} />}
            <T bold size={13}>{t('Use my location')}</T>
          </Pressable>
          <Pressable role="button" onPress={() => setTyping(true)}
            style={({ pressed }) => [styles.center, { flex: 1, height: 40, borderRadius: 20, borderWidth: 1, borderColor: color.lineStrong, backgroundColor: pressed ? '#FFFFFF1F' : 'transparent' }]}>
            <T bold size={13}>{t(place ? 'Change' : 'Type a city')}</T>
          </Pressable>
        </View>
      )}
    </View>
  );
}

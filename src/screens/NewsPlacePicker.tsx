// Where each news card's few local stories are from: the city the phone is in. It can't be typed, so nobody picks a
// city in another country than the one they're really in.
import { Pressable, View } from 'react-native';
import { app } from '../appModel.ts';
import { findCountry } from '../core/countries.ts';
import { t } from '../core/language.ts';
import { placeLabel } from '../core/news.ts';
import { AIWave } from '../ui/AIWave.tsx';
import { Icon } from '../ui/icons.tsx';
import { T, styles } from '../ui/kit.tsx';
import { color } from '../ui/theme.ts';

/** The place, with Use my location. Only the city and state leave the phone. */
export function NewsPlacePicker() {
  const place = placeLabel(app.newsPlace);
  const country = findCountry(app.newsCountry)?.name;
  const countryName = country && t(country);
  return (
    <View style={[styles.box, { gap: 10, paddingVertical: 12 }]}>
      <View style={[styles.row, { gap: 10 }]}>
        <Icon name="pin" size={18} color={color.soft} />
        <View style={{ flex: 1 }}>
          <T bold size={14}>{t('News from')}</T>
          <T size={13} tone={color.muted}>{[place ?? t('No city yet'), countryName].filter(Boolean).join(' · ')}</T>
        </View>
      </View>
      <T size={12} tone={color.muted}>{t('A few stories on each card come from near here. Only the city and state are sent, never your exact spot.')}</T>
      {!!app.newsPlaceProblem && <T size={13} tone={color.soft}>{t(app.newsPlaceProblem)}</T>}
      <Pressable role="button" disabled={app.isFindingNewsPlace} onPress={() => void app.findNewsPlace()}
        style={({ pressed }) => [styles.row, { justifyContent: 'center', gap: 6, height: 40, borderRadius: 20, borderWidth: 1, borderColor: color.lineStrong, backgroundColor: pressed ? '#FFFFFF1F' : 'transparent' }]}>
        {app.isFindingNewsPlace ? <AIWave size={5} /> : <Icon name="pin" size={14} color={color.white} />}
        <T bold size={13}>{t('Use my location')}</T>
      </Pressable>
    </View>
  );
}

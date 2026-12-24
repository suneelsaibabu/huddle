import { useState } from 'react';
import { Pressable, View } from 'react-native';
import { countryPrices, type CountryPrices } from '../core/aiLimit.ts';
import { t } from '../core/language.ts';
import { Icon } from '../ui/icons.tsx';
import { Metal, T, styles } from '../ui/kit.tsx';
import { color } from '../ui/theme.ts';

/** Where the person is from: it sets their phone's dialing code and the prices they see. Countries show by name and code only, never their prices. */
export function HomeCountry({ chosen, onChoose }: { chosen: CountryPrices; onChoose: (country: CountryPrices) => void }) {
  const [isOpen, setOpen] = useState(false);
  return (
    <View style={[styles.box, { paddingVertical: 4, gap: 8 }]}>
      <Pressable role="button" aria-expanded={isOpen} accessibilityLabel={t('Country: {country}, {code}. Tap to change.', { country: chosen.name, code: chosen.phone })}
        onPress={() => setOpen(!isOpen)} style={[styles.row, { minHeight: 48 }]}>
        <T bold size={15} style={{ flex: 1 }}>{chosen.name}</T>
        <T size={14} tone={color.muted}>{chosen.phone}</T>
        <View style={{ transform: [{ rotate: isOpen ? '90deg' : '0deg' }] }}><Icon name="next" size={16} color={color.faint} /></View>
      </Pressable>
      {isOpen && (
        <View role="radiogroup" style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, paddingBottom: 8 }}>
          {countryPrices.map((item) => {
            const isChosen = item.id === chosen.id;
            return (
              <Pressable key={item.id} role="radio" aria-checked={isChosen} accessibilityLabel={`${item.name} ${item.phone}`}
                onPress={() => { onChoose(item); setOpen(false); }} style={[styles.chip, { minHeight: 44 }]}>
                {isChosen && <Metal finish="silver" />}
                <T bold size={13} tone={isChosen ? color.ink : color.soft}>{item.name} {item.phone}</T>
              </Pressable>
            );
          })}
        </View>
      )}
    </View>
  );
}

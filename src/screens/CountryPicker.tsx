import { Pressable, ScrollView, View } from 'react-native';
import { countries, type Region } from '../core/countries.ts';
import { t } from '../core/language.ts';
import { Metal, T, styles } from '../ui/kit.tsx';
import { color } from '../ui/theme.ts';

/** The chosen country comes first, so it's always in view. */
export function CountryPicker({ value, onChange }: { value?: Region; onChange: (region: Region) => void }) {
  const list = [...countries].sort((a, b) => Number(b.id === value) - Number(a.id === value));
  return (
    <View style={{ gap: 8 }}>
      <T bold size={13} tone={color.muted}>{t('Country')}</T>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} keyboardShouldPersistTaps="handled" style={{ flexGrow: 0 }} contentContainerStyle={{ gap: 6 }}>
        {list.map(({ id, name }) => (
          <Pressable key={id} role="radio" aria-checked={id === value} onPress={() => onChange(id)} style={styles.chip}>
            {id === value && <Metal finish="silver" />}
            <T bold size={13} tone={id === value ? color.ink : color.soft}>{t(name)}</T>
          </Pressable>
        ))}
      </ScrollView>
    </View>
  );
}

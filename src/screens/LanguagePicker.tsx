import { useState } from 'react';
import { Pressable, ScrollView, View } from 'react-native';
import { app } from '../appModel.ts';
import { isBuiltIn, languages, t } from '../core/language.ts';
import { moreLanguages } from '../core/moreLanguages.ts';
import { Icon } from '../ui/icons.tsx';
import { Field, Metal, T, styles, dismissMode } from '../ui/kit.tsx';
import { color } from '../ui/theme.ts';

/** Each language is written in itself, so anyone can find theirs. */
export function LanguagePicker() {
  return (
    <View role="radiogroup" style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
      {languages.map(({ id, name }) => {
        const isChosen = app.language === id;
        return (
          <Pressable key={id} role="radio" aria-checked={isChosen} accessibilityLabel={name} onPress={() => app.setLanguage(id)} style={[styles.chip, { minHeight: 44 }]}>
            {isChosen && <Metal finish="silver" />}
            <T bold size={14} tone={isChosen ? color.ink : color.soft}>{name}</T>
          </Pressable>
        );
      })}
    </View>
  );
}

/** The rest of the world's larger languages. Claude translates the app the first time one is chosen. */
export function MoreLanguages() {
  const [isOpen, setOpen] = useState(false);
  const [search, setSearch] = useState('');
  const [problem, setProblem] = useState<string>();
  const current = isBuiltIn(app.language) ? undefined : moreLanguages.find((item) => item.id === app.language)?.name;
  const query = search.trim().toLowerCase();
  const visible = moreLanguages.filter((item) => `${item.name} ${item.english}`.toLowerCase().includes(query));
  return (
    <View style={[styles.box, { gap: 10, paddingVertical: 4 }]}>
      <Pressable role="button" aria-expanded={isOpen} onPress={() => setOpen(!isOpen)} style={[styles.row, { minHeight: 48 }]}>
        <T bold size={14} style={{ flex: 1 }}>{t('More languages')}</T>
        <T size={13} tone={color.muted}>{current ?? `+${moreLanguages.length}`}</T>
        <View style={{ transform: [{ rotate: isOpen ? '90deg' : '0deg' }] }}><Icon name="next" size={16} color={color.faint} /></View>
      </Pressable>
      {isOpen && (
        <View style={{ gap: 10, paddingBottom: 8 }}>
          <T size={13} tone={problem ? color.dangerText : color.muted}>
            {t(problem ?? (app.claudeKey ? 'Huddle uses your Claude key to translate its screens once, then keeps them on this phone.'
              : 'To use more languages, connect Claude in the phone app. Huddle then translates its screens and AI answers in your language.'))}
          </T>
          <Field label="Search languages" value={search} onChangeText={setSearch} autoCorrect={false} />
          <ScrollView keyboardDismissMode={dismissMode} nestedScrollEnabled keyboardShouldPersistTaps="handled" style={{ maxHeight: 280 }}>
            {visible.map(({ id, name, english }) => (
              <Pressable key={id} role="radio" aria-checked={app.language === id} accessibilityLabel={`${name}, ${english}`} disabled={!!app.translating}
                onPress={() => { setProblem(undefined); void app.useMoreLanguage(id).then(setProblem); }}
                style={[styles.row, { minHeight: 48, borderBottomWidth: 1, borderColor: color.line }]}>
                <T bold size={15}>{name}</T>
                <T size={13} tone={color.muted} style={{ flex: 1 }}>{app.translating === id ? t('Translating Huddle…') : english}</T>
                {app.language === id && <Icon name="check" size={16} color={color.bright} />}
              </Pressable>
            ))}
          </ScrollView>
        </View>
      )}
    </View>
  );
}

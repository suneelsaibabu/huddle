import { useState } from 'react';
import { Pressable, ScrollView, View } from 'react-native';
import { app } from '../appModel.ts';
import { isBuiltIn, languages, t } from '../core/language.ts';
import { moreLanguages } from '../core/moreLanguages.ts';
import { Icon } from '../ui/icons.tsx';
import { Field, T, styles, dismissMode } from '../ui/kit.tsx';
import { color } from '../ui/theme.ts';

const builtInNames: Record<string, string> = { en: 'English', te: 'Telugu', hi: 'Hindi', es: 'Spanish', it: 'Italian' };
/** Every language in one list, each written in itself so anyone can find theirs: Huddle's own five first, then the rest of
 * the world's larger languages, which AI translates the first time one is chosen. */
export function MoreLanguages() {
  const [isOpen, setOpen] = useState(false);
  const [search, setSearch] = useState('');
  const [problem, setProblem] = useState<string>();
  const all = [...languages.map(({ id, name }) => ({ id: id as string, name, english: builtInNames[id] ?? name })), ...moreLanguages];
  const current = all.find((item) => item.id === app.language)?.name;
  const query = search.trim().toLowerCase();
  const visible = all.filter((item) => `${item.name} ${item.english}`.toLowerCase().includes(query));
  return (
    <View style={[styles.box, { gap: 10, paddingVertical: 4 }]}>
      <Pressable role="button" aria-expanded={isOpen} onPress={() => setOpen(!isOpen)} style={[styles.row, { minHeight: 48 }]}>
        <T bold size={14} style={{ flex: 1 }}>{t('Choose language')}</T>
        <T size={13} tone={color.muted}>{current}</T>
        <View style={{ transform: [{ rotate: isOpen ? '90deg' : '0deg' }] }}><Icon name="next" size={16} color={color.faint} /></View>
      </Pressable>
      {isOpen && (
        <View style={{ gap: 10, paddingBottom: 8 }}>
          <T size={13} tone={problem ? color.dangerText : color.muted}>
            {t(problem ?? (app.aiServer ? 'AI translates Huddle’s screens. The first time anyone picks a language, it takes a minute or two.'
              : 'More languages need Huddle’s server. This version runs without it.'))}
          </T>
          <Field label="Search languages" value={search} onChangeText={setSearch} autoCorrect={false} />
          <ScrollView keyboardDismissMode={dismissMode} nestedScrollEnabled keyboardShouldPersistTaps="handled" style={{ maxHeight: 280 }}>
            {visible.map(({ id, name, english }) => (
              <Pressable key={id} role="radio" aria-checked={app.language === id} accessibilityLabel={`${name}, ${english}`} disabled={!!app.translating}
                onPress={() => { setProblem(undefined); if (isBuiltIn(id)) { app.setLanguage(id); setOpen(false); } else void app.useMoreLanguage(id).then(setProblem); }}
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

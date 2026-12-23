import { useState } from 'react';
import { ScrollView, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { app } from '../appModel.ts';
import type { BusinessInfo } from '../core/business.ts';
import { t } from '../core/language.ts';
import { fold } from '../core/understand.ts';
import { Icon } from '../ui/icons.tsx';
import { Button, RoundButton, T, Title, styles } from '../ui/kit.tsx';
import { color } from '../ui/theme.ts';
import { BusinessRow } from './Business.tsx';

/** By name, by type in English or the app's language, or by what it offers. */
export const isBusinessMatch = (info: BusinessInfo, query: string) =>
  fold([info.name, info.kind, t(info.kind), t(info.about, info.aboutValues), ...info.canHelp.map((item) => t(item))].join(' ')).includes(fold(query.trim()));

export function FindBusinesses() {
  const insets = useSafeAreaInsets();
  const [search, setSearch] = useState('');
  const found = app.businesses.filter((chat) => isBusinessMatch(chat.info, search));
  return (
    <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ padding: 20, paddingTop: 8, paddingBottom: insets.bottom + 24, gap: 14 }}>
      <View style={[styles.row, { gap: 12 }]}>
        <RoundButton icon="back" label="Back" onPress={() => app.set({ findsBusinesses: false })} />
        <View style={{ flex: 1 }}><Title size={22}>{t('Find businesses')}</Title></View>
      </View>
      <View style={[styles.row, { height: 46, paddingHorizontal: 14, borderRadius: 14, borderWidth: 1, borderColor: color.line, backgroundColor: color.field }]}>
        <Icon name="search" size={18} color={color.muted} />
        <TextInput accessibilityLabel={t('Search businesses')} placeholder={t('Name, or what you need')} placeholderTextColor={color.faint} value={search} onChangeText={setSearch}
          keyboardAppearance="dark" style={{ flex: 1, minWidth: 0, height: 44, color: color.white, fontSize: 16 }} />
      </View>
      <View style={[styles.box, { paddingVertical: 4 }]}>
        {found.map((chat) => <BusinessRow key={chat.info.id} chat={chat} about={`${t(chat.info.kind)} · ${t(chat.info.about, chat.info.aboutValues)}`} />)}
        {!found.length && <T tone={color.muted} style={{ textAlign: 'center', paddingVertical: 28 }}>{t('No businesses found')}</T>}
      </View>
      <T size={12} tone={color.faint}>{t('These businesses are made up, to show how it works.')}</T>
      <View style={[styles.box, { padding: 14, gap: 10 }]}>
        <T bold size={16}>{t('Have a business?')}</T>
        <T size={13} tone={color.muted}>{t('Get a page and an AI that answers your customers.')}</T>
        <Button small label="Huddle for Business" finish="graphite" onPress={() => app.set({ showsBusinessAccount: true })} />
      </View>
    </ScrollView>
  );
}

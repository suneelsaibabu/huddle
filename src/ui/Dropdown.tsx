// A dropdown: a button that shows the choice, and a sheet with a search box and a scrolling list to pick from.
// Used for languages, topics and other lists, so each pick looks and works the same way.
import * as Haptics from 'expo-haptics';
import { useState } from 'react';
import { FlatList, Keyboard, Pressable, TextInput, View } from 'react-native';
import { t } from '../core/language.ts';
import { Icon, type IconName } from './icons.tsx';
import { T, styles } from './kit.tsx';
import { SwipeSheet } from './SwipeSheet.tsx';
import { color } from './theme.ts';

export type Choice = { id: string; label: string; /** Also found by, such as a language's own name. */ also?: string };

/** The list with a search box, in a sheet that drags down to close. */
export function PickerSheet({ title, choices, picked, pick, close, searchLabel }: {
  title: string; choices: Choice[]; picked?: string; pick: (id: string) => void; close: () => void; searchLabel?: string;
}) {
  const [words, setWords] = useState('');
  const needle = words.trim().toLowerCase();
  const shown = needle ? choices.filter((one) => `${one.label} ${one.also ?? ''}`.toLowerCase().includes(needle)) : choices;
  return (
    <SwipeSheet close={close} avoidsKeyboard style={{ height: '70%' }} header={
      <View style={{ gap: 10, paddingHorizontal: 18, paddingTop: 6, paddingBottom: 10 }}>
        <T bold size={18}>{title}</T>
        {choices.length > 6 && (
          <View style={[styles.row, { gap: 8, height: 44, paddingHorizontal: 12, borderRadius: 14, backgroundColor: '#2C2C2E' }]}>
            <Icon name="search" size={17} color={color.muted} />
            <TextInput value={words} onChangeText={setWords} placeholder={searchLabel ?? t('Search')} placeholderTextColor={color.muted} keyboardAppearance="dark"
              accessibilityLabel={searchLabel ?? t('Search')} returnKeyType="search" autoCorrect={false} style={{ flex: 1, color: color.white, fontSize: 16 }} />
            {!!words && <Pressable role="button" accessibilityLabel={t('Clear')} hitSlop={8} onPress={() => setWords('')}><Icon name="close" size={15} color={color.muted} /></Pressable>}
          </View>
        )}
      </View>
    }>
      <FlatList data={shown} keyExtractor={(one) => one.id} keyboardShouldPersistTaps="handled" keyboardDismissMode="on-drag" style={{ flex: 1 }}
        contentContainerStyle={{ paddingBottom: 30 }}
        ListEmptyComponent={<T size={14} tone={color.muted} style={{ textAlign: 'center', paddingVertical: 24 }}>{t('Nothing matches “{words}”.', { words: words.trim() })}</T>}
        renderItem={({ item }) => {
          const isOn = item.id === picked;
          return (
            <Pressable role="button" aria-selected={isOn} onPress={() => { void Haptics.selectionAsync(); Keyboard.dismiss(); pick(item.id); close(); }}
              style={({ pressed }) => [styles.row, { gap: 12, minHeight: 50, paddingHorizontal: 18, backgroundColor: pressed ? '#2C2C2E' : 'transparent' }]}>
              <T bold={isOn} size={16} style={{ flex: 1 }}>{item.label}</T>
              {isOn && <Icon name="check" size={18} color="#5E9EFF" />}
            </Pressable>
          );
        }} />
    </SwipeSheet>
  );
}

/** The button that opens the list: what's picked, and a down arrow. */
export function Dropdown({ label, value, icon, choices, picked, pick, title, isOn, compact }: {
  /** What it picks, shown small above the value, such as Language. */ label?: string; value: string; icon?: IconName;
  choices: Choice[]; picked?: string; pick: (id: string) => void; title: string; /** Shows as chosen, not the default. */ isOn?: boolean; compact?: boolean;
}) {
  const [isOpen, setOpen] = useState(false);
  return (
    <>
      <Pressable role="button" accessibilityLabel={`${title}: ${value}`} onPress={() => { void Haptics.selectionAsync(); Keyboard.dismiss(); setOpen(true); }}
        style={({ pressed }) => [styles.row, { gap: 8, height: compact ? 36 : 48, paddingHorizontal: 14, borderRadius: compact ? 18 : 14, borderWidth: 1,
          borderColor: isOn ? '#8E7CFF' : '#FFFFFF2E', backgroundColor: pressed ? '#2C2C2E' : isOn ? '#8E7CFF26' : '#1C1C1E', alignSelf: compact ? 'flex-start' : 'stretch' }]}>
        {!!icon && <Icon name={icon} size={15} color={isOn ? '#C9BFFF' : color.muted} />}
        {!!label && !compact && <T size={14} tone={color.muted}>{label}</T>}
        <T bold size={compact ? 14 : 15} numberOfLines={1} style={{ flex: compact ? undefined : 1, textAlign: compact || !label ? 'left' : 'right', flexShrink: 1 }}>{value}</T>
        <Icon name="down" size={13} color={color.soft} />
      </Pressable>
      {isOpen && <PickerSheet title={title} choices={choices} picked={picked} pick={pick} close={() => setOpen(false)} />}
    </>
  );
}

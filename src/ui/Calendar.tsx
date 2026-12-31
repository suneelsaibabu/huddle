// A month calendar for picking a day, from today to a year ahead. Past days can't be picked. The arrows change the
// month. (No swipe here: a swipe right goes back a page.)
import { useState } from 'react';
import { Pressable, View } from 'react-native';
import * as Haptics from 'expo-haptics';
import { t } from '../core/language.ts';
import { Icon } from './icons.tsx';
import { T, styles } from './kit.tsx';
import { color } from './theme.ts';

/** "2027-03-14" for a date, in the phone's own time. */
export const dayKey = (date: Date) => `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;

/** `isPast`: days up to today, going back `months`, such as for a chat's history; otherwise today and after. */
export function Calendar({ chosen, onChoose, locale, months = 12, today, isPast = false }: { chosen?: string; onChoose: (day: string) => void; locale: string; months?: number; today: number; isPast?: boolean }) {
  const start = new Date(today);
  const first = new Date(start.getFullYear(), start.getMonth(), 1);
  const [shown, setShown] = useState(() => (chosen ? new Date(Number(chosen.slice(0, 4)), Number(chosen.slice(5, 7)) - 1, 1) : first));
  const offset = (shown.getFullYear() - first.getFullYear()) * 12 + shown.getMonth() - first.getMonth();
  const [lowest, highest] = isPast ? [-months, 0] : [0, months];
  const move = (by: number) => {
    const next = offset + by;
    if (next < lowest || next > highest) return;
    void Haptics.selectionAsync();
    setShown(new Date(first.getFullYear(), first.getMonth() + next, 1));
  };
  const todayKey = dayKey(start);
  const last = isPast ? todayKey : dayKey(new Date(start.getFullYear(), start.getMonth() + months, start.getDate()));
  const earliest = isPast ? dayKey(new Date(start.getFullYear(), start.getMonth() - months, start.getDate())) : todayKey;
  // Weeks start on Sunday, as on most US calendars.
  const blanks = shown.getDay();
  const length = new Date(shown.getFullYear(), shown.getMonth() + 1, 0).getDate();
  const cells: (number | undefined)[] = [...Array.from({ length: blanks }, () => undefined), ...Array.from({ length }, (_, i) => i + 1)];
  while (cells.length % 7) cells.push(undefined);
  const weekdays = Array.from({ length: 7 }, (_, i) => new Date(2027, 1, 7 + i).toLocaleDateString(locale, { weekday: 'narrow' }));
  return (
    <View style={[styles.box, { padding: 12, gap: 8 }]}>
      <View style={[styles.row, { justifyContent: 'space-between' }]}>
        <Pressable role="button" accessibilityLabel={t('Last month')} disabled={offset <= lowest} hitSlop={8} onPress={() => move(-1)} style={[styles.center, { width: 40, height: 40, opacity: offset <= lowest ? 0.3 : 1 }]}>
          <Icon name="back" size={18} color={color.white} />
        </Pressable>
        <T bold size={16}>{shown.toLocaleDateString(locale, { month: 'long', year: 'numeric' })}</T>
        <Pressable role="button" accessibilityLabel={t('Next month')} disabled={offset >= highest} hitSlop={8} onPress={() => move(1)} style={[styles.center, { width: 40, height: 40, opacity: offset >= highest ? 0.3 : 1 }]}>
          <Icon name="next" size={18} color={color.white} />
        </Pressable>
      </View>
      <View style={{ flexDirection: 'row' }}>
        {weekdays.map((name, i) => <T key={i} size={12} tone={color.muted} style={{ flex: 1, textAlign: 'center' }}>{name}</T>)}
      </View>
      {Array.from({ length: cells.length / 7 }, (_, week) => (
        <View key={week} style={{ flexDirection: 'row' }}>
          {cells.slice(week * 7, week * 7 + 7).map((dayNumber, i) => {
            if (!dayNumber) return <View key={i} style={{ flex: 1, height: 42 }} />;
            const key = dayKey(new Date(shown.getFullYear(), shown.getMonth(), dayNumber));
            const isOff = key < earliest || key > last;
            const isChosen = key === chosen;
            return (
              <Pressable key={i} role="button" disabled={isOff} aria-selected={isChosen}
                accessibilityLabel={new Date(shown.getFullYear(), shown.getMonth(), dayNumber).toLocaleDateString(locale, { weekday: 'long', month: 'long', day: 'numeric' })}
                onPress={() => { void Haptics.selectionAsync(); onChoose(key); }} style={[styles.center, { flex: 1, height: 42 }]}>
                <View style={[styles.center, { width: 36, height: 36, borderRadius: 18 }, isChosen && { backgroundColor: color.white }, !isChosen && key === todayKey && { borderWidth: 1, borderColor: color.lineStrong }]}>
                  <T bold={isChosen} size={15} tone={isChosen ? color.ink : isOff ? color.faint : color.white}>{String(dayNumber)}</T>
                </View>
              </Pressable>
            );
          })}
        </View>
      ))}
    </View>
  );
}

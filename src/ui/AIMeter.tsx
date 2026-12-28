// How much Huddle AI a person has left, in answers and web searches, never in money: a meter, a heads-up when it's
// low, and a banner when Huddle's own AI is paused for everyone.
import { Pressable, View } from 'react-native';
import { app } from '../appModel.ts';
import { answersLeft, lowAt, searchesLeft, searchesTotal, totalFor } from '../core/aiLimit.ts';
import { t } from '../core/language.ts';
import { Icon } from './icons.tsx';
import { T, styles } from './kit.tsx';
import { color } from './theme.ts';

const period = () => (app.aiUse.plus ? 'this month' : 'today');

/** Two thin bars: answers and web searches left, today on the free plan and this month on Plus. */
export function AIMeter() {
  const use = app.aiUse;
  if (use.isUnlimited) return <T size={13} tone={color.soft}>{t('Unlimited while testing: answers and web searches don’t run out on this server.')}</T>;
  const rows = [
    { name: t('Answers'), left: answersLeft(use), total: totalFor(use) },
    { name: t('Web searches'), left: searchesLeft(use), total: searchesTotal(use) },
  ];
  return (
    <View style={{ gap: 10 }}>
      {rows.map((row) => {
        const part = row.total ? Math.min(1, row.left / row.total) : 0;
        const isLow = row.left <= lowAt;
        return (
          <View key={row.name} style={{ gap: 5 }} accessibilityLabel={t('{name}: {left} of {total} left', { name: row.name, left: row.left, total: row.total })}>
            <View style={styles.row}>
              <T size={13} tone={color.soft} style={{ flex: 1 }}>{row.name}</T>
              <T bold size={13} tone={isLow ? '#FF9F0A' : color.white}>{t(period() === 'today' ? '{left} of {total} left today' : '{left} of {total} left this month', { left: row.left, total: row.total })}</T>
            </View>
            <View style={{ height: 4, borderRadius: 2, backgroundColor: '#FFFFFF1F', overflow: 'hidden' }}>
              <View style={{ width: `${part * 100}%`, height: 4, borderRadius: 2, backgroundColor: isLow ? '#FF9F0A' : '#F5F5F7' }} />
            </View>
          </View>
        );
      })}
    </View>
  );
}

/** A heads-up once answers or web searches are down to 10 or fewer. Tapping opens the plans and packs. */
export function LowAINote() {
  const use = app.aiUse;
  if (!app.aiServer || use.isUnlimited) return null;
  const [answers, searches] = [answersLeft(use), searchesLeft(use)];
  const text = searches <= lowAt ? t(period() === 'today' ? '{count} web searches left today' : '{count} web searches left this month', { count: searches })
    : answers <= lowAt ? t(period() === 'today' ? '{count} AI answers left today' : '{count} AI answers left this month', { count: answers }) : undefined;
  if (!text) return null;
  return (
    <Pressable role="button" onPress={() => app.set({ showsPlans: true })}
      style={({ pressed }) => [styles.row, { gap: 8, paddingHorizontal: 12, minHeight: 36, borderRadius: 18, borderWidth: 1, borderColor: '#FF9F0A55', backgroundColor: pressed ? '#FF9F0A33' : '#FF9F0A1A' }]}>
      <Icon name="sparkle" size={13} color="#FF9F0A" />
      <T bold size={13} tone="#FF9F0A" style={{ flex: 1 }}>{text}</T>
      <T size={12} tone="#FF9F0A">{t('Get more')}</T>
    </Pressable>
  );
}

/** Across the top when Huddle's own AI is paused for everyone. It goes once AI answers again. */
export function AIPausedBanner() {
  if (!app.aiPaused) return null;
  return (
    <View aria-live="polite" style={[styles.row, { gap: 8, paddingHorizontal: 16, paddingVertical: 8, backgroundColor: '#3A2A0A' }]}>
      <Icon name="sparkle" size={14} color="#FFB340" />
      <T size={13} tone="#FFD58A" style={{ flex: 1 }}>{t('Huddle AI is paused for a while. Chats, calls and saved items still work. Try again later.')}</T>
    </View>
  );
}

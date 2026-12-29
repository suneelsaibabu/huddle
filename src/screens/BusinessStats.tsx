// "How your business is doing": the owner's and managers' numbers for the last 7 or 30 days. Page views and follows
// under 10 show as "under 10"; no customer names. Loaded from Huddle's server.
import { useEffect, useState } from 'react';
import { Pressable, View } from 'react-native';
import { app } from '../appModel.ts';
import type { BusinessStats as Stats, Who } from '../core/pages.ts';
import { localeOf, t } from '../core/language.ts';
import { T, styles } from '../ui/kit.tsx';
import { color } from '../ui/theme.ts';
import { AIWave } from '../ui/AIWave.tsx';

const shown = (value: number | string) => (typeof value === 'number' ? value.toLocaleString(localeOf(app.language)) : t(value));
const waitText = (ms?: number) => (ms === undefined ? '–' : ms < 60_000 ? t('{count} sec', { count: Math.max(1, Math.round(ms / 1000)) }) : ms < 3_600_000 ? t('{count} min', { count: Math.round(ms / 60_000) }) : t('{count} hr', { count: Math.round(ms / 3_600_000) }));

function Tile({ label, value, note }: { label: string; value: string; note?: string }) {
  return (
    <View style={{ flexBasis: '47%', flexGrow: 1, padding: 12, borderRadius: 14, backgroundColor: color.raised, gap: 2 }}>
      <T bold size={22}>{value}</T>
      <T size={13} tone={color.soft}>{t(label)}</T>
      {!!note && <T size={12} tone={color.muted}>{note}</T>}
    </View>
  );
}

/** Bars for each day; "under 10" days draw no bar. */
function Bars({ values, label }: { values: (number | string)[]; label: string }) {
  const numbers = values.map((one) => (typeof one === 'number' ? one : 0));
  const most = Math.max(1, ...numbers);
  return (
    <View style={{ gap: 6 }} accessibilityLabel={t(label)}>
      <T size={13} tone={color.soft}>{t(label)}</T>
      <View style={{ flexDirection: 'row', alignItems: 'flex-end', height: 70, gap: 2 }}>
        {numbers.map((value, i) => <View key={i} style={{ flex: 1, height: Math.max(2, (value / most) * 70), borderRadius: 2, backgroundColor: value ? color.white : color.line }} />)}
      </View>
    </View>
  );
}

export function BusinessStats({ who = app.ownerWho }: { who?: Who }) {
  const [days, setDays] = useState<7 | 30>(7);
  const [stats, setStats] = useState<Stats>();
  const [problem, setProblem] = useState<string>();
  // `who` is a new object each time, so the effect follows what it says, not the object.
  const whoKey = JSON.stringify(who);
  useEffect(() => {
    let isOn = true;
    void app.aiServer?.pageStats(JSON.parse(whoKey) as Who, days).then((found) => { if (isOn) { setStats(found); setProblem(undefined); } }, () => { if (isOn) setProblem('Couldn’t load your numbers. Try again in a moment.'); });
    return () => { isOn = false; };
  }, [whoKey, days]);
  return (
    <View style={[styles.box, { padding: 14, gap: 12 }]}>
      <T bold size={15}>{t('How your business is doing')}</T>
      <View style={[styles.row, { gap: 6 }]}>
        {([[7, 'Last 7 days'], [30, 'Last 30 days']] as const).map(([value, label]) => (
          <Pressable key={value} role="button" aria-selected={days === value} onPress={() => setDays(value)}
            style={[styles.chip, { flex: 1, minHeight: 40, justifyContent: 'center' }, days === value && { backgroundColor: color.white }]}>
            <T bold size={13} tone={days === value ? color.ink : color.white} style={{ textAlign: 'center' }}>{t(label)}</T>
          </Pressable>
        ))}
      </View>
      {problem ? <T size={13} tone={color.muted}>{t(problem)}</T> : !stats ? <AIWave /> : (
        <>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
            <Tile label="Page views" value={shown(stats.total.views)} note={t('Each person once a day')} />
            <Tile label="Followers" value={shown(stats.followers)} note={t('+{count} new', { count: shown(stats.total.follows) })} />
            <Tile label="New customer chats" value={shown(stats.total.chats)} />
            <Tile label="Booking requests" value={shown(stats.total.bookings)} note={t('{count} confirmed', { count: shown(stats.total.confirmed) })} />
            {stats.total.seats + stats.total.tickets > 0 && <Tile label="Seats and tickets asked for" value={shown(stats.total.seats + stats.total.tickets)} />}
          </View>
          <Bars label="Page views each day" values={stats.daily.map((one) => one.views)} />
          <Bars label="Chats and bookings each day" values={stats.daily.map((one) => one.chats + one.bookings)} />
          {!!stats.busiest && <T size={13} tone={color.soft}>{t('Busiest day: {day}', { day: new Date(`${stats.busiest}T12:00:00Z`).toLocaleDateString(localeOf(app.language), { weekday: 'long', month: 'short', day: 'numeric' }) })}</T>}
          <View style={{ gap: 8 }}>
            <T bold size={15}>{t('Your team')}</T>
            {stats.team.map((one, i) => (
              <View key={i} style={[styles.row, { gap: 10 }]}>
                <T size={14} style={{ flex: 1 }} numberOfLines={1}>{one.name}</T>
                <T size={13} tone={color.soft}>{t('{count} chats', { count: one.chats })} · {t('{count} replies', { count: one.replies })} · {t('waits {time}', { time: waitText(one.waitMs) })}</T>
              </View>
            ))}
            <T size={12} tone={color.muted}>{t('Waits: how long customers waited for a first answer. Only you and your managers see this.')}</T>
          </View>
          {!!stats.posts.length && (
            <View style={{ gap: 8 }}>
              <T bold size={15}>{t('Posts to followers')}</T>
              {stats.posts.map((one, i) => (
                <View key={i} style={[styles.row, { gap: 10 }]}>
                  <T size={14} style={{ flex: 1 }} numberOfLines={1}>{one.text || t('Picture')}</T>
                  <T size={13} tone={color.soft}>{t('Seen by {count}', { count: shown(one.seen) })}</T>
                </View>
              ))}
            </View>
          )}
          <T size={12} tone={color.muted}>{t('Card results are under Business cards. Small numbers show as “under 10”, and no customer names are ever shown here.')}</T>
        </>
      )}
    </View>
  );
}

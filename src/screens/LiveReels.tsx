// Live Reels: everyone's lives, with "My country" and "World", and language chips. The order comes from
// core/liveReels.ts: language first, then region, then what this person likes, learned on this phone.
import * as Haptics from 'expo-haptics';
import { useContext, useMemo, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { app } from '../appModel.ts';
import { t } from '../core/language.ts';
import { languageChips, learn, liveLanguageName, liveLanguages, phoneLanguageCode, reelsOrder, type Interest } from '../core/liveReels.ts';
import { load, save } from '../storage.ts';
import { Icon } from '../ui/icons.tsx';
import { T, TabBarSpace, styles } from '../ui/kit.tsx';
import { color } from '../ui/theme.ts';
import { homeCountry } from './LiveConnect.tsx';
import { LiveCard, type StarOnAir } from './StarLive.tsx';

// What this person likes, learned from what they watch, skip and follow. Kept on this phone only.
let interest: Interest = {};
void load<Interest>('liveInterest').then((kept) => { if (kept) interest = { ...kept, ...interest }; }).catch(() => {});
/** Watched a while, left quickly, or followed: Reels puts lives like it higher or lower next time. */
export function noteLive(topic: string | undefined, what: 'watch' | 'skip' | 'follow') {
  const next = learn(interest, topic, what);
  if (next === interest) return;
  interest = next;
  save('liveInterest', interest);
}

const phoneLanguage = () => { try { return phoneLanguageCode(Intl.DateTimeFormat().resolvedOptions().locale); } catch { return undefined; } };
/** This person's languages for Live, most wanted first: the phone's, then the app's, then their country's. */
export const myLiveLanguages = () => languageChips(homeCountry(), phoneLanguage(), app.language);

function Chip({ label, isOn, onPress }: { label: string; isOn: boolean; onPress: () => void }) {
  return (
    <Pressable role="tab" aria-selected={isOn} onPress={() => { void Haptics.selectionAsync(); onPress(); }}
      style={{ height: 34, paddingHorizontal: 14, borderRadius: 17, justifyContent: 'center', borderWidth: 1, borderColor: isOn ? '#F5F5F7' : color.edge, backgroundColor: isOn ? '#F5F5F7' : 'transparent' }}>
      <T bold size={13} tone={isOn ? '#000000' : color.white}>{label}</T>
    </Pressable>
  );
}

export function ReelsList({ live, banner }: { live: StarOnAir[]; /** CineChat, on top. */ banner: React.ReactNode }) {
  const barSpace = useContext(TabBarSpace);
  const [scope, setScope] = useState<'country' | 'world'>('country');
  const [language, setLanguage] = useState<string>();
  const country = homeCountry();
  const appLanguage = app.language;
  const languages = useMemo(() => languageChips(country, phoneLanguage(), appLanguage), [country, appLanguage]);
  const order = reelsOrder(live.map((one) => ({ ...one, isStar: !!one.isStar })), { scope, language, country, languages, interest });
  const countryName = (() => { try { return country ? new Intl.DisplayNames([app.language], { type: 'region' }).of(country) : undefined; } catch { return country; } })();
  return (
    <ScrollView style={{ flex: 1 }} contentContainerStyle={{ paddingHorizontal: 16, paddingTop: 4, paddingBottom: barSpace + 24, gap: 10 }}>
      {banner}
      {/* My country or the whole world. */}
      <View style={[styles.row, { padding: 3, borderRadius: 20, backgroundColor: '#1C1C1E' }]}>
        {(['country', 'world'] as const).map((one) => {
          const isOn = scope === one;
          return (
            <Pressable key={one} role="tab" aria-selected={isOn} onPress={() => { void Haptics.selectionAsync(); setScope(one); if (one === 'world') setLanguage(undefined); }}
              style={[styles.row, styles.center, { flex: 1, gap: 6, height: 34, borderRadius: 17, backgroundColor: isOn ? '#3A3A3C' : 'transparent' }]}>
              <Icon name={one === 'world' ? 'globe' : 'pin'} size={14} color={isOn ? color.white : color.muted} />
              <T bold size={14} tone={isOn ? color.white : color.muted} numberOfLines={1}>{one === 'world' ? t('World') : t('My country')}</T>
            </Pressable>
          );
        })}
      </View>
      {/* Languages: the phone's first. With none picked, the whole country shows. */}
      <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ flexGrow: 0 }} contentContainerStyle={{ gap: 8 }}>
        <Chip label={t('All')} isOn={!language} onPress={() => setLanguage(undefined)} />
        {languages.map((one) => <Chip key={one} label={t(liveLanguageName(one) ?? one)} isOn={language === one} onPress={() => setLanguage(language === one ? undefined : one)} />)}
      </ScrollView>
      {order.map((one) => (
        <LiveCard key={one.id} live={one} tag={[liveLanguageName(one.language) && t(liveLanguageName(one.language)!), scope === 'world' && one.country !== country ? one.country : undefined].filter(Boolean).join(' · ') || undefined} />
      ))}
      {order.length === 0 && (
        <View style={{ alignItems: 'center', gap: 8, paddingVertical: 26, paddingHorizontal: 20, borderRadius: 22, borderWidth: StyleSheet.hairlineWidth, borderColor: color.edge, backgroundColor: color.card }}>
          <View style={[styles.center, { width: 52, height: 52, borderRadius: 16, backgroundColor: color.surface }]}><Icon name="live" size={24} color={color.bright} /></View>
          <T bold size={16} style={{ textAlign: 'center' }}>{t('No one is live here right now')}</T>
          <T size={13} tone={color.muted} style={{ textAlign: 'center', lineHeight: 19 }}>
            {scope === 'country' ? t('Try World, or go live yourself: people in {place} will see you here.', { place: countryName ?? t('your country') }) : t('Go live yourself: people will see you here.')}
          </T>
        </View>
      )}
    </ScrollView>
  );
}

/** The languages a live can be in, as chips that wrap: this person's first, then the rest. */
export function LanguageChips({ languages, picked, pick }: { languages: string[]; picked?: string; pick: (language: string) => void }) {
  const all = [...languages, ...liveLanguages.map((one) => one.id).filter((one) => !languages.includes(one))];
  return (
    <View style={[styles.row, { gap: 8, flexWrap: 'wrap' }]}>
      {all.map((one) => <Chip key={one} label={t(liveLanguageName(one) ?? one)} isOn={picked === one} onPress={() => pick(one)} />)}
    </View>
  );
}

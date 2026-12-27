// Before going live: what the live is about (a title, with AI to help), its topic, a look at the rules, then
// Start live. The title and topic show to people who find the live, and are kept for next time.
import * as Haptics from 'expo-haptics';
import { useEffect, useState } from 'react';
import { Pressable, ScrollView, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { app, useApp } from '../appModel.ts';
import { t } from '../core/language.ts';
import { connectTopics, type ConnectTopic } from '../core/liveConnect.ts';
import { liveTitleLength, liveTitleProblem } from '../core/liveTitle.ts';
import { load, save } from '../storage.ts';
import { AIWave } from '../ui/AIWave.tsx';
import { Icon, type IconName } from '../ui/icons.tsx';
import { Avatar, T, styles } from '../ui/kit.tsx';
import { color } from '../ui/theme.ts';

const keptKey = 'huddle.liveSetup';
type Kept = { title: string; topic?: ConnectTopic };

export function GoLiveSetup() {
  useApp();
  const insets = useSafeAreaInsets();
  const [title, setTitle] = useState('');
  const [topic, setTopic] = useState<ConnectTopic>();
  const [isWriting, setWriting] = useState(false);
  const [before, setBefore] = useState<string>();
  const [aiProblem, setAIProblem] = useState<string>();
  useEffect(() => {
    void load<Kept>(keptKey).then((kept) => { if (kept) { setTitle(kept.title ?? ''); setTopic(kept.topic); } });
  }, []);
  const problem = liveTitleProblem(title.trim());
  const name = app.profile?.name ?? '';

  const write = async () => {
    if (isWriting) return;
    void Haptics.selectionAsync();
    setWriting(true); setAIProblem(undefined);
    try {
      const written = await app.writeLiveTitle(connectTopics.find((one) => one.id === topic)?.title, title);
      if (written) { setBefore(title); setTitle(written); } else setAIProblem(t('AI couldn’t write one. Try again.'));
    } catch { setAIProblem(t('AI couldn’t write one. Try again.')); }
    setWriting(false);
  };
  const start = () => {
    if (problem) return;
    void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
    save(keptKey, { title: title.trim(), topic });
    app.set({ livePage: 'call', liveCall: { kind: 'host', mode: 'group', topic, title: title.trim() } });
  };

  return (
    <View style={{ flex: 1, backgroundColor: color.black }}>
      <View style={[styles.row, { gap: 6, paddingTop: insets.top + 6, paddingHorizontal: 10, paddingBottom: 8 }]}>
        <Pressable role="button" accessibilityLabel={t('Back')} hitSlop={8} onPress={() => app.set({ livePage: undefined })} style={[styles.center, { width: 44, height: 44 }]}>
          <Icon name="back" size={22} />
        </Pressable>
        <T bold size={22} style={{ flex: 1, lineHeight: 27 }}>{t('Go live')}</T>
      </View>

      <ScrollView style={{ flex: 1 }} keyboardShouldPersistTaps="handled" contentContainerStyle={{ paddingHorizontal: 20, paddingBottom: insets.bottom + 30, gap: 22 }}>
        {/* How the live will look to people who find it. */}
        <View style={{ borderRadius: 24, overflow: 'hidden', backgroundColor: '#1C0A0E', borderWidth: 1, borderColor: '#FFFFFF1F', alignItems: 'center', paddingVertical: 26, gap: 10 }}>
          <Avatar name={name} isMe size={92} />
          <View style={[styles.row, { gap: 5, paddingHorizontal: 8, height: 22, borderRadius: 6, backgroundColor: '#FF3B30' }]}>
            <T bold size={11} style={{ letterSpacing: 0.8, lineHeight: 14 }}>LIVE</T>
          </View>
          <T bold size={18} numberOfLines={2} style={{ textAlign: 'center', paddingHorizontal: 20, lineHeight: 24 }}>{title.trim() || t('{name} is live', { name: name || t('You') })}</T>
          <T size={13} tone={color.muted}>{topic ? t(connectTopics.find((one) => one.id === topic)?.title ?? '') : t('No topic')}</T>
          <T size={12} tone={color.muted} style={{ textAlign: 'center', paddingHorizontal: 30 }}>{t('Your camera turns on when you start. Only you are on camera.')}</T>
        </View>

        <View style={{ gap: 8 }}>
          <View style={[styles.row, { gap: 8 }]}>
            <T bold size={16} style={{ flex: 1 }}>{t('What’s your live about?')}</T>
            {before !== undefined && !isWriting && (
              <Pressable role="button" hitSlop={8} onPress={() => { setTitle(before); setBefore(undefined); }}><T bold size={13} tone={color.soft}>{t('Undo')}</T></Pressable>
            )}
            <Pressable role="button" accessibilityLabel={t('Write it with AI')} disabled={isWriting} onPress={() => void write()}
              style={({ pressed }) => [styles.row, { gap: 5, height: 30, paddingHorizontal: 12, borderRadius: 15, backgroundColor: pressed ? '#FFFFFF33' : '#FFFFFF1F' }]}>
              {isWriting ? <AIWave size={5} /> : <><Icon name="sparkle" size={13} color={color.white} /><T bold size={13}>{title.trim() ? t('Improve') : t('Write it')}</T></>}
            </Pressable>
          </View>
          <TextInput value={title} onChangeText={(text) => { setTitle(text); setBefore(undefined); }} maxLength={liveTitleLength} editable={!isWriting}
            placeholder={t('For example: Sunday cricket chat 🏏')} placeholderTextColor={color.muted} accessibilityLabel={t('Live title')}
            style={{ minHeight: 50, borderRadius: 14, backgroundColor: '#1C1C1E', paddingHorizontal: 14, color: color.white, fontSize: 16, opacity: isWriting ? 0.5 : 1 }} />
          <View style={[styles.row, { gap: 8 }]}>
            <T size={12} tone={problem || aiProblem ? '#FF6961' : color.muted} style={{ flex: 1 }}>{problem ? t(problem) : aiProblem ?? t('Optional. People see it when they find your live.')}</T>
            <T size={12} tone={color.muted}>{`${title.length}/${liveTitleLength}`}</T>
          </View>
        </View>

        <View style={{ gap: 10 }}>
          <T bold size={16}>{t('Topic')}</T>
          <View style={[styles.row, { gap: 8, flexWrap: 'wrap' }]}>
            {connectTopics.map((one) => {
              const isOn = topic === one.id;
              return (
                <Pressable key={one.id} role="button" aria-selected={isOn} onPress={() => { void Haptics.selectionAsync(); setTopic(isOn ? undefined : one.id); }}
                  style={{ height: 36, paddingHorizontal: 14, borderRadius: 18, justifyContent: 'center', backgroundColor: isOn ? '#F5F5F7' : 'transparent', borderWidth: 1, borderColor: isOn ? '#F5F5F7' : '#FFFFFF33' }}>
                  <T bold size={14} tone={isOn ? '#000000' : color.white}>{t(one.title)}</T>
                </Pressable>
              );
            })}
          </View>
        </View>

        <View>
          <T bold size={16} style={{ paddingBottom: 4 }}>{t('Before you start')}</T>
          <Rule icon="person" text={t('Be kind. Anyone can watch and comment.')} />
          <Rule icon="flag" text={t('No nudity, sexual acts or violence. Lives that break the rules are ended.')} />
          <Rule icon="lock" text={t('Don’t share phone numbers, addresses or other private details.')} isLast />
        </View>

        <Pressable role="button" accessibilityLabel={t('Start live')} disabled={!!problem || isWriting} onPress={start}
          style={({ pressed }) => [styles.row, styles.center, { gap: 8, height: 56, borderRadius: 28, backgroundColor: pressed ? '#D70015' : '#FF3B30', opacity: problem || isWriting ? 0.5 : 1 }]}>
          <View style={{ width: 9, height: 9, borderRadius: 5, backgroundColor: color.white }} />
          <T bold size={17}>{t('Start live')}</T>
        </Pressable>
      </ScrollView>
    </View>
  );
}

function Rule({ icon, text, isLast }: { icon: IconName; text: string; isLast?: boolean }) {
  return (
    <View style={[styles.row, { gap: 12, paddingVertical: 12, borderBottomWidth: isLast ? 0 : 0.5, borderColor: '#FFFFFF1F' }]}>
      <Icon name={icon} size={18} color={color.soft} />
      <T size={14} tone="#FFFFFFD9" style={{ flex: 1, lineHeight: 20 }}>{text}</T>
    </View>
  );
}

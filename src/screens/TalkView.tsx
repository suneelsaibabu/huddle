import { useEffect, useRef, useState } from 'react';
import { Animated, Easing, KeyboardAvoidingView, Platform, Pressable, ScrollView, TextInput, View } from 'react-native';
import { app } from '../appModel.ts';
import { t } from '../core/language.ts';
import type { Talk } from '../core/talk.ts';
import { Icon } from '../ui/icons.tsx';
import { RoundButton, T, Title, styles } from '../ui/kit.tsx';
import { color } from '../ui/theme.ts';
import { isSampleVoice } from '../voice';

/** What each moment says, short enough to read at a glance. */
export function talkLabel(talk: Talk): string {
  if (talk.state === 'speaking') return talk.canInterruptByVoice ? 'Speaking. Talk or tap to interrupt.' : 'Speaking. Tap to interrupt.';
  if (talk.state === 'listening') return talk.heard ? 'Listening… Pause when you’re done.' : 'Listening…';
  return talk.state === 'thinking' ? 'Thinking…' : 'Paused. Tap to talk.';
}

/** A spoken conversation with Huddle AI, on the whole AI tab, like a phone call. */
export function TalkView({ talk }: { talk: Talk }) {
  const [isTyping, setTyping] = useState(false);
  const [text, setText] = useState('');
  const pulse = useRef(new Animated.Value(0)).current;
  // The circle breathes while it listens, beats while it speaks and sits still while it thinks or waits.
  useEffect(() => {
    const speed = talk.state === 'speaking' ? 420 : talk.state === 'listening' ? 1300 : 0;
    if (!speed) { Animated.timing(pulse, { toValue: 0, duration: 250, useNativeDriver: Platform.OS !== 'web' }).start(); return; }
    const loop = Animated.loop(Animated.sequence([
      Animated.timing(pulse, { toValue: 1, duration: speed, easing: Easing.inOut(Easing.sin), useNativeDriver: Platform.OS !== 'web' }),
      Animated.timing(pulse, { toValue: 0, duration: speed, easing: Easing.inOut(Easing.sin), useNativeDriver: Platform.OS !== 'web' }),
    ]));
    loop.start();
    return () => loop.stop();
  }, [talk.state, pulse]);
  const scale = pulse.interpolate({ inputRange: [0, 1], outputRange: [1, talk.state === 'speaking' ? 1.12 : 1.06] });
  const isOn = talk.state === 'listening';
  const words = talk.problem ? t(talk.problem) : talk.heard ? talk.heard : talk.state === 'listening' ? '' : talk.said;
  // Without a microphone it still answers out loud. Typing is the way in.
  const showsTyping = isTyping || (!!talk.problem && talk.state === 'paused');
  const send = () => { if (!text.trim()) return; talk.type(text); setText(''); };

  return (
    <KeyboardAvoidingView style={{ flex: 1, backgroundColor: color.black }} behavior={Platform.OS === 'web' ? undefined : 'padding'}>
      <View style={[styles.row, { paddingHorizontal: 20, paddingVertical: 8, borderBottomWidth: 1, borderColor: '#1F2024' }]}>
        <Icon name="sparkle" size={20} color={color.bright} />
        <View style={{ flex: 1 }}><Title size={20}>Huddle AI</Title></View>
        <T size={12} tone={color.muted}>{t('Talking')}</T>
      </View>
      <Pressable role="button" accessibilityLabel={t(talkLabel(talk))} onPress={() => talk.tap()} style={[styles.center, { flex: 1, gap: 28, paddingHorizontal: 24 }]}>
        <Animated.View style={[styles.center, {
          width: 168, height: 168, borderRadius: 84, borderWidth: 2, transform: [{ scale }],
          borderColor: isOn ? color.white : color.lineStrong, backgroundColor: isOn ? color.bright : talk.state === 'speaking' ? color.soft : color.surface,
          opacity: talk.state === 'thinking' ? 0.6 : 1,
        }]}>
          <Icon name={talk.state === 'paused' ? 'micOff' : isOn ? 'mic' : talk.state === 'speaking' ? 'speaker' : 'sparkle'} size={44} color={isOn || talk.state === 'speaking' ? color.ink : color.white} />
        </Animated.View>
        <View style={{ gap: 10, alignItems: 'center', maxWidth: 360 }} aria-live="polite">
          <T bold size={15} style={{ textAlign: 'center' }}>{t(talkLabel(talk))}{isOn && isSampleVoice ? ` (${t('sample voice in this preview')})` : ''}</T>
          <ScrollView style={{ maxHeight: 180 }} contentContainerStyle={{ alignItems: 'center' }}>
            {!!words && <T size={talk.heard ? 22 : 17} tone={talk.heard ? color.white : color.soft} style={{ textAlign: 'center' }}>{talk.heard ? `“${words}”` : words}</T>}
          </ScrollView>
        </View>
      </Pressable>
      {showsTyping && (
        <View style={[styles.row, { gap: 8, paddingHorizontal: 12, paddingBottom: 8 }]}>
          <TextInput accessibilityLabel={t('Type to AI. It answers out loud.')} placeholder={t('Type to AI. It answers out loud.')} placeholderTextColor={color.faint}
            value={text} onChangeText={setText} onSubmitEditing={send} submitBehavior="submit" returnKeyType="send" keyboardAppearance="dark" autoFocus={isTyping}
            style={{ flex: 1, minWidth: 0, height: 48, borderRadius: 24, borderWidth: 1, borderStyle: 'dashed', borderColor: color.bright, backgroundColor: color.field, paddingHorizontal: 16, fontSize: 16, color: color.white }} />
          <RoundButton icon="send" label="Ask AI" finish="silver" disabled={!text.trim()} onPress={send} />
        </View>
      )}
      <View style={[styles.row, { justifyContent: 'center', gap: 20, paddingTop: 8, paddingBottom: 20 }]}>
        <RoundButton icon="chats" label="Show chat" size={56} onPress={() => app.showTalk(false)} />
        <RoundButton icon="compose" label={showsTyping ? 'Hide typing' : 'Type instead'} selected={isTyping} size={56} onPress={() => setTyping(!isTyping)} />
        {talk.state === 'speaking' && <RoundButton icon="pause" label="Interrupt" size={56} onPress={() => talk.tap()} />}
        {talk.state === 'listening' && !!talk.heard && <RoundButton icon="send" label="Send now" finish="silver" size={56} onPress={() => talk.tap()} />}
        {talk.state === 'paused' && <RoundButton icon="mic" label="Talk" finish="silver" size={56} onPress={() => talk.tap()} />}
        <RoundButton icon="hangUp" label="End" danger size={56} onPress={() => app.endTalk()} />
      </View>
    </KeyboardAvoidingView>
  );
}

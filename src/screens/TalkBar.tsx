import { useEffect } from 'react';
import { AppState, Pressable, View } from 'react-native';
import { app } from '../appModel.ts';
import { t } from '../core/language.ts';
import { Icon } from '../ui/icons.tsx';
import { Button, T, styles } from '../ui/kit.tsx';
import { color } from '../ui/theme.ts';
import { isSampleVoice } from '../voice';

const labels = { listening: 'Listening…', thinking: 'Thinking…', speaking: 'Speaking. Tap to interrupt.', paused: 'Paused. Tap to talk.' } as const;

/** Shows a spoken conversation on top of whatever page is open, so its cards stay in view. */
export function TalkBar() {
  const { talk } = app;
  const isCalling = !!app.call;
  // The microphone goes off when the app isn't on screen, and during a call.
  useEffect(() => {
    const watch = AppState.addEventListener('change', (state) => { if (state === 'background') app.endTalk(); });
    return () => watch.remove();
  }, []);
  useEffect(() => { if (isCalling) app.endTalk(); }, [isCalling]);
  if (!talk) return null;
  const isOn = talk.state === 'listening';
  const words = talk.problem ? t(talk.problem) : talk.heard ? `“${talk.heard}”` : talk.said;
  return (
    <View style={[styles.row, { gap: 10, paddingHorizontal: 12, paddingVertical: 8, backgroundColor: color.surface, borderBottomWidth: 1, borderColor: color.lineStrong }]}>
      <Pressable role="button" accessibilityLabel={t(labels[talk.state])} onPress={() => talk.tap()} style={({ pressed }) => [styles.row, { flex: 1, gap: 10, minHeight: 48, opacity: pressed ? 0.7 : 1 }]}>
        <View style={[styles.center, { width: 40, height: 40, borderRadius: 20, borderWidth: 2, borderColor: isOn ? color.bright : color.lineStrong, backgroundColor: isOn ? color.bright : 'transparent' }]}>
          <Icon name={talk.state === 'paused' ? 'micOff' : isOn ? 'mic' : 'sparkle'} size={20} color={isOn ? color.ink : color.white} />
        </View>
        <View style={{ flex: 1, gap: 2 }}>
          <T bold size={13}>{t(labels[talk.state])}{isOn && isSampleVoice ? ` (${t('sample voice in this preview')})` : ''}</T>
          {!!words && <T size={12} tone={color.muted} numberOfLines={2}>{words}</T>}
        </View>
      </Pressable>
      <Button small label="End" finish="graphite" onPress={() => app.endTalk()} />
    </View>
  );
}


import { Pressable, View, useWindowDimensions } from 'react-native';
import { t } from '../core/language.ts';
import { GrowingInput, NeonFrame, styles, useQuickText } from '../ui/kit.tsx';
import { Icon } from '../ui/icons.tsx';
import { color } from '../ui/theme.ts';
import type { useVoice } from './useVoice.ts';
import { SpeechLanguagePicker } from './Dictate.tsx';
import { useState } from 'react';

/** Where a question to AI is typed or spoken. */
export function AskBox({ text: outside, setText: push, submit, voice }: { text: string; setText: (text: string) => void; submit: (text: string) => void; voice: ReturnType<typeof useVoice> }) {
  // Typing redraws only this box.
  const [text, setText] = useQuickText(outside, push);
  const tallest = Math.round(useWindowDimensions().height / 3);
  const [isChoosing, setChoosing] = useState(false);
  return (
    <View style={{ flexDirection: 'row', alignItems: 'flex-end', gap: 8 }}>
      <NeonFrame radius={24} style={{ flex: 1, minWidth: 0, backgroundColor: color.field }}>
      <GrowingInput shortest={48} tallest={tallest} accessibilityLabel={t('Ask AI anything')} placeholder={t('Ask AI anything')} placeholderTextColor={color.faint}
        value={text} onChangeText={(value) => { voice.clearProblem(); setText(value); }} editable={!voice.isListening}
        onSubmitEditing={() => submit(text)} submitBehavior="submit" returnKeyType="send" keyboardAppearance="dark"
        // Grows taller with a long question, to a third of the screen, then scrolls inside.
        style={{ borderRadius: 24, paddingHorizontal: 16, paddingVertical: 14, fontSize: 16, color: color.white }} />
      </NeonFrame>
      {/* Speak to type: dark gray, white while listening. Send, once there's a question, is white. The same in chats. */}
      {voice.isListening || !text.trim() ? (
        <Pressable role="button" accessibilityLabel={t(voice.isListening ? 'Stop listening' : 'Speak to type')} accessibilityHint={t('Hold to change the language.')}
          onPress={voice.isListening ? voice.stop : voice.start} onLongPress={() => { voice.stop(); setChoosing(true); }}
          style={({ pressed }) => [styles.center, { width: 48, height: 48, borderRadius: 24, borderWidth: 1, borderColor: voice.isListening ? '#F5F5F7' : color.edge,
            backgroundColor: voice.isListening ? (pressed ? '#D1D1D6' : '#F5F5F7') : pressed ? '#2C2C2E' : color.surface }]}>
          <Icon name="wave" size={20} color={voice.isListening ? '#000000' : color.white} />
        </Pressable>
      ) : (
        <Pressable role="button" accessibilityLabel={t('Ask AI')} onPress={() => submit(text)}
          style={({ pressed }) => [styles.center, { width: 48, height: 48, borderRadius: 24, backgroundColor: pressed ? '#C7C7CC' : '#F5F5F7' }]}>
          <Icon name="send" size={19} color="#000000" />
        </Pressable>
      )}
      {isChoosing && <SpeechLanguagePicker close={() => setChoosing(false)} />}
    </View>
  );
}

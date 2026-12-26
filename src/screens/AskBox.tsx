import { View, useWindowDimensions } from 'react-native';
import { t } from '../core/language.ts';
import { GrowingInput, NeonFrame, RoundButton, useQuickText } from '../ui/kit.tsx';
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
      {voice.isListening || !text.trim()
        ? <RoundButton icon="wave" label={voice.isListening ? 'Stop listening' : 'Speak to type'} hint="Hold to change the language." finish="silver" selected={voice.isListening}
            onPress={voice.isListening ? voice.stop : voice.start} onLongPress={() => { voice.stop(); setChoosing(true); }} />
        : <RoundButton icon="send" label="Ask AI" finish="silver" onPress={() => submit(text)} />}
      {isChoosing && <SpeechLanguagePicker close={() => setChoosing(false)} />}
    </View>
  );
}

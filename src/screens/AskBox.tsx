import { Platform, TextInput, View } from 'react-native';
import { t } from '../core/language.ts';
import { RoundButton } from '../ui/kit.tsx';
import { color } from '../ui/theme.ts';
import type { useVoice } from './useVoice.ts';

/** Where a question to AI is typed or spoken. */
export function AskBox({ text, setText, submit, voice }: { text: string; setText: (text: string) => void; submit: (text: string) => void; voice: ReturnType<typeof useVoice> }) {
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
      <TextInput accessibilityLabel={t('Ask AI anything')} placeholder={t('Ask AI anything')} placeholderTextColor={color.faint} autoFocus={Platform.OS !== 'web'}
        value={text} onChangeText={(value) => { voice.clearProblem(); setText(value); }} editable={!voice.isListening}
        onSubmitEditing={() => submit(text)} submitBehavior="submit" returnKeyType="send" keyboardAppearance="dark"
        style={{ flex: 1, minWidth: 0, height: 48, borderRadius: 24, borderWidth: 1, borderStyle: 'dashed', borderColor: color.bright, backgroundColor: color.field, paddingHorizontal: 16, fontSize: 16, color: color.white }} />
      {voice.isListening || !text.trim()
        ? <RoundButton icon="mic" label={voice.isListening ? 'Stop listening' : 'Talk to AI'} finish="silver" onPress={voice.isListening ? voice.stop : voice.start} />
        : <RoundButton icon="send" label="Ask AI" finish="silver" onPress={() => submit(text)} />}
    </View>
  );
}

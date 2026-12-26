import { useState } from 'react';
import { Pressable, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { app } from '../appModel.ts';
import { nativeNameOf, t, translate } from '../core/language.ts';
import { Icon } from '../ui/icons.tsx';
import { PlainButton, T, styles } from '../ui/kit.tsx';
import { color } from '../ui/theme.ts';
import { isSampleVoice } from '../voice';
import { LanguagePicker, MoreLanguages } from './LanguagePicker.tsx';
import { AskBox } from './AskBox.tsx';
import { Sheet } from './Sheet.tsx';
import { useVoice } from './useVoice.ts';

/** On top of every page: the language, named in itself so it can always be found, and AI. */
export function TopBar({ hidesAI }: { hidesAI?: boolean }) {
  const insets = useSafeAreaInsets();
  return (
    <View style={{ backgroundColor: color.black, paddingTop: insets.top }}>
      <View style={[styles.row, { justifyContent: 'space-between', paddingHorizontal: 12, minHeight: 44 }]}>
        <Pressable role="button" accessibilityLabel={`${t('Change language')}: ${nativeNameOf(app.language)}`} onPress={() => app.set({ sheet: 'language' })}
          style={({ pressed }) => [styles.row, { gap: 6, minHeight: 44, paddingHorizontal: 8, opacity: pressed ? 0.7 : 1 }]}>
          <Icon name="globe" size={18} color={color.soft} />
          <T bold size={13} tone={color.soft}>{nativeNameOf(app.language)}</T>
        </Pressable>
        {!hidesAI && (
          <Pressable role="button" accessibilityLabel={t('Ask Huddle AI')} onPress={() => app.openAI()}
            style={({ pressed }) => [styles.row, { gap: 6, minHeight: 44, paddingHorizontal: 8, opacity: pressed ? 0.7 : 1 }]}>
            <Icon name="sparkle" size={18} color={color.bright} />
            <T bold size={13} tone={color.bright}>AI</T>
          </Pressable>
        )}
      </View>
      {app.languageNote && (
        <View aria-live="polite" style={[styles.row, { backgroundColor: color.surface, paddingLeft: 20, paddingRight: 6, paddingVertical: 6, minHeight: 48 }]}>
          <T size={14} style={{ flex: 1 }}>{app.languageNote.text}</T>
          {!!app.languageNote.previous && (
            // In the earlier language, for someone who can't read the new one.
            <Pressable role="button" onPress={() => app.undoLanguage()} style={[styles.center, { minHeight: 44, paddingHorizontal: 8 }]}>
              <T bold size={14} tone={color.bright}>{translate(app.languageNote.previous, 'Undo')}</T>
            </Pressable>
          )}
          <PlainButton icon="close" label="Dismiss" tone={color.muted} onPress={() => app.set({ languageNote: undefined })} />
        </View>
      )}
      {app.sheet === 'language' && <LanguageSheet />}
      {app.sheet === 'ai' && <AskSheet />}
    </View>
  );
}

const close = () => app.set({ sheet: undefined });

const LanguageSheet = () => <Sheet title="Change language" close={close}><LanguagePicker /><MoreLanguages /></Sheet>;

/** Ask AI without leaving a page that's over the tabs. Answers open in the AI tab. */
function AskSheet() {
  const [text, setText] = useState('');
  const [note, setNote] = useState<string>();
  const submit = (question: string) => { if (question.trim()) setNote(app.askAnywhere(question.trim())); };
  const voice = useVoice({ begin: () => setNote(undefined), heard: setText, submit });

  return (
    <Sheet title="Ask Huddle AI" close={close}>
      <T size={14} tone={color.muted} aria-live="polite">
        {voice.isListening ? `${t('Listening…')}${isSampleVoice ? ` (${t('sample voice in this preview')})` : ''}`
          : t(note ?? voice.problem ?? 'Try “change language”, “where’s my chat with Alex?” or “order dinner”. Only you see this.')}
      </T>
      <AskBox text={text} setText={(value) => { setNote(undefined); setText(value); }} submit={submit} voice={voice} />
    </Sheet>
  );
}

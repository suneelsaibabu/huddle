import { useState } from 'react';
import { Pressable, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { app } from '../appModel.ts';
import { nativeNameOf, t, translate } from '../core/language.ts';
import { Icon } from '../ui/icons.tsx';
import { PlainButton, T, styles } from '../ui/kit.tsx';
import { color } from '../ui/theme.ts';
import { isSampleVoice } from '../voice';
import { MoreLanguages } from './LanguagePicker.tsx';
import { AskBox } from './AskBox.tsx';
import { NewsPlacePicker } from './NewsPlacePicker.tsx';
import { AIOutNote, AIPausedBanner } from '../ui/AIMeter.tsx';
import { Sheet } from './Sheet.tsx';
import { useVoice } from './useVoice.ts';

/** On top of every page: AI, and on the Chats list only, a small globe to change the language. */
export function TopBar({ hidesAI, showsLanguage }: { hidesAI?: boolean; showsLanguage?: boolean }) {
  const insets = useSafeAreaInsets();
  return (
    <View style={{ backgroundColor: color.black, paddingTop: insets.top }}>
      <View style={[styles.row, { justifyContent: 'space-between', paddingHorizontal: 12, minHeight: 44 }]}>
        {showsLanguage ? (
          <Pressable role="button" accessibilityLabel={`${t('Change language')}: ${nativeNameOf(app.language)}`} onPress={() => app.set({ sheet: 'language' })} hitSlop={6}
            style={({ pressed }) => [styles.row, { gap: 6, height: 34, paddingHorizontal: 12, borderRadius: 17, backgroundColor: pressed ? '#2C2C2E' : color.surface, borderWidth: 1, borderColor: color.edge }]}>
            <Icon name="globe" size={17} color={color.soft} />
            <T bold size={13} tone={color.bright}>{nativeNameOf(app.language)}</T>
          </Pressable>
        ) : <View />}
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
      <AIPausedBanner />
      <AIOutNote />
      {app.sheet === 'language' && <LanguageSheet />}
      {app.sheet === 'ai' && <AskSheet />}
    </View>
  );
}

const close = () => app.set({ sheet: undefined });

// The language, and where Status news is from: news is in the language picked, about the place picked.
const LanguageSheet = () => <Sheet title="Change language" close={close}><MoreLanguages /><NewsPlacePicker /></Sheet>;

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

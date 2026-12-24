import { app } from '../appModel.ts';
import { answersLeft } from '../core/aiLimit.ts';
import { t } from '../core/language.ts';
import { TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import type { ChatSession } from '../core/session.ts';
import { isSampleVoice } from '../voice';
import { useVoice } from './useVoice.ts';
import { Icon } from '../ui/icons.tsx';
import { NeonFrame, RoundButton, T, styles } from '../ui/kit.tsx';
import { color } from '../ui/theme.ts';

/** The message box. The AI button switches it between the friend and private AI; holding the button talks to AI. */
export function Composer({ session, setTyping }: { session: ChatSession; setTyping: (isTyping: boolean) => void }) {
  const insets = useSafeAreaInsets();
  const { isAsking } = session;
  const isEmpty = !session.draft.trim();
  const { isListening, problem, start, stop, clearProblem } = useVoice({
    begin: () => session.setAsking(true),
    heard: (text) => session.setDraft(text),
    // What was said goes to private AI only, never to the friend.
    submit: () => void session.submitDraft(),
  });

  return (
    <View style={{ paddingHorizontal: 12, paddingTop: 10, paddingBottom: insets.bottom + 12, gap: 6, backgroundColor: color.black, borderTopWidth: 1, borderColor: '#1F2024' }}>
      {isAsking && (
        <View style={styles.row} aria-live="polite">
          <Icon name={isListening ? 'mic' : 'lock'} size={13} color={color.soft} />
          <T bold size={12} tone={color.soft} style={{ flex: 1 }}>
            {isListening ? `${t('Listening…')}${isSampleVoice ? ` (${t('sample voice in this preview')})` : ''}`
              : problem ? t(problem) : t("Chatting with AI. {who} can't see this.", { who: session.friend ? session.friendName : t('Your friend') })}
          </T>
          {!app.usesOwnAI && <T size={12} tone={color.muted}>{t('{count} left today', { count: answersLeft(app.aiUse) })}</T>}
        </View>
      )}
      <View style={{ flexDirection: 'row', alignItems: 'flex-end', gap: 8 }}>
        <RoundButton icon="sparkle" label={isAsking ? 'Stop chatting with AI' : 'Chat with AI'} hint="Tap to type to AI. Hold to talk."
          finish={isAsking ? 'silver' : 'graphite'} selected={isAsking}
          onPress={() => { clearProblem(); if (isListening) stop(); else session.setAsking(!isAsking); }}
          onLongPress={start} onPressOut={stop} />
        <NeonFrame on={isAsking} radius={22} style={{
          flex: 1, minWidth: 0, backgroundColor: color.field, ...(!isAsking && { borderWidth: 1, borderColor: color.fieldLine }),
        }}>
        <TextInput accessibilityLabel={t('Message')} placeholder={t(isAsking ? 'Ask AI anything' : 'Message')} placeholderTextColor={color.faint} multiline
          value={session.draft} onChangeText={(text) => { clearProblem(); session.setDraft(text); }} editable={!isListening}
          onFocus={() => setTyping(true)} onBlur={() => setTyping(false)} keyboardAppearance="dark" rows={1}
          style={{
            minHeight: 44, maxHeight: 110, borderRadius: 22,
            paddingHorizontal: 16, paddingTop: 11, paddingBottom: 11, fontSize: 16, lineHeight: 20, color: color.white,
          }} />
        </NeonFrame>
        {isAsking && (isEmpty || isListening)
          ? <RoundButton icon="mic" label={isListening ? 'Stop listening' : 'Talk to AI'} finish="silver" onPress={isListening ? stop : start} />
          : <RoundButton icon="send" label={isAsking ? 'Ask AI' : 'Send'} finish="silver" disabled={isEmpty} onPress={() => void session.submitDraft()} />}
      </View>
    </View>
  );
}

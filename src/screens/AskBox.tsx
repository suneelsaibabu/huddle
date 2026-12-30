import { StopListening } from '../ui/StopListening.tsx';
import { useScreenSize } from '../ui/screenSize.ts';
import { AIWave } from '../ui/AIWave.tsx';
import { Pressable, ScrollView, View } from 'react-native';
import { app } from '../appModel.ts';
import { mentionAt, withMention } from '../core/movieTalk.ts';
import { t } from '../core/language.ts';
import { Avatar, GrowingInput, NeonFrame, T, styles, useQuickText } from '../ui/kit.tsx';
import { Icon } from '../ui/icons.tsx';
import { color } from '../ui/theme.ts';
import type { useVoice } from './useVoice.ts';
import { SpeechLanguagePicker } from './Dictate.tsx';
import { useState } from 'react';

/** Where a question to AI is typed or spoken. */
export function AskBox({ text: outside, setText: push, submit, voice }: { text: string; setText: (text: string) => void; submit: (text: string) => void; voice: ReturnType<typeof useVoice> }) {
  // Typing redraws only this box.
  const [text, setText] = useQuickText(outside, push);
  const tallest = Math.round(useScreenSize().height / 3);
  const [isChoosing, setChoosing] = useState(false);
  // Typing @ lists the friends to ask about, as in a group chat; tapping one puts @Name in the question.
  const tagging = mentionAt(text);
  const friends = tagging === undefined ? [] : app.sessions.filter((session) => session.friend)
    .filter((session) => !tagging || session.friendName.toLowerCase().split(/\s+/).some((word) => word.startsWith(tagging.toLowerCase()))).slice(0, 8);
  return (
    <View style={{ gap: 8 }}>
    {tagging !== undefined && (
      <View style={{ borderRadius: 20, borderWidth: 1, borderColor: color.edge, backgroundColor: color.surface, overflow: 'hidden' }}>
        <T bold size={12} tone={color.muted} style={{ paddingHorizontal: 14, paddingTop: 10, paddingBottom: 4, letterSpacing: 0.6 }}>{t('Ask about a chat with').toUpperCase()}</T>
        {friends.length ? (
          <ScrollView keyboardShouldPersistTaps="always" style={{ maxHeight: 220 }}>
            {friends.map((session) => (
              <Pressable key={session.id} role="button" accessibilityLabel={session.friendName} onPress={() => setText(withMention(text, session.friendName))}
                style={({ pressed }) => [styles.row, { gap: 12, minHeight: 52, paddingHorizontal: 14, backgroundColor: pressed ? '#2C2C2E' : undefined }]}>
                <Avatar name={session.friendName} size={34} />
                <T bold size={16} numberOfLines={1} style={{ flex: 1 }}>{session.friendName}</T>
                <T size={13} tone={color.faint}>{`@${session.friendName.replace(/\s+/g, '_')}`}</T>
              </Pressable>
            ))}
          </ScrollView>
        ) : (
          <T size={14} tone={color.muted} style={{ paddingHorizontal: 14, paddingVertical: 12 }}>{t('No friend by that name')}</T>
        )}
      </View>
    )}
    <View style={{ flexDirection: 'row', alignItems: 'flex-end', gap: 8 }}>
      <NeonFrame radius={24} style={{ flex: 1, minWidth: 0, backgroundColor: color.field }}>
      <GrowingInput shortest={48} tallest={tallest} accessibilityLabel={t('Ask AI anything')} placeholder={t('Ask AI anything')} placeholderTextColor={color.faint}
        value={text} onChangeText={(value) => { voice.clearProblem(); setText(value); }} editable={!voice.isListening}
        onSubmitEditing={() => submit(text)} submitBehavior="submit" returnKeyType="send" keyboardAppearance="dark"
        // Grows taller with a long question, to a third of the screen, then scrolls inside.
        style={{ borderRadius: 24, paddingHorizontal: 16, paddingVertical: 14, fontSize: 16, color: color.white }} />
      </NeonFrame>
      {/* Speak to type: dark gray, white while listening. Send, once there's a question, is white. The same in chats. */}
      {/* With words in the box, the mic stays beside Send, so more can be said; what's heard is added on. */}
      {!voice.isListening && !!text.trim() && (
        <Pressable role="button" accessibilityLabel={t('Speak to add more')} accessibilityHint={t('Hold to change the language.')}
          onPress={voice.start} onLongPress={() => setChoosing(true)}
          style={({ pressed }) => [styles.center, { width: 48, height: 48, borderRadius: 24, borderWidth: 1, borderColor: color.edge, backgroundColor: pressed ? '#2C2C2E' : color.surface }]}>
          <Icon name="wave" size={20} color={color.white} />
        </Pressable>
      )}
      {voice.isListening ? <StopListening stop={voice.stop} onLongPress={() => { voice.stop(); setChoosing(true); }} /> : !text.trim() ? (
        <Pressable role="button" accessibilityLabel={t(voice.isListening ? 'Stop listening' : 'Speak to type')} accessibilityHint={t('Hold to change the language.')}
          onPress={voice.isListening ? voice.stop : voice.start} onLongPress={() => { voice.stop(); setChoosing(true); }}
          style={({ pressed }) => [styles.center, { width: 48, height: 48, borderRadius: 24, borderWidth: 1, borderColor: voice.isListening ? '#F5F5F7' : color.edge,
            backgroundColor: voice.isListening ? (pressed ? '#D1D1D6' : '#F5F5F7') : pressed ? '#2C2C2E' : color.surface }]}>
          {/* Waving dots while it listens, the same dots as AI thinking. */}
          {voice.isListening ? <AIWave size={5} tint="#000000" /> : <Icon name="wave" size={20} color={color.white} />}
        </Pressable>
      ) : (
        <Pressable role="button" accessibilityLabel={t('Ask AI')} onPress={() => submit(text)}
          style={({ pressed }) => [styles.center, { width: 48, height: 48, borderRadius: 24, backgroundColor: pressed ? '#C7C7CC' : '#F5F5F7' }]}>
          <Icon name="send" size={19} color="#000000" />
        </Pressable>
      )}
      {isChoosing && <SpeechLanguagePicker close={() => setChoosing(false)} />}
    </View>
    </View>
  );
}

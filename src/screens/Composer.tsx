import { app } from '../appModel.ts';
import { answersLeft, leftText } from '../core/aiLimit.ts';
import { t } from '../core/language.ts';
import { useEffect, useRef, useState, type ComponentRef } from 'react';
import { ActivityIndicator, Pressable, TextInput, View, useWindowDimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import type { ChatSession } from '../core/session.ts';
import { isSampleVoice } from '../voice';
import { useVoice } from './useVoice.ts';
import { Icon } from '../ui/icons.tsx';
import { GrowingInput, useQuickText, NeonFrame, RoundButton, T, styles } from '../ui/kit.tsx';
import { SendDoc } from './SendDoc.tsx';
import { NewPoll } from './Polls.tsx';
import { recordVoiceNote, type NoteRecording } from '../recorder';
import { DictateButton } from './Dictate.tsx';
import { pickChatPhoto } from '../pictureFiles.ts';
import { clockOf, shortName } from '../core/room.ts';
import { color } from '../ui/theme.ts';

/**
 * The message box, as in the design: + adds a photo or a doc, ✦ switches to private AI (holding it talks to AI), and the mic
 * records a voice note for the friend. In AI mode, or in a chat with AI alone, the mic talks to AI.
 */
export function Composer({ session, setTyping }: { session: ChatSession; setTyping: (isTyping: boolean) => void }) {
  const insets = useSafeAreaInsets();
  const { isAsking } = session;
  const [text, type] = useQuickText(session.draft, (next) => session.typeDraft(next));
  const isEmpty = !text.trim();
  const replying = session.replyingTo ? session.room.messages.find((message) => message.id === session.replyingTo) : undefined;
  // Starting a reply puts the cursor in the box.
  useEffect(() => { if (session.replyingTo) input.current?.focus(); }, [session.replyingTo]);
  const tallest = Math.round(useWindowDimensions().height / 3);
  // Fixing words is for a message to the friend, a few words long, while AI is set up.
  const canPolish = !isEmpty && !session.isAsking && !session.isChangingAnswer && text.trim().length > 3 && !!app.aiServer;
  const [isSendingDoc, setSendingDoc] = useState(false);
  const [showsAdd, setShowsAdd] = useState(false);
  const [note, setNote] = useState<NoteRecording>();
  const [noteProblem, setNoteProblem] = useState<string>();
  const [, tick] = useState(0);
  const recording = useRef<NoteRecording | undefined>(undefined);
  const [isMakingPoll, setMakingPoll] = useState(false);
  const input = useRef<ComponentRef<typeof TextInput>>(null);
  // Change it… puts the cursor in this box, the one place to type above the keyboard.
  useEffect(() => { if (session.isChangingAnswer) input.current?.focus(); }, [session.isChangingAnswer]);
  const hasFriend = !!session.friend;
  // The timer and bars move while recording.
  useEffect(() => {
    if (!note) return;
    const timer = setInterval(() => tick((n) => n + 1), 200);
    return () => clearInterval(timer);
  }, [note]);
  useEffect(() => () => recording.current?.cancel(), []);

  const startNote = async () => {
    setNoteProblem(undefined);
    const started = await recordVoiceNote();
    if ('problem' in started) return setNoteProblem(started.problem);
    recording.current = started;
    setNote(started);
  };
  const sendNote = async () => {
    const made = await note?.stop();
    recording.current = undefined;
    setNote(undefined);
    if (made && 'problem' in made) setNoteProblem(made.problem);
    else if (made) void session.sendVoiceNote(made);
  };
  const cancelNote = () => { note?.cancel(); recording.current = undefined; setNote(undefined); };
  const addPhoto = async () => {
    setShowsAdd(false);
    setNoteProblem(undefined);
    const picked = await pickChatPhoto();
    if (picked && 'problem' in picked) setNoteProblem(picked.problem);
    else if (picked) void session.sendPhoto(picked);
  };
  const { isListening, problem, start, stop, clearProblem } = useVoice({
    begin: () => session.setAsking(true),
    heard: (text) => session.setDraft(text),
    // Speaking only types: what's heard stays in the box to check, change and send. Nothing is spoken back.
    submit: () => {},
  });

  return (
    <View style={{ paddingHorizontal: 12, paddingTop: 10, paddingBottom: insets.bottom + 14, gap: 8, backgroundColor: color.black }}>
      {/* Answering a message: it shows here until sent, as in WhatsApp. */}
      {replying && !isAsking && (
        <View style={[styles.row, { gap: 10, paddingVertical: 8, paddingHorizontal: 12, borderRadius: 12, borderLeftWidth: 3, borderLeftColor: '#AEAEB2', backgroundColor: '#1C1C1E' }]}>
          <Icon name="reply" size={15} color={color.soft} />
          <View style={{ flex: 1, gap: 1 }}>
            <T bold size={12} tone={color.soft}>{t('Replying to {who}', { who: replying.sender === session.me ? t('yourself') : shortName(session.friendName) })}</T>
            <T size={13} tone={color.muted} numberOfLines={1}>{replying.body.kind === 'text' || replying.body.kind === 'sharedAnswer' ? replying.body.text : replying.body.kind === 'photo' ? `📷 ${t('Photo')}` : replying.body.kind === 'voice' ? `🎤 ${t('Voice message')}` : replying.body.kind === 'location' ? `📍 ${t('Location')}` : t('Message')}</T>
          </View>
          <Pressable role="button" accessibilityLabel={t('Cancel reply')} hitSlop={10} onPress={() => session.cancelReply()}><Icon name="close" size={16} color={color.soft} /></Pressable>
        </View>
      )}
      {isAsking && (
        <View style={styles.row} aria-live="polite">
          <Icon name={isListening ? 'aiVoice' : 'lock'} size={13} color={color.soft} />
          <T bold size={12} tone={color.soft} style={{ flex: 1 }}>
            {isListening ? `${t('Listening…')}${isSampleVoice ? ` (${t('sample voice in this preview')})` : ''}`
              : session.isChangingAnswer ? t('Say how to change the answer. Send changes it.')
              : problem ? t(problem) : t("Chatting with AI. {who} can't see this.", { who: session.friend ? session.friendName : t('Your friend') })}
          </T>
          <T size={12} tone={color.muted}>{t(leftText(app.aiUse), { count: answersLeft(app.aiUse) })}</T>
        </View>
      )}
      {!!noteProblem && <T size={12} tone={color.dangerText} aria-live="polite">{t(noteProblem)}</T>}
      {showsAdd && !isAsking && (
        <View style={[styles.box, { padding: 6, gap: 2, borderRadius: 18 }]}>
          <AddRow icon="image" label="Photo" onPress={() => void addPhoto()} />
          <AddRow icon="doc" label="Doc or sheet" onPress={() => { setShowsAdd(false); setSendingDoc(true); }} />
          <AddRow icon="poll" label="Poll" onPress={() => { setShowsAdd(false); setMakingPoll(true); }} />
          <AddRow icon="pin" label="Location" onPress={() => { setShowsAdd(false); session.showLocation(); }} />
        </View>
      )}
      {note ? (
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
          <RoundButton icon="trash" label="Delete voice note" onPress={cancelNote} />
          <View style={[styles.row, { flex: 1, minWidth: 0, minHeight: 44, paddingHorizontal: 14, borderRadius: 22, backgroundColor: color.surface, borderWidth: 1, borderColor: color.edge, gap: 10 }]} aria-live="polite">
            <View style={{ width: 9, height: 9, borderRadius: 5, backgroundColor: color.danger }} />
            <T bold size={14} style={{ fontVariant: ['tabular-nums'] }}>{clockOf(note.seconds())}</T>
            <View style={[styles.row, { flex: 1, gap: 2, overflow: 'hidden', justifyContent: 'flex-end' }]} aria-hidden>
              {Array.from({ length: 24 }, (_, i) => <View key={i} style={{ width: 3, borderRadius: 2, height: 4 + Math.round(18 * (i === 23 ? note.level() : Math.abs(Math.sin((note.seconds() * 4 + i) * 1.7)) * note.level())), backgroundColor: color.soft }} />)}
            </View>
          </View>
          <RoundButton icon="send" label="Send voice note" finish="silver" onPress={() => void sendNote()} />
        </View>
      ) : (
      <View style={{ flexDirection: 'row', alignItems: 'flex-end', gap: 8 }}>
        {!isAsking && <RoundButton icon={showsAdd ? 'close' : 'plus'} label={showsAdd ? 'Close' : 'Add a photo or doc'} selected={showsAdd} onPress={() => setShowsAdd(!showsAdd)} />}
        <RoundButton plain={isAsking} icon="sparkle" label={isAsking ? 'Stop chatting with AI' : 'Chat with AI'} hint="Tap to type to AI. Hold to talk."
          finish={isAsking ? 'silver' : 'graphite'} selected={isAsking}
          onPress={() => { clearProblem(); setShowsAdd(false); if (isListening) stop(); else session.setAsking(!isAsking); }}
          onLongPress={start} onPressOut={stop} />
        <NeonFrame on={isAsking} radius={22} style={{
          flex: 1, minWidth: 0, backgroundColor: color.surface, ...(!isAsking && { borderWidth: 1, borderColor: color.edge }),
        }}>
        <GrowingInput ref={input} shortest={44} tallest={tallest} accessibilityLabel={t('Message')} placeholder={session.isChangingAnswer ? t('How should AI change it? Such as add my education') : isAsking ? t('Ask Huddle AI · only you see this') : t('Message {who}', { who: session.friendName })} placeholderTextColor={color.faint}
          value={text} onChangeText={(next) => { clearProblem(); type(next); }} editable={!isListening}
          onFocus={() => { setShowsAdd(false); setTyping(true); }} onBlur={() => setTyping(false)} keyboardAppearance="dark"
          // Normal-size words in a box that grows taller a line at a time, to a third of the screen, so long messages are easy to read and edit.
          style={{ borderRadius: 22, paddingHorizontal: 16, paddingRight: (canPolish ? 40 : 0) + (isAsking ? 16 : 46), paddingVertical: 12, fontSize: 16, color: color.white }} />
        {/* The mic in the box: speak, and the words appear here to check before sending. AI mode has its own, beside the box. */}
        {!isAsking && <DictateButton text={text} setText={(next) => session.setDraft(next)} style={{ position: 'absolute', right: canPolish ? 45 : 7, bottom: 7 }} />}
        {/* A small ✦ in the box fixes the spelling and grammar in place, as in other 2026 apps. Nothing is sent. */}
        {canPolish && (
          <Pressable role="button" accessibilityLabel={t(session.isPolishing ? 'AI is fixing your message' : 'Fix my message with AI')} hitSlop={8}
            disabled={session.isPolishing} onPress={() => void session.polishDraft()}
            style={({ pressed }) => [styles.center, { position: 'absolute', right: 7, bottom: 7, width: 32, height: 32, borderRadius: 16, backgroundColor: pressed || session.isPolishing ? '#FFFFFF' : '#3A3A3C' }]}>
            {({ pressed }) => session.isPolishing ? <ActivityIndicator size="small" color="#000000" /> : <Icon name="sparkle" size={15} color={pressed ? '#000000' : color.white} />}
          </Pressable>
        )}
        </NeonFrame>
        {!isEmpty && !isListening
          ? <RoundButton plain={isAsking} icon="send" label={isAsking ? 'Ask AI' : 'Send'} finish="silver" onPress={() => void session.submitDraft()} />
          : isAsking || !hasFriend || isListening
            ? <RoundButton plain={isAsking} icon="aiVoice" label={isListening ? 'Stop listening' : 'Speak to type'} hint="Turns what you say into text to check before sending." finish="silver" selected={isListening} onPress={isListening ? stop : start} />
            : <RoundButton icon="mic" label="Record a voice note" hint="Sends to your friend when you tap send." finish="silver" onPress={() => void startNote()} />}
      </View>
      )}
      {isAsking && !isListening && <T size={11} tone={color.faint} style={{ textAlign: 'center' }}>{t('Type, or tap the mic and speak. Your words appear in the box to check before sending.')}</T>}
      {isSendingDoc && <SendDoc session={session} close={() => setSendingDoc(false)} />}
      {isMakingPoll && <NewPoll session={session} close={() => setMakingPoll(false)} />}
    </View>
  );
}

const AddRow = ({ icon, label, onPress }: { icon: 'image' | 'doc' | 'poll' | 'pin'; label: string; onPress: () => void }) => (
  <Pressable role="button" accessibilityLabel={t(label)} onPress={onPress} style={({ pressed }) => [styles.row, { gap: 12, minHeight: 48, paddingHorizontal: 10, borderRadius: 12, backgroundColor: pressed ? color.line : undefined }]}>
    <View style={[styles.center, { width: 34, height: 34, borderRadius: 17, backgroundColor: color.field, borderWidth: 1, borderColor: color.edge }]}><Icon name={icon} size={18} /></View>
    <T bold size={15}>{t(label)}</T>
  </Pressable>
);

// Posting a photo or video: it fills the screen, with a caption box and a send button, as in other chat apps.
import { useVideoPlayer, VideoView } from 'expo-video';
import { useState } from 'react';
import { Image, Modal, StyleSheet, TextInput, View } from 'react-native';
import { SafeAreaProvider, useSafeAreaInsets } from 'react-native-safe-area-context';
import { t } from '../core/language.ts';
import { mediaURI, deleteMedia, type Media } from '../postMedia.ts';
import { KeyboardScreen, PlainButton, RoundButton, T } from '../ui/kit.tsx';
import { color } from '../ui/theme.ts';

type Props = { media: Media; cancel: () => void; share: (caption: string) => void; /** What was already typed in the status box, so words and picture go as one post. */ caption?: string };

/** A modal covers the whole phone, notch included, so it measures the phone's own edges rather than the app's. */
export function NewStatus(props: Props) {
  const drop = () => { deleteMedia(props.media); props.cancel(); };
  return (
    <Modal visible animationType="slide" presentationStyle="fullScreen" statusBarTranslucent onRequestClose={drop}>
      <SafeAreaProvider><Composer {...props} /></SafeAreaProvider>
    </Modal>
  );
}

function Composer({ media, cancel, share, caption: typed = '' }: Props) {
  const insets = useSafeAreaInsets();
  const [caption, setCaption] = useState(typed);
  const uri = mediaURI(media);
  // Cancelling throws the copied file away, so nothing is left behind.
  const drop = () => { deleteMedia(media); cancel(); };
  return (
      <KeyboardScreen style={{ backgroundColor: color.black }}>
        <View style={{ flex: 1 }}>
          {media.kind === 'video' ? <Preview uri={uri} /> : <Image source={{ uri }} accessibilityLabel={t('Photo')} resizeMode="contain" style={StyleSheet.absoluteFill} />}
          <View style={{ position: 'absolute', top: 0, left: 0, right: 0, paddingTop: insets.top + 8, paddingHorizontal: 10, paddingBottom: 10, flexDirection: 'row', alignItems: 'center', backgroundColor: 'rgba(0, 0, 0, 0.35)' }}>
            <PlainButton icon="close" label="Cancel" tone={color.white} onPress={drop}
              style={{ width: 44, height: 44, borderRadius: 22, backgroundColor: 'rgba(0, 0, 0, 0.55)', borderWidth: 1, borderColor: 'rgba(255, 255, 255, 0.25)' }} />
            <T bold size={16} style={{ flex: 1, textAlign: 'center' }}>{t(media.kind === 'video' ? 'Video' : 'Photo')}</T>
            <View style={{ width: 44 }} />
          </View>
        </View>
        <View style={{ flexDirection: 'row', alignItems: 'flex-end', gap: 10, paddingHorizontal: 12, paddingTop: 10, paddingBottom: insets.bottom + 10, backgroundColor: 'rgba(0, 0, 0, 0.85)' }}>
          <TextInput accessibilityLabel={t('Add a caption')} placeholder={t('Add a caption')} placeholderTextColor={color.faint} value={caption} onChangeText={setCaption}
            maxLength={140} multiline keyboardAppearance="dark"
            style={{ flex: 1, minHeight: 46, maxHeight: 110, borderRadius: 23, borderWidth: 1, borderColor: color.fieldLine, backgroundColor: color.field, paddingHorizontal: 16, paddingTop: 12, paddingBottom: 12, fontSize: 16, color: color.white }} />
          <RoundButton icon="send" label="Share to Status" finish="silver" size={46} onPress={() => share(caption.trim())} />
        </View>
      </KeyboardScreen>
  );
}

function Preview({ uri }: { uri: string }) {
  const player = useVideoPlayer(uri, (made) => { made.loop = true; made.play(); });
  return <VideoView player={player} contentFit="contain" nativeControls={false} style={StyleSheet.absoluteFill} />;
}

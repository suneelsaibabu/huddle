// Posting a photo or video: it fills the screen, with a caption box and a send button, as in other chat apps.
import { useVideoPlayer, VideoView } from 'expo-video';
import { useState } from 'react';
import { Image, Modal, StyleSheet, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { t } from '../core/language.ts';
import { mediaURI, deleteMedia, type Media } from '../postMedia.ts';
import { KeyboardScreen, PlainButton, RoundButton, T } from '../ui/kit.tsx';
import { color } from '../ui/theme.ts';

export function NewStatus({ media, cancel, share }: { media: Media; cancel: () => void; share: (caption: string) => void }) {
  const insets = useSafeAreaInsets();
  const [caption, setCaption] = useState('');
  const uri = mediaURI(media);
  // Cancelling throws the copied file away, so nothing is left behind.
  const drop = () => { deleteMedia(media); cancel(); };
  return (
    <Modal visible animationType="slide" presentationStyle="fullScreen" statusBarTranslucent onRequestClose={drop}>
      <KeyboardScreen style={{ backgroundColor: color.black }}>
        <View style={{ flex: 1 }}>
          {media.kind === 'video' ? <Preview uri={uri} /> : <Image source={{ uri }} accessibilityLabel={t('Photo')} resizeMode="contain" style={StyleSheet.absoluteFill} />}
          <View style={{ position: 'absolute', top: insets.top + 8, left: 10, right: 10, flexDirection: 'row', alignItems: 'center' }}>
            <PlainButton icon="close" label="Cancel" tone={color.white} onPress={drop} />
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
    </Modal>
  );
}

function Preview({ uri }: { uri: string }) {
  const player = useVideoPlayer(uri, (made) => { made.loop = true; made.play(); });
  return <VideoView player={player} contentFit="contain" nativeControls={false} style={StyleSheet.absoluteFill} />;
}

import { useEffect, useState } from 'react';
import { View, useWindowDimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { app } from '../appModel.ts';
import { cardSummary, cardTitle } from '../core/room.ts';
import type { ChatSession } from '../core/session.ts';
import { Icon } from '../ui/icons.tsx';
import { Avatar, Button, Metal, NeonFrame, Page, RoundButton, T, Title, styles } from '../ui/kit.tsx';
import { color } from '../ui/theme.ts';

export function Calls() {
  return (
    <Page title="Calls">
      <T size={13} tone={color.muted}>Call screens are a preview. They don't connect audio or video yet.</T>
      {app.sessions.filter((session) => session.friend).map((session) => (
        <View key={session.id} style={[styles.row, styles.divider, { gap: 12, paddingVertical: 10 }]}>
          <Avatar name={session.friendName} />
          <T bold size={16} style={{ flex: 1 }}>{session.friendName}</T>
          <RoundButton icon="phone" label={`Voice call ${session.friendName}`} onPress={() => app.set({ call: { session, name: session.friendName, isVideo: false } })} />
          <RoundButton icon="video" label={`Video call ${session.friendName}`} onPress={() => app.set({ call: { session, name: session.friendName, isVideo: true } })} />
        </View>
      ))}
    </Page>
  );
}

/** The controls change on screen only; no audio or video is sent. */
export function Call({ session, name, isVideo }: { session?: ChatSession; name: string; isVideo: boolean }) {
  const insets = useSafeAreaInsets();
  const [startedAt] = useState(Date.now);
  const [now, setNow] = useState(startedAt);
  const [isMuted, setMuted] = useState(false);
  const [isSpeakerOn, setSpeaker] = useState(true);
  const [isCameraOff, setCameraOff] = useState(false);
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, []);
  const seconds = Math.max(0, Math.floor((now - startedAt) / 1000));
  const clock = `${String(Math.floor(seconds / 60)).padStart(2, '0')}:${String(seconds % 60).padStart(2, '0')}`;
  const card = session?.card;
  const { height } = useWindowDimensions();
  const isShort = height < 720;
  const face = height < 620 ? 72 : isShort ? 96 : 140;

  return (
    <View style={{ flex: 1, backgroundColor: isVideo ? '#0B0D14' : color.black, paddingHorizontal: 20, paddingTop: insets.top + 20, paddingBottom: insets.bottom + 24, gap: isShort ? 12 : 20 }}>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start', minHeight: isVideo && !isShort ? face : 0, zIndex: 1 }}>
        <NeonFrame radius={16} style={{ backgroundColor: color.panel, paddingHorizontal: 12, paddingVertical: 6 }}>
          <T bold size={12} tone={color.soft}>Preview · not connected</T>
        </NeonFrame>
        {isVideo && (
          <View accessibilityLabel={isCameraOff ? 'Your camera is off' : 'You'} style={[styles.center, { width: face * 0.72, height: face, position: isShort ? 'absolute' : 'relative', right: 0, borderRadius: 18, borderWidth: 2, borderColor: '#FFFFFF55', overflow: 'hidden' }]}>
            <Metal finish="graphite" />
            {isCameraOff ? <Icon name="videoOff" /> : <Avatar name={app.profile?.name ?? ''} isMe size={40} />}
          </View>
        )}
      </View>
      <View style={[styles.center, { flex: 1, gap: isShort ? 8 : 14 }]}>
        <View style={[styles.center, { width: face * 1.8, height: isVideo ? face : face * 1.8 }]}>
          {!isVideo && [1.8, 1.46, 1.2].map((scale) => scale * face).map((size) => (
            <View key={size} style={{ position: 'absolute', width: size, height: size, borderRadius: size / 2, borderWidth: 1.5, borderColor: color.line }} />
          ))}
          <Avatar name={name} size={face} />
        </View>
        <Title>{name}</Title>
        <T tone={color.muted} style={{ fontVariant: ['tabular-nums'] }}>{isVideo ? 'Video' : 'Voice'} call · {clock}</T>
        {isMuted && <T bold size={13} style={{ backgroundColor: color.line, paddingHorizontal: 12, paddingVertical: 4, borderRadius: 14, overflow: 'hidden' }}>You're muted</T>}
      </View>
      {session && card && (
        <View style={[styles.box, styles.row, { borderRadius: 18 }]}>
          <View style={{ flex: 1 }}>
            <T bold size={12} style={{ letterSpacing: 1 }}>TOGETHER TAB</T>
            <T bold size={14}>{cardTitle(card)}</T>
            <T size={12} tone={color.muted}>{cardSummary(card)}</T>
          </View>
          <Button small label="Open" hint="End the call preview and open the Together Tab" onPress={() => app.openChat(session, true)} />
        </View>
      )}
      <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
        <RoundButton size={60} icon={isMuted ? 'micOff' : 'mic'} label={isMuted ? 'Unmute' : 'Mute'} finish={isMuted ? 'silver' : 'graphite'} onPress={() => setMuted(!isMuted)} />
        {isVideo
          ? <RoundButton size={60} icon={isCameraOff ? 'videoOff' : 'video'} label={isCameraOff ? 'Turn camera on' : 'Turn camera off'} finish={isCameraOff ? 'silver' : 'graphite'} onPress={() => setCameraOff(!isCameraOff)} />
          : <RoundButton size={60} icon="speaker" label={isSpeakerOn ? 'Turn speaker off' : 'Turn speaker on'} finish={isSpeakerOn ? 'silver' : 'graphite'} onPress={() => setSpeaker(!isSpeakerOn)} />}
        {session && <RoundButton size={60} icon={isVideo ? 'phone' : 'video'} label={isVideo ? 'Switch to voice' : 'Switch to video'} onPress={() => app.set({ call: { session, name, isVideo: !isVideo } })} />}
        <RoundButton size={60} icon="hangUp" label="End call" danger onPress={() => app.set({ call: undefined })} />
      </View>
    </View>
  );
}

// A location sent in a chat, as in WhatsApp: a small map with a pin, its street, and for a live one, until when it moves.
import { useEffect, useState } from 'react';
import { Linking, Platform, Pressable, View } from 'react-native';
import { Modal } from '../ui/Modal.tsx';
import { MapView, Marker } from '../ui/maps';
import { timeLabel } from '../core/catalog.ts';
import { t } from '../core/language.ts';
import { isLiveNow, liveLengths, type ChatMessage } from '../core/room.ts';
import type { ChatSession } from '../core/session.ts';
import { Icon } from '../ui/icons.tsx';
import { T, styles } from '../ui/kit.tsx';
import { color } from '../ui/theme.ts';

const pearl = '#F5F5F7';

/** Apple Maps on iPhone, Google Maps elsewhere, at exactly this spot. */
const mapsLink = (latitude: number, longitude: number, label?: string) => Platform.OS === 'ios'
  ? `https://maps.apple.com/?ll=${latitude},${longitude}&q=${encodeURIComponent(label || 'Shared location')}`
  : `https://www.google.com/maps/search/?api=1&query=${latitude},${longitude}`;

/** "Just now", "4 min ago", "1 hr ago". */
const agoOf = (at: number, now: number) => {
  const minutes = Math.floor((now - at) / 60_000);
  return minutes < 1 ? t('just now') : minutes < 60 ? t('{count} min ago', { count: minutes }) : t('{count} hr ago', { count: Math.floor(minutes / 60) });
};

export function LocationBubble({ session, message, isMine }: { session: ChatSession; message: ChatMessage; isMine: boolean }) {
  const body = message.body;
  // A live one says how long ago it moved, so it's checked again every half minute while it's live.
  const [now, setNow] = useState(() => Date.now());
  const isLive = isLiveNow(body, now);
  useEffect(() => {
    if (!isLive) return;
    const timer = setInterval(() => setNow(Date.now()), 30_000);
    return () => clearInterval(timer);
  }, [isLive]);
  if (body.kind !== 'location') return null;
  const { latitude, longitude, label, liveUntil, updatedAt, stoppedAt } = body;
  const region = { latitude, longitude, latitudeDelta: 0.006, longitudeDelta: 0.006 };
  return (
    <View style={{ width: 250, gap: 8 }}>
      <Pressable role="link" accessibilityLabel={t('Open in Maps')} onPress={() => void Linking.openURL(mapsLink(latitude, longitude, label))}
        style={{ height: 140, borderRadius: 12, overflow: 'hidden', backgroundColor: '#1C1C1E' }}>
        {/* The map only shows the spot; a tap opens it in Maps, where it can be moved and zoomed. */}
        <View pointerEvents="none" style={{ flex: 1 }}>
          <MapView style={{ flex: 1 }} region={region} scrollEnabled={false} zoomEnabled={false} rotateEnabled={false} pitchEnabled={false}
            toolbarEnabled={false} liteMode userInterfaceStyle="dark" showsPointsOfInterests={false}>
            <Marker coordinate={{ latitude, longitude }} pinColor={isLive ? '#30D158' : '#FF453A'} />
          </MapView>
        </View>
      </Pressable>
      <View style={[styles.row, { gap: 8 }]}>
        <Icon name="pin" size={15} color={isLive ? '#30D158' : color.soft} />
        <View style={{ flex: 1, gap: 1 }}>
          <T bold size={14} numberOfLines={1}>{liveUntil ? t('Live location') : t('Location')}</T>
          <T size={12} tone={color.muted} numberOfLines={2}>
            {liveUntil
              ? isLive ? t('Until {time} · moved {ago}', { time: timeLabel(liveUntil), ago: agoOf(updatedAt ?? message.sentAt, now) })
                : stoppedAt ? t('Stopped sharing at {time}', { time: timeLabel(stoppedAt) }) : t('Ended at {time}', { time: timeLabel(liveUntil) })
              : label ?? t('Shared location')}
          </T>
        </View>
      </View>
      <View style={[styles.row, { gap: 8 }]}>
        <Pressable role="link" onPress={() => void Linking.openURL(mapsLink(latitude, longitude, label))}
          style={({ pressed }) => [styles.row, { flex: 1, justifyContent: 'center', gap: 5, height: 32, borderRadius: 16, backgroundColor: pressed ? '#48484A' : '#2C2C2E' }]}>
          <Icon name="globe" size={13} color={pearl} />
          <T bold size={13} tone={pearl}>{t('Open in Maps')}</T>
        </Pressable>
        {isMine && isLive && (
          <Pressable role="button" onPress={() => session.stopLive(true, message.id)}
            style={({ pressed }) => [styles.row, { flex: 1, justifyContent: 'center', gap: 5, height: 32, borderRadius: 16, backgroundColor: pressed ? '#5A1F1C' : '#3A1715' }]}>
            <Icon name="close" size={13} color="#FF6961" />
            <T bold size={13} tone="#FF6961">{t('Stop sharing')}</T>
          </Pressable>
        )}
      </View>
    </View>
  );
}

const lengthNames: Record<number, string> = { 15: '15 minutes', 60: '1 hour', 480: '8 hours' };

/** Choosing how to share: where the person is now, or live for a while. Nothing is sent until they pick. */
export function ShareLocation({ session }: { session: ChatSession }) {
  const [isSending, setSending] = useState(false);
  const share = async (minutes?: number) => { setSending(true); await session.shareLocation(minutes); setSending(false); };
  return (
    <Modal transparent animationType="fade" visible onRequestClose={() => session.showLocation(false)}>
      <Pressable aria-hidden onPress={() => session.showLocation(false)} style={{ flex: 1, backgroundColor: '#000000AA', justifyContent: 'flex-end', padding: 12 }}>
        <Pressable onPress={() => undefined} style={{ gap: 10, padding: 16, paddingBottom: 26, borderRadius: 22, borderWidth: 1, borderColor: '#2C2C2E', backgroundColor: '#0E0E0F' }}>
          <T bold size={17}>{t('Share your location with {who}', { who: session.friendName })}</T>
          <Pressable role="button" disabled={isSending} onPress={() => void share()}
            style={({ pressed }) => [styles.row, { gap: 12, minHeight: 52, paddingHorizontal: 14, borderRadius: 14, backgroundColor: pressed ? '#2C2C2E' : '#1C1C1E' }]}>
            <Icon name="pin" size={18} color="#FF453A" />
            <View style={{ flex: 1 }}><T bold size={15}>{t('Send your current location')}</T><T size={12} tone={color.muted}>{t('Where you are now, once')}</T></View>
          </Pressable>
          <View style={{ gap: 8, padding: 14, borderRadius: 14, backgroundColor: '#1C1C1E' }}>
            <View style={[styles.row, { gap: 12 }]}>
              <Icon name="pin" size={18} color="#30D158" />
              <View style={{ flex: 1 }}><T bold size={15}>{t('Share live location')}</T><T size={12} tone={color.muted}>{t('Moves with you while Huddle is open')}</T></View>
            </View>
            <View style={[styles.row, { gap: 8 }]}>
              {liveLengths.map((minutes) => (
                <Pressable key={minutes} role="button" disabled={isSending} onPress={() => void share(minutes)}
                  style={({ pressed }) => ({ flex: 1, height: 36, borderRadius: 18, alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: '#3A3A3C', backgroundColor: pressed ? '#2C2C2E' : '#0E0E0F' })}>
                  <T bold size={13} tone={pearl}>{t(lengthNames[minutes]!)}</T>
                </Pressable>
              ))}
            </View>
          </View>
          {isSending && <T size={13} tone={color.muted}>{t('Finding where you are…')}</T>}
          {!!session.locationProblem && <T size={13} tone={color.dangerText}>{t(session.locationProblem)}</T>}
          <Pressable role="button" onPress={() => session.showLocation(false)} style={{ alignSelf: 'center', padding: 8 }}><T bold size={15} tone={color.soft}>{t('Cancel')}</T></Pressable>
        </Pressable>
      </Pressable>
    </Modal>
  );
}

// The seat map opened full screen, laid out like the hall or the plane: the screen or the front at the top, taken seats grayed out.
// Pinch to zoom where the phone allows it (iPhone), and the + and − buttons zoom everywhere. Each tap picks or lets go of a seat.
import { useState, type ReactNode } from 'react';
import { Platform, Pressable, ScrollView, View } from 'react-native';
import { Modal } from '../ui/Modal.tsx';
import { SafeAreaProvider, useSafeAreaInsets } from 'react-native-safe-area-context';
import type { SeatLayout } from '../core/bookings.ts';
import type { Picture as PictureData } from '../core/pictures.ts';
import { t } from '../core/language.ts';
import { Picture } from '../ui/Picture.tsx';
import { Button, RoundButton, T, styles } from '../ui/kit.tsx';
import { color } from '../ui/theme.ts';
import { SeatMap } from './BookingParts.tsx';

const sizes = [20, 26, 32, 40, 50];

export type SeatPickerProps = {
  layout: SeatLayout; seatKey: string; picked: string[]; current?: string[]; onTap: (seat: string) => void;
  title: string; subtitle?: string; picture?: PictureData; count: number;
  /** Below the map, such as the total or who else is picking. */ footer?: ReactNode;
  close: () => void; doneLabel?: string;
};

/** Opens over everything. `count` is how many seats to pick. */
export function SeatPicker(props: SeatPickerProps) {
  // A new provider measures the phone's own edges, because the page under it sets the top edge to 0.
  return (
    <Modal visible animationType="slide" presentationStyle="fullScreen" onRequestClose={props.close} statusBarTranslucent>
      <SafeAreaProvider><Picker {...props} /></SafeAreaProvider>
    </Modal>
  );
}

function Picker({ layout, seatKey, picked, current = [], onTap, title, subtitle, picture, count, footer, close, doneLabel = 'Done' }: SeatPickerProps) {
  const insets = useSafeAreaInsets();
  const [size, setSize] = useState(layout.columns.length > 8 ? 1 : 3);
  const left = count - picked.length;
  return (
    <View style={{ flex: 1, backgroundColor: color.black, paddingTop: insets.top + 6, paddingBottom: insets.bottom + 12 }}>
        <View style={[styles.row, { gap: 10, paddingHorizontal: 12, paddingBottom: 10, borderBottomWidth: 1, borderColor: '#1F2024' }]}>
          <RoundButton icon="close" label="Close seat map" onPress={close} />
          {picture && <Picture picture={picture} size={30} tall={layout.id === 'cinema'} label={t('Poster for {title}', { title })} />}
          <View style={{ flex: 1, minWidth: 0 }}>
            <T bold size={16} numberOfLines={1}>{title}</T>
            {!!subtitle && <T size={12} tone={color.muted} numberOfLines={1}>{subtitle}</T>}
          </View>
        </View>

        <ScrollView style={{ flex: 1 }} contentContainerStyle={{ flexGrow: 1, justifyContent: 'center', paddingVertical: 20 }}
          maximumZoomScale={3} minimumZoomScale={1} bouncesZoom pinchGestureEnabled showsVerticalScrollIndicator={false}>
          <ScrollView horizontal contentContainerStyle={{ flexGrow: 1, justifyContent: 'center', paddingHorizontal: 16 }} showsHorizontalScrollIndicator={false}>
            <SeatMap layout={layout} seatKey={seatKey} picked={picked} current={current} onTap={onTap} seat={sizes[size]} />
          </ScrollView>
        </ScrollView>

        <View style={{ paddingHorizontal: 14, gap: 10 }}>
          <View style={[styles.row, { justifyContent: 'center', gap: 10 }]}>
            <RoundButton icon="minus" label="Zoom out" disabled={size === 0} onPress={() => setSize(size - 1)} />
            <T size={12} tone={color.muted}>{Platform.OS === 'ios' ? t('Pinch or tap to zoom') : t('Tap to zoom')}</T>
            <RoundButton icon="plus" label="Zoom in" disabled={size === sizes.length - 1} onPress={() => setSize(size + 1)} />
          </View>
          <View style={[styles.box, { gap: 8 }]}>
            <T bold size={15} aria-live="polite">{picked.length ? t('Seats {seats}', { seats: [...picked].sort().join(', ') }) : count === 1 ? t('Tap a free seat') : t('Tap {count} free seats', { count })}</T>
            {left > 0 && picked.length > 0 && <T size={12} tone={color.muted}>{t(left === 1 ? '1 more to pick' : '{count} more to pick', { count: left })}</T>}
            {footer}
            <Button label={doneLabel} disabled={left !== 0} onPress={close} />
          </View>
        </View>
    </View>
  );
}

/** The small map on a card, which opens the full one. */
export function SeatPreview({ layout, seatKey, picked, current, label, onOpen }: { layout: SeatLayout; seatKey: string; picked: string[]; current?: string[]; label: string; onOpen: () => void }) {
  return (
    <Pressable role="button" accessibilityLabel={`${label}. ${t('Opens the seat map')}`} onPress={onOpen}
      style={({ pressed }) => [{ gap: 8, padding: 10, borderRadius: 14, borderWidth: 1, borderColor: color.fieldLine, backgroundColor: color.surface, opacity: pressed ? 0.75 : 1 }]}>
      <View style={{ alignItems: 'center' }}><SeatMap layout={layout} seatKey={seatKey} picked={picked} current={current} seat={layout.columns.length > 8 ? 9 : 12} preview /></View>
      <View style={styles.row}>
        <T size={13} tone={color.soft} style={{ flex: 1 }}>{label}</T>
        <T bold size={13}>{t('Open seat map')}</T>
      </View>
    </Pressable>
  );
}

// While no business has posted, Status shows Huddle's own invitation to businesses instead of an empty box: three
// slides drawn in code (no photos of real businesses, no made-up numbers), and a button to make a business page.
// It goes away by itself once business cards show up.
import { useState } from 'react';
import { Pressable, ScrollView, View } from 'react-native';
import { app } from '../appModel.ts';
import { t } from '../core/language.ts';
import { Icon, type IconName } from '../ui/icons.tsx';
import { T, styles } from '../ui/kit.tsx';

const peach = '#FFB38A';
const slides: { tag: string; title: string; colored: string; about: string; art: 'orbit' | 'offer' | 'chat' }[] = [
  { tag: 'FOR BUSINESSES', title: 'Put your business', colored: 'on Huddle', about: 'A free page people near you can find, follow and message.', art: 'orbit' },
  { tag: 'OFFERS', title: 'Post offers that', colored: 'people near you see', about: 'Your card shows here in Status, for followers free, or for new people nearby.', art: 'offer' },
  { tag: 'CHATS AND BOOKINGS', title: 'Answer customers', colored: 'in one inbox', about: 'Chats, bookings and seat maps, with your team taking turns.', art: 'chat' },
];
const around: IconName[] = ['store', 'food', 'beauty', 'car', 'ticket', 'shoe', 'gift', 'film'];

/** Business types circling Huddle's mark, as in a drawn poster. */
function Orbit() {
  const size = 120;
  return (
    <View style={{ width: size, height: size }}>
      <View style={{ position: 'absolute', left: 14, top: 14, width: size - 28, height: size - 28, borderRadius: size, borderWidth: 1, borderColor: '#FFFFFF26' }} />
      <View style={{ position: 'absolute', left: 36, top: 36, width: 48, height: 48, borderRadius: 24, backgroundColor: peach, alignItems: 'center', justifyContent: 'center' }}>
        <Icon name="store" size={24} color="#2A1D16" />
      </View>
      {around.map((name, i) => {
        const angle = (i / around.length) * Math.PI * 2 - Math.PI / 2;
        return (
          <View key={name} style={{ position: 'absolute', left: size / 2 - 14 + Math.cos(angle) * 46, top: size / 2 - 14 + Math.sin(angle) * 46, width: 28, height: 28, borderRadius: 14, backgroundColor: '#3A2C24', alignItems: 'center', justifyContent: 'center' }}>
            <Icon name={name} size={14} color="#F5E6DC" />
          </View>
        );
      })}
    </View>
  );
}

/** A drawn offer card, marked as an example. */
function Offer() {
  return (
    <View style={{ width: 120, padding: 10, gap: 6, borderRadius: 14, backgroundColor: '#3A2C24' }}>
      <View style={[styles.row, { gap: 6 }]}>
        <View style={{ width: 22, height: 22, borderRadius: 11, backgroundColor: peach, alignItems: 'center', justifyContent: 'center' }}><Icon name="tag" size={12} color="#2A1D16" /></View>
        <T bold size={11} tone="#F5E6DC">{t('Your shop')}</T>
      </View>
      <T bold size={20} tone={peach}>{t('20% off')}</T>
      <T size={11} tone="#D9C6B8">{t('This weekend only')}</T>
      <View style={{ alignSelf: 'flex-start', paddingHorizontal: 6, paddingVertical: 2, borderRadius: 6, backgroundColor: '#FFFFFF1A' }}><T size={9} tone="#D9C6B8">{t('Example')}</T></View>
    </View>
  );
}

/** Drawn chat bubbles between a customer and a business. */
function Chat() {
  const bubble = (width: number, isBusiness: boolean) => (
    <View style={{ alignSelf: isBusiness ? 'flex-end' : 'flex-start', width, height: 18, borderRadius: 9, backgroundColor: isBusiness ? peach : '#3A2C24' }} />
  );
  return (
    <View style={{ width: 120, padding: 10, gap: 7, borderRadius: 14, backgroundColor: '#2A1F19' }}>
      {bubble(80, false)}{bubble(64, true)}{bubble(90, false)}
      <View style={[styles.row, { gap: 5, alignSelf: 'flex-end' }]}><Icon name="check" size={12} color={peach} /><T size={10} tone="#D9C6B8">{t('Booked')}</T></View>
    </View>
  );
}

export function BusinessPromo() {
  const [width, setWidth] = useState(0);
  const [page, setPage] = useState(0);
  return (
    <View onLayout={(event) => setWidth(event.nativeEvent.layout.width)} style={{ borderRadius: 18, overflow: 'hidden', backgroundColor: '#2A1F19' }}>
      {/* A large soft circle behind, as in the poster. */}
      <View pointerEvents="none" style={{ position: 'absolute', right: -90, top: -40, width: 260, height: 260, borderRadius: 130, backgroundColor: '#3A2C24' }} />
      {width > 0 && (
        <ScrollView horizontal pagingEnabled showsHorizontalScrollIndicator={false} onMomentumScrollEnd={(event) => setPage(Math.round(event.nativeEvent.contentOffset.x / width))}>
          {slides.map((slide) => (
            <View key={slide.tag} style={[styles.row, { width, padding: 16, gap: 12, alignItems: 'center' }]}>
              <View style={{ flex: 1, gap: 8 }}>
                <View style={{ alignSelf: 'flex-start', paddingHorizontal: 9, paddingVertical: 4, borderRadius: 8, backgroundColor: '#FFFFFF14' }}>
                  <T bold size={10} tone="#D9C6B8">{t(slide.tag)}</T>
                </View>
                <T bold size={20} tone="#FFF5EE">{t(slide.title)} <T bold size={20} tone={peach}>{t(slide.colored)}</T></T>
                <T size={12} tone="#D9C6B8">{t(slide.about)}</T>
              </View>
              {slide.art === 'orbit' ? <Orbit /> : slide.art === 'offer' ? <Offer /> : <Chat />}
            </View>
          ))}
        </ScrollView>
      )}
      <View style={[styles.row, { paddingHorizontal: 16, paddingBottom: 16, gap: 10 }]}>
        <Pressable role="button" onPress={() => app.set({ showsBusinessAccount: true })}
          style={({ pressed }) => [styles.row, { gap: 6, paddingHorizontal: 14, height: 38, borderRadius: 19, backgroundColor: pressed ? '#F09A6E' : peach }]}>
          <Icon name="store" size={15} color="#2A1D16" />
          <T bold size={14} tone="#2A1D16">{t('Create your business page')}</T>
        </Pressable>
        <View style={{ flex: 1 }} />
        {slides.map((slide, i) => <View key={slide.tag} style={{ width: i === page ? 16 : 6, height: 6, borderRadius: 3, backgroundColor: i === page ? peach : '#FFFFFF33' }} />)}
      </View>
    </View>
  );
}

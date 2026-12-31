// Words on a photo or video status, as in Instagram: typed on the picture with a font, color, box and size, then dragged
// anywhere, pinched bigger or smaller, tapped to change, or dropped on the trash to delete.
import * as Haptics from 'expo-haptics';
import { useEffect, useRef, useState } from 'react';
import { KeyboardAvoidingView, PanResponder, Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { t } from '../core/language.ts';
import { trashFrom, wordColors, wordSizes, wordsInk, wordsLongest, wordsLooks, wordsPlace, wordsStartAt, type PostWords, type WordsLook } from '../core/postWords.ts';
import { Icon } from './icons.tsx';
import { T, styles } from './kit.tsx';
import { Modal } from './Modal.tsx';
import { fontStyle, statusFonts } from './statusFonts.ts';
import { DictateButton } from '../screens/Dictate.tsx';

const lookBox: Record<WordsLook, string> = { plain: 'transparent', dark: 'rgba(0, 0, 0, 0.72)', light: '#FFFFFF' };
const lookName: Record<WordsLook, string> = { plain: 'No box', dark: 'Dark box', light: 'White box' };

/** One piece of words as friends see it. */
export function WordsText({ words, size = words.size }: { words: Pick<PostWords, 'text' | 'font' | 'color' | 'look' | 'size'>; size?: number }) {
  return (
    <View style={{ backgroundColor: lookBox[words.look], borderRadius: 10, paddingHorizontal: words.look === 'plain' ? 2 : 10, paddingVertical: 4 }}>
      <Text style={[{ color: wordsInk(words), fontSize: size, lineHeight: size * 1.22, fontWeight: '700', textAlign: 'center' }, fontStyle(words.font),
        words.look === 'plain' && { textShadowColor: 'rgba(0, 0, 0, 0.55)', textShadowOffset: { width: 0, height: 1 }, textShadowRadius: 4 }]}>{words.text}</Text>
    </View>
  );
}

/**
 * All the words on a status, placed in the frame. With `change`, each piece drags, pinches and taps to edit, and a trash
 * shows at the bottom while one is held. Without it, they only show.
 */
export function WordsLayer({ words, change, edit }: { words: PostWords[]; change?: (words: PostWords[]) => void; edit?: (id: string) => void }) {
  const [box, setBox] = useState({ width: 0, height: 0 });
  const [held, setHeld] = useState<{ id: string; isOverTrash: boolean }>();
  return (
    <View pointerEvents="box-none" style={StyleSheet.absoluteFill} onLayout={(e) => setBox({ width: e.nativeEvent.layout.width, height: e.nativeEvent.layout.height })}>
      {box.width > 0 && words.map((piece) => (
        <WordsPiece key={piece.id} piece={piece} box={box} isHeld={held?.id === piece.id}
          hold={change && ((isOverTrash) => setHeld((before) => { if (isOverTrash && !before?.isOverTrash) void Haptics.selectionAsync(); return { id: piece.id, isOverTrash }; }))}
          drop={change && ((next) => { setHeld(undefined); change(next ? words.map((one) => (one.id === piece.id ? next : one)) : words.filter((one) => one.id !== piece.id)); })}
          tap={edit && (() => edit(piece.id))} />
      ))}
      {/* The trash, as in Instagram: drop words on it to delete them. */}
      {!!held && (
        <View pointerEvents="none" style={{ position: 'absolute', bottom: 14, alignSelf: 'center', alignItems: 'center', gap: 4 }}>
          <View style={[styles.center, { width: held.isOverTrash ? 58 : 48, height: held.isOverTrash ? 58 : 48, borderRadius: 29, backgroundColor: held.isOverTrash ? '#FF453A' : 'rgba(0, 0, 0, 0.6)', borderWidth: 1, borderColor: '#FFFFFF55' }]}>
            <Icon name="trash" size={held.isOverTrash ? 24 : 20} color="#FFFFFF" />
          </View>
        </View>
      )}
    </View>
  );
}

type Box = { width: number; height: number };
type PieceProps = { piece: PostWords; box: Box; isHeld: boolean; hold?: (isOverTrash: boolean) => void; drop?: (next: PostWords | undefined) => void; tap?: () => void };

function WordsPiece({ piece, box, isHeld, hold, drop, tap }: PieceProps) {
  const [size, setSize] = useState({ width: 0, height: 0 });
  const [moving, setMoving] = useState<{ at: { x: number; y: number }; size: number }>();
  const latest = useRef({ piece, box, hold, drop, tap });
  useEffect(() => { latest.current = { piece, box, hold, drop, tap }; });
  const gesture = useRef({ at: piece.at, size: piece.size, spread: 0, sizeFrom: piece.size, moved: false, now: { at: piece.at, size: piece.size } });
  const spreadOf = (touches: readonly { pageX: number; pageY: number }[]) => (touches.length >= 2 ? Math.hypot(touches[0]!.pageX - touches[1]!.pageX, touches[0]!.pageY - touches[1]!.pageY) : 0);
  // The gesture reads the latest values from the ref only while a finger is down, never during a render.
  // eslint-disable-next-line react-hooks/refs
  const [pan] = useState(() => PanResponder.create({
    onStartShouldSetPanResponder: () => !!latest.current.drop,
    onPanResponderTerminationRequest: () => false,
    onPanResponderGrant: () => {
      const { piece: now } = latest.current;
      gesture.current = { at: now.at, size: now.size, spread: 0, sizeFrom: now.size, moved: false, now: { at: now.at, size: now.size } };
    },
    onPanResponderMove: (e, { dx, dy }) => {
      const { box: frame, hold: holdNow } = latest.current;
      const g = gesture.current;
      if (!frame.width || !frame.height) return;
      if (Math.abs(dx) + Math.abs(dy) > 6) g.moved = true;
      // Two fingers pinch it bigger or smaller; the size is taken from where the pinch started.
      const spread = spreadOf(e.nativeEvent.touches);
      if (spread && !g.spread) { g.spread = spread; g.sizeFrom = g.now.size; }
      if (!spread) g.spread = 0;
      const nextSize = g.spread ? Math.min(wordSizes.high, Math.max(wordSizes.low, g.sizeFrom * (spread / g.spread))) : g.now.size;
      if (g.spread) g.moved = true;
      const at = wordsPlace({ x: g.at.x + dx / frame.width, y: g.at.y + dy / frame.height });
      g.now = { at, size: nextSize };
      setMoving(g.now);
      if (g.moved) holdNow?.(at.y >= trashFrom);
    },
    onPanResponderRelease: () => {
      const { piece: now, drop: dropNow, tap: tapNow } = latest.current;
      const g = gesture.current;
      setMoving(undefined);
      if (!g.moved) { dropNow?.(now); tapNow?.(); return; }
      dropNow?.(g.now.at.y >= trashFrom ? undefined : { ...now, at: g.now.at, size: Math.round(g.now.size) });
    },
    onPanResponderTerminate: () => { setMoving(undefined); latest.current.drop?.(latest.current.piece); },
  }));
  const at = moving?.at ?? piece.at;
  const fontSize = moving?.size ?? piece.size;
  const left = at.x * box.width - size.width / 2;
  const top = at.y * box.height - size.height / 2;
  return (
    <View {...(drop ? pan.panHandlers : {})} pointerEvents={drop ? 'auto' : 'none'} onLayout={(e) => setSize({ width: e.nativeEvent.layout.width, height: e.nativeEvent.layout.height })}
      accessibilityLabel={piece.text} role={tap ? 'button' : undefined}
      style={{ position: 'absolute', left, top, maxWidth: box.width * 0.9, opacity: size.width ? (isHeld && at.y >= trashFrom ? 0.5 : 1) : 0, transform: [{ scale: isHeld ? 1.04 : 1 }] }}>
      <WordsText words={piece} size={fontSize} />
    </View>
  );
}

/** A tall bar on the left: drag up for bigger words, down for smaller, as in Instagram. */
function SizeBar({ size, change }: { size: number; change: (size: number) => void }) {
  const height = 220;
  const latest = useRef({ size, change });
  useEffect(() => { latest.current = { size, change }; });
  const from = useRef(size);
  // eslint-disable-next-line react-hooks/refs
  const [pan] = useState(() => PanResponder.create({
    onStartShouldSetPanResponder: () => true,
    onPanResponderTerminationRequest: () => false,
    onPanResponderGrant: () => { from.current = latest.current.size; },
    onPanResponderMove: (_e, { dy }) => latest.current.change(Math.round(Math.min(wordSizes.high, Math.max(wordSizes.low, from.current - (dy / height) * (wordSizes.high - wordSizes.low))))),
  }));
  const part = (size - wordSizes.low) / (wordSizes.high - wordSizes.low);
  return (
    <View {...pan.panHandlers} accessibilityLabel={t('Size')} accessibilityRole="adjustable" hitSlop={14}
      style={{ position: 'absolute', left: 14, top: '22%', width: 28, height, alignItems: 'center' }}>
      {/* Wide at the top, thin at the bottom, so it reads as bigger and smaller. */}
      <View style={{ position: 'absolute', top: 0, bottom: 0, width: 0, borderLeftWidth: 5, borderRightWidth: 5, borderLeftColor: 'transparent', borderRightColor: 'transparent', borderTopWidth: height, borderTopColor: '#FFFFFF44' }} />
      <View style={{ position: 'absolute', top: (1 - part) * height - 11, width: 22, height: 22, borderRadius: 11, backgroundColor: '#FFFFFF', shadowColor: '#000', shadowOpacity: 0.4, shadowRadius: 4 }} />
    </View>
  );
}

/** Typing words onto the picture, with the font, color, box and size above the keyboard. Done keeps them; empty words are dropped. */
export function WordsEditor({ start, done }: { start?: PostWords; done: (words: PostWords | undefined) => void }) {
  const insets = useSafeAreaInsets();
  const [text, setText] = useState(start?.text ?? '');
  const [font, setFont] = useState(start?.font ?? 'clean');
  const [ink, setInk] = useState<string>(start?.color ?? '#FFFFFF');
  const [look, setLook] = useState<WordsLook>(start?.look ?? 'plain');
  const [size, setSize] = useState(start?.size ?? wordSizes.start);
  const finish = () => {
    const kept = text.trim();
    done(kept ? { id: start?.id ?? `w${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`, text: kept, ...(font !== 'clean' && { font }), color: ink, look, size, at: start?.at ?? wordsStartAt } : undefined);
  };
  const nextLook = () => setLook(wordsLooks[(wordsLooks.indexOf(look) + 1) % wordsLooks.length]!);
  return (
    <Modal visible transparent animationType="fade" statusBarTranslucent onRequestClose={finish}>
      <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : 'height'} style={{ flex: 1, backgroundColor: 'rgba(0, 0, 0, 0.55)' }}>
        {/* Top: the box style and Done. */}
        <View style={[styles.row, { paddingTop: insets.top + 8, paddingHorizontal: 14, gap: 10 }]}>
          <Pressable role="button" accessibilityLabel={t(lookName[look])} onPress={nextLook} hitSlop={6}
            style={[styles.center, { width: 40, height: 40, borderRadius: 10, borderWidth: 1.5, borderColor: '#FFFFFF', backgroundColor: look === 'light' ? '#FFFFFF' : look === 'dark' ? '#000000AA' : 'transparent' }]}>
            <T bold size={16} tone={look === 'light' ? '#000000' : '#FFFFFF'}>A</T>
          </Pressable>
          <View style={{ flex: 1 }} />
          <DictateButton text={text} setText={setText} size={40} tone="glass" tipBelow />
          <Pressable role="button" accessibilityLabel={t('Done')} onPress={finish} hitSlop={8} style={{ paddingHorizontal: 16, height: 38, borderRadius: 19, justifyContent: 'center', backgroundColor: '#F5F5F7' }}>
            <T bold size={15} tone="#000000">{t('Done')}</T>
          </Pressable>
        </View>
        {/* The words, typed right where they'll show. Tapping around them keeps them, as Done does. */}
        <Pressable accessible={false} onPress={finish} style={[styles.center, { flex: 1, paddingHorizontal: 54 }]}>
          <TextInput value={text} onChangeText={setText} autoFocus multiline maxLength={wordsLongest} keyboardAppearance="dark" accessibilityLabel={t('Words on the picture')}
            placeholder={t('Type something')} placeholderTextColor={look === 'light' ? '#00000066' : '#FFFFFF88'} selectionColor={wordsInk({ color: ink, look })}
            style={[{ alignSelf: 'stretch', maxHeight: 320, color: wordsInk({ color: ink, look }), backgroundColor: lookBox[look], borderRadius: 10, fontSize: size, fontWeight: '700', textAlign: 'center', paddingHorizontal: 10, paddingTop: 6, paddingBottom: 6 },
              fontStyle(font), look === 'plain' && { textShadowColor: 'rgba(0, 0, 0, 0.55)', textShadowOffset: { width: 0, height: 1 }, textShadowRadius: 4 }]} />
        </Pressable>
        <SizeBar size={size} change={setSize} />
        {/* Above the keyboard: colors, then fonts. */}
        <View style={{ gap: 10, paddingBottom: 10 }}>
          <ScrollView horizontal keyboardShouldPersistTaps="always" showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 10, paddingHorizontal: 14 }}>
            {wordColors.map((one) => (
              <Pressable key={one} role="button" aria-selected={ink === one} accessibilityLabel={t('Color')} onPress={() => setInk(one)}
                style={{ width: 30, height: 30, borderRadius: 15, backgroundColor: one, borderWidth: ink === one ? 3 : 2, borderColor: ink === one ? '#FFFFFF' : '#FFFFFF88' }} />
            ))}
          </ScrollView>
          <ScrollView horizontal keyboardShouldPersistTaps="always" showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8, paddingHorizontal: 14 }}>
            {statusFonts.map((one) => {
              const isOn = font === one.id;
              return (
                <Pressable key={one.id} role="button" aria-selected={isOn} accessibilityLabel={t(one.name)} onPress={() => setFont(one.id)}
                  style={{ height: 34, paddingHorizontal: 14, borderRadius: 17, justifyContent: 'center', backgroundColor: isOn ? '#F5F5F7' : '#00000088', borderWidth: 1, borderColor: isOn ? '#F5F5F7' : '#FFFFFF44' }}>
                  <Text style={[{ fontSize: 14, fontWeight: '700', color: isOn ? '#000000' : '#FFFFFF' }, fontStyle(one.id)]}>{t(one.name)}</Text>
                </Pressable>
              );
            })}
          </ScrollView>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

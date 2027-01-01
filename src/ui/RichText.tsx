// AI answers in the shape they were asked for: bullet lists, numbered steps, "Label: value" forms, tables and code.
// It reads the small part of markdown AI is asked to use, and shows anything else as plain words.
import { useRef, useState, type ComponentRef, type ReactNode, type RefObject } from 'react';
import { Linking, Platform, Pressable, ScrollView, Text, View } from 'react-native';
import { t } from '../core/language.ts';
import { T } from './kit.tsx';
import { color } from './theme.ts';

import { blocksOf, columnWidths, isLong, isWide } from '../core/richText.ts';
import { AIWave } from './AIWave.tsx';
import { Icon } from './icons.tsx';

/** Links in words: a web address, www. address or [label](address), each tappable, in the link blue. */
const linkPattern = /\[([^\]\n]{1,200})\]\((https?:\/\/[^\s)]+)\)|((?:https?:\/\/|www\.)[^\s<>"]+[^\s<>".,;:!?)\]}'’”])/gi;
export function linked(text: string, key = 'l'): ReactNode[] {
  const out: ReactNode[] = [];
  let at = 0;
  for (const match of text.matchAll(linkPattern)) {
    const start = match.index;
    if (start > at) out.push(text.slice(at, start));
    const label = match[1] ?? match[3]!;
    const address = match[2] ?? (match[3]!.startsWith('www.') ? `https://${match[3]}` : match[3]!);
    out.push(
      <Text key={`${key}${start}`} role="link" suppressHighlighting={false} onPress={() => void Linking.openURL(address)}
        style={{ color: linkBlue, textDecorationLine: 'underline' }}>{label}</Text>,
    );
    at = start + match[0].length;
  }
  if (at < text.length) out.push(text.slice(at));
  return out;
}
const linkBlue = '#64B5FF';

/** **Bold** and `code` inside a line. */
function Inline({ text, size, tone, bold }: { text: string; size: number; tone?: string; bold?: boolean }) {
  const parts = text.split(/(\*\*[^*]+\*\*|`[^`]+`)/g).filter(Boolean);
  return (
    <T selectable size={size} tone={tone} bold={bold}>
      {parts.map((part, i) => part.startsWith('**') && part.endsWith('**')
        ? <Text key={i} style={{ fontWeight: '700', color: color.white }}>{part.slice(2, -2)}</Text>
        : part.startsWith('`') && part.endsWith('`')
          ? <Text key={i} style={{ fontFamily: mono, backgroundColor: '#3A3A3C', color: color.white }}>{part.slice(1, -1)}</Text>
          : linked(part, `${i}-`))}
    </T>
  );
}

const mono = Platform.select({ ios: 'Menlo', android: 'monospace', default: 'monospace' });

export function RichText({ text, size = 15 }: { text: string; size?: number }) {
  const blocks = blocksOf(text);
  return (
    <View style={{ gap: 6 }}>
      {blocks.map((block, i) => {
        switch (block.kind) {
          case 'gap': return <View key={i} style={{ height: 2 }} />;
          case 'heading': return <Inline key={i} text={block.text} size={size + 1} bold />;
          case 'bullet': return (
            <View key={i} style={{ flexDirection: 'row', gap: 8, paddingLeft: block.depth * 16 }}>
              <T size={size} tone={color.soft}>•</T>
              <View style={{ flex: 1 }}><Inline text={block.text} size={size} /></View>
            </View>
          );
          case 'step': return (
            <View key={i} style={{ flexDirection: 'row', gap: 8 }}>
              <T bold size={size} tone={color.soft} style={{ minWidth: 20 }}>{`${block.number}.`}</T>
              <View style={{ flex: 1 }}><Inline text={block.text} size={size} /></View>
            </View>
          );
          case 'table': {
            // Every row uses the same column widths, so the table lines up. Rows take turns in shade so each is easy to follow.
            const widths = columnWidths(block.rows, size - 2);
            return (
              <ScrollView key={i} horizontal style={{ flexGrow: 0 }} showsHorizontalScrollIndicator directionalLockEnabled>
                {/* Takes the touch itself, so a message's hold-to-copy around it doesn't stop the sideways scroll. */}
                <View onStartShouldSetResponder={() => true} style={{ borderWidth: 1, borderColor: '#545458', borderRadius: 10, overflow: 'hidden' }}>
                  {block.rows.map((row, r) => (
                    <View key={r} style={{ flexDirection: 'row', backgroundColor: r === 0 ? '#5A5A5E' : r % 2 ? '#2C2C2E' : '#3A3A3C', borderTopWidth: r ? 1 : 0, borderColor: color.lineStrong }}>
                      {widths.map((width, c) => (
                        <View key={c} style={{ width, paddingHorizontal: 10, paddingVertical: 8, borderLeftWidth: c ? 1 : 0, borderColor: color.lineStrong }}>
                          <Inline text={row[c] ?? ''} size={size - 2} bold={r === 0 || c === 0} tone={r === 0 || c === 0 ? color.white : color.bright} />
                        </View>
                      ))}
                    </View>
                  ))}
                </View>
              </ScrollView>
            );
          }
          case 'code': return (
            <View key={i} style={{ borderRadius: 10, borderWidth: 1, borderColor: '#48484A', backgroundColor: '#2C2C2E', overflow: 'hidden' }}>
              {!!block.language && <T size={11} tone={color.muted} style={{ paddingHorizontal: 10, paddingTop: 6 }}>{block.language}</T>}
              <ScrollView horizontal style={{ flexGrow: 0 }} showsHorizontalScrollIndicator directionalLockEnabled contentContainerStyle={{ padding: 10 }}>
                <Text onStartShouldSetResponder={() => true} selectable style={{ fontFamily: mono, fontSize: size - 2, lineHeight: (size - 2) * 1.45, color: color.white }}>{block.text}</Text>
              </ScrollView>
            </View>
          );
          default: return <Inline key={i} text={block.text} size={size} />;
        }
      })}
    </View>
  );
}

/** A message in a chat: in its shape, and folded when it's long, with Show all to open it. */
/** `fold` is how tall it shows before Show all. With `drawn`, a table or code gets a pencil: it becomes a picture to
 * circle or highlight in the photo editor, and the drawn picture is given back (as base64 JPEG) to send. */
export function MessageText({ text, size = 15, fold = 300, drawn }: { text: string; size?: number; fold?: number; drawn?: (picture: string) => void }) {
  const long = isLong(text);
  const [isOpen, setOpen] = useState(false);
  const shape = useRef<ComponentRef<typeof View>>(null);
  const [isDrawing, setDrawing] = useState(false);
  const canDraw = !!drawn && Platform.OS !== 'web' && isWide(text);
  const draw = async () => {
    if (isDrawing || !drawn) return;
    setDrawing(true);
    try { const picture = await drawOnView(shape); if (picture) drawn(picture); } catch { /* nothing sent */ } finally { setDrawing(false); }
  };
  return (
    <View style={{ gap: 6 }}>
      <View style={long && !isOpen ? { maxHeight: fold, overflow: 'hidden' } : undefined}>
        <View ref={shape} collapsable={false} style={canDraw ? { backgroundColor: '#1C1C1E', padding: 4, borderRadius: 8 } : undefined}><RichText text={text} size={size} /></View>
      </View>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 16 }}>
        {long && (
          <Pressable role="button" onPress={() => setOpen(!isOpen)} hitSlop={8}>
            <T bold size={13} tone={color.bright}>{isOpen ? t('Show less') : t('Show all')}</T>
          </Pressable>
        )}
        {canDraw && (
          <Pressable role="button" accessibilityLabel={t('Draw on it and send')} onPress={() => void draw()} hitSlop={8} style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
            {isDrawing ? <AIWave size={3} /> : <Icon name="compose" size={14} color={color.bright} />}
            <T bold size={13} tone={color.bright}>{t('Highlight')}</T>
          </Pressable>
        )}
      </View>
    </View>
  );
}

/** Takes a picture of a view, opens it in the photo editor to draw on, and gives back the drawn picture as base64 JPEG. */
async function drawOnView(view: RefObject<ComponentRef<typeof View> | null>): Promise<string | undefined> {
  const [{ makeImageFromView, ImageFormat }, { File, Paths }, { editPhoto }, { manipulateAsync, SaveFormat }] = await Promise.all([
    import('@shopify/react-native-skia'), import('expo-file-system'), import('../screens/PhotoEditor.tsx'), import('expo-image-manipulator')]);
  // Skia's snapshot takes any native view; its types only name older component kinds.
  const image = await makeImageFromView(view as unknown as RefObject<number>);
  if (!image) return undefined;
  const file = new File(Paths.cache, `table-${Date.now()}.png`);
  file.create({ overwrite: true });
  file.write(image.encodeToBytes(ImageFormat.PNG));
  const edited = await editPhoto(file.uri);
  if (!edited) return undefined;
  // Small enough for one chat message, as with any photo.
  for (const compress of [0.8, 0.6, 0.45]) {
    const made = await manipulateAsync(edited, [{ resize: { width: Math.min(1080, image.width()) } }], { compress, format: SaveFormat.JPEG, base64: true });
    if (made.base64 && made.base64.length <= 380_000) return made.base64;
  }
  return undefined;
}

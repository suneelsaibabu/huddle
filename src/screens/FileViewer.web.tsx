// On the web there's no phone viewer: documents open in the Huddle app on a phone.
import { View } from 'react-native';
import { T, styles } from '../ui/kit.tsx';

export async function openFile(_key: string, _name: string, _load: () => Promise<string>): Promise<string | undefined> {
  return 'Documents open in the Huddle app on a phone.';
}
export function FileViewerHost() { return null; }

/** A small colored square with the file's type, like PDF in red or DOC in blue. */
export function FileBadge({ name, small }: { name: string; small?: boolean }) {
  const type = (name.match(/\.([a-z0-9]{1,5})$/i)?.[1] ?? '').toLowerCase();
  const [label, tint] = type === 'pdf' ? ['PDF', '#E5484D'] : /^docx?$|^pages$|^rtf$/.test(type) ? ['DOC', '#3E7BFA'] : /^xlsx?$|^csv$|^numbers$/.test(type) ? ['XLS', '#30A46C']
    : /^pptx?$|^key$/.test(type) ? ['PPT', '#F76B15'] : /^(jpe?g|png|heic|gif)$/.test(type) ? ['IMG', '#8E4EC6'] : [type.toUpperCase().slice(0, 4) || 'FILE', '#6B6E76'];
  return (
    <View style={[styles.center, small ? { width: 30, height: 20, borderRadius: 5 } : { width: 40, height: 46, borderRadius: 8 }, { backgroundColor: tint }]}>
      <T bold size={small ? 9 : 11} tone="#FFFFFF">{label}</T>
    </View>
  );
}

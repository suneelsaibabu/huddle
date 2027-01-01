import { View } from 'react-native';
import Svg, { Path } from 'react-native-svg';

const circle = (x: number, y: number, r: number) => `M${x - r} ${y}a${r} ${r} 0 1 0 ${r * 2} 0a${r} ${r} 0 1 0 ${-r * 2} 0`;

// Drawn as single strokes on a 24-point grid, matching the design canvas.
export const iconPaths = {
  logo: 'M4 5h11a2 2 0 012 2v6a2 2 0 01-2 2H9l-4 3v-3H4a2 2 0 01-2-2V7a2 2 0 012-2zM19 9h1a2 2 0 012 2v5a2 2 0 01-2 2h-1v2l-3-2',
  back: 'M15 18l-6-6 6-6',
  scissors: `${circle(6, 6, 3)}${circle(6, 18, 3)}M8.6 7.6L20 18M8.6 16.4L20 6`,
  /** Save, as in Instagram: a tag with a V cut in the bottom. Filled once saved. */
  bookmark: 'M7.5 3h9A2.5 2.5 0 0119 5.5v14.2a.8.8 0 01-1.3.6L12 15l-5.7 5.3a.8.8 0 01-1.3-.6V5.5A2.5 2.5 0 017.5 3z',
  flipCamera: 'M4 8h3l2-3h6l2 3h3a1 1 0 011 1v9a1 1 0 01-1 1H4a1 1 0 01-1-1V9a1 1 0 011-1zM8.5 12.5a3.5 3.5 0 016-2.2M15.5 13.5a3.5 3.5 0 01-6 2.2M14.5 8v2.5H12M9.5 18v-2.5H12',
  next: 'M9 6l6 6-6 6',
  up: 'M6 15l6-6 6 6',
  down: 'M6 9l6 6 6-6',
  close: 'M6 6l12 12M18 6L6 18',
  trash: 'M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13M10 11v6M14 11v6',
  camera: 'M4 8h3l2-3h6l2 3h3v11H4zM12 17a4 4 0 100-8 4 4 0 000 8',
  image: 'M4 5h16v14H4zM4 16l5-5 4 4 2-2 5 5M15.5 9.5a1.5 1.5 0 11-3 0 1.5 1.5 0 013 0',
  poll: 'M5 20V10M12 20V4M19 20v-7',
  check: 'M5 12l5 5 9-10',
  copy: 'M9 9h10a1 1 0 0 1 1 1v10a1 1 0 0 1-1 1H9a1 1 0 0 1-1-1V10a1 1 0 0 1 1-1zM5 15H4a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1h10a1 1 0 0 1 1 1v1',
  plus: 'M12 5v14M5 12h14',
  crop: 'M6 2v16h16M2 6h16v16',
  eye: 'M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12zM15 12a3 3 0 11-6 0 3 3 0 016 0',
  sliders: 'M4 7h9M17 7h3M4 17h3M11 17h9M15 5v4M9 15v4',
  undo: 'M9 14L4 9l5-5M4 9h10a6 6 0 010 12h-3',
  rotate: 'M20 11a8 8 0 10-2.3 5.7M20 4v7h-7',
  flip: 'M12 3v18M8 7L3 17h5zM16 7l5 10h-5z',
  search: `${circle(11, 11, 7)}M20 20l-4-4`,
  compose: 'M12 5H6a2 2 0 00-2 2v11a2 2 0 002 2h11a2 2 0 002-2v-6M10 14l1-4 8-8 3 3-8 8z',
  send: 'M4 12l16-8-6 16-3-7z',
  share: 'M12 15V4M8 8l4-4 4 4M5 13v6h14v-6',
  doc: 'M6 2h8l5 5v13a2 2 0 01-2 2H6a2 2 0 01-2-2V4a2 2 0 012-2zM14 2v5h5M8 13h8M8 17h6',
  sheet: 'M4 4h16v16H4zM4 10h16M4 15h16M10 4v16',
  attach: 'M21 11l-8.5 8.5a5 5 0 01-7-7L14 4a3.5 3.5 0 015 5l-8.5 8.5a2 2 0 01-3-3L15 7',
  download: 'M12 4v11M8 11l4 4 4-4M5 19h14',
  sparkle: 'M12 2l2.2 6.6L21 11l-6.8 2.4L12 20l-2.2-6.6L3 11l6.8-2.4z',
  lock: 'M7 11h10a2 2 0 012 2v6a2 2 0 01-2 2H7a2 2 0 01-2-2v-6a2 2 0 012-2zM8 11V8a4 4 0 018 0v3',
  chats: 'M4 5h16v11H9l-5 4z',
  status: `${circle(12, 12, 9)}${circle(12, 12, 4)}`,
  phone: 'M5 4h4l2 5-2.5 1.5a11 11 0 005 5L15 13l5 2v4a2 2 0 01-2 2A16 16 0 013 6a2 2 0 012-2',
  hangUp: 'M3 14c5-5 13-5 18 0l-2 3-4-1v-3a10 10 0 00-6 0v3l-4 1z',
  video: 'M4 6h10a2 2 0 012 2v8a2 2 0 01-2 2H4a2 2 0 01-2-2V8a2 2 0 012-2zM16 10l6-3v10l-6-3z',
  together: 'M6 3h6a3 3 0 013 3v6a3 3 0 01-3 3H6a3 3 0 01-3-3V6a3 3 0 013-3zM12 9h6a3 3 0 013 3v6a3 3 0 01-3 3h-6a3 3 0 01-3-3v-6a3 3 0 013-3z',
  person: `${circle(12, 8, 4)}M4 21a8 8 0 0116 0`,
  film: 'M5 4h14a2 2 0 012 2v12a2 2 0 01-2 2H5a2 2 0 01-2-2V6a2 2 0 012-2zM8 4v16M16 4v16M3 9h5M3 15h5M16 9h5M16 15h5',
  muted: 'M6 9a6 6 0 0112 0v4l2 4H4l2-4zM10 20h4M4 3l16 18',
  archive: 'M3 4h18v5H3zM5 9v11h14V9M10 13h4',
  more: `${circle(5, 12, 0.6)}${circle(12, 12, 0.6)}${circle(19, 12, 0.6)}`,
  moreVertical: `${circle(12, 5, 0.6)}${circle(12, 12, 0.6)}${circle(12, 19, 0.6)}`,
  minus: 'M5 12h14',
  food: 'M7 3v18M4 3v5a3 3 0 006 0V3M17 21v-7M17 14c-3 0-3-11 0-11z',
  car: `M3 16v-4l2-6h14l2 6v4zM3 12h18${circle(7, 17.5, 1.8)}${circle(17, 17.5, 1.8)}`,
  store: 'M4 10v10h16V10M3 10l2-6h14l2 6a3 3 0 0 1-6 0 3 3 0 0 1-6 0 3 3 0 0 1-6 0M10 20v-5h4v5',
  /** Reporting something: a flag. */
  flag: 'M5 21V4M5 4h11l-2 4 2 4H5',
  /** Hiding someone: an eye crossed out. */
  eyeOff: 'M3 3l18 18M10.6 6.1A9.8 9.8 0 0112 6c5 0 8.5 4 9.5 6a12.6 12.6 0 01-3.2 4M6.2 7.8A12.8 12.8 0 002.5 12c1 2 4.5 6 9.5 6a9.5 9.5 0 004.1-.9M9.9 9.9a3 3 0 004.2 4.2',
  /** Speaking to type: a sound wave, lines of different heights. */
  live: 'M12 12m-2 0a2 2 0 1 0 4 0a2 2 0 1 0-4 0M7.8 7.8a6 6 0 0 0 0 8.4M16.2 7.8a6 6 0 0 1 0 8.4M5 5a10 10 0 0 0 0 14M19 5a10 10 0 0 1 0 14',
  wave: 'M5 10.5v3M9 7.5v9M13 4.5v15M17 8.5v7M21 11v2',
  mic: 'M12 3a3 3 0 013 3v5a3 3 0 01-6 0V6a3 3 0 013-3zM5 11a7 7 0 0014 0M12 18v3',
  /** Talking with AI: a small spark with sound waves, so it's never mistaken for a voice note. */
  aiVoice: 'M8 4l1.4 4.1L13.5 9.5l-4.1 1.4L8 15l-1.4-4.1L2.5 9.5l4.1-1.4zM16 8.5v7M19 6.5v11M22 10v3',
  micOff: 'M12 3a3 3 0 013 3v5a3 3 0 01-6 0V6a3 3 0 013-3zM5 11a7 7 0 0014 0M12 18v3M4 3l16 18',
  speaker: 'M4 9v6h4l5 4V5L8 9zM16 9a4 4 0 010 6M19 6a8 8 0 010 12',
  speakerOff: 'M4 9v6h4l5 4V5L8 9zM16 9l5 6M21 9l-5 6',
  play: 'M8 5l11 7-11 7z',
  pause: 'M9 5v14M15 5v14',
  videoOff: 'M4 6h10a2 2 0 012 2v8a2 2 0 01-2 2H4a2 2 0 01-2-2V8a2 2 0 012-2zM16 10l6-3v10l-6-3zM3 3l18 18',
  heart: 'M12 20C5 15 3 12 3 9a4.5 4.5 0 019-1 4.5 4.5 0 019 1c0 3-2 6-9 11z',
  /** Two hands shaking, for Find a friend. */
  handshake: 'M2 11l3.2-3.2A2 2 0 016.8 7H10M22 11l-3.2-3.2A2 2 0 0017.2 7H14l-4.2 3.4a1.5 1.5 0 002 2.2L14 11l4.5 4.5M5.5 13.5l4.2 4.2a1.5 1.5 0 002.1-2.1M9 12l4 4a1.5 1.5 0 002.1-2.1',
  globe: `${circle(12, 12, 9)}M3 12h18M12 3c-5 5-5 13 0 18M12 3c5 5 5 13 0 18`,
  smile: `${circle(12, 12, 9)}M8 14a4.5 4.5 0 008 0M9 9v1M15 9v1`,
  pin: `M12 21c-5-6-7-8.5-7-11.5a7 7 0 0114 0c0 3-2 5.5-7 11.5z${circle(12, 9.5, 2.5)}`,
  ticket: 'M3 7h18v3a2 2 0 000 4v3H3v-3a2 2 0 000-4zM14 7v2M14 11v2M14 15v2',
  tag: 'M3 12V4h8l10 10-8 8L3 12zM7.5 7.5h.01',
  // For Splits: cash, a bank transfer, another way, a warning, history and scanning a bill.
  cash: 'M2 6h20v12H2zM12 9.5a2.5 2.5 0 1 1 0 5a2.5 2.5 0 1 1 0-5',
  bank: 'M3 10l9-6 9 6M5 10v8M19 10v8M9 10v8M15 10v8M3 20h18',
  dots: 'M6 12h.01M12 12h.01M18 12h.01',
  warning: 'M12 3l9.5 17h-19zM12 10v4M12 17.5v.5',
  clock: 'M3 12a9 9 0 1 0 9-9a9 9 0 0 0-7 3.3M3 4v4h4M12 7v5l3 2',
  scan: 'M4 8V6a2 2 0 0 1 2-2h2M16 4h2a2 2 0 0 1 2 2v2M20 16v2a2 2 0 0 1-2 2h-2M8 20H6a2 2 0 0 1-2-2v-2M12 9a3 3 0 1 1 0 6a3 3 0 1 1 0-6',
  // A bill with a torn edge, for Splits.
  receipt: 'M6 3h12v18l-3-2-3 2-3-2-3 2V3zM9 8h6M9 12h6M9 16h3',
  // A curved arrow back, to answer a message, and one forward, to send it on.
  reply: 'M10 7L4 12l6 5M4 12h10a6 6 0 0 1 6 6v1',
  forward: 'M14 7l6 5-6 5M20 12H10a6 6 0 0 0-6 6v1',
  // A lipstick.
  beauty: 'M9 21h6V11H9zM9 11l1-6 4-2v8M8 21h8',
  shoe: 'M2 18h20v-2c0-1.5-1-2.5-3-3l-5-1.5L11 7H8l-.5 2H4L2 13zM2 18v-5M11 11l-1 2M14 11.5l-1 2',
  gift: 'M4 11h16v10H4zM2 7h20v4H2zM12 7v14M12 7C10 3 6 3 6 6s6 1 6 1M12 7c2-4 6-4 6-1s-6 1-6 1',
  // A five-pointed star, for Star Live.
  star: 'M12 3l2.6 5.6 6 .7-4.5 4.1 1.2 6L12 16.5l-5.3 2.9 1.2-6-4.5-4.1 6-.7z',
  bell: 'M6 16V11a6 6 0 0112 0v5l2 2H4zM10 21h4',
  bellOn: 'M6 16V11a6 6 0 0112 0v5l2 2H4zM10 21h4M3 7a9 9 0 013-4M21 7a9 9 0 00-3-4',
  music: `M9 17.5V5l11-2v12.5${circle(6.5, 17.5, 2.5)}${circle(17.5, 15.5, 2.5)}`,
};
export type IconName = keyof typeof iconPaths;

export function Icon({ name, size = 22, color = '#FFFFFF', filled }: { name: IconName; size?: number; color?: string; /** Fills the shape, such as a saved bookmark. */ filled?: boolean }) {
  return (
    // The View keeps the icon above a button's gradient on the web.
    <View aria-hidden>
      <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
        <Path d={iconPaths[name]} fill={filled ? color : 'none'} stroke={color} strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" />
      </Svg>
    </View>
  );
}

// Stickers and GIFs for chats and CineChat. The stickers are Huddle's own: a big emoji with a short line, drawn on the
// phone, so nothing loads. GIFs come from GIPHY through Huddle's server, which needs the owner's GIPHY key.

export type Sticker = { id: string; emoji: string; words: string };
export const stickers: Sticker[] = [
  { id: 'popcorn', emoji: '🍿', words: 'Popcorn ready' },
  { id: 'action', emoji: '🎬', words: 'Action!' },
  { id: 'mass', emoji: '🔥', words: 'Mass!' },
  { id: 'blockbuster', emoji: '🤩', words: 'Blockbuster' },
  { id: 'paisa', emoji: '💯', words: 'Paisa vasool' },
  { id: 'twist', emoji: '🤯', words: 'What a twist!' },
  { id: 'emotional', emoji: '😭', words: 'So emotional' },
  { id: 'lol', emoji: '😂', words: 'LOL' },
  { id: 'whistles', emoji: '👏', words: 'Whistles!' },
  { id: 'boring', emoji: '😴', words: 'Boring' },
  { id: 'dead', emoji: '💀', words: 'I’m dead' },
  { id: 'loved', emoji: '😍', words: 'Loved it' },
  { id: 'tickets', emoji: '🎟️', words: 'Tickets booked' },
  { id: 'interval', emoji: '☕', words: 'Interval' },
  { id: 'nospoilers', emoji: '🤫', words: 'No spoilers!' },
  { id: 'mustwatch', emoji: '👍', words: 'Must watch' },
  { id: 'skip', emoji: '🙅', words: 'Skip it' },
  { id: 'fdfs', emoji: '🥳', words: 'First day first show' },
  { id: 'hmm', emoji: '🤔', words: 'Hmm…' },
  { id: 'goosebumps', emoji: '🥶', words: 'Goosebumps' },
  { id: 'hi', emoji: '👋', words: 'Hi!' },
  { id: 'thanks', emoji: '🙏', words: 'Thank you' },
  { id: 'love', emoji: '❤️', words: 'Love you' },
  { id: 'gn', emoji: '🌙', words: 'Good night' },
];
export const stickerOf = (id: string | undefined) => stickers.find((sticker) => sticker.id === id);

export type Gif = { url: string; width: number; height: number; title?: string };
/** GIFs come only from GIPHY's own picture servers, over https, as on the server. */
export const isGifURL = (url: unknown): url is string =>
  typeof url === 'string' && url.length < 400 && /^https:\/\/(media\d?\.giphy\.com|i\.giphy\.com)\/[\w./?=&%-]+$/.test(url);
export function tidyGif(gif: { url?: unknown; width?: unknown; height?: unknown; title?: unknown }): Gif | undefined {
  const [width, height] = [Number(gif.width), Number(gif.height)];
  if (!isGifURL(gif.url) || !(width > 0 && height > 0 && width < 4000 && height < 4000)) return undefined;
  return { url: gif.url, width: Math.round(width), height: Math.round(height), ...(typeof gif.title === 'string' && gif.title.trim() && { title: gif.title.trim().slice(0, 60) }) };
}

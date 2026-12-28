// Looks and adjustments for photos and videos posted to Status. A photo's look is saved into its pixels (with Skia's
// colour matrix); a video's is shown over it while it plays, since Expo Go can't change a video file.

/** A 4×5 colour matrix, row by row, as Skia's ColorMatrix takes it: each of R, G, B, A from R, G, B, A and a constant (0–1). */
export type Matrix = number[];

export const identity: Matrix = [1, 0, 0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 1, 0];

const saturation = (s: number): Matrix => {
  const [r, g, b] = [0.2126 * (1 - s), 0.7152 * (1 - s), 0.0722 * (1 - s)];
  return [r + s, g, b, 0, 0, r, g + s, b, 0, 0, r, g, b + s, 0, 0, 0, 0, 0, 1, 0];
};
const contrast = (c: number): Matrix => { const t = (1 - c) / 2; return [c, 0, 0, 0, t, 0, c, 0, 0, t, 0, 0, c, 0, t, 0, 0, 0, 1, 0]; };
const brightness = (b: number): Matrix => [1, 0, 0, 0, b, 0, 1, 0, 0, b, 0, 0, 1, 0, b, 0, 0, 0, 1, 0];
/** Warmer above 0 (more red, less blue), cooler below. */
const warmth = (w: number): Matrix => [1, 0, 0, 0, w * 0.08, 0, 1, 0, 0, w * 0.02, 0, 0, 1, 0, -w * 0.08, 0, 0, 0, 1, 0];
const fade = (f: number): Matrix => { const k = 1 - f * 0.25; return [k, 0, 0, 0, f * 0.12, 0, k, 0, 0, f * 0.12, 0, 0, k, 0, f * 0.12, 0, 0, 0, 1, 0]; };

/** One matrix after another: what `first` makes, then `then` applied to it. */
export function combine(first: Matrix, then: Matrix): Matrix {
  const out: Matrix = [];
  for (let row = 0; row < 4; row++) {
    for (let col = 0; col < 5; col++) {
      let sum = col === 4 ? then[row * 5 + 4]! : 0;
      for (let k = 0; k < 4; k++) sum += then[row * 5 + k]! * first[k * 5 + col]!;
      out.push(sum);
    }
  }
  return out;
}
const chain = (...matrices: Matrix[]) => matrices.reduce(combine, identity);

/** Partway between no change and the full look, for the strength slider (0–1). */
export const blend = (matrix: Matrix, amount: number): Matrix => matrix.map((value, i) => identity[i]! + (value - identity[i]!) * amount);

export type LookId = 'none' | 'vivid' | 'warm' | 'cool' | 'mono' | 'noir' | 'fade' | 'film';
/**
 * The looks. `over` is how a video shows it, a colour laid over the picture with a blend, because a video's own pixels
 * can't be changed in Expo Go.
 */
export const looks: { id: LookId; name: string; matrix: Matrix; over?: { color: string; blend: 'saturation' | 'soft-light' | 'color' | 'multiply' | 'screen' } }[] = [
  { id: 'none', name: 'Original', matrix: identity },
  { id: 'vivid', name: 'Vivid', matrix: chain(saturation(1.45), contrast(1.1)), over: { color: '#FF5E3A33', blend: 'soft-light' } },
  { id: 'warm', name: 'Warm', matrix: chain(warmth(1), saturation(1.1)), over: { color: '#FF9F4A40', blend: 'soft-light' } },
  { id: 'cool', name: 'Cool', matrix: chain(warmth(-1), saturation(0.95)), over: { color: '#4A9FFF40', blend: 'soft-light' } },
  { id: 'mono', name: 'Black & white', matrix: saturation(0), over: { color: '#808080', blend: 'saturation' } },
  { id: 'noir', name: 'Noir', matrix: chain(saturation(0), contrast(1.35), brightness(-0.04)), over: { color: '#808080', blend: 'saturation' } },
  { id: 'fade', name: 'Fade', matrix: chain(saturation(0.75), fade(1)), over: { color: '#FFFFFF2E', blend: 'screen' } },
  { id: 'film', name: 'Film', matrix: chain(saturation(0.85), warmth(0.5), fade(0.6), contrast(1.05)), over: { color: '#E8C99A40', blend: 'multiply' } },
];
export const lookOf = (id: unknown) => looks.find((one) => one.id === id) ?? looks[0]!;

/** Brightness, contrast and warmth, each from −1 to 1, 0 being no change. */
export type Adjust = { brightness: number; contrast: number; warmth: number };
export const noAdjust: Adjust = { brightness: 0, contrast: 0, warmth: 0 };
const clamp = (value: number) => Math.max(-1, Math.min(1, Number.isFinite(value) ? value : 0));

/** Everything done to the colours of a photo: its look at a strength, then the adjustments. */
export function photoMatrix(look: LookId, strength: number, adjust: Adjust): Matrix {
  const a = { brightness: clamp(adjust.brightness), contrast: clamp(adjust.contrast), warmth: clamp(adjust.warmth) };
  return chain(blend(lookOf(look).matrix, Math.max(0, Math.min(1, strength))), brightness(a.brightness * 0.25), contrast(1 + a.contrast * 0.5), warmth(a.warmth));
}

/** The crop shapes: width over height, or none for any shape. */
export const cropShapes: { id: string; name: string; ratio?: number }[] = [
  { id: 'free', name: 'Free' }, { id: 'square', name: 'Square', ratio: 1 }, { id: 'portrait', name: '4:5', ratio: 4 / 5 }, { id: 'story', name: '9:16', ratio: 9 / 16 },
];

/** The biggest crop of a shape that fits in the picture, in the middle. */
export function centredCrop(width: number, height: number, ratio?: number) {
  if (!ratio) return { x: 0, y: 0, width, height };
  const fitsWide = width / height > ratio;
  const w = fitsWide ? height * ratio : width;
  const h = fitsWide ? height : width / ratio;
  return { x: (width - w) / 2, y: (height - h) / 2, width: w, height: h };
}

/** A video's trim, kept inside the clip and at least a second long. */
export function tidyTrim(start: number, end: number, duration: number, most: number) {
  const s = Math.max(0, Math.min(start, Math.max(0, duration - 1)));
  const e = Math.max(s + 1, Math.min(end, duration, s + most));
  return { start: Math.round(s * 10) / 10, end: Math.round(e * 10) / 10 };
}

export type Crop = { x: number; y: number; width: number; height: number };
export type CropHandle = 'topLeft' | 'topRight' | 'bottomLeft' | 'bottomRight' | 'move';
const smallestCrop = 60;

/**
 * The crop after dragging one corner (the opposite corner stays put) or the middle (it moves, the size stays), by dx and
 * dy in the picture's own pixels. It keeps inside the picture, at least 60 pixels, and in its shape if it has one.
 */
export function dragCrop(start: Crop, handle: CropHandle, dx: number, dy: number, size: { width: number; height: number }, ratio?: number): Crop {
  const fit = (value: number, low: number, high: number) => Math.max(low, Math.min(high, value));
  if (handle === 'move') return { ...start, x: fit(start.x + dx, 0, size.width - start.width), y: fit(start.y + dy, 0, size.height - start.height) };
  const isRight = handle === 'topRight' || handle === 'bottomRight';
  const isBottom = handle === 'bottomLeft' || handle === 'bottomRight';
  const anchorX = isRight ? start.x : start.x + start.width;
  const anchorY = isBottom ? start.y : start.y + start.height;
  const mostWidth = isRight ? size.width - anchorX : anchorX;
  const mostHeight = isBottom ? size.height - anchorY : anchorY;
  let width = fit((isRight ? 1 : -1) * dx + start.width, Math.min(smallestCrop, mostWidth), mostWidth);
  let height = fit((isBottom ? 1 : -1) * dy + start.height, Math.min(smallestCrop, mostHeight), mostHeight);
  if (ratio) {
    height = width / ratio;
    if (height > mostHeight) { height = mostHeight; width = height * ratio; }
  }
  return { x: isRight ? anchorX : anchorX - width, y: isBottom ? anchorY : anchorY - height, width, height };
}

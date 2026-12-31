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
/** Greener below 0, more magenta above. */
const tint = (m: number): Matrix => [1, 0, 0, 0, m * 0.05, 0, 1, 0, 0, -m * 0.06, 0, 0, 1, 0, m * 0.05, 0, 0, 0, 1, 0];
const sepiaTone: Matrix = [0.393, 0.769, 0.189, 0, 0, 0.349, 0.686, 0.168, 0, 0, 0.272, 0.534, 0.131, 0, 0, 0, 0, 0, 1, 0];
/** Shadows pulled towards one colour and highlights towards another, as in teal and orange. */
const splitTone = (shadow: [number, number, number], light: [number, number, number]): Matrix => [1 + light[0] - shadow[0], 0, 0, 0, shadow[0], 0, 1 + light[1] - shadow[1], 0, 0, shadow[1], 0, 0, 1 + light[2] - shadow[2], 0, shadow[2], 0, 0, 0, 1, 0];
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

export type LookId = 'none' | 'vivid' | 'warm' | 'cool' | 'mono' | 'noir' | 'fade' | 'film' | 'punch' | 'golden' | 'tealOrange' | 'vintage' | 'sepia' | 'matte' | 'drama' | 'glow';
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
  { id: 'punch', name: 'Punch', matrix: chain(contrast(1.2), saturation(1.3), splitTone([0, 0.01, 0.03], [0.02, 0.01, -0.02])), over: { color: '#7FB2FF26', blend: 'soft-light' } },
  { id: 'golden', name: 'Golden hour', matrix: chain(warmth(1.4), saturation(1.15), brightness(0.03), contrast(1.05)), over: { color: '#FFB84D4D', blend: 'soft-light' } },
  { id: 'tealOrange', name: 'Teal & orange', matrix: chain(splitTone([-0.02, 0.05, 0.08], [0.08, 0.02, -0.08]), saturation(1.15), contrast(1.08)), over: { color: '#2FA4A433', blend: 'soft-light' } },
  { id: 'vintage', name: 'Vintage', matrix: chain(blend(sepiaTone, 0.45), fade(0.7), contrast(0.95), warmth(0.4)), over: { color: '#C8A27A4D', blend: 'multiply' } },
  { id: 'sepia', name: 'Sepia', matrix: sepiaTone, over: { color: '#A0785A', blend: 'color' } },
  { id: 'matte', name: 'Matte', matrix: chain(fade(1.1), saturation(0.9), contrast(0.92)), over: { color: '#FFFFFF26', blend: 'screen' } },
  { id: 'drama', name: 'Drama', matrix: chain(contrast(1.4), saturation(0.8), brightness(-0.05)), over: { color: '#00000033', blend: 'multiply' } },
  { id: 'glow', name: 'Soft glow', matrix: chain(brightness(0.05), contrast(0.92), saturation(1.05), warmth(0.3)), over: { color: '#FFE4D433', blend: 'screen' } },
];
export const lookOf = (id: unknown) => looks.find((one) => one.id === id) ?? looks[0]!;

/**
 * The adjustments, 0 being no change. From −1 to 1: brightness, contrast, warmth, saturation, tint, highlights and
 * shadows. From 0 to 1: fade, vignette, sharpen and blur.
 */
export type Adjust = { brightness: number; contrast: number; warmth: number; saturation?: number; tint?: number; fade?: number; highlights?: number; shadows?: number; vignette?: number; sharpen?: number; blur?: number };
export const noAdjust: Adjust = { brightness: 0, contrast: 0, warmth: 0 };
export type AdjustName = keyof Adjust;
/** The sliders, in order, with their range. */
export const adjustSliders: { name: AdjustName; label: string; low: number }[] = [
  { name: 'brightness', label: 'Brightness', low: -1 }, { name: 'contrast', label: 'Contrast', low: -1 }, { name: 'saturation', label: 'Saturation', low: -1 },
  { name: 'warmth', label: 'Warmth', low: -1 }, { name: 'tint', label: 'Tint', low: -1 }, { name: 'highlights', label: 'Highlights', low: -1 },
  { name: 'shadows', label: 'Shadows', low: -1 }, { name: 'fade', label: 'Fade', low: 0 }, { name: 'vignette', label: 'Vignette', low: 0 },
  { name: 'sharpen', label: 'Sharpen', low: 0 }, { name: 'blur', label: 'Blur', low: 0 },
];
const part = (value: number | undefined, low = -1) => Math.max(low, Math.min(1, Number.isFinite(value) ? value! : 0));
const clamp = (value: number) => Math.max(-1, Math.min(1, Number.isFinite(value) ? value : 0));

/** Everything done to the colours of a photo: its look at a strength, then the adjustments. */
export function photoMatrix(look: LookId, strength: number, adjust: Adjust): Matrix {
  const a = { brightness: clamp(adjust.brightness), contrast: clamp(adjust.contrast), warmth: clamp(adjust.warmth) };
  return chain(blend(lookOf(look).matrix, Math.max(0, Math.min(1, strength))), brightness(a.brightness * 0.25), contrast(1 + a.contrast * 0.5), warmth(a.warmth),
    saturation(1 + part(adjust.saturation)), tint(part(adjust.tint)), fade(part(adjust.fade, 0)));
}

/** The crop shapes: width over height, or none for any shape. */
export const cropShapes: { id: string; name: string; ratio?: number }[] = [
  { id: 'free', name: 'Free' }, { id: 'square', name: 'Square', ratio: 1 }, { id: 'portrait', name: '4:5', ratio: 4 / 5 }, { id: 'story', name: '9:16', ratio: 9 / 16 },
  { id: 'wide', name: '16:9', ratio: 16 / 9 },
];

/**
 * Straightening turns a photo a few degrees, which leaves empty corners. This is the biggest box of the photo's own
 * shape that fits inside it, so cutting to it hides them.
 */
export function straightenCrop(width: number, height: number, degrees: number) {
  const angle = Math.abs(degrees) * Math.PI / 180;
  const [long, short] = width >= height ? [width, height] : [height, width];
  const k = 1 / (Math.cos(angle) + (long / short) * Math.sin(angle));
  return { width: width * k, height: height * k };
}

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
/**
 * The crop after pinching, as in Instagram: fingers apart zoom in (a smaller crop around the same middle), together zoom
 * out. Its shape stays, and it stays inside the photo.
 */
export function pinchCrop(start: Crop, factor: number, size: { width: number; height: number }): Crop {
  if (!Number.isFinite(factor) || factor <= 0) return start;
  const aspect = start.width / start.height;
  const most = Math.min(size.width / start.width, size.height / start.height) * start.width;
  const least = Math.max(smallestCrop, smallestCrop * aspect);
  const width = Math.max(Math.min(most, least), Math.min(most, start.width / factor));
  const height = width / aspect;
  const middle = { x: start.x + start.width / 2, y: start.y + start.height / 2 };
  const fit = (value: number, high: number) => Math.max(0, Math.min(high, value));
  return { x: fit(middle.x - width / 2, size.width - width), y: fit(middle.y - height / 2, size.height - height), width, height };
}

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

/**
 * What a colour matrix can't do, as a Skia shader drawn over the photo: highlights and shadows (lighter or darker in
 * the bright or dark parts only), sharpen, and a vignette. `box` is where the photo is drawn: x, y, width, height.
 */
export const detailShader = `
uniform shader photo;
uniform float4 box;
uniform float highlights;
uniform float shadows;
uniform float vignette;
uniform float sharpen;
uniform float pixel;
half4 main(float2 p) {
  half4 c = photo.eval(p);
  if (sharpen > 0.0) {
    half4 around = photo.eval(p + float2(pixel, 0)) + photo.eval(p - float2(pixel, 0)) + photo.eval(p + float2(0, pixel)) + photo.eval(p - float2(0, pixel));
    c.rgb = c.rgb + (c.rgb * 4.0 - around.rgb) * half(sharpen * 0.6);
  }
  half light = dot(c.rgb, half3(0.2126, 0.7152, 0.0722));
  c.rgb += half(highlights * 0.3) * smoothstep(0.45, 1.0, light) + half(shadows * 0.3) * (1.0 - smoothstep(0.0, 0.55, light));
  if (vignette > 0.0) {
    float2 at = (p - box.xy) / box.zw - 0.5;
    c.rgb *= half(1.0 - vignette * 0.75 * smoothstep(0.25, 0.75, length(at)));
  }
  return half4(clamp(c.rgb, 0.0, 1.0), c.a);
}`;

/** Whether the photo needs the detail shader at all. */
export const needsDetail = (adjust: Adjust) => !!(part(adjust.highlights) || part(adjust.shadows) || part(adjust.vignette, 0) || part(adjust.sharpen, 0));

/** The shader's numbers for a photo drawn in `box`; `pixel` is one pixel of the photo where it's drawn. */
export const detailUniforms = (adjust: Adjust, box: { x: number; y: number; width: number; height: number }, pixel = 1) => ({
  box: [box.x, box.y, box.width, box.height], highlights: part(adjust.highlights), shadows: part(adjust.shadows), vignette: part(adjust.vignette, 0), sharpen: part(adjust.sharpen, 0), pixel,
});

/** How much to blur, in pixels of the picture where it's drawn: up to 2% of its shorter side. */
export const blurOf = (adjust: Adjust, width: number, height: number) => part(adjust.blur, 0) * 0.02 * Math.min(width, height);

/** Whether anything at all was changed. */
export const isAdjusted = (adjust: Adjust) => adjustSliders.some(({ name, low }) => part(adjust[name], low) !== 0);

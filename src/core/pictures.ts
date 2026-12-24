// Pictures a customer sees on bookings and business cards: a movie's poster, and a business's own logo.
// A business uploads its logo in Huddle for Business; a brand's logo shows at every location unless the location's owner sets its own.
// The made-up businesses and movies have drawn sample pictures, not real brands' logos or real posters.

export type Shape = 'burger' | 'bed' | 'plane' | 'leaf' | 'cup' | 'film' | 'bag' | 'book' | 'bolt' | 'moon' | 'planet' | 'signal' | 'fork';
/** `uri` is a picture the business uploaded. Without one, `sample` is drawn on the phone. */
export type Picture = { uri?: string; sample?: { shape: Shape; colors: [string, string]; letters: string } };

const sample = (shape: Shape, top: string, bottom: string, letters: string): Picture => ({ sample: { shape, colors: [top, bottom], letters } });

/** Invented logos for the sample businesses. */
export const sampleLogos: Record<string, Picture> = {
  airline: sample('plane', '#3E7CB1', '#1B3A57', 'BA'),
  hotel: sample('bed', '#8A6FB5', '#3D2C5E', 'QH'),
  restaurant: sample('leaf', '#5E9C5A', '#24452A', 'T&T'),
  store: sample('bag', '#C98A3D', '#5C3A12', 'PW'),
  drive: sample('burger', '#E0A526', '#8C2F1B', 'TW'),
  cafe: sample('cup', '#E58E73', '#7A3424', 'MC'),
  inn: sample('moon', '#4C8C93', '#1F3D42', 'LI'),
  electronics: sample('bolt', '#6F7AD6', '#272E66', 'CE'),
  books: sample('book', '#B5566A', '#4F1D2A', 'IB'),
  starline: sample('film', '#C2463F', '#3B1210', 'SC'),
  grand: sample('film', '#9C7A3C', '#3A2B10', 'GA'),
};

/** Drawn sample posters for the made-up movies. A real ticket source gives each movie's own poster. */
export const samplePosters: Record<string, Picture> = {
  'midnight-harbor': sample('moon', '#2D4C7A', '#0B1424', 'MH'),
  'paper-planets': sample('planet', '#E3A24A', '#6B2E6E', 'PP'),
  'the-long-signal': sample('signal', '#3DA58A', '#0D2E2A', 'LS'),
};

export const posterFor = (movieID: string): Picture => samplePosters[movieID] ?? sample('film', '#555A63', '#1E2024', '');
/** A location's own picture if its owner set one, else the brand's or business's. */
export const logoFor = (businessID: string, own?: Picture, location?: Picture): Picture | undefined => location ?? own ?? sampleLogos[businessID];

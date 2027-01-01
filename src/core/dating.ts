// Dating in the Live tab: people meet people on short video dates. Both are regular users, 18 and over; no one is
// paid, and there are no paid private calls here. If both tap the heart, they match and get a private chat.
// Shared by the app and Huddle's server, so both check a profile the same way.

export type DatingGender = 'f' | 'm' | 'x';
export type DatingWant = 'f' | 'm' | 'all';
export type DatingScope = 'near' | 'my' | 'world';

/**
 * Where someone lives, for meeting nearby. Only the city, state and a rounded distance ever reach other phones; the
 * ZIP and the point (rounded to about a mile) stay on Huddle's server.
 */
export type DatingPlace = { city?: string; state?: string; zip?: string; country: string; lat: number; lng: number; showsCity: boolean };
/** How far to look when meeting nearby, in miles. */
export const datingDistances = [10, 25, 50, 100] as const;

/** What a person shows on Dating, and who they want to meet. */
export type DatingProfile = {
  name: string;
  age: number;
  gender: DatingGender;
  want: DatingWant;
  ageMin: number;
  ageMax: number;
  scope: DatingScope;
  country?: string;
  place?: DatingPlace;
  /** With scope 'near': how far, in miles. */
  distance?: number;
  bio: string;
  /** Photo ids on Huddle's server, the main one first: 1 to 3. */
  photos: string[];
};

export const datingAges = { min: 18, max: 99 } as const;
/** The other person's video is blurred for the first seconds of a date. */
export const datingBlurSeconds = 5;
export const datingBioLength = 150;
export const datingPhotoLimit = 3;
const isPhotoID = (id: unknown) => typeof id === 'string' && /^[\w-]{8,80}$/.test(id);

/** Phone numbers, links and other apps' names: kept out of profiles and live titles. */
export const offApp = /(\+?\d[\d\s-]{7,}\d)|@\w+\.\w|https?:|www\.|\b(insta|instagram|snap|snapchat|whatsapp|telegram|onlyfans)\b/i;

/** Why a profile can't be saved, if it can't. */
export function datingProblem(profile: Partial<DatingProfile> | undefined): string | undefined {
  if (!profile || typeof profile !== 'object') return 'Fill in your Find a friend profile.';
  const { name, age, gender, want, ageMin, ageMax, scope, bio, photos } = profile;
  if (typeof name !== 'string' || !name.trim()) return 'Add your first name.';
  if (typeof age !== 'number' || !Number.isInteger(age) || age < datingAges.min) return 'Find a friend is for people 18 and over.';
  if (age > datingAges.max) return 'Check your age.';
  if (!['f', 'm', 'x'].includes(gender ?? '')) return 'Pick who you are.';
  if (!['f', 'm', 'all'].includes(want ?? '')) return 'Pick who you want to meet.';
  if (!['near', 'my', 'world'].includes(scope ?? '')) return 'Pick where to meet people.';
  if (scope === 'near' && !isPlace(profile.place)) return 'Add where you live to meet people nearby.';
  if (scope === 'near' && !(datingDistances as readonly number[]).includes(profile.distance ?? 0)) return 'Pick how far to look.';
  if (profile.place !== undefined && !isPlace(profile.place)) return 'Check where you live.';
  if (typeof ageMin !== 'number' || typeof ageMax !== 'number' || ageMin < datingAges.min || ageMax > datingAges.max || ageMin > ageMax) return 'Check the age range.';
  if (typeof bio !== 'string' || bio.length > datingBioLength) return 'Keep your bio short.';
  if (!Array.isArray(photos) || photos.length === 0) return 'Add at least one photo.';
  if (photos.length > datingPhotoLimit || !photos.every(isPhotoID) || new Set(photos).size !== photos.length) return 'Add up to 3 photos.';
  if (offApp.test(`${name} ${bio} ${profile.place?.city ?? ''} ${profile.place?.state ?? ''}`)) return 'Leave out phone numbers, links and other apps. Matches chat on Huddle.';
  return undefined;
}

const isPlace = (place: unknown): place is DatingPlace => {
  const one = place as DatingPlace | undefined;
  return !!one && typeof one === 'object' && typeof one.country === 'string' && /^[A-Z]{2}$/.test(one.country)
    && Number.isFinite(one.lat) && Number.isFinite(one.lng) && Math.abs(one.lat) <= 90 && Math.abs(one.lng) <= 180
    && ['city', 'state', 'zip'].every((key) => one[key as 'city'] === undefined || (typeof one[key as 'city'] === 'string' && one[key as 'city']!.length <= 60))
    && typeof one.showsCity === 'boolean';
};
const tidy = (text: unknown, most: number) => (typeof text === 'string' ? text.replace(/[\p{Cc}\p{Cf}]/gu, ' ').replace(/\s+/g, ' ').trim().slice(0, most) || undefined : undefined);
/** About a mile: two decimal places of a degree. */
const roundDegrees = (degrees: number) => Math.round(degrees * 100) / 100;
export const cleanPlace = (place: DatingPlace): DatingPlace => ({
  city: tidy(place.city, 60), state: tidy(place.state, 60), zip: tidy(place.zip, 12), country: place.country,
  lat: roundDegrees(place.lat), lng: roundDegrees(place.lng), showsCity: place.showsCity,
});

/** Miles between two places, as the crow flies. */
export function milesBetween(a: { lat: number; lng: number }, b: { lat: number; lng: number }) {
  const radians = (degrees: number) => (degrees * Math.PI) / 180;
  const dLat = radians(b.lat - a.lat);
  const dLng = radians(b.lng - a.lng);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(radians(a.lat)) * Math.cos(radians(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 3958.8 * 2 * Math.asin(Math.min(1, Math.sqrt(h)));
}
/** Countries that measure distance in miles; everywhere else uses kilometres. */
const milesCountries = new Set(['US', 'GB', 'LR', 'MM']);
/** A distance others may see: rounded, never exact. In the viewer's units. */
export function roughDistance(miles: number, viewerCountry?: string) {
  const useMiles = milesCountries.has(viewerCountry ?? 'US');
  const amount = useMiles ? miles : miles * 1.609;
  const unit = useMiles ? 'mi' : 'km';
  if (amount < 5) return { kind: 'under' as const, amount: 5, unit };
  const step = amount < 20 ? 1 : amount < 100 ? 5 : amount < 500 ? 25 : 100;
  return { kind: 'about' as const, amount: Math.round(amount / step) * step, unit };
}
/** Where someone is, as another person sees it: city (unless hidden) and state, country, and how far, rounded. */
export function placeSeenBy(place: DatingPlace | undefined, viewer: DatingPlace | undefined, viewerCountry?: string) {
  if (!place) return undefined;
  return {
    ...(place.showsCity && place.city && { city: place.city }), ...(place.state && { state: place.state }), country: place.country,
    ...(viewer && { distance: roughDistance(milesBetween(place, viewer), viewerCountry ?? viewer.country) }),
  };
}
export type SeenPlace = ReturnType<typeof placeSeenBy>;

/** A profile as saved: trimmed, and only the fields above. */
export const cleanDatingProfile = (profile: DatingProfile): DatingProfile => ({
  name: profile.name.replace(/[\p{Cc}\p{Cf}]/gu, ' ').replace(/\s+/g, ' ').trim().slice(0, 30),
  age: profile.age, gender: profile.gender, want: profile.want, ageMin: profile.ageMin, ageMax: profile.ageMax, scope: profile.scope,
  country: typeof profile.country === 'string' && /^[A-Z]{2}$/.test(profile.country) ? profile.country : profile.place?.country,
  ...(profile.place && { place: cleanPlace(profile.place) }),
  ...(profile.scope === 'near' && { distance: profile.distance }),
  bio: profile.bio.replace(/[\p{Cc}\p{Cf}]/gu, ' ').replace(/\s+/g, ' ').trim().slice(0, datingBioLength),
  photos: [...profile.photos],
});

/** Whether `a` wants to meet `b`: who they are, their age, and where: nearby within `a`'s distance, in `a`'s country, or anywhere. */
const wants = (a: DatingProfile, b: DatingProfile) => (a.want === 'all' || a.want === b.gender) && b.age >= a.ageMin && b.age <= a.ageMax
  && (a.scope === 'world' || (a.scope === 'near' ? !!a.place && !!b.place && milesBetween(a.place, b.place) <= (a.distance ?? 25)
    : !a.country || a.country === b.country));

/** Two people fit only if each one wants to meet the other. */
export const datingFits = (a: DatingProfile, b: DatingProfile) => wants(a, b) && wants(b, a);

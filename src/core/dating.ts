// Dating in the Live tab: people meet people on short video dates. Both are regular users, 18 and over; no one is
// paid, and there are no paid private calls here. If both tap the heart, they match and get a private chat.
// Shared by the app and Huddle's server, so both check a profile the same way.

export type DatingGender = 'f' | 'm' | 'x';
export type DatingWant = 'f' | 'm' | 'all';
export type DatingScope = 'my' | 'world';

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
  if (!profile || typeof profile !== 'object') return 'Fill in your dating profile.';
  const { name, age, gender, want, ageMin, ageMax, scope, bio, photos } = profile;
  if (typeof name !== 'string' || !name.trim()) return 'Add your first name.';
  if (typeof age !== 'number' || !Number.isInteger(age) || age < datingAges.min) return 'Dating is for people 18 and over.';
  if (age > datingAges.max) return 'Check your age.';
  if (!['f', 'm', 'x'].includes(gender ?? '')) return 'Pick who you are.';
  if (!['f', 'm', 'all'].includes(want ?? '')) return 'Pick who you want to meet.';
  if (!['my', 'world'].includes(scope ?? '')) return 'Pick where to meet people.';
  if (typeof ageMin !== 'number' || typeof ageMax !== 'number' || ageMin < datingAges.min || ageMax > datingAges.max || ageMin > ageMax) return 'Check the age range.';
  if (typeof bio !== 'string' || bio.length > datingBioLength) return 'Keep your bio short.';
  if (!Array.isArray(photos) || photos.length === 0) return 'Add at least one photo.';
  if (photos.length > datingPhotoLimit || !photos.every(isPhotoID) || new Set(photos).size !== photos.length) return 'Add up to 3 photos.';
  if (offApp.test(`${name} ${bio}`)) return 'Leave out phone numbers, links and other apps. Matches chat on Huddle.';
  return undefined;
}

/** A profile as saved: trimmed, and only the fields above. */
export const cleanDatingProfile = (profile: DatingProfile): DatingProfile => ({
  name: profile.name.replace(/[\p{Cc}\p{Cf}]/gu, ' ').replace(/\s+/g, ' ').trim().slice(0, 30),
  age: profile.age, gender: profile.gender, want: profile.want, ageMin: profile.ageMin, ageMax: profile.ageMax, scope: profile.scope,
  country: typeof profile.country === 'string' && /^[A-Z]{2}$/.test(profile.country) ? profile.country : undefined,
  bio: profile.bio.replace(/[\p{Cc}\p{Cf}]/gu, ' ').replace(/\s+/g, ' ').trim().slice(0, datingBioLength),
  photos: [...profile.photos],
});

/** Whether `a` wants to meet `b`: who they are, their age, and their country if `a` stays in their own. */
const wants = (a: DatingProfile, b: DatingProfile) => (a.want === 'all' || a.want === b.gender) && b.age >= a.ageMin && b.age <= a.ageMax
  && (a.scope === 'world' || !a.country || a.country === b.country);

/** Two people fit only if each one wants to meet the other. */
export const datingFits = (a: DatingProfile, b: DatingProfile) => wants(a, b) && wants(b, a);

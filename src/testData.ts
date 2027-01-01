// Whether this copy of Huddle shows test data: the demo friend Alex, sample businesses and their bookings, sample ads,
// and sample places and events when there's no server. On while developing (Expo Go on the Mac); never in the App Store
// or TestFlight build, which is built for release. EXPO_PUBLIC_HUDDLE_TEST_DATA=0 previews the clean app on the Mac,
// and =1 forces it on.
const asked: string | undefined = '0'; // PREVIEW: the clean real-app look. Put back: process.env.EXPO_PUBLIC_HUDDLE_TEST_DATA;
const isDev = typeof __DEV__ !== 'undefined' && __DEV__;

export const hasTestData = asked === '1' || (asked !== '0' && isDev);

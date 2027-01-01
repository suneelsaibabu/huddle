// Notifications on the phone: asks once to allow them, gets this phone's Expo push address for Huddle's server, shows
// alerts while Huddle is open (not for the chat already on screen), and opens the right place when one is tapped.
// Calls ring with Huddle's own sound (assets/sounds/ring.wav, bundled by app.json). Expo Go can't get a push address
// on Android, and gets one only for Expo Go on iPhone, so real notifications come with the TestFlight app.
import Constants from 'expo-constants';
import { Platform } from 'react-native';
import * as Notifications from 'expo-notifications';

export type PushData = { kind?: 'chat' | 'call' | 'missed-call' | 'friends' | 'business' | 'business-inbox' | 'splits'; group?: string; call?: string; page?: string };

/** `isOnScreen` says whether what an alert is about is already showing, so it doesn't pop up over it. */
export function setUpNotifications(isOnScreen: (data: PushData) => boolean) {
  Notifications.setNotificationHandler({
    handleNotification: async (notification) => {
      const data = (notification.request.content.data ?? {}) as PushData;
      // A call shows its own ringing screen while Huddle is open.
      const shows = data.kind !== 'call' && !isOnScreen(data);
      return { shouldShowBanner: shows, shouldShowList: shows, shouldPlaySound: shows, shouldSetBadge: true };
    },
  });
  if (Platform.OS === 'android') {
    // eslint-disable-next-line import/namespace
    void Notifications.setNotificationChannelAsync('messages', { name: 'Messages', importance: Notifications.AndroidImportance.HIGH, sound: 'ting.wav' }).catch(() => {});
    // eslint-disable-next-line import/namespace
    void Notifications.setNotificationChannelAsync('calls', { name: 'Calls', importance: Notifications.AndroidImportance.MAX, sound: 'ring.wav', vibrationPattern: [0, 800, 600, 800] }).catch(() => {});
  }
}

/** Asks to allow notifications (once: the phone remembers the answer) and answers this phone's push address. */
export async function pushAddress(problem?: (why: string) => void): Promise<string | undefined> {
  try {
    const now = await Notifications.getPermissionsAsync();
    const allowed = now.granted || (now.canAskAgain && (await Notifications.requestPermissionsAsync()).granted);
    if (!allowed) { problem?.(now.canAskAgain ? 'said no' : 'turned off'); return undefined; }
    const projectId = (Constants.expoConfig?.extra as { eas?: { projectId?: string } } | undefined)?.eas?.projectId;
    return (await Notifications.getExpoPushTokenAsync(projectId ? { projectId } : undefined)).data;
  } catch (error) { problem?.(`no address: ${error instanceof Error ? error.message : String(error)}`); return undefined; }
}

/** Calls `open` when a notification is tapped, including the one that opened Huddle. Answers a way to stop. */
export function onNotificationTap(open: (data: PushData) => void) {
  const seen = new Set<string>();
  const handle = (response: Notifications.NotificationResponse | null) => {
    if (!response || seen.has(response.notification.request.identifier)) return;
    seen.add(response.notification.request.identifier);
    open((response.notification.request.content.data ?? {}) as PushData);
  };
  void Notifications.getLastNotificationResponseAsync().then(handle).catch(() => {});
  const listener = Notifications.addNotificationResponseReceivedListener(handle);
  return () => listener.remove();
}

/** The number on Huddle's icon. */
export const setBadge = (count: number) => { void Notifications.setBadgeCountAsync(Math.max(0, count)).catch(() => {}); };

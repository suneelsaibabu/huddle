// The web preview has no push notifications.
import type { PushData } from './push';
export type { PushData };
export function setUpNotifications(_isOnScreen: (data: PushData) => boolean) {}
export async function pushAddress(_problem?: (why: string) => void): Promise<string | undefined> { return undefined; }
export function onNotificationTap(_open: (data: PushData) => void) { return () => {}; }
export const setBadge = (_count: number) => {};

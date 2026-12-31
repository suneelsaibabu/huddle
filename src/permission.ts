// When Huddle needs something the phone guards (mic, camera, location, contacts) and the person turned it off before,
// the phone won't ask again: this opens Huddle's own page in the phone's Settings so they can turn it on there.
import { Linking, Platform } from 'react-native';

type Answer = { granted?: boolean; status?: string; canAskAgain?: boolean };

/** Runs the phone's ask; if it's blocked for good, opens Huddle's Settings page too. Answers whether it's allowed. */
export async function askPermission(ask: () => Promise<Answer>): Promise<boolean> {
  const answer = await ask();
  const isAllowed = answer.granted ?? answer.status === 'granted';
  if (!isAllowed && answer.canAskAgain === false && Platform.OS !== 'web') void Linking.openSettings().catch(() => {});
  return isAllowed;
}

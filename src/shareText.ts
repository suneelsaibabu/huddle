import { Platform, Share } from 'react-native';

/** Hands text to another app the person picks, such as WhatsApp or Messages. A web page can only copy it. */
export async function shareText(message: string): Promise<'sent' | 'copied' | 'closed' | 'failed'> {
  try {
    if (Platform.OS === 'web') {
      await navigator.clipboard.writeText(message);
      return 'copied';
    }
    const { action } = await Share.share({ message });
    return action === Share.dismissedAction ? 'closed' : 'sent';
  } catch {
    return 'failed';
  }
}

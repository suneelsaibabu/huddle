// Your contacts, for finding friends on Huddle. Asked only when you tap Find friends in my contacts. Each number is
// turned into a SHA-256 hash on the phone; only the hashes go to Huddle's server, which keeps none of them. Names
// stay on the phone.
import * as Contacts from 'expo-contacts/legacy';
import * as Crypto from 'expo-crypto';
import { Platform } from 'react-native';
import { fullNumber } from './core/friends.ts';
import { askPermission } from './permission.ts';

export type PhoneContact = { name: string; phone: string; hash: string };

export const hashOfNumber = (phone: string) => Crypto.digestStringAsync(Crypto.CryptoDigestAlgorithm.SHA256, phone);

/** Reads the contacts after asking. Answers 'denied' when the person said no. */
export async function readContacts(myCode: string, asks = true): Promise<PhoneContact[] | 'denied'> {
  if (Platform.OS === 'web') return [];
  // Without `asks`, only when the person already said yes: never a surprise question.
  const isAllowed = asks ? await askPermission(() => Contacts.requestPermissionsAsync()) : (await Contacts.getPermissionsAsync()).status === 'granted';
  if (!isAllowed) return 'denied';
  const { data } = await Contacts.getContactsAsync({ fields: [Contacts.Fields.PhoneNumbers, Contacts.Fields.Name] });
  const seen = new Set<string>();
  const list: { name: string; phone: string }[] = [];
  for (const contact of data) {
    for (const number of contact.phoneNumbers ?? []) {
      const phone = fullNumber(number.number ?? number.digits ?? '', myCode);
      if (!phone || seen.has(phone)) continue;
      seen.add(phone);
      list.push({ name: contact.name || phone, phone });
    }
  }
  const hashed = await Promise.all(list.slice(0, 3000).map(async (one) => ({ ...one, hash: await hashOfNumber(one.phone) })));
  return hashed.sort((a, b) => a.name.localeCompare(b.name));
}

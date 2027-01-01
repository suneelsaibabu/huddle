// One Huddle profile across the whole app. The name and photo set at sign-up (and changed on the You tab) are the
// public ones: this sends them to Huddle's server whenever they change, with the rest of the profile (about,
// interests, languages, city, who can see it) kept as it is there. The phone number never leaves the phone here.
import { app } from './appModel.ts';
import { hasPhotoFile, photoURI, savePhotoFrom } from './postMedia.ts';
import { load, save, serverURL } from './storage.ts';

export type PublicProfile = { name: string; bio: string; city?: string; country?: string; interests: string[]; languages: string[]; visibility: 'everyone' | 'followers' | 'me'; photo?: string };
type SentPhoto = { file: string; id: string };

let running: Promise<string | undefined> | undefined;
let again: Partial<PublicProfile> | undefined;

/** Sends the profile, with `changes`, and the sign-up name and photo. Returns why it couldn't, if it couldn't. */
export function syncPublicProfile(changes?: Partial<PublicProfile>): Promise<string | undefined> {
  if (running) { again = { ...again, ...changes }; return running; }
  running = send(changes).finally(() => {
    running = undefined;
    if (again) { const next = again; again = undefined; void syncPublicProfile(next); }
  });
  return running;
}

async function send(changes?: Partial<PublicProfile>): Promise<string | undefined> {
  const me = app.profile;
  if (!me || !serverURL || !app.aiServer) return 'Profiles need Huddle’s server, which isn’t connected right now.';
  void sendChatPhoto();
  const { talkFetch } = await import('./screens/MovieTalk.tsx');
  try {
    const answer = (await (await talkFetch('people/me?peek=1')).json()) as { profile: PublicProfile | null };
    const now = answer.profile ?? { name: me.name, bio: '', interests: [], languages: [], country: me.country, visibility: 'everyone' as const };
    // On a new phone or a new install the picture's file is gone, but Huddle's server still has it: bring it back.
    if ((!me.photo || !hasPhotoFile(me.photo)) && now.photo) {
      const { talkURL } = await import('./screens/MovieTalk.tsx');
      const name = await savePhotoFrom(talkURL(`people/photo/${now.photo}`), { authorization: `Bearer ${await app.aiServer.talkPass(false)}` }).catch(() => undefined);
      if (name) { save('huddle.publicPhoto2', { file: name, id: now.photo }); app.setProfilePhoto(name); return undefined; }
    }
    // The photo: sent again only when it's a new one, or the server no longer has the one sent before.
    let photo: string | undefined;
    if (me.photo) {
      const sent = await load<SentPhoto>('huddle.publicPhoto2');
      photo = sent?.file === me.photo && sent.id === now.photo ? sent.id : await sendPhoto(me.photo, talkFetch);
    }
    const next: PublicProfile = { ...now, ...changes, name: me.name, photo };
    if (!changes && JSON.stringify({ ...now, photo: now.photo }) === JSON.stringify(next)) return undefined;
    const response = await talkFetch('people/me', { method: 'POST', body: JSON.stringify(next) });
    if (!response.ok) return ((await response.json()) as { error?: string }).error ?? 'Something went wrong. Try again.';
    return undefined;
  } catch {
    return 'Something went wrong. Try again.';
  }
}

async function sendPhoto(file: string, talkFetch: (path: string, init?: RequestInit) => Promise<Response>) {
  try {
    const { manipulateAsync, SaveFormat } = await import('expo-image-manipulator');
    // Sharp enough to open full screen: about 1080 px, smaller only if the server's 400 KB limit needs it.
    let made: { base64?: string } = {};
    for (const [size, compress] of [[1080, 0.8], [1080, 0.65], [900, 0.6]] as const) {
      made = await manipulateAsync(photoURI(file), [{ resize: { width: size } }], { compress, format: SaveFormat.JPEG, base64: true });
      if (made.base64 && made.base64.length <= 500_000) break;
    }
    if (!made.base64 || made.base64.length > 500_000) return undefined;
    const answer = (await (await talkFetch('people/photo', { method: 'POST', body: JSON.stringify({ image: made.base64 }) })).json()) as { photo?: string };
    if (answer.photo) save('huddle.publicPhoto2', { file, id: answer.photo });
    return answer.photo;
  } catch {
    return undefined;
  }
}

/** A small copy of your picture for your chats, so friends see it in Chats, the chat, group members and calls. */
async function sendChatPhoto() {
  const me = app.profile;
  if (!me || !app.aiServer) return;
  const file = me.photo && hasPhotoFile(me.photo) ? me.photo : undefined;
  const sent = await load<string>('huddle.chatPhoto2');
  if ((sent ?? '') === (file ?? '')) return;
  try {
    if (!file) { await app.aiServer.setMyPhoto(null); save('huddle.chatPhoto2', undefined); return; }
    const { manipulateAsync, SaveFormat } = await import('expo-image-manipulator');
    const made = await manipulateAsync(photoURI(file), [{ resize: { width: 240 } }], { compress: 0.6, format: SaveFormat.JPEG, base64: true });
    if (!made.base64) return;
    // A sharp copy too, about 1080 px, opened only when someone taps your picture.
    let full: string | undefined;
    for (const [size, compress] of [[1080, 0.75], [900, 0.6], [720, 0.55]] as const) {
      const big = await manipulateAsync(photoURI(file), [{ resize: { width: size } }], { compress, format: SaveFormat.JPEG, base64: true });
      if (big.base64 && big.base64.length <= 420_000) { full = big.base64; break; }
    }
    await app.aiServer.setMyPhoto(made.base64, full);
    save('huddle.chatPhoto2', file);
  } catch { /* tried again next time the profile is sent */ }
}

// Push notifications: a friend's message, a group message, a call ringing, a friend request, a business answering.
// Each phone gives its Expo push address after it's allowed to show notifications; the server keeps it with the person
// and sends through Expo's free push service, which hands them to Apple and Google. Only the words of the alert go,
// and none at all with "Hide previews" on: then it's only who it's from. Addresses Apple or Google say are gone are dropped.
import { existsSync, readFileSync, renameSync, writeFileSync } from 'node:fs';

/** Expo push addresses look like ExponentPushToken[…]. */
export const pushTokenRule = /^(Exponent|Expo)PushToken\[[A-Za-z0-9_-]{10,200}\]$/;
/** Phones a person can have notifications on, such as a phone and an iPad. */
const mostPhones = 5;
/** Expo takes up to 100 alerts a request. */
const perRequest = 100;
/** The few words the server itself writes in an alert, in each language Huddle speaks. */
const words = {
  'New message': { te: 'కొత్త సందేశం', hi: 'नया संदेश', es: 'Mensaje nuevo', it: 'Nuovo messaggio' },
  Photo: { te: 'ఫోటో', hi: 'फ़ोटो', es: 'Foto', it: 'Foto' },
  File: { te: 'ఫైల్', hi: 'फ़ाइल', es: 'Archivo', it: 'File' },
  'Incoming voice call': { te: 'వాయిస్ కాల్ వస్తోంది', hi: 'वॉइस कॉल आ रही है', es: 'Llamada de voz entrante', it: 'Chiamata vocale in arrivo' },
  'Incoming video call': { te: 'వీడియో కాల్ వస్తోంది', hi: 'वीडियो कॉल आ रही है', es: 'Videollamada entrante', it: 'Videochiamata in arrivo' },
  'Group voice call': { te: 'గ్రూప్ వాయిస్ కాల్', hi: 'ग्रुप वॉइस कॉल', es: 'Llamada de voz de grupo', it: 'Chiamata vocale di gruppo' },
  'Group video call': { te: 'గ్రూప్ వీడియో కాల్', hi: 'ग्रुप वीडियो कॉल', es: 'Videollamada de grupo', it: 'Videochiamata di gruppo' },
  'Missed voice call': { te: 'మిస్డ్ వాయిస్ కాల్', hi: 'मिस्ड वॉइस कॉल', es: 'Llamada de voz perdida', it: 'Chiamata vocale persa' },
  'Missed video call': { te: 'మిస్డ్ వీడియో కాల్', hi: 'मिस्ड वीडियो कॉल', es: 'Videollamada perdida', it: 'Videochiamata persa' },
  Reminder: { te: 'రిమైండర్', hi: 'रिमाइंडर', es: 'Recordatorio', it: 'Promemoria' },
  'Sent to': { te: 'పంపబడింది:', hi: 'भेजा गया:', es: 'Enviado a', it: 'Inviato a' },
  'Friend request': { te: 'స్నేహ అభ్యర్థన', hi: 'दोस्ती का अनुरोध', es: 'Solicitud de amistad', it: 'Richiesta di amicizia' },
  'wants to be friends on Huddle': { te: 'Huddleలో మీతో స్నేహం చేయాలనుకుంటున్నారు', hi: 'Huddle पर आपसे दोस्ती करना चाहते हैं', es: 'quiere ser tu amigo en Huddle', it: 'vuole essere tuo amico su Huddle' },
  'accepted your friend request': { te: 'మీ స్నేహ అభ్యర్థనను అంగీకరించారు', hi: 'ने आपका दोस्ती का अनुरोध स्वीकार किया', es: 'aceptó tu solicitud de amistad', it: 'ha accettato la tua richiesta di amicizia' },
};
/** One of the words above in a person's language, or English. */
export const said = (text, language) => words[text]?.[language] ?? text;
const clean = (value, length) => (typeof value === 'string' ? value.replace(/[\u0000-\u001f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, length) : '');

/**
 * `send(ids, alert)`: alert is { title, body, data, kind, sound, badgeOf }. `kind` is 'call' for a ringing call
 * (the ring sound, on time even in Focus where allowed), else a message. `badgeOf(id)` gives that person's unread chats.
 */
export function makePush({ file, now = Date.now, fetcher = fetch, log = console.error } = {}) {
  const saved = file && existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')) : { people: {} };
  let timer;
  const changed = () => {
    if (!file || timer) return;
    timer = setTimeout(() => { timer = undefined; writeFileSync(`${file}.tmp`, JSON.stringify(saved)); renameSync(`${file}.tmp`, file); }, 300);
    timer.unref?.();
  };
  const dropToken = (token) => {
    for (const person of Object.values(saved.people)) person.phones = person.phones.filter((one) => one.token !== token);
    changed();
  };
  /** Sends alerts in batches of 100, and forgets phones that no longer take them. */
  const deliver = async (messages) => {
    for (let at = 0; at < messages.length; at += perRequest) {
      const batch = messages.slice(at, at + perRequest);
      try {
        const response = await fetcher('https://exp.host/--/api/v2/push/send', {
          method: 'POST', headers: { 'content-type': 'application/json', accept: 'application/json' }, body: JSON.stringify(batch), signal: AbortSignal.timeout(15_000),
        });
        const answer = await response.json().catch(() => ({}));
        (answer.data ?? []).forEach((result, index) => { if (result?.details?.error === 'DeviceNotRegistered') dropToken(batch[index].to); });
        if (!response.ok) log(`Push: Expo answered ${response.status}`);
      } catch (error) { log(`Push: ${error.message}`); }
    }
  };
  return {
    /** Keeps this phone's push address, and whether to hide what messages say. */
    register(id, body) {
      const token = clean(body?.token, 260);
      if (!pushTokenRule.test(token)) return { problem: 'request' };
      // One address belongs to one person: signing in as someone else on the same phone moves it.
      for (const [other, person] of Object.entries(saved.people)) if (other !== id) person.phones = person.phones.filter((one) => one.token !== token);
      const person = (saved.people[id] ??= { phones: [] });
      person.phones = [{ token, at: now() }, ...person.phones.filter((one) => one.token !== token)].slice(0, mostPhones);
      console.log(`Notifications: a phone checked in (${person.phones.length} for this person).`);
      if (typeof body?.hidesPreviews === 'boolean') person.hidesPreviews = body.hidesPreviews;
      if (/^[a-z]{2}$/.test(body?.language ?? '')) person.language = body.language;
      changed();
      log?.(`Notifications: a phone turned them on (${Object.values(saved.people).filter((one) => one.phones.length).length} people with notifications).`);
      return { ok: true };
    },
    /** This phone stops getting notifications, such as on signing out. */
    unregister(id, body) {
      const person = saved.people[id];
      const token = clean(body?.token, 260);
      if (person) { person.phones = person.phones.filter((one) => one.token !== token); changed(); }
      return { ok: true };
    },
    /** Deleting the account forgets every phone. */
    forget(id) { delete saved.people[id]; changed(); },
    hasPhones: (id) => !!saved.people[id]?.phones.length,
    /** Sends one alert to each person's phones. Answers when Expo has them; it never throws. */
    /** `title` and `body` can be functions of the person's language, for words the server writes. */
    async send(ids, { title, body, data = {}, kind = 'message', badgeOf }) {
      const messages = [];
      for (const id of new Set(ids)) {
        const person = saved.people[id];
        if (!person?.phones.length) continue;
        const isCall = kind === 'call';
        // With Hide previews, only who it's from: never the words.
        const inTheirs = (value) => (typeof value === 'function' ? value(person.language ?? 'en') : value);
        const text = person.hidesPreviews && !isCall ? said('New message', person.language) : clean(inTheirs(body), 180);
        const badge = badgeOf?.(id);
        for (const phone of person.phones) {
          // A call that stopped ringing: a silent note that takes Android's call notification away. No words, no sound.
          if (kind === 'call-ended') { messages.push({ to: phone.token, data, priority: 'high', ttl: 60, _contentAvailable: true }); continue; }
          messages.push({
            to: phone.token, title: clean(inTheirs(title), 80), body: text, data, priority: 'high',
            sound: isCall ? 'ring.wav' : 'ting.wav', ...(Number.isInteger(badge) && { badge }),
            // Android: calls ring on their own channel; an unanswered call is gone after 45 seconds.
            channelId: isCall ? 'calls' : 'messages', ...(isCall && { ttl: 45, interruptionLevel: 'time-sensitive' }),
          });
        }
      }
      if (messages.length) await deliver(messages);
      return { sent: messages.length };
    },
  };
}

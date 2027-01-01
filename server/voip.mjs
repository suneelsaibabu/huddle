// Huddle calls ring like phone calls on iPhone: a VoIP push straight to Apple (APNs), which wakes Huddle even when it is
// closed or the phone is locked, and Huddle shows iPhone's own call screen (CallKit) with the ringtone.
// Needs APNS_KEY_ID, APNS_TEAM_ID, APNS_KEY_FILE (the .p8 key from Apple) and APNS_TOPIC (the app id + ".voip").
import { createPrivateKey, sign } from 'node:crypto';
import { existsSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { connect } from 'node:http2';

const tokenRule = /^[0-9a-f]{64,200}$/;
const mostPhones = 5;
const hosts = { production: 'https://api.push.apple.com', sandbox: 'https://api.sandbox.push.apple.com' };

const base64url = (value) => Buffer.from(value).toString('base64url');

/** The signed pass Apple asks for, made again every 50 minutes (Apple takes one up to an hour old). */
export function apnsPass({ keyID, teamID, key, at }) {
  const head = base64url(JSON.stringify({ alg: 'ES256', kid: keyID }));
  const claims = base64url(JSON.stringify({ iss: teamID, iat: Math.floor(at / 1000) }));
  const signature = sign('sha256', Buffer.from(`${head}.${claims}`), { key, dsaEncoding: 'ieee-p1363' }).toString('base64url');
  return `${head}.${claims}.${signature}`;
}

/** Sends one push to Apple over HTTP/2. Answers Apple's status and reason. */
const http2Send = (host, path, headers, body) => new Promise((resolve) => {
  const session = connect(host);
  const done = (answer) => { session.close(); resolve(answer); };
  session.on('error', (error) => done({ status: 0, reason: error.message }));
  session.setTimeout(15_000, () => { session.destroy(); resolve({ status: 0, reason: 'timeout' }); });
  const request = session.request({ ':method': 'POST', ':path': path, ...headers });
  let status = 0;
  let text = '';
  request.on('response', (head) => { status = head[':status']; });
  request.setEncoding('utf8');
  request.on('data', (chunk) => { text += chunk; });
  request.on('end', () => { let reason; try { reason = JSON.parse(text).reason; } catch { /* no words */ } done({ status, reason }); });
  request.on('error', (error) => done({ status: 0, reason: error.message }));
  request.end(body);
});

export function makeVoip({ file, keyID, teamID, keyFile, topic, now = Date.now, send = http2Send, log = console.error } = {}) {
  let key;
  try { if (keyID && teamID && keyFile && topic && existsSync(keyFile)) key = createPrivateKey(readFileSync(keyFile)); } catch (error) { log(`Call ringing: the APNs key couldn't be read (${error.message}).`); }
  const saved = file && existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')) : { people: {} };
  const save = () => { if (!file) return; writeFileSync(`${file}.tmp`, JSON.stringify(saved)); renameSync(`${file}.tmp`, file); };
  let pass;
  const passNow = () => {
    if (!pass || now() - pass.at > 50 * 60_000) pass = { at: now(), value: apnsPass({ keyID, teamID, key, at: now() }) };
    return pass.value;
  };
  /** One push to one phone. A phone from a test build answers only on Apple's sandbox, so that is tried next, and remembered. */
  const push = async (phone, payload) => {
    const body = JSON.stringify(payload);
    const headers = { authorization: `bearer ${passNow()}`, 'apns-push-type': 'voip', 'apns-topic': topic, 'apns-priority': '10', 'apns-expiration': String(Math.floor(now() / 1000) + 30) };
    let answer = await send(hosts[phone.isSandbox ? 'sandbox' : 'production'], `/3/device/${phone.token}`, headers, body);
    if (answer.status === 400 && answer.reason === 'BadDeviceToken') {
      phone.isSandbox = !phone.isSandbox;
      answer = await send(hosts[phone.isSandbox ? 'sandbox' : 'production'], `/3/device/${phone.token}`, headers, body);
      save();
    }
    return answer;
  };
  return {
    isOn: !!key,
    /** Keeps this phone's VoIP address. One address belongs to one person. */
    register(id, body) {
      const token = typeof body?.token === 'string' ? body.token.toLowerCase() : '';
      if (!tokenRule.test(token)) return { problem: 'request' };
      for (const [other, person] of Object.entries(saved.people)) if (other !== id) person.phones = person.phones.filter((one) => one.token !== token);
      const person = (saved.people[id] ??= { phones: [] });
      const known = person.phones.find((one) => one.token === token);
      person.phones = [{ token, at: now(), ...(known?.isSandbox && { isSandbox: true }) }, ...person.phones.filter((one) => one.token !== token)].slice(0, mostPhones);
      save();
      log(`Call ringing: an iPhone checked in (${known ? 'known' : 'new'}, ${person.phones.length} for this person).`);
      return { ok: true };
    },
    unregister(id, body) {
      const person = saved.people[id];
      if (person) { person.phones = person.phones.filter((one) => one.token !== body?.token); save(); }
      return { ok: true };
    },
    forget(id) { delete saved.people[id]; save(); },
    /** Whether a call to this person can ring as a phone call. */
    canRing: (id) => !!key && !!saved.people[id]?.phones.length,
    /** Rings, or with `ended`, stops the ringing on every phone of theirs. Never throws. */
    async ring(id, { callID, name, isVideo, ended = false }) {
      const person = saved.people[id];
      if (!key || !person?.phones.length) return { sent: 0 };
      let sent = 0;
      for (const phone of [...person.phones]) {
        const answer = await push(phone, { callID, name, isVideo: !!isVideo, ...(ended && { ended: true }) });
        if (answer.status === 200) sent += 1;
        else if (answer.status === 410 || (answer.status === 400 && answer.reason === 'BadDeviceToken')) { person.phones = person.phones.filter((one) => one !== phone); save(); log(`Call ringing: Apple said an iPhone's address no longer works (${answer.status} ${answer.reason ?? ''}), so it was removed.`); }
        else log(`Call ringing: Apple answered ${answer.status} ${answer.reason ?? ''}`.trim());
      }
      if (!ended) log(`Call ringing: sent to ${sent} of ${person.phones.length} iPhones.`);
      return { sent };
    },
  };
}

// Sign-in codes by text message, through Twilio Verify: Twilio sends the 6-digit code and checks it, so the code is
// never on the phone or in Huddle's files. Without Twilio keys (testing on the Mac), the server makes a test code
// and shows it on the phone; numbers checked that way are marked as test numbers.
const twilio = 'https://verify.twilio.com/v2/Services';

export function makeSMS({ accountSid, authToken, serviceSid, allowsTestCodes = true, fetcher = fetch, now = Date.now } = {}) {
  const isReal = !!(accountSid && authToken && serviceSid);
  const testCodes = new Map();
  const post = async (path, fields) => {
    const answer = await fetcher(`${twilio}/${serviceSid}/${path}`, {
      method: 'POST',
      headers: { authorization: `Basic ${Buffer.from(`${accountSid}:${authToken}`).toString('base64')}`, 'content-type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams(fields).toString(),
    });
    const json = await answer.json().catch(() => ({}));
    if (!answer.ok) throw Object.assign(new Error('sms'), { status: answer.status, twilioCode: json.code });
    return json;
  };
  return {
    isReal,
    /** Texts a code to the number. Without Twilio, answers a test code to show on screen. */
    async send(phone) {
      if (isReal) { await post('Verifications', { To: phone, Channel: 'sms' }); return {}; }
      // The real server never shows a code on screen: without Twilio, signing in is closed.
      if (!allowsTestCodes) throw new Error('sms-not-set-up');
      const code = String(Math.floor(Math.random() * 1_000_000)).padStart(6, '0');
      testCodes.set(phone, { code, until: now() + 10 * 60_000, tries: 0 });
      return { testCode: code };
    },
    /** True when the code is right for that number. */
    async check(phone, code) {
      if (isReal) {
        try { return (await post('VerificationCheck', { To: phone, Code: code })).status === 'approved'; } catch (error) { if (error.status === 404) return false; throw error; }
      }
      if (!allowsTestCodes) return false;
      const sent = testCodes.get(phone);
      if (!sent || sent.until < now() || sent.tries >= 5) return false;
      sent.tries += 1;
      if (sent.code !== code) return false;
      testCodes.delete(phone);
      return true;
    },
  };
}

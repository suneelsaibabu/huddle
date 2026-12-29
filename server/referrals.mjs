// Invite rewards. A friend joins with someone's code; when the friend makes their first purchase in Huddle, both get
// $3 Huddle credit, spent inside Huddle on Live coins, Plus or promotions. Not cash. Codes are checked here, on the
// server: not your own, one code per person, and only before your first purchase. Kept in a file across restarts.
// People are known by their phone's pass, hashed the same way as the AI server does, so Live and ads agree.
import { createHash, randomBytes } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';

export const rewardCents = 300;
const idOf = (pass) => createHash('sha256').update(pass).digest('hex');
const isPass = (pass) => typeof pass === 'string' && pass.length >= 20 && pass.length <= 200;

export function makeReferrals({ file, now = Date.now } = {}) {
  let saved = { secret: randomBytes(24).toString('hex'), people: {}, codes: {}, totals: { used: 0, rewarded: 0, given: 0, spent: 0 } };
  if (file && existsSync(file)) { try { saved = { ...saved, ...JSON.parse(readFileSync(file, 'utf8')) }; } catch { /* starts again */ } }
  let isDirty = false;
  const save = () => {
    if (!file || !isDirty) return;
    isDirty = false;
    mkdirSync(dirname(file), { recursive: true });
    writeFileSync(`${file}.new`, JSON.stringify(saved));
    renameSync(`${file}.new`, file);
  };
  const timer = file ? setInterval(save, 15_000) : undefined;
  timer?.unref?.();
  const changed = () => { isDirty = true; if (!file) return; };

  /** The person's record, made with their code the first time: HU and six letters or numbers. */
  const personOf = (id) => {
    let one = saved.people[id];
    if (!one) {
      let code;
      for (let salt = 0; !code || saved.codes[code]; salt += 1) {
        const hash = createHash('sha256').update(`${saved.secret}|${id}|${salt}`).digest();
        code = `HU${[...hash.subarray(0, 6)].map((byte) => 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'[byte % 32]).join('')}`;
      }
      one = { code, credit: 0, earned: 0, friends: 0, rewardedFriends: 0 };
      saved.people[id] = one;
      saved.codes[code] = id;
      changed();
    }
    return one;
  };
  const view = (one) => ({ code: one.code, credit: one.credit, earned: one.earned, friends: one.friends, rewardedFriends: one.rewardedFriends,
    ...(one.invitedBy && { usedCode: true, isRewarded: !!one.isRewarded }), hasPaid: !!one.firstPaidAt, reward: rewardCents });

  return {
    /** Deletes the account's invite code and credit. Totals stay, with no link to anyone. */
    forget(id) { const one = saved.people[id]; if (!one) return; delete saved.codes[one.code]; delete saved.people[id]; changed(); },
    /** The person's code, credit and how their invites are doing. `id` is the AI server's id for the phone. */
    mine(id) { return view(personOf(id)); },
    /** Uses a friend's code. Works once, before the first purchase, and never your own code. */
    use(id, typed) {
      const one = personOf(id);
      const code = String(typed ?? '').trim().toUpperCase().replace(/[^A-Z0-9]/g, '');
      const friend = saved.codes[code];
      if (!/^HU[A-Z0-9]{6}$/.test(code) || !friend) return { problem: 'no-code' };
      if (friend === id) return { problem: 'own-code' };
      if (one.invitedBy) return { problem: 'used' };
      if (one.firstPaidAt) return { problem: 'paid' };
      // Two people can't each use the other's code.
      if (saved.people[friend]?.invitedBy === id) return { problem: 'each-other' };
      one.invitedBy = friend;
      saved.people[friend].friends += 1;
      saved.totals.used += 1;
      changed();
      return view(one);
    },
    /**
     * A purchase went through, `cents` of it paid with money (not credit). On the person's first one, they and the
     * friend who invited them each get $3 credit, once.
     */
    purchased(id, cents) {
      const one = personOf(id);
      if (!(cents > 0) || one.firstPaidAt) return view(one);
      one.firstPaidAt = now();
      const friend = one.invitedBy && saved.people[one.invitedBy];
      if (friend && !one.isRewarded) {
        one.isRewarded = true;
        one.credit += rewardCents; one.earned += rewardCents;
        friend.credit += rewardCents; friend.earned += rewardCents; friend.rewardedFriends += 1;
        saved.totals.rewarded += 1;
        saved.totals.given += 2 * rewardCents;
      }
      changed();
      return view(one);
    },
    /** Takes up to `cents` from the person's credit, for something they're buying; answers how much was taken. */
    spend(id, cents) {
      const one = personOf(id);
      const taken = Math.max(0, Math.min(one.credit, Math.floor(cents)));
      if (!taken) return 0;
      one.credit -= taken;
      saved.totals.spent += taken;
      changed();
      return taken;
    },
    /** Puts credit back when what it paid for didn't go through. */
    refund(id, cents) { if (cents > 0) { personOf(id).credit += cents; saved.totals.spent -= cents; changed(); } },
    /** For the owner's dashboard. */
    report() { return { ...saved.totals, people: Object.keys(saved.people).length, credit: Object.values(saved.people).reduce((sum, one) => sum + one.credit, 0) }; },
    /** The same id for a phone's pass, for Live, which knows the pass but not the AI server's id. */
    idOfPass: (pass) => (isPass(pass) ? idOf(pass) : undefined),
    save,
  };
}

// How Huddle is used, for its owner: people a day, week and month, new people and how many come back, which features
// they use, and money from each paid feature. Only totals: no names, numbers, chats or places. A phone is counted with
// a code that changes every day (and one each week and month), made from a secret only this server knows, so no one
// can be followed. Phones send counts only while "Help improve Huddle" is on. Kept in a file across restarts.
import { createHash, randomBytes } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';

/** What phones may count. Anything else is ignored. */
export const features = [
  'chats', 'messages', 'groups', 'calls', 'askAI', 'aiInChat', 'status', 'statusPost', 'reviews', 'dealOpen', 'live', 'liveStart', 'liveWatch', 'liveGift', 'livePrivatePaid',
  'charityGift', 'starLive', 'liveConnect', 'businesses', 'businessChat', 'booking', 'seatBooking', 'businessPage', 'promotion', 'followerPost', 'cineChat', 'dating', 'docs', 'polls', 'location',
];
/** Paid things, counted in cents. Test purchases until real payments are on. */
export const products = ['coins', 'businessPlan', 'promotion', 'callMinutes', 'locationPlan', 'plus', 'liveTicket', 'huddlePlus', 'other'];
export const fewest = 10;
const keepDays = 120;
const day = 86_400_000;
const dayOf = (at) => new Date(at).toISOString().slice(0, 10);
const weekOf = (at) => { const date = new Date(at); date.setUTCDate(date.getUTCDate() - ((date.getUTCDay() + 6) % 7)); return dayOf(date.getTime()); };

export function makeUsage({ file, now = Date.now } = {}) {
  let saved = { secret: randomBytes(24).toString('hex'), days: {}, weeks: {}, months: {} };
  if (file && existsSync(file)) { try { saved = { ...saved, ...JSON.parse(readFileSync(file, 'utf8')) }; } catch { /* starts again */ } }
  let isDirty = false;
  const save = () => {
    if (!file || !isDirty) return;
    isDirty = false;
    mkdirSync(dirname(file), { recursive: true });
    writeFileSync(`${file}.new`, JSON.stringify(saved));
    renameSync(`${file}.new`, file);
  };
  const timer = file ? setInterval(save, 30_000) : undefined;
  timer?.unref?.();
  const codeOf = (...parts) => createHash('sha256').update([saved.secret, ...parts].join('|')).digest('base64url').slice(0, 12);
  /** Past days keep only their counts: the codes are dropped, so no one can be matched across them. */
  const tidy = () => {
    const today = dayOf(now());
    for (const [date, one] of Object.entries(saved.days)) {
      if (date < dayOf(now() - keepDays * day)) { delete saved.days[date]; continue; }
      if (date === today || !Array.isArray(one.people)) continue;
      one.active = one.people.length;
      one.people = undefined;
      for (const feature of Object.values(one.features)) { feature.users = feature.people?.length ?? feature.users ?? 0; feature.people = undefined; }
      for (const [since, codes] of Object.entries(one.cohorts ?? {})) one.cohorts[since] = Array.isArray(codes) ? codes.length : codes;
    }
    for (const [key, bucket] of [...Object.entries(saved.weeks), ...Object.entries(saved.months)]) {
      if (key !== weekOf(now()) && key !== today.slice(0, 7) && Array.isArray(bucket.people)) { bucket.active = bucket.people.length; bucket.people = undefined; }
    }
  };
  const add = (list, code) => { if (Array.isArray(list) && !list.includes(code) && list.length < 200_000) list.push(code); };

  return {
    /**
     * What one phone did since it last sent: counts of features, money spent by product, and the day it first opened
     * Huddle (for how many come back). `isNew` once, on its first day.
     */
    record(phone, body) {
      const at = now();
      const date = dayOf(at);
      if (!saved.days[date]) tidy();
      const today = (saved.days[date] ??= { people: [], new: 0, features: {}, money: {}, cohorts: {} });
      const person = codeOf('day', date, phone);
      // Counts from Huddle's own server, such as a live starting, add to totals but not to people.
      const isQuiet = body?.quiet === true;
      if (!isQuiet) add(today.people, person);
      if (!isQuiet) add((saved.weeks[weekOf(at)] ??= { people: [] }).people, codeOf('week', weekOf(at), phone));
      if (!isQuiet) add((saved.months[date.slice(0, 7)] ??= { people: [] }).people, codeOf('month', date.slice(0, 7), phone));
      const since = /^\d{4}-\d{2}-\d{2}$/.test(body?.since ?? '') && body.since <= date ? body.since : undefined;
      if (since) add((today.cohorts[since] ??= []), person);
      if (body?.isNew === true && since === date && !today.newPeople?.includes(person)) { (today.newPeople ??= []).push(person); today.new += 1; }
      // The country the person picked (two letters), counted once a day, for people and money by country.
      const country = typeof body?.country === 'string' && /^[A-Z]{2}$/.test(body.country) ? body.country : undefined;
      if (country && !isQuiet) add(((today.countries ??= {})[country] ??= []), person);
      const isNewToday = !!today.newPeople?.includes(person);
      for (const [name, count] of Object.entries(body?.events ?? {})) {
        if (!features.includes(name) || !Number.isInteger(count) || count < 1) continue;
        const feature = (today.features[name] ??= { count: 0, people: [] });
        feature.count += Math.min(count, 500);
        if (!isQuiet) add(feature.people, person);
        // What new people do on their first day, for where people drop off.
        if (isNewToday && !isQuiet) add(((today.firstDay ??= {})[name] ??= []), person);
      }
      for (const paid of Array.isArray(body?.money) ? body.money.slice(0, 20) : []) {
        const kind = products.includes(paid?.kind) ? paid.kind : undefined;
        const cents = Number.isInteger(paid?.cents) && paid.cents > 0 && paid.cents <= 100_000 ? paid.cents : 0;
        if (!kind || !cents) continue;
        const total = (today.money[kind] ??= { cents: 0, count: 0, isTest: true });
        total.cents += cents;
        total.count += 1;
        if (paid.isTest === false) total.isTest = false;
        // Each store product on its own too, for Prices & sales.
        if (typeof paid.product === 'string' && /^[a-z][a-zA-Z0-9.]{3,60}$/.test(paid.product)) {
          const one = ((today.products ??= {})[paid.product] ??= { cents: 0, count: 0, isTest: true });
          one.cents += cents; one.count += 1; if (paid.isTest === false) one.isTest = false;
        }
        if (country) { const byCountry = ((today.countryMoney ??= {})[country] ??= { cents: 0 }); byCountry.cents += cents; }
      }
      isDirty = true;
      return { ok: true };
    },
    /** For the owner's business tracking: each day of one month (YYYY-MM) up to today, and the months that have days. */
    month(month) {
      tidy();
      const today = dayOf(now());
      const [year, number] = month.split('-').map(Number);
      const last = new Date(Date.UTC(year, number, 0)).getUTCDate();
      const dates = Array.from({ length: last }, (_, i) => `${month}-${String(i + 1).padStart(2, '0')}`).filter((date) => date <= today);
      const activeOf = (one) => (Array.isArray(one?.people) ? one.people.length : one?.active ?? 0);
      const countries = {};
      const firstDay = {};
      let newPeople = 0; let backNext = 0;
      for (const date of dates) {
        const one = saved.days[date];
        for (const [code, people] of Object.entries(one?.countries ?? {})) (countries[code] ??= { peopleDays: 0, cents: 0 }).peopleDays += people.length;
        for (const [code, paid] of Object.entries(one?.countryMoney ?? {})) (countries[code] ??= { peopleDays: 0, cents: 0 }).cents += paid.cents;
        for (const [name, people] of Object.entries(one?.firstDay ?? {})) firstDay[name] = (firstDay[name] ?? 0) + people.length;
        newPeople += one?.new ?? 0;
        const next = saved.days[dayOf(Date.parse(date) + day)]?.cohorts?.[date];
        backNext += Array.isArray(next) ? next.length : 0;
      }
      return {
        countries, funnel: { newPeople, firstDay, backNext },
        daily: dates.map((date) => { const one = saved.days[date]; return { date, active: activeOf(one), new: one?.new ?? 0, cents: Object.values(one?.money ?? {}).reduce((sum, paid) => sum + paid.cents, 0) }; }),
        people: activeOf(saved.months[month]),
        months: [...new Set(Object.keys(saved.days).map((date) => date.slice(0, 7)))].sort(),
      };
    },
    /** For the owner's page: the last `days` days, with small numbers shown as "under 10". */
    report(days = 30) {
      tidy();
      const dates = Array.from({ length: days }, (_, i) => dayOf(now() - (days - 1 - i) * day));
      const activeOf = (one) => (Array.isArray(one?.people) ? one.people.length : one?.active ?? 0);
      const daily = dates.map((date) => { const one = saved.days[date]; return { date, active: activeOf(one), new: one?.new ?? 0 }; });
      const featureTotals = {};
      const money = {};
      const sold = {};
      for (const date of dates) {
        const one = saved.days[date];
        if (!one) continue;
        for (const [name, feature] of Object.entries(one.features)) {
          const total = (featureTotals[name] ??= { count: 0, peopleDays: 0 });
          total.count += feature.count;
          total.peopleDays += feature.people?.length ?? feature.users ?? 0;
        }
        for (const [id, paid] of Object.entries(one.products ?? {})) { const total = (sold[id] ??= { cents: 0, count: 0, isTest: true }); total.cents += paid.cents; total.count += paid.count; if (!paid.isTest) total.isTest = false; }
        for (const [kind, paid] of Object.entries(one.money)) { const total = (money[kind] ??= { cents: 0, count: 0, isTest: true }); total.cents += paid.cents; total.count += paid.count; if (!paid.isTest) total.isTest = false; }
      }
      // Of the people who started on a day, how many were back 1, 7 and 30 days later.
      const comeBack = (after) => {
        let started = 0; let back = 0;
        for (const date of dates) {
          const later = dayOf(Date.parse(date) + after * day);
          if (later > dayOf(now())) continue;
          const first = saved.days[date]?.new ?? 0;
          const cohort = saved.days[later]?.cohorts?.[date];
          started += first;
          back += Array.isArray(cohort) ? cohort.length : cohort ?? 0;
        }
        return started ? { started, back, share: Math.round((back / started) * 100) } : { started };
      };
      const thisWeek = saved.weeks[weekOf(now())];
      const thisMonth = saved.months[dayOf(now()).slice(0, 7)];
      return {
        // Exact numbers: this report is only for Huddle's owner. What businesses and companies see still hides counts under 10.
        days, daily,
        today: daily.at(-1)?.active ?? 0, week: activeOf(thisWeek), month: activeOf(thisMonth),
        newInAll: daily.reduce((sum, one) => sum + one.new, 0),
        comeBack: { day1: comeBack(1), day7: comeBack(7), day30: comeBack(30) },
        features: Object.entries(featureTotals).map(([name, total]) => ({ name, count: total.count, peopleDays: total.peopleDays }))
          .sort((a, b) => (Number(b.count) || 0) - (Number(a.count) || 0)),
        money: Object.entries(money).map(([kind, total]) => ({ kind, cents: total.cents, count: total.count, isTest: total.isTest })).sort((a, b) => b.cents - a.cents),
        products: sold,
      };
    },
    save,
  };
}

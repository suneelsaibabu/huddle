// Business ads on Status, shared by every phone: where each one shows, who it's for, and what it did for the business.
// The phone picks which ads to show, from those for its country, so Huddle never learns who saw what. It sends back only
// totals: an ad was seen, tapped, followed or hidden, with the city name. To count people, each phone is a code that
// changes every day, made from a secret only this server knows. Kept in a file across restarts.
import { createHash, randomBytes } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';

export const adInterests = ['Travel', 'Food', 'Shopping', 'Technology', 'Movies', 'Music', 'Sports', 'Beauty', 'Footwear'];
export const eventKinds = ['view', 'tap', 'follow', 'hide'];
export const adViews = [1000, 5000, 20000];
/** How long a promotion runs, once paid. It can start now or at a time the business picks, up to 4 weeks ahead. */
export const adRuns = { '5h': 5 * 3_600_000, '1d': 86_400_000, '3d': 3 * 86_400_000, '7d': 7 * 86_400_000 };
const mostAheadMs = 28 * 86_400_000;
/** Below this, a count shows as "under 10", so no one person can be picked out. */
export const fewest = 10;
/** A reach estimate shows only from this many people, rounded to the nearest hundred. */
export const fewestReach = 100;
/** Where people are, for reach estimates: squares of about 25 km. Nothing finer is kept. */
export const cellDegrees = 0.25;
const keepDays = 7;
const day = 86_400_000;
const dayOf = (at) => new Date(at).toISOString().slice(0, 10);
const clean = (value, length) => (typeof value === 'string' ? value.replace(/[\u0000-\u001f<>]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, length) : '');
const isCountry = (value) => typeof value === 'string' && /^[A-Z]{2}$/.test(value);
const isNumber = (value, most) => typeof value === 'number' && Number.isFinite(value) && Math.abs(value) <= most;

/** Kilometers between two points on Earth. */
export function kmBetween(a, b) {
  const rad = (deg) => (deg * Math.PI) / 180;
  const [dLat, dLon] = [rad(b.lat - a.lat), rad(b.lon - a.lon)];
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLon / 2) ** 2;
  return 2 * 6371 * Math.asin(Math.sqrt(h));
}
const cellOf = (lat, lon) => `${Math.floor(lat / cellDegrees)}:${Math.floor(lon / cellDegrees)}`;
const centerOf = (cell) => { const [a, b] = cell.split(':').map(Number); return { lat: (a + 0.5) * cellDegrees, lon: (b + 0.5) * cellDegrees }; };

/** Where an ad shows, made safe: the whole country, one region (state), or cities with a distance around each. */
export function areaOf(body) {
  const country = isCountry(body?.country) ? body.country : undefined;
  if (!country) return undefined;
  if (body.kind === 'region') {
    const region = clean(body.region, 60);
    return region ? { kind: 'region', country, region } : undefined;
  }
  if (body.kind === 'cities') {
    const km = [5, 10, 25, 50].includes(body.km) ? body.km : 10;
    const places = (Array.isArray(body.places) ? body.places : []).slice(0, 5)
      .filter((place) => isNumber(place?.lat, 90) && isNumber(place?.lon, 180))
      .map((place) => ({ name: clean(place.name, 60), lat: Math.round(place.lat * 100) / 100, lon: Math.round(place.lon * 100) / 100 }));
    return places.length ? { kind: 'cities', country, places, km } : undefined;
  }
  return { kind: 'country', country };
}

/** When it shows, in the viewer's own time: some hours and some days, or always. */
function hoursOf(body) {
  const from = Number.isInteger(body?.from) && body.from >= 0 && body.from < 24 ? body.from : undefined;
  const to = Number.isInteger(body?.to) && body.to > 0 && body.to <= 24 ? body.to : undefined;
  const days = Array.isArray(body?.days) ? [...new Set(body.days.filter((one) => Number.isInteger(one) && one >= 0 && one <= 6))] : [];
  if (from === undefined && to === undefined && (!days.length || days.length === 7)) return undefined;
  return { ...(from !== undefined && to !== undefined && from < to && { from, to }), ...(days.length && days.length < 7 && { days }) };
}

/** Views are shown on the card for everyone only from this many. */
export const fewestShown = 20;

export function makeAds({ file, now = Date.now, allowsTestPurchases = false, fetchPage, check } = {}) {
  let saved = { secret: randomBytes(24).toString('hex'), ads: {}, areas: {} };
  if (file && existsSync(file)) { try { saved = { ...saved, ...JSON.parse(readFileSync(file, 'utf8')) }; } catch { /* starts again */ } }
  let timer;
  const save = () => {
    if (!file || timer) return;
    timer = setTimeout(() => {
      timer = undefined;
      mkdirSync(dirname(file), { recursive: true });
      writeFileSync(`${file}.new`, JSON.stringify(saved), { mode: 0o600 });
      renameSync(`${file}.new`, file);
    }, 2000);
    timer.unref?.();
  };
  const codeOf = (id) => createHash('sha256').update(`${saved.secret}|${dayOf(now())}|${id}`).digest('hex').slice(0, 16);

  /** The days kept: older ones go, and yesterday's people become plain counts. */
  const tidy = () => {
    const today = dayOf(now());
    // Cards turned down only because the check didn't run, from before that was fixed; and an owner's older turned-down cards.
    const newestTurnedDown = {};
    for (const ad of Object.values(saved.ads).filter((one) => one.status === 'rejected').sort((a, b) => b.createdAt - a.createdAt)) {
      if (/couldn.t check this ad/i.test(ad.reason ?? '') || newestTurnedDown[ad.owner]) delete saved.ads[ad.id];
      else newestTurnedDown[ad.owner] = true;
    }
    for (const [date, cells] of Object.entries(saved.areas)) {
      if (date < dayOf(now() - keepDays * day)) { delete saved.areas[date]; continue; }
      if (date === today) continue;
      for (const cell of Object.values(cells)) {
        if (!Array.isArray(cell.people)) continue;
        cell.total = cell.people.length;
        cell.people = undefined;
      }
    }
    for (const ad of Object.values(saved.ads)) {
      for (const [date, counts] of Object.entries(ad.stats.days)) if (date !== today && Array.isArray(counts.people)) { counts.reached = counts.people.length; counts.people = undefined; }
      // Ads that ended over 90 days ago are deleted, with their counts.
      if (ad.endsAt < now() - 90 * day) delete saved.ads[ad.id];
    }
  };

  // A timed promotion runs from its start to its end; an older one bought by views stops when they're used.
  const isLive = (ad) => ad.status === 'live' && (ad.startsAt ?? 0) <= now() && ad.endsAt > now() && (ad.views === undefined || ad.stats.views < ad.views);
  /** What a phone needs to decide by itself whether to show an ad: never its counts or its owner. */
  const shown = (ad, id) => ({
    id: ad.id, businessID: `ad-business-${ad.business}`, name: ad.name, title: ad.title, text: ad.text, interest: ad.interest, action: ad.action,
    area: ad.area, ...(ad.language && { language: ad.language }), ...(ad.hours && { hours: ad.hours }), isPaid: true, endsAt: ad.endsAt, isReal: true,
    ...(ad.picture && { picture: ad.picture }), ...(ad.pageID && { pageID: ad.pageID }),
    // Everyone sees how many times it was viewed, rounded down to tens, and only from 20, so no one can be picked out.
    ...(ad.stats.views >= fewestShown && { seenBy: Math.floor(ad.stats.views / 10) * 10 }),
    ...(ad.owner === id && { isMine: true }),
  });

  /** A business's own ad, with what it did, as totals only. */
  const report = (ad) => {
    const under = (count) => (count > 0 && count < fewest ? 'under 10' : count);
    const days = Object.entries(ad.stats.days).sort(([a], [b]) => a.localeCompare(b)).map(([date, counts]) => ({
      date, views: under(counts.view ?? 0), reached: under(counts.reached ?? counts.people?.length ?? 0), taps: under(counts.tap ?? 0), follows: under(counts.follow ?? 0), hides: under(counts.hide ?? 0),
    }));
    const total = (kind) => Object.values(ad.stats.days).reduce((sum, counts) => sum + (counts[kind] ?? 0), 0);
    const reached = Object.values(ad.stats.days).reduce((sum, counts) => sum + (counts.reached ?? counts.people?.length ?? 0), 0);
    const places = Object.entries(ad.stats.places).map(([name, counts]) => ({ name, views: counts.view ?? 0, taps: counts.tap ?? 0 }))
      .filter((place) => place.views >= fewest).sort((a, b) => b.views - a.views).slice(0, 5);
    return {
      ...shown(ad, ad.owner), isMine: true, status: ad.status, ...(ad.reason && { reason: ad.reason }), verified: ad.verified, views: ad.views, ...(ad.run && { run: ad.run, startsAt: ad.startsAt }), createdAt: ad.createdAt,
      stats: { views: under(total('view')), reached: under(reached), taps: under(total('tap')), follows: under(total('follow')), hides: under(total('hide')), days, places,
        ...(ad.price && { price: ad.price }) },
    };
  };

  /** Whether the business's own website names it: a quick, honest check that it's real. */
  const verify = async (name, website) => {
    if (!website || !fetchPage) return false;
    try {
      const page = (await fetchPage(website)).toLowerCase().replace(/&amp;/g, '&');
      const words = name.toLowerCase().replace(/[^\p{L}\p{N}&]+/gu, ' ').trim();
      return words.length > 1 && page.includes(words);
    } catch {
      return false;
    }
  };

  return {
    /** A new paid ad: checked by AI for honesty and safety, its business checked, then live once paid. */
    async create(id, body) {
      const title = clean(body.title, 40);
      const text = clean(body.text, 120);
      const name = clean(body.name, 60);
      const interest = adInterests.includes(body.interest) ? body.interest : undefined;
      const area = areaOf(body.area);
      const run = Object.hasOwn(adRuns, body.run) ? body.run : undefined;
      const views = run ? undefined : adViews.includes(body.views) ? body.views : undefined;
      const days = [14, 30].includes(body.days) ? body.days : 14;
      const asked = Number(body.startsAt);
      const startsAt = run && Number.isFinite(asked) && asked > now() ? Math.min(asked, now() + mostAheadMs) : now();
      const kind = ['website', 'call'].includes(body.action?.kind) ? body.action.kind : undefined;
      const value = kind === 'website' ? (/^https:\/\/[^\s<>]+$/.test(body.action.value ?? '') ? clean(body.action.value, 300) : '')
        : kind === 'call' ? clean(body.action?.value, 20).replace(/[^\d+]/g, '') : '';
      const label = clean(body.action?.label, 30);
      const website = /^https:\/\/[^\s<>]+$/.test(body.website ?? '') ? clean(body.website, 300) : kind === 'website' ? value : '';
      // A button is optional; with one, it needs where it goes and its words. A title is optional when there's a photo.
      const hasButton = body.action !== undefined;
      if ((!title && !body.picture) || !name || !interest || !area || (!views && !run) || (hasButton && (!kind || !value || !label))) return { problem: 'request' };
      // Paying: in the finished app, a payment page on the web. Until then only test purchases, and only on a test server.
      if (!body.testPurchase || !allowsTestPurchases) return { problem: 'payment' };
      // A JPEG photo, as base64, at most about 150 KB.
      const picture = typeof body.picture === 'string' && body.picture.length <= 200_000 && /^\/9j\/[A-Za-z0-9+/]+={0,2}$/.test(body.picture) ? body.picture : undefined;
      if (body.picture !== undefined && !picture) return { problem: 'request' };
      const checked = check ? await check({ name, title, text, label }, picture) : { ok: true };
      // When AI couldn't look at it, nothing is kept: the business just tries again.
      if (checked.unavailable) return { problem: 'ad-checking' };
      const isReal = await verify(name, website);
      const ad = {
        id: `ad-${randomBytes(8).toString('hex')}`, owner: id, business: createHash('sha256').update(`${saved.secret}|${id}|${name.toLowerCase()}`).digest('hex').slice(0, 12),
        name, title, text, interest, area, ...(hasButton && { action: { kind, label, value } }), ...(clean(body.language, 5) && { language: clean(body.language, 5) }), ...(hoursOf(body.hours) && { hours: hoursOf(body.hours) }),
        ...(views && { views }), ...(run && { run, startsAt }), endsAt: run ? startsAt + adRuns[run] : now() + days * day, createdAt: now(), ...(picture && { picture }), ...(/^page-[0-9a-f]{12}$/.test(body.pageID ?? '') && { pageID: body.pageID }), ...(clean(body.price, 20) && { price: clean(body.price, 20) }),
        // Live once AI found nothing wrong and the business is checked: by its website, or on a test server by the test purchase.
        status: !checked.ok ? 'rejected' : 'live', ...(!checked.ok && { reason: clean(checked.reason, 300) }),
        verified: isReal ? 'website' : 'test', stats: { views: 0, days: {}, places: {} },
      };
      // Only the latest turned-down card is kept, so a business fixing one doesn't see a pile of them.
      for (const [key, old] of Object.entries(saved.ads)) if (old.owner === id && old.status === 'rejected') delete saved.ads[key];
      saved.ads[ad.id] = ad;
      save();
      return { ad: report(ad) };
    },
    /** For Huddle's owner: promotions by state, their views and taps, and what was paid (sample prices, test purchases). */
    ownerReport() {
      tidy();
      const all = Object.values(saved.ads);
      const dollars = (ad) => Number(String(ad.price ?? '').replace(/[^\d.]/g, '')) || 0;
      const paid = all.filter((ad) => ad.status !== 'rejected');
      return {
        live: all.filter(isLive).length, scheduled: all.filter((ad) => ad.status === 'live' && (ad.startsAt ?? 0) > now()).length,
        turnedDown: all.filter((ad) => ad.status === 'rejected').length, bought: paid.length, dollars: Math.round(paid.reduce((sum, ad) => sum + dollars(ad), 0) * 100) / 100,
        views: paid.reduce((sum, ad) => sum + ad.stats.views, 0), businesses: new Set(paid.map((ad) => ad.owner)).size,
      };
    },
    /** A business's own ads, with their totals. */
    /** Deletes the account's ads. */
    forget(id) { for (const [key, ad] of Object.entries(saved.ads)) if (ad.owner === id) delete saved.ads[key]; save(); },
    mine(id) { tidy(); return { ads: Object.values(saved.ads).filter((ad) => ad.owner === id).sort((a, b) => b.createdAt - a.createdAt).map(report) }; },
    remove(id, adID) {
      const ad = saved.ads[adID];
      if (!ad || ad.owner !== id) return { problem: 'request' };
      // Turned down, or cancelled before it started: it's deleted, and a scheduled one is refunded in full.
      if (ad.status === 'rejected' || (ad.startsAt ?? 0) > now()) { delete saved.ads[adID]; save(); return { ok: true, ...(ad.status !== 'rejected' && { refunded: true }) }; }
      ad.status = 'stopped';
      save();
      return { ok: true };
    },
    /**
     * The live ads for a phone's country. The phone also says roughly where it is (a square of about 25 km), what it
     * likes and its language, so businesses can see how many people an area has: counted once a day, never who.
     */
    near(id, body) {
      tidy();
      const country = isCountry(body?.country) ? body.country : undefined;
      if (!country) return { ads: [] };
      if (isNumber(body.lat, 90) && isNumber(body.lon, 180)) {
        const today = (saved.areas[dayOf(now())] ??= {});
        const cell = (today[`${country}|${cellOf(body.lat, body.lon)}`] ??= { region: clean(body.region, 60), people: [], likes: {}, languages: {} });
        const code = codeOf(id);
        if (Array.isArray(cell.people) && !cell.people.includes(code) && cell.people.length < 50_000) {
          cell.people.push(code);
          for (const like of (Array.isArray(body.likes) ? body.likes : []).filter((one) => adInterests.includes(one))) cell.likes[like] = (cell.likes[like] ?? 0) + 1;
          const language = clean(body.language, 5);
          if (language) cell.languages[language] = (cell.languages[language] ?? 0) + 1;
          save();
        }
      }
      return { ads: Object.values(saved.ads).filter((ad) => ad.area.country === country && isLive(ad)).slice(0, 200).map((ad) => shown(ad, id)) };
    },
    /** About how many people a day an area has, liking an interest and using a language. Only from 100, rounded. */
    reach(body) {
      tidy();
      const area = areaOf(body?.area);
      if (!area) return { few: true };
      const interest = adInterests.includes(body.interest) ? body.interest : undefined;
      const language = clean(body.language, 5);
      const days = Object.entries(saved.areas).filter(([date]) => date !== dayOf(now()) || Object.keys(saved.areas).length === 1);
      if (!days.length) return { few: true };
      const each = days.map(([, cells]) => Object.entries(cells).reduce((sum, [key, cell]) => {
        const [country, at] = key.split('|');
        if (country !== area.country) return sum;
        if (area.kind === 'region' && cell.region.toLowerCase() !== area.region.toLowerCase()) return sum;
        // A square counts when its middle is within the distance of a city, plus half a square.
        if (area.kind === 'cities' && !area.places.some((place) => kmBetween(place, centerOf(at)) <= area.km + 14)) return sum;
        const total = cell.total ?? cell.people?.length ?? 0;
        if (!total) return sum;
        const share = (interest ? (cell.likes[interest] ?? 0) / total : 1) * (language ? (cell.languages[language] ?? 0) / total : 1);
        return sum + total * share;
      }, 0));
      const people = each.reduce((sum, one) => sum + one, 0) / each.length;
      return people < fewestReach ? { few: true } : { people: Math.round(people / 100) * 100 };
    },
    /** What phones saw and did, as counts. A view counts once for each phone, for good. */
    record(id, events) {
      const today = dayOf(now());
      const code = codeOf(id);
      for (const event of (Array.isArray(events) ? events : []).slice(0, 50)) {
        const ad = saved.ads[event?.ad];
        if (!ad || !eventKinds.includes(event.kind) || ad.owner === id) continue;
        const counts = (ad.stats.days[today] ??= { people: [] });
        const place = clean(event.city, 60);
        if (event.kind === 'view') {
          // One person is one view, for good. Seeing it again is kept only as Huddle's own total, never shown to anyone.
          const viewer = createHash('sha256').update(`${saved.secret}|${ad.id}|${id}`).digest('hex').slice(0, 16);
          ad.viewers ??= [];
          if (ad.viewers.includes(viewer)) { ad.stats.repeats = (ad.stats.repeats ?? 0) + 1; continue; }
          ad.viewers.push(viewer);
          if (Array.isArray(counts.people) && !counts.people.includes(code)) counts.people.push(code);
          ad.stats.views += 1;
        }
        counts[event.kind] = (counts[event.kind] ?? 0) + 1;
        if (place && (event.kind === 'view' || event.kind === 'tap')) {
          const where = (ad.stats.places[place] ??= {});
          where[event.kind] = (where[event.kind] ?? 0) + 1;
        }
      }
      save();
      return { ok: true };
    },
  };
}

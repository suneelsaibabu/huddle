// How deals and products in Reviews are doing: how often each is shown, opened, tapped to buy and shared, and by how many
// people. Only totals: no names, numbers or chats. To count people, each phone is a code that changes every day, made
// from a secret only this server knows, so one person can't be followed from day to day. Kept in a file across restarts.
import { createHash, randomBytes } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';

export const kinds = ['seen', 'opened', 'buy', 'shared'];
/** Below this, a count shows as "under 10", so no one person can be picked out. */
export const fewest = 10;
/** Phones see "N people looked at this today" only from this many. */
export const fewestShown = 20;
const keepDays = 90;
const mostItemsADay = 5000;
const dayOf = (at) => new Date(at).toISOString().slice(0, 10);
const clean = (value, length) => (typeof value === 'string' ? value.replace(/[\u0000-\u001f<>]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, length) : '');

/** The item's name, the same for everyone who sees it, whatever id their phone gave it. */
export const itemKey = ({ category, title, store }) => [category, title, store].map((part) => clean(part, 120).toLowerCase()).join('|');

export function makeDealStats({ file, now = Date.now } = {}) {
  let saved = { secret: randomBytes(24).toString('hex'), days: {}, months: {} };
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

  /** A phone's code for today only. */
  const personOf = (phone, day) => createHash('sha256').update(`${saved.secret}|${day}|${phone}`).digest('base64url').slice(0, 12);

  /** Days older than 90 are folded into their month's totals, without people. */
  const tidy = () => {
    const oldest = dayOf(now() - keepDays * 86_400_000);
    for (const [day, items] of Object.entries(saved.days)) {
      if (day >= oldest) continue;
      const month = (saved.months[day.slice(0, 7)] ??= {});
      for (const [key, one] of Object.entries(items)) {
        const total = (month[key] ??= { ...one.about, seen: 0, opened: 0, buy: 0, shared: 0 });
        for (const kind of kinds) total[kind] += one[kind] ?? 0;
      }
      delete saved.days[day];
    }
  };

  /**
   * Counts what a phone did, such as [{ kind: 'buy', item: { category, title, brand, store } }], and answers how many
   * people looked at each of those items today, for those with at least 20.
   */
  const record = (phone, events, country, near) => {
    // The state and city, for the owner's report by place. Nothing finer than the city is sent.
    const where = near && typeof near === 'object' ? `${clean(near.region, 60)}|${clean(near.city, 60)}` : '';
    const day = dayOf(now());
    if (!saved.days[day]) tidy();
    const items = (saved.days[day] ??= {});
    const person = personOf(phone, day);
    const place = /^[A-Z]{2}$/.test(country ?? '') ? country : 'OTHER';
    const looking = {};
    for (const event of (Array.isArray(events) ? events : []).slice(0, 100)) {
      const item = event?.item ?? {};
      if (!kinds.includes(event?.kind) || !clean(item.title, 120) || !clean(item.category, 20)) continue;
      const key = `${itemKey(item)}|${place}`;
      if (!items[key] && Object.keys(items).length >= mostItemsADay) continue;
      const one = (items[key] ??= { about: { title: clean(item.title, 120), brand: clean(item.brand, 60), store: clean(item.store, 60), category: clean(item.category, 20), country: place }, seen: 0, opened: 0, buy: 0, shared: 0, people: {} });
      one[event.kind] += 1;
      if (where && where !== '|') { const there = ((one.places ??= {})[where] ??= { seen: 0, opened: 0, buy: 0, shared: 0 }); there[event.kind] += 1; }
      const people = (one.people[event.kind] ??= []);
      if (!people.includes(person) && people.length < 100_000) people.push(person);
      isDirty = true;
      const lookers = new Set([...(one.people.seen ?? []), ...(one.people.opened ?? [])]).size;
      if (lookers >= fewestShown && typeof event.id === 'string') looking[event.id.slice(0, 200)] = lookers;
    }
    return { looking };
  };

  /** How many people looked at these items today, by the phone's ids, for those with at least 20. */
  const lookingAt = (wanted, country) => {
    const items = saved.days[dayOf(now())] ?? {};
    const place = /^[A-Z]{2}$/.test(country ?? '') ? country : 'OTHER';
    const looking = {};
    for (const { id, item } of (Array.isArray(wanted) ? wanted : []).slice(0, 60)) {
      const one = item && items[`${itemKey(item)}|${place}`];
      const lookers = one ? new Set([...(one.people.seen ?? []), ...(one.people.opened ?? [])]).size : 0;
      if (lookers >= fewestShown && typeof id === 'string') looking[id.slice(0, 200)] = lookers;
    }
    return { looking };
  };

  /** Totals over the last `days`, by item, brand, store, category and country, for the owner's page. */
  const report = (days = 7) => {
    const since = dayOf(now() - (days - 1) * 86_400_000);
    const groups = { item: new Map(), brand: new Map(), store: new Map(), category: new Map(), country: new Map() };
    const all = { seen: 0, opened: 0, buy: 0, shared: 0, people: new Set() };
    for (const [day, items] of Object.entries(saved.days)) {
      if (day < since) continue;
      for (const one of Object.values(items)) {
        const people = new Set(kinds.flatMap((kind) => one.people[kind] ?? []).map((person) => `${day}|${person}`));
        for (const [group, name] of [['item', `${one.about.title} · ${one.about.store || one.about.brand}`], ['brand', one.about.brand], ['store', one.about.store], ['category', one.about.category], ['country', one.about.country]]) {
          if (!name) continue;
          const total = groups[group].get(name) ?? { name, category: one.about.category, seen: 0, opened: 0, buy: 0, shared: 0, people: new Set() };
          for (const kind of kinds) total[kind] += one[kind];
          for (const person of people) total.people.add(person);
          groups[group].set(name, total);
        }
        for (const kind of kinds) all[kind] += one[kind];
        for (const person of people) all.people.add(person);
      }
    }
    const tidyRow = ({ people, ...row }) => ({ ...row, people: people.size });
    return {
      days, all: tidyRow(all),
      ...Object.fromEntries(Object.entries(groups).map(([group, rows]) => [group, [...rows.values()].map(tidyRow).sort((a, b) => b.buy - a.buy || b.seen - a.seen).slice(0, 25)])),
    };
  };

  /**
   * For the owner: the top items over the last `days`, each by country, state and city. A city with fewer than 50 shown
   * and opened is added into its state, and a state with fewer than 50 into its country, so no one can be picked out.
   */
  const byPlace = (days = 30, least = 50) => {
    const since = dayOf(now() - (days - 1) * 86_400_000);
    const items = new Map();
    for (const [day, entries] of Object.entries(saved.days)) {
      if (day < since) continue;
      for (const one of Object.values(entries)) {
        const name = `${one.about.title} · ${one.about.store || one.about.brand || one.about.category}`;
        const item = items.get(name) ?? { name, category: one.about.category, seen: 0, opened: 0, buy: 0, shared: 0, places: new Map() };
        for (const kind of kinds) item[kind] += one[kind];
        for (const [where, counts] of Object.entries(one.places ?? {})) {
          const [state, city] = where.split('|');
          const key = `${one.about.country}|${state || 'Unknown state'}|${city || 'Unknown city'}`;
          const row = item.places.get(key) ?? { country: one.about.country, state: state || 'Unknown state', city: city || 'Unknown city', seen: 0, opened: 0, buy: 0, shared: 0 };
          for (const kind of kinds) row[kind] += counts[kind] ?? 0;
          item.places.set(key, row);
        }
        items.set(name, item);
      }
    }
    const size = (row) => row.seen + row.opened;
    const add = (into, row) => { for (const kind of kinds) into[kind] += row[kind]; };
    return [...items.values()].sort((a, b) => b.buy - a.buy || b.opened - a.opened).slice(0, 25).map(({ places, ...item }) => {
      const states = new Map();
      for (const row of places.values()) {
        const state = states.get(`${row.country}|${row.state}`) ?? { country: row.country, state: row.state, seen: 0, opened: 0, buy: 0, shared: 0, cities: [] };
        add(state, row); state.cities.push(row);
        states.set(`${row.country}|${row.state}`, state);
      }
      const rows = [];
      const countries = new Map();
      for (const state of states.values()) {
        if (size(state) < least) { const country = countries.get(state.country) ?? { country: state.country, state: 'Other states', city: '', seen: 0, opened: 0, buy: 0, shared: 0 }; add(country, state); countries.set(state.country, country); continue; }
        const others = { country: state.country, state: state.state, city: 'Other cities', seen: 0, opened: 0, buy: 0, shared: 0 };
        for (const city of state.cities) { if (size(city) >= least) rows.push(city); else add(others, city); }
        if (size(others)) rows.push(others);
      }
      rows.push(...countries.values());
      return { ...item, places: rows.sort((a, b) => b.buy - a.buy || size(b) - size(a)) };
    });
  };

  return { record, lookingAt, report, byPlace, save, stop: () => { clearInterval(timer); save(); } };
}

/** A count as the owner's page shows it: "under 10" when small. */
export const shown = (count) => (count < fewest ? (count ? `under ${fewest}` : '0') : count.toLocaleString('en-US'));

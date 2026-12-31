// Votes in Reviews polls, for everyone: each person votes once and it's final, and every phone shows the real totals.
// For the owner, the totals by country, state and city, to show or sell to businesses as numbers only. No names, phone
// numbers or exact places: a voter is a code made from a secret only this server knows, different for every poll, so
// one person can't be followed from poll to poll. A city with fewer than 50 votes is added into its state, and a state
// with fewer than 50 into its country, so nobody can be picked out. Kept in a file across restarts.
import { createHash, randomBytes } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';

/** Below this many votes, a city or state isn't shown on its own in the owner's report. */
export const fewestInPlace = 50;
const mostPolls = 5000;
const mostOptions = 40;
const monthOf = (at) => new Date(at).toISOString().slice(0, 7);
const clean = (value, length) => (typeof value === 'string' ? value.replace(/[\u0000-\u001f<>|]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, length) : '');
/** An option's name, the same for everyone, whatever id their phone gave it: a movie's or product's title, or a choice such as "Love it". */
export const optionKey = (title) => clean(title, 120).toLowerCase();

export function makePollStats({ file, now = Date.now } = {}) {
  let saved = { secret: randomBytes(24).toString('hex'), polls: {} };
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

  const voterOf = (phone, pollId) => createHash('sha256').update(`${saved.secret}|${pollId}|${phone}`).digest('base64url').slice(0, 16);
  const countsOf = (poll, keys) => Object.fromEntries((Array.isArray(keys) ? keys : []).slice(0, mostOptions).map((key) => [String(key).slice(0, 120), poll?.options[optionKey(String(key))]?.total ?? 0]));

  /**
   * One vote: `poll` { id, category, question, about? }, `option` its title, `place` { city, region, country } where the
   * phone is, kept only when `counts` (Help improve Reviews) is on. Answers the totals for `shown`, the options on that
   * phone, and the option this person picked. A second vote changes nothing.
   */
  const vote = (phone, { poll, option, shown, place, counts = true } = {}) => {
    const id = clean(poll?.id, 120);
    const key = optionKey(option);
    if (!id || !key) return { error: 'That poll or choice isn’t right.' };
    if (!saved.polls[id] && Object.keys(saved.polls).length >= mostPolls) return { error: 'Polls are full right now. Try again later.' };
    const one = (saved.polls[id] ??= { about: { question: clean(poll.question, 160), category: clean(poll.category, 20), ...(clean(poll.about, 120) && { about: clean(poll.about, 120) }) }, options: {}, voters: {} });
    const voter = voterOf(phone, id);
    const before = one.voters[voter];
    if (before === undefined) {
      if (!one.options[key] && Object.keys(one.options).length >= mostOptions) return { error: 'That poll or choice isn’t right.' };
      const choice = (one.options[key] ??= { title: clean(option, 120), total: 0, places: {}, months: {} });
      choice.total += 1;
      const month = monthOf(now());
      choice.months[month] = (choice.months[month] ?? 0) + 1;
      const country = /^[A-Z]{2}$/.test(place?.country ?? '') ? place.country : '';
      if (counts && country) {
        const where = [country, clean(place?.region, 60), clean(place?.city, 60)].join('|');
        choice.places[where] = (choice.places[where] ?? 0) + 1;
      }
      one.voters[voter] = key;
      isDirty = true;
    }
    return { counts: countsOf(one, shown ?? [option]), mine: one.voters[voter] };
  };

  /** The totals for the options a phone shows, and what this person picked, if they voted. */
  const totals = (phone, { poll, shown } = {}) => {
    const id = clean(poll?.id, 120);
    const one = saved.polls[id];
    return { counts: countsOf(one, shown), ...(one?.voters[voterOf(phone, id)] && { mine: one.voters[voterOf(phone, id)] }) };
  };

  /**
   * For the owner: each poll's votes by country, state and city, most voted first. Places under 50 votes are added into
   * the place above them, so every row has at least 50 votes or is a whole country.
   */
  const report = ({ category, month } = {}) => [...Object.entries(saved.polls)]
    .filter(([, one]) => !category || one.about.category === category)
    .map(([id, one]) => {
      const options = Object.values(one.options).map((choice) => {
        const states = new Map();
        for (const [where, votes] of Object.entries(choice.places)) {
          const [country, state, city] = where.split('|');
          const place = `${country}|${state || 'Unknown state'}`;
          const row = states.get(place) ?? { country, state: state || 'Unknown state', votes: 0, cities: new Map() };
          row.votes += votes;
          row.cities.set(city || 'Unknown city', (row.cities.get(city || 'Unknown city') ?? 0) + votes);
          states.set(place, row);
        }
        const rows = [];
        const countries = new Map();
        for (const row of states.values()) {
          if (row.votes < fewestInPlace) { countries.set(row.country, (countries.get(row.country) ?? 0) + row.votes); continue; }
          let others = 0;
          for (const [city, votes] of row.cities) { if (votes >= fewestInPlace) rows.push({ country: row.country, state: row.state, city, votes }); else others += votes; }
          if (others) rows.push({ country: row.country, state: row.state, city: 'Other cities', votes: others });
        }
        for (const [country, votes] of countries) rows.push({ country, state: 'Other states', city: '', votes });
        const total = month ? choice.months[month] ?? 0 : choice.total;
        return { title: choice.title, votes: total, places: month ? [] : rows.sort((a, b) => b.votes - a.votes) };
      }).sort((a, b) => b.votes - a.votes);
      return { id, ...one.about, votes: options.reduce((sum, choice) => sum + choice.votes, 0), voters: Object.keys(one.voters).length, options };
    })
    .filter((poll) => poll.votes > 0)
    .sort((a, b) => b.votes - a.votes);

  /** The report as a spreadsheet, one row per poll, choice and place. */
  const csv = (choices) => {
    const cell = (value) => { const text = String(value ?? ''); return /[",\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text; };
    const lines = [['category', 'question', 'about', 'choice', 'country', 'state', 'city', 'votes'].join(',')];
    for (const poll of report(choices)) {
      for (const choice of poll.options) {
        if (!choice.places.length) lines.push([poll.category, poll.question, poll.about, choice.title, '', '', '', choice.votes].map(cell).join(','));
        for (const place of choice.places) lines.push([poll.category, poll.question, poll.about, choice.title, place.country, place.state, place.city, place.votes].map(cell).join(','));
      }
    }
    return `${lines.join('\n')}\n`;
  };

  return { vote, totals, report, csv, save, stop: () => { clearInterval(timer); save(); } };
}

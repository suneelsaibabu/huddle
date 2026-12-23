// Huddle AI on the server: asks Claude and finds places with Huddle's own keys, which never reach a phone.
// It keeps how many answers each phone used, never what was asked. One small file is enough for testing; use a database before launch.
import { createHash, randomBytes } from 'node:crypto';
import { mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';
import { answersLeft, plans, usageToday } from '../src/core/aiLimit.ts';
import { askPrompt, askSchema, rules } from '../src/core/claudeTasks.ts';
import { hasLanguage, isBuiltIn } from '../src/core/language.ts';

/** Dollars for a million tokens in and out. */
const haiku = { id: 'claude-haiku-5-5', input: 0.1, output: 0.5 };
const opus = { id: 'claude-opus-5-6', input: 4, output: 20 };
const maxTokens = 4000;
/** The longest prompt the limits below allow, rounded up. */
const maxPromptTokens = 15_000;
/** Google's price for one search with phone numbers and ratings. Check it before launch. */
const placeSearchPrice = 0.035;
const newPhonesPerAddress = 20;

const price = ({ input, output }, tokensIn, tokensOut) => (tokensIn * input + tokensOut * output) / 1e6;
const hash = (token) => createHash('sha256').update(token).digest('hex');
const dayOf = (time) => new Date(time).toISOString().slice(0, 10);
const midnightAfter = (time) => Date.parse(`${dayOf(time)}T00:00:00Z`) + 86_400_000;
const text = (value, length) => (typeof value === 'string' ? value.trim().slice(0, length) : '');

class Problem extends Error {
  constructor(status, code) { super(code); this.status = status; this.code = code; }
}

/** `claude` is an Anthropic client. `dailyDollars` stops everything for the day once it's spent. */
export function makeAI({ claude, placesKey, file, dailyDollars = 2, allowsTestPurchases = false, now = Date.now, fetch: get = fetch, log = console.error }) {
  if (!(dailyDollars >= 0)) throw new Error('The daily spending limit must be a number of dollars.');
  let saved = { spent: { day: '', dollars: 0 }, phones: {} };
  try { if (file) saved = JSON.parse(readFileSync(file, 'utf8')); } catch (error) { if (error.code !== 'ENOENT') throw error; }
  let joined = { day: '', addresses: new Map() };

  const keep = () => {
    if (!file) return;
    mkdirSync(dirname(file), { recursive: true });
    writeFileSync(`${file}.new`, JSON.stringify(saved), { mode: 0o600 });
    renameSync(`${file}.new`, file);
  };
  const spend = (dollars, day = dayOf(now())) => {
    if (saved.spent.day < day) saved.spent = { day, dollars: 0 };
    if (saved.spent.day === day) saved.spent.dollars += dollars;
  };
  const useOf = (id) => {
    const use = usageToday(saved.phones[id], new Date(now()));
    return { ...use, resetsAt: use.resetsAt ?? midnightAfter(now()) };
  };

  const join = (address) => {
    const day = dayOf(now());
    if (joined.day !== day) joined = { day, addresses: new Map() };
    const count = joined.addresses.get(address) ?? 0;
    if (count >= newPhonesPerAddress) throw new Problem(429, 'phones');
    joined.addresses.set(address, count + 1);
    const token = randomBytes(32).toString('base64url');
    saved.phones[hash(token)] = useOf(hash(token));
    keep();
    return { token, use: useOf(hash(token)) };
  };

  /** Counts the answer and its highest price first, so many questions at once can't pass a limit. Then puts back what wasn't used. */
  const paid = async (id, most, work) => {
    const use = useOf(id);
    if (answersLeft(use) < 1) throw new Problem(429, 'limit');
    const day = dayOf(now());
    spend(0);
    if (saved.spent.dollars + most > dailyDollars) throw new Problem(503, 'budget');
    spend(most, day);
    saved.phones[id] = { ...use, used: use.used + 1 };
    keep();
    let cost = most;
    try {
      return await work((dollars) => { cost = dollars; });
    } catch (error) {
      const today = useOf(id);
      if (today.resetsAt === use.resetsAt) saved.phones[id] = { ...today, used: Math.max(0, today.used - 1) };
      throw error;
    } finally {
      spend(cost - most, day);
      keep();
    }
  };

  const ask = (id, body) => {
    const question = text(body.question, 1000);
    if (!question || !Array.isArray(body.history ?? [])) throw new Problem(400, 'request');
    const history = (body.history ?? []).slice(-12).map((line) => ({ isMe: line?.isMe === true, isAI: line?.isAI === true, text: text(line?.text, 500) })).filter((line) => line.text);
    const language = hasLanguage(body.language) ? body.language : 'en';
    const use = useOf(id);
    const model = use.plus && use.used < plans.strong ? opus : haiku;
    return paid(id, price(model, maxPromptTokens, maxTokens), async (costs) => {
      let message;
      try {
        message = await claude.beta.messages.create({
          model: model.id, max_tokens: maxTokens, system: rules, metadata: { user_id: id },
          output_config: { effort: 'low', format: { type: 'json_schema', schema: askSchema } },
          messages: [{ role: 'user', content: askPrompt(question, history, language) }],
          // Another model answers if Opus declines a harmless question. Haiku has no such option.
          ...(model === opus && { betas: ['server-side-fallback-2026-07-01'], fallbacks: 'default' }),
        });
      } catch (error) {
        // An answer with a status means Claude did no work. After a lost connection it might have, so that stays counted as spent.
        if (error.status) costs(0);
        log(`Claude: ${error.status ?? error.name}`);
        throw new Problem(502, 'claude');
      }
      const { input_tokens: fresh = 0, cache_creation_input_tokens: written = 0, cache_read_input_tokens: read = 0, output_tokens: out = 0 } = message.usage ?? {};
      costs(price(model, fresh + (written ?? 0) + (read ?? 0), out));
      try {
        if (message.stop_reason !== 'end_turn') throw new Error(message.stop_reason);
        return { output: JSON.parse(message.content.filter((block) => block.type === 'text').pop().text) };
      } catch {
        log(`Claude stopped: ${message.stop_reason}`);
        throw new Problem(502, 'claude');
      }
    });
  };

  const places = (id, body) => {
    if (!placesKey) throw new Problem(501, 'places');
    const [what, near] = [text(body.what, 60), text(body.near, 80)];
    const { latitude, longitude } = body.at ?? {};
    const isAt = Math.abs(latitude) <= 90 && Math.abs(longitude) <= 180;
    if (!what || (!near && !isAt)) throw new Problem(400, 'request');
    return paid(id, placeSearchPrice, async (costs) => {
      let response;
      try {
        response = await get('https://places.googleapis.com/v1/places:searchText', {
          method: 'POST', signal: AbortSignal.timeout(15_000),
          headers: {
            'content-type': 'application/json', 'x-goog-api-key': placesKey,
            'x-goog-fieldmask': ['id', 'displayName', 'formattedAddress', 'internationalPhoneNumber', 'rating', 'userRatingCount', 'currentOpeningHours.openNow'].map((field) => `places.${field}`).join(),
          },
          body: JSON.stringify({
            textQuery: near ? `${what} near ${near}` : what, pageSize: 5, ...(isBuiltIn(body.language) && { languageCode: body.language }),
            ...(!near && { locationBias: { circle: { center: { latitude, longitude }, radius: 10_000 } } }),
          }),
        });
        if (!response.ok) { costs(0); throw new Error(response.status); }
        const found = await response.json();
        return {
          places: (found.places ?? []).map((place) => ({
            id: place.id, name: place.displayName?.text, address: place.formattedAddress ?? '', phone: place.internationalPhoneNumber,
            rating: place.rating, ratings: place.userRatingCount, isOpen: place.currentOpeningHours?.openNow,
          })),
        };
      } catch (error) {
        log(`Places: ${response?.ok === false ? error.message : error.name}`);
        throw new Problem(502, 'places-failed');
      }
    });
  };

  /** A stand-in for Apple's and Google's receipts, so it's off unless this is a test server. */
  const buy = (id, purchase) => {
    if (!allowsTestPurchases) throw new Problem(403, 'purchases');
    const use = useOf(id);
    if (purchase === 'topUp') use.extra += plans.topUp;
    else if (purchase === 'month' || purchase === 'year') use.plus = purchase;
    else if (purchase === 'end') use.plus = undefined;
    else throw new Problem(400, 'request');
    saved.phones[id] = use;
    keep();
    return {};
  };

  /** Answers one request to /ai/. */
  return async ({ method, path, token, address, body = {} }) => {
    const id = token && hash(token);
    const isKnown = !!id && Object.hasOwn(saved.phones, id);
    try {
      if (method === 'POST' && path === 'accounts') return { status: 200, body: join(address) };
      if (!isKnown) throw new Problem(401, 'phone');
      const work = { 'GET use': () => ({}), 'POST ask': () => ask(id, body), 'POST places': () => places(id, body), 'POST plan': () => buy(id, body.purchase) }[`${method} ${path}`];
      if (!work) throw new Problem(404, 'request');
      return { status: 200, body: { ...(await work()), use: useOf(id) } };
    } catch (error) {
      if (!(error instanceof Problem)) throw error;
      return { status: error.status, body: { code: error.code, ...(isKnown && { use: useOf(id) }) } };
    }
  };
}

// Huddle AI on the server: asks Claude and finds places with Huddle's own keys, which never reach a phone.
// It keeps how many answers each phone used and the shared news, never what was asked. One small file is enough for testing; use a database before launch.
import { createHash, randomBytes } from 'node:crypto';
import { mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';
import { answersLeft, plans, usageToday } from '../src/core/aiLimit.ts';
import { askPrompt, askSchema, rules } from '../src/core/claudeTasks.ts';
import { findCountry } from '../src/core/countries.ts';
import { topicNameLength } from '../src/core/news.ts';
import { maxSearches, newsRequest, storiesFrom, withPictures } from './news.mjs';
import { hasLanguage, isBuiltIn } from '../src/core/language.ts';

/** Dollars for a million tokens in and out. */
const haiku = { id: 'claude-haiku-5-5', input: 0.1, output: 0.5 };
const opus = { id: 'claude-opus-5-6', input: 4, output: 20 };
const maxTokens = 4000;
/** The longest prompt the limits below allow, rounded up. */
const maxPromptTokens = 15_000;
/** Google's price for one search with phone numbers and ratings. Check it before launch. */
// A text search with hours, website and reviews, plus a photo for each of up to five places.
const placeSearchPrice = 0.08;
const newPhonesPerAddress = 20;
const webSearchPrice = 0.01;
const newsLastsMs = 6 * 3_600_000;
const retryNewsMs = 10 * 60_000;
/** News nobody had asked for yet, for one phone in a day. */
const newTopicsPerPhone = 30;

const price = ({ input, output }, tokensIn, tokensOut) => (tokensIn * input + tokensOut * output) / 1e6;
const mostForNews = maxSearches * webSearchPrice + price(haiku, 100_000, maxTokens);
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
  const saved = { spent: { day: '', dollars: 0 }, phones: {}, news: {} };
  try { if (file) Object.assign(saved, JSON.parse(readFileSync(file, 'utf8'))); } catch (error) { if (error.code !== 'ENOENT') throw error; }
  let joined = { day: '', addresses: new Map() };
  let asked = { day: '', phones: new Map() };
  /** News being written now, so many people opening a topic at once still ask only once, and when a topic last failed. */
  const [writing, failed] = [new Map(), new Map()];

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

  /** Counts the highest price first, so many requests at once can't pass the day's dollars. Then puts back what wasn't used. */
  const billed = async (most, work) => {
    const day = dayOf(now());
    spend(0);
    if (saved.spent.dollars + most > dailyDollars) throw new Problem(503, 'budget');
    spend(most, day);
    let cost = most;
    try {
      return await work((dollars) => { cost = dollars; });
    } finally {
      spend(cost - most, day);
      keep();
    }
  };

  /** One of the person's answers for today. It's counted first too, and given back if it fails. */
  const paid = async (id, most, work) => {
    const use = useOf(id);
    if (answersLeft(use) < 1) throw new Problem(429, 'limit');
    return billed(most, async (costs) => {
      saved.phones[id] = { ...use, used: use.used + 1 };
      keep();
      try {
        return await work(costs);
      } catch (error) {
        const today = useOf(id);
        if (today.resetsAt === use.resetsAt) saved.phones[id] = { ...today, used: Math.max(0, today.used - 1) };
        throw error;
      }
    });
  };

  /** Asks Claude, and works out what it cost. */
  const callClaude = async (model, request, costs) => {
    let message;
    try {
      message = await claude.beta.messages.create({ model: model.id, max_tokens: maxTokens, ...request });
    } catch (error) {
      // An answer with a status means Claude did no work. After a lost connection it might have, so that stays counted as spent.
      if (error.status) costs(0);
      log(`Claude: ${error.status ?? error.name}`);
      throw new Problem(502, 'claude');
    }
    const { input_tokens: fresh, cache_creation_input_tokens: written, cache_read_input_tokens: read, output_tokens: out, server_tool_use: tools } = message.usage ?? {};
    const tokensIn = (fresh ?? 0) + (written ?? 0) + (read ?? 0);
    costs(price(model, tokensIn, out ?? 0) * (model === haiku && tokensIn > 100_000 ? 5 : 1) + (tools?.web_search_requests ?? 0) * webSearchPrice);
    return message;
  };

  const ask = (id, body) => {
    const question = text(body.question, 1000);
    if (!question || !Array.isArray(body.history ?? [])) throw new Problem(400, 'request');
    const history = (body.history ?? []).slice(-12).map((line) => ({ isMe: line?.isMe === true, isAI: line?.isAI === true, text: text(line?.text, 500) })).filter((line) => line.text);
    const language = hasLanguage(body.language) ? body.language : 'en';
    const use = useOf(id);
    const model = use.plus && use.used < plans.strong ? opus : haiku;
    return paid(id, price(model, maxPromptTokens, maxTokens), async (costs) => {
      const message = await callClaude(model, {
        system: rules, metadata: { user_id: id },
        output_config: { effort: 'low', format: { type: 'json_schema', schema: askSchema } },
        messages: [{ role: 'user', content: askPrompt(question, history, language) }],
        // Another model answers if Opus declines a harmless question. Haiku has no such option.
        ...(model === opus && { betas: ['server-side-fallback-2026-07-01'], fallbacks: 'default' }),
      }, costs);
      try {
        if (message.stop_reason !== 'end_turn') throw new Error(message.stop_reason);
        return { output: JSON.parse(message.content.filter((block) => block.type === 'text').pop().text) };
      } catch {
        log(`Claude stopped: ${message.stop_reason}`);
        throw new Problem(502, 'claude');
      }
    });
  };

  /** Up to three recent reviews, each cut short. None at all is left out. */
  const reviewsOf = (reviews) => {
    const shown = (Array.isArray(reviews) ? reviews : []).slice(0, 3).map((review) => ({
      author: review.authorAttribution?.displayName ?? '', rating: review.rating, when: review.relativePublishTimeDescription ?? '',
      text: (review.text?.text ?? review.originalText?.text ?? '').slice(0, 280),
    })).filter((review) => review.text);
    return shown.length ? shown : undefined;
  };

  /** The address of a place's photo. Google gives one that works without the key, so the key never reaches a phone. */
  const photoOf = async (name) => {
    if (typeof name !== 'string' || !/^places\/[\w-]+\/photos\/[\w-]+$/.test(name)) return undefined;
    try {
      const response = await get(`https://places.googleapis.com/v1/${name}/media?maxWidthPx=480&skipHttpRedirect=true`, { headers: { 'x-goog-api-key': placesKey }, signal: AbortSignal.timeout(6000) });
      const { photoUri } = response.ok ? await response.json() : {};
      return typeof photoUri === 'string' && photoUri.startsWith('https://') ? photoUri : undefined;
    } catch {
      return undefined;
    }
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
            'x-goog-fieldmask': ['id', 'displayName', 'formattedAddress', 'internationalPhoneNumber', 'rating', 'userRatingCount', 'currentOpeningHours.openNow',
              'regularOpeningHours.weekdayDescriptions', 'websiteUri', 'primaryTypeDisplayName', 'editorialSummary', 'photos', 'reviews'].map((field) => `places.${field}`).join(),
          },
          body: JSON.stringify({
            textQuery: near ? `${what} near ${near}` : what, pageSize: 5, ...(isBuiltIn(body.language) && { languageCode: body.language }),
            ...(!near && { locationBias: { circle: { center: { latitude, longitude }, radius: 10_000 } } }),
          }),
        });
        if (!response.ok) { costs(0); throw new Error(response.status); }
        const found = await response.json();
        return {
          places: await Promise.all((found.places ?? []).slice(0, 5).map(async (place) => ({
            id: place.id, name: place.displayName?.text, address: place.formattedAddress ?? '', phone: place.internationalPhoneNumber,
            rating: place.rating, ratings: place.userRatingCount, isOpen: place.currentOpeningHours?.openNow,
            kind: place.primaryTypeDisplayName?.text, about: place.editorialSummary?.text, website: /^https?:\/\//.test(place.websiteUri ?? '') ? place.websiteUri : undefined,
            hours: Array.isArray(place.regularOpeningHours?.weekdayDescriptions) ? place.regularOpeningHours.weekdayDescriptions.slice(0, 7) : undefined,
            reviews: reviewsOf(place.reviews),
            photo: await photoOf(place.photos?.[0]?.name),
          }))),
        };
      } catch (error) {
        log(`Places: ${response?.ok === false ? error.message : error.name}`);
        throw new Problem(502, 'places-failed');
      }
    });
  };

  /** The news on a Status topic. Everyone with the same topic, language and country shares it, so it isn't one of the person's answers. */
  const news = async (id, body) => {
    const topic = text(body.topic, topicNameLength).replace(/\s+/g, ' ');
    if (!topic) throw new Problem(400, 'request');
    const language = hasLanguage(body.language) ? body.language : 'en';
    const country = findCountry(body.country)?.id ?? 'OTHER';
    const key = [topic.toLowerCase(), language, country].join('|');
    const kept = saved.news[key];
    // Stories saved before pictures were looked up get theirs once.
    if (kept && !kept.pictured) { await withPictures(kept.stories, get); kept.pictured = true; }
    if (kept && now() - kept.at < newsLastsMs) return { card: kept };
    const old = kept && now() - kept.at < 86_400_000 ? kept : undefined;
    if (now() - (failed.get(key) ?? -Infinity) < retryNewsMs) { if (old) return { card: old }; throw new Problem(502, 'news'); }
    if (!writing.has(key)) {
      const day = dayOf(now());
      if (asked.day !== day) asked = { day, phones: new Map() };
      const count = asked.phones.get(id) ?? 0;
      if (count >= newTopicsPerPhone) throw new Problem(429, 'topics');
      asked.phones.set(id, count + 1);
      writing.set(key, writeNews({ topic, language, country, now: now() }, key).finally(() => writing.delete(key)));
    }
    try {
      return { card: await writing.get(key) };
    } catch (error) {
      if (old) return { card: old };
      throw error;
    }
  };

  const writeNews = async (about, key) => {
    spend(0);
    // Half of the day's dollars stay for answers.
    if ((saved.spent.news ?? 0) + mostForNews > dailyDollars / 2) throw new Problem(503, 'budget');
    return billed(mostForNews, async (costs) => {
      const { spent } = saved;
      let cost = mostForNews;
      spent.news = (spent.news ?? 0) + cost;
      try {
        const message = await callClaude(haiku, { ...newsRequest(about), output_config: { effort: 'low' } }, (dollars) => { cost = dollars; costs(dollars); });
        if (message.stop_reason !== 'tool_use') throw new Error(message.stop_reason);
        const card = { at: about.now, stories: await withPictures(storiesFrom(message.content), get), pictured: true };
        for (const [name, { at }] of Object.entries(saved.news)) if (now() - at > 86_400_000) delete saved.news[name];
        saved.news[key] = card;
        return card;
      } catch (error) {
        failed.set(key, now());
        if (!(error instanceof Problem)) log(`News stopped: ${error.message}`);
        throw new Problem(502, 'news');
      } finally {
        spent.news += cost - mostForNews;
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
      const work = { 'GET use': () => ({}), 'POST ask': () => ask(id, body), 'POST places': () => places(id, body), 'POST news': () => news(id, body), 'POST plan': () => buy(id, body.purchase) }[`${method} ${path}`];
      if (!work) throw new Problem(404, 'request');
      return { status: 200, body: { ...(await work()), use: useOf(id) } };
    } catch (error) {
      if (!(error instanceof Problem)) throw error;
      return { status: error.status, body: { code: error.code, ...(isKnown && { use: useOf(id) }) } };
    }
  };
}

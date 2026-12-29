// Charities for charity lives, from a donation partner. Fans pay on the partner's own page in Safari and the partner
// pays the charity; Huddle never sees a card and keeps nothing. Only a gift the partner confirms is counted.
//
// Every.org, for registered US charities (501(c)(3)): EVERY_ORG_KEY (a public API key) turns on the real charity
// search; EVERY_ORG_WEBHOOK_TOKEN makes each donate link tell Huddle about the gift; EVERY_ORG_STAGING=1 uses
// staging.every.org, where test cards pay and no money moves. Without EVERY_ORG_KEY, charity lives stay in test mode
// with the made-up charities in src/core/charity.ts.
//
// Other countries get their own partner later. Until then a host there sees "coming soon", unless it's test mode.
import { randomBytes, timingSafeEqual } from 'node:crypto';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';
import { Buffer } from 'node:buffer';
import { charityOf, testCharities } from '../src/core/charity.ts';

const SEARCH_MS = 30 * 60_000;
const KNOWN_MS = 24 * 3_600_000;
const SEARCH_KEEP = 300;

/** The secret part of the address the partner sends gifts to, made once and kept in server/data (not in git). */
export function webhookSecret(file) {
  try { const kept = readFileSync(file, 'utf8').trim(); if (/^[a-f0-9]{48}$/.test(kept)) return kept; } catch { /* made below */ }
  const made = randomBytes(24).toString('hex');
  try { mkdirSync(dirname(file), { recursive: true }); writeFileSync(file, `${made}\n`, { mode: 0o600 }); } catch { /* kept for this start only */ }
  return made;
}

/** Every.org's answer, as a charity Huddle shows. Only charities with a page and an EIN. */
const fromEveryOrg = (one) => {
  const slug = typeof one?.profileUrl === 'string' ? /^https:\/\/www\.every\.org\/([\w-]{1,100})\/?$/.exec(one.profileUrl)?.[1] ?? one.slug : one?.primarySlug ?? one?.slug;
  const ein = typeof one?.ein === 'string' ? one.ein.replace(/\D/g, '') : '';
  if (!slug || !/^[\w-]{1,100}$/.test(slug) || !/^\d{9}$/.test(ein) || typeof one.name !== 'string') return undefined;
  const clean = (value, most) => (typeof value === 'string' ? value.replace(/[\p{Cc}\p{Cf}]/gu, ' ').replace(/\s+/g, ' ').trim().slice(0, most) : '');
  const logo = typeof one.logoUrl === 'string' && /^https:\/\//.test(one.logoUrl) ? one.logoUrl : undefined;
  const website = typeof one.websiteUrl === 'string' && /^https?:\/\//.test(one.websiteUrl) ? one.websiteUrl : undefined;
  return { id: `eo-${slug}`, slug, name: clean(one.name, 90), about: clean(one.description, 220), ein, country: 'US', partner: 'Every.org', ...(logo && { logo }), ...(website && { website }) };
};

export function makeCharities({ key, webhookToken, isStaging = false, secret, allowsTest = true, fetcher = fetch, now = Date.now } = {}) {
  const isTest = !key;
  /** No partner and no test data (the real server before Every.org is set up): charity lives are closed, with no made-up charities. */
  const isClosed = isTest && !allowsTest;
  const site = isStaging ? 'https://staging.every.org' : 'https://www.every.org';
  // The charity list is the same public one either way; only giving uses staging while testing.
  const api = 'https://partners.every.org/v0.2';
  /** Searches asked lately, so the same words don't go to Every.org again for 30 minutes. */
  const searches = new Map();
  /** Charities seen lately, by id, so a host's pick doesn't need asking about again. */
  const known = new Map();
  const remember = (list) => { for (const one of list) known.set(one.id, { charity: one, at: now() }); return list; };
  const ask = async (path) => {
    const response = await fetcher(`${api}/${path}${path.includes('?') ? '&' : '?'}apiKey=${encodeURIComponent(key)}`, { signal: AbortSignal.timeout(8_000) });
    if (!response.ok) throw new Error(`Every.org ${response.status}`);
    return response.json();
  };

  return {
    isTest,
    partner: isTest ? undefined : 'Every.org',
    isStaging: !isTest && isStaging,
    /** Can a host in this country raise money on a live? Test mode: anywhere. Every.org: US hosts. */
    servesHost: (country) => !isClosed && (isTest || country === 'US'),
    /** Charities matching the words: the made-up ones in test mode, else Every.org's. */
    async search(words) {
      const asked = String(words ?? '').replace(/[^\p{L}\p{N} '&.-]/gu, ' ').replace(/\s+/g, ' ').trim().slice(0, 60);
      if (isClosed) return [];
      if (isTest) return testCharities.filter((one) => !asked || one.name.toLowerCase().includes(asked.toLowerCase()) || one.cause.toLowerCase().includes(asked.toLowerCase()));
      if (asked.length < 2) return [];
      const kept = searches.get(asked.toLowerCase());
      if (kept && now() - kept.at < SEARCH_MS) return kept.list;
      const answer = await ask(`search/${encodeURIComponent(asked)}?take=20`);
      const list = remember((Array.isArray(answer?.nonprofits) ? answer.nonprofits : []).map(fromEveryOrg).filter(Boolean));
      if (searches.size >= SEARCH_KEEP) searches.delete(searches.keys().next().value);
      searches.set(asked.toLowerCase(), { list, at: now() });
      return list;
    },
    /** One charity by its id, for a host's pick; undefined if it isn't a real one. */
    async find(id) {
      if (isClosed) return undefined;
      if (isTest) return charityOf(id);
      if (typeof id !== 'string' || !/^eo-[\w-]{1,100}$/.test(id)) return undefined;
      const seen = known.get(id);
      if (seen && now() - seen.at < KNOWN_MS) return seen.charity;
      const answer = await ask(`nonprofit/${encodeURIComponent(id.slice(3))}`);
      const charity = fromEveryOrg(answer?.data?.nonprofit ?? answer?.nonprofit);
      return charity && remember([charity])[0].id === id ? charity : undefined;
    },
    /** The partner's donate page for one gift, with Huddle's id for it so the partner's message can be matched. */
    donateLink(charity, amount, donationId) {
      const query = new URLSearchParams({ amount: String(amount), frequency: 'ONCE', partner_donation_id: donationId, ...(webhookToken && { webhook_token: webhookToken }) });
      return `${site}/${encodeURIComponent(charity.slug)}?${query}#donate`;
    },
    /** Whether a gift message came to the secret address, so nobody else can make one up. */
    isPartnerAddress: (given) => !!secret && typeof given === 'string' && given.length === secret.length && timingSafeEqual(Buffer.from(given), Buffer.from(secret)),
    webhookPath: secret ? `/charity/every-org/${secret}` : undefined,
    hasWebhook: !!webhookToken,
  };
}

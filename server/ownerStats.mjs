// The owner's dashboard: how Huddle is doing. People a day, week and month, new people and how many come back, which
// features are used, Live, business pages and promotions, and money by product. Only totals. Like /review, it opens
// only on this computer, by the name localhost: never through the tunnel or a hosting service.
import { countriesSection, featuresMoneySection, funnelSection, goalsSection, growthSection, healthSection } from './statsMore.mjs';
import { createHash, timingSafeEqual } from 'node:crypto';

const isLoopback = (address) => ['127.0.0.1', '::1', '::ffff:127.0.0.1'].includes(address ?? '');
const escape = (text) => String(text ?? '').replace(/[&<>"']/g, (letter) => `&#${letter.charCodeAt(0)};`);
const number = (value) => (typeof value === 'number' ? value.toLocaleString('en-US') : escape(value));
const money = (cents) => `$${(cents / 100).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

/** What each feature is called on the page. */
const featureNames = {
  chats: 'Chats opened', messages: 'Messages sent', groups: 'Groups opened', calls: 'Calls', askAI: 'Ask AI questions', aiInChat: 'AI in chats', status: 'Status viewed',
  statusPost: 'Status posted', reviews: 'Reviews opened', dealOpen: 'Deals opened', live: 'Live opened', liveStart: 'Lives started', liveWatch: 'Lives watched', liveGift: 'Live gifts sent', livePrivatePaid: 'Private lives paid for',
  charityGift: 'Charity gifts', starLive: 'Star lives', liveConnect: 'Live Connect calls', businesses: 'Businesses tab', businessChat: 'Business chats', booking: 'Booking requests',
  seatBooking: 'Seat and ticket requests', businessPage: 'Business pages published', promotion: 'Promotions bought', followerPost: 'Follower posts', cineChat: 'CineChat', dating: 'Find a friend',
  docs: 'Docs', polls: 'Polls', location: 'Location shared',
};
const productNames = { coins: 'Live coins', plus: 'Live Plus', businessPlan: 'Business plans', promotion: 'Promotions', callMinutes: 'Business call minutes', locationPlan: 'Brand locations', liveTicket: 'Live tickets', other: 'Other' };

/** A bar chart of a count each day, drawn as SVG on the page. Hidden days ("under 10") show as no bar. */
function bars(days, key, colour) {
  const values = days.map((one) => (typeof one[key] === 'number' ? one[key] : 0));
  const most = Math.max(1, ...values);
  const width = 640; const height = 120; const step = width / values.length;
  const rects = values.map((value, i) => `<rect x="${(i * step + 1).toFixed(1)}" y="${(height - (value / most) * (height - 14)).toFixed(1)}" width="${Math.max(1, step - 2).toFixed(1)}" height="${((value / most) * (height - 14)).toFixed(1)}" rx="2" fill="${colour}"><title>${escape(days[i].date)}: ${number(days[i][key])}</title></rect>`).join('');
  return `<svg viewBox="0 0 ${width} ${height + 16}" style="width:100%;max-width:${width}px"><text x="0" y="10" fill="#8e8e93" font-size="10">${number(most)}</text>${rects}
    <text x="0" y="${height + 14}" fill="#8e8e93" font-size="10">${escape(days[0]?.date)}</text><text x="${width}" y="${height + 14}" fill="#8e8e93" font-size="10" text-anchor="end">${escape(days.at(-1)?.date)}</text></svg>`;
}

/** Bars that go up for a profit day (green) and down for a loss day (red), in dollars. */
function profitBars(days) {
  const values = days.map((one) => one.profit);
  const most = Math.max(0.01, ...values.map(Math.abs));
  const width = 640; const height = 140; const middle = height / 2; const step = width / Math.max(1, values.length);
  const rects = values.map((value, i) => { const size = (Math.abs(value) / most) * (middle - 8); return `<rect x="${(i * step + 1).toFixed(1)}" y="${(value >= 0 ? middle - size : middle).toFixed(1)}" width="${Math.max(1, step - 2).toFixed(1)}" height="${Math.max(0.5, size).toFixed(1)}" rx="2" fill="${value >= 0 ? '#30d158' : '#ff453a'}"><title>${escape(days[i].date)}: ${value >= 0 ? '' : '−'}$${Math.abs(value).toFixed(2)}</title></rect>`; }).join('');
  return `<svg viewBox="0 0 ${width} ${height + 16}" style="width:100%;max-width:${width}px"><line x1="0" x2="${width}" y1="${middle}" y2="${middle}" stroke="#3a3a3c"/><text x="0" y="10" fill="#8e8e93" font-size="10">+$${most.toFixed(2)}</text><text x="0" y="${height}" fill="#8e8e93" font-size="10">−$${most.toFixed(2)}</text>${rects}
    <text x="0" y="${height + 14}" fill="#8e8e93" font-size="10">${escape(days[0]?.date ?? '')}</text><text x="${width}" y="${height + 14}" fill="#8e8e93" font-size="10" text-anchor="end">${escape(days.at(-1)?.date ?? '')}</text></svg>`;
}

/** Fixed costs a month, in dollars: the server and backups, Apple's yearly fee and the web address, spread over the year. */
export const fixedMonthly = { server: 14, apple: 99 / 12, domain: 11.2 / 12 };

/**
 * Business tracking for one month, chosen in a dropdown: people, AI spending, money in and profit or loss, each day as
 * bars. Profit = what Huddle keeps after the store's 15% − AI − the fixed costs for that day (an estimate).
 */
/** One month's totals: money in, AI, fixed costs so far and profit, the same math as the business bars. */
export function monthTotals({ month, usageMonth, aiDays = {}, storeShare = 0.15 }) {
  const daily = usageMonth?.daily ?? [];
  const daysInMonth = new Date(Date.UTC(Number(month.slice(0, 4)), Number(month.slice(5, 7)), 0)).getUTCDate();
  const fixed = (Object.values(fixedMonthly).reduce((sum, value) => sum + value, 0) / daysInMonth) * daily.length;
  const moneyIn = daily.reduce((sum, one) => sum + one.cents, 0) / 100;
  const ai = daily.reduce((sum, one) => sum + (aiDays[one.date] ?? 0), 0);
  return { moneyIn, ai, fixed, profit: moneyIn * (1 - storeShare) - ai - fixed, people: usageMonth?.people ?? 0, newPeople: daily.reduce((sum, one) => sum + one.new, 0) };
}

export function businessSection({ month, usageMonth, aiDays = {}, storeShare = 0.15 }) {
  if (!usageMonth) return '';
  const dollars = (value) => `${value < 0 ? '−' : ''}$${Math.abs(Math.round(value * 100) / 100).toFixed(2)}`;
  const months = [...new Set([...usageMonth.months, ...Object.keys(aiDays).map((day) => day.slice(0, 7)), month])].sort().reverse();
  const daysInMonth = new Date(Date.UTC(Number(month.slice(0, 4)), Number(month.slice(5, 7)), 0)).getUTCDate();
  const fixedADay = Object.values(fixedMonthly).reduce((sum, value) => sum + value, 0) / daysInMonth;
  const days = usageMonth.daily.map((one) => {
    const moneyIn = one.cents / 100;
    const ai = aiDays[one.date] ?? 0;
    return { ...one, moneyIn, ai, profit: moneyIn * (1 - storeShare) - ai - fixedADay };
  });
  const sum = (key) => days.reduce((total, one) => total + one[key], 0);
  const [moneyIn, ai, profit] = [sum('moneyIn'), sum('ai'), sum('profit')];
  const fixed = fixedADay * days.length;
  const name = (id) => new Date(`${id}-01T00:00:00Z`).toLocaleDateString('en-US', { month: 'long', year: 'numeric', timeZone: 'UTC' });
  const tile = (label, value, note = '', tone = '') => `<div class="tile"><b${tone ? ` style="color:${tone}"` : ''}>${value}</b><span>${escape(label)}</span>${note ? `<i>${escape(note)}</i>` : ''}</div>`;
  const moneyBars = (key, colour) => bars(days.map((one) => ({ date: one.date, [key]: Math.round(one[key] * 100) / 100 })), key, colour);
  return `<h2 id="business">Business tracking</h2>
<form method="get" action="/stats" style="margin:0 0 12px"><input type="hidden" name="tab" value="overview"><select name="month" onchange="this.form.submit()" style="font:15px -apple-system,system-ui,sans-serif;background:#1c1c1e;color:#f5f5f7;border:1px solid #3a3a3c;border-radius:10px;padding:8px 12px">
${months.map((id) => `<option value="${id}"${id === month ? ' selected' : ''}>${escape(name(id))}</option>`).join('')}</select> <noscript><button>Show</button></noscript></form>
<div class="tiles">${tile('People this month', number(usageMonth.people))}${tile('New people', number(sum('new')))}${tile('Money in', dollars(moneyIn), 'test purchases until real payments')}
${tile('AI spent', dollars(ai), 'Claude + voice')}${tile('Fixed costs', dollars(fixed), 'about: server, Apple, web address')}
${tile(profit >= 0 ? 'Profit' : 'Loss', dollars(Math.abs(profit)), `after the store's ${Math.round(storeShare * 100)}%`, profit >= 0 ? '#30d158' : '#ff6961')}</div>
<div class="box" style="margin-top:12px">
<p class="note" style="margin-top:0"><b style="color:#f5f5f7">User growth</b> · people each day</p>${bars(days, 'active', '#0a84ff')}
<p class="note">New people each day</p>${bars(days, 'new', '#30d158')}
<p class="note"><b style="color:#f5f5f7">AI budget spent</b> · dollars each day</p>${moneyBars('ai', '#bf5af2')}
<p class="note"><b style="color:#f5f5f7">Money in</b> · dollars each day</p>${moneyBars('moneyIn', '#ffd60a')}
<p class="note"><b style="color:#f5f5f7">Profit or loss</b> · each day: green made money, red lost money</p>${profitBars(days)}
</div>
<p class="note">Daily numbers are kept 120 days. Fixed costs are spread evenly over the month, so a quiet day shows a small loss.</p>`;
}

/** True when the two texts match, taking the same time whatever they are. */
const same = (a, b) => { const left = createHash('sha256').update(a).digest(); const right = createHash('sha256').update(b).digest(); return timingSafeEqual(left, right); };

/**
 * `password` (HUDDLE_STATS_PASSWORD in server/.env, at least 12 letters) lets the page open from anywhere, such as a
 * phone through the tunnel, after the browser asks for it. Without one it opens only on this computer. After 10 wrong
 * tries in 15 minutes, every try is refused until the 15 minutes are up.
 */
/**
 * Huddle AI money: paying people and free people on two tabs, and the Claude credit math. Claude doesn't let an API key
 * read the account's balance, so "left" is the credit the owner says they added minus what Huddle has spent since.
 */
export function aiMoneySection(ai, { credit, since, today, storeShare = 0.15 } = {}) {
  if (!ai) return '';
  const dollars = (value) => `$${(Math.round(value * 100) / 100).toFixed(2)}`;
  const kind = (name) => ai.kinds[name] ?? { dollars: 0, people: 0 };
  const [paying, free, owner] = [kind('paying'), kind('free'), kind('owner')];
  const paidIn = ai.paidIn?.dollars ?? 0;
  const keptAfterStore = paidIn * (1 - storeShare);
  const profit = keptAfterStore - paying.dollars;
  const dayOfMonth = Number(today.slice(8, 10));
  const daysInMonth = new Date(Date.UTC(Number(today.slice(0, 4)), Number(today.slice(5, 7)), 0)).getUTCDate();
  const monthDays = Object.entries(ai.days).filter(([day]) => day.startsWith(ai.month));
  const spentMonth = monthDays.reduce((sum, [, value]) => sum + value, 0);
  const perMonth = (value) => (dayOfMonth ? (value / dayOfMonth) * daysInMonth : value);
  const projected = perMonth(spentMonth);
  const freeProjected = perMonth(free.dollars);
  const perFree = free.people ? freeProjected / free.people : 0;
  const shared = Math.max(0, spentMonth - paying.dollars - free.dollars - owner.dollars);
  const spentSince = since ? Object.entries(ai.days).filter(([day]) => day >= since).reduce((sum, [, value]) => sum + value, 0) : 0;
  const left = credit > 0 ? credit - spentSince : undefined;
  const keepIn = projected * 1.25;
  const tile = (label, value, note = '', tone = '') => `<div class="tile"><b${tone ? ` style="color:${tone}"` : ''}>${value}</b><span>${label}</span>${note ? `<i>${note}</i>` : ''}</div>`;
  const green = '#30d158', red = '#ff6961', orange = '#ffb340';
  return `<h2>Huddle AI money · ${ai.month}</h2>
<style>.tabs input{display:none}.tabs label{display:inline-block;padding:7px 14px;border-radius:16px;background:#1c1c1e;border:1px solid #2c2c2e;margin:0 6px 10px 0;cursor:pointer;font-weight:600}
.tabs .pane{display:none}#t-pay:checked~.p-pay,#t-free:checked~.p-free,#t-credit:checked~.p-credit{display:block}
#t-pay:checked~.bar label[for=t-pay],#t-free:checked~.bar label[for=t-free],#t-credit:checked~.bar label[for=t-credit]{background:#f5f5f7;color:#000}</style>
<div class="tabs"><input type="radio" name="ai" id="t-pay" checked><input type="radio" name="ai" id="t-free"><input type="radio" name="ai" id="t-credit">
<div class="bar"><label for="t-pay">Paying people</label><label for="t-free">Free people</label><label for="t-credit">Claude credit</label></div>
<div class="pane p-pay"><div class="tiles">
${tile('People who paid for AI', String(paying.people), 'used AI this month')}
${tile('They paid for AI', dollars(paidIn), `${ai.paidIn?.buys ?? 0} purchases${ai.paidIn?.otherCurrency ? ` · ${ai.paidIn.otherCurrency} in other currencies not added` : ''}`)}
${tile('Huddle keeps', dollars(keptAfterStore), `after Apple's or Google's ${Math.round(storeShare * 100)}%`)}
${tile('Their AI cost', dollars(paying.dollars), 'Claude, for their answers')}
${tile(profit >= 0 ? 'Profit from paying people' : 'Loss on paying people', dollars(Math.abs(profit)), 'kept − their AI cost', profit >= 0 ? green : red)}</div>
<p class="note">Test purchases until real App Store and Google Play payments are on.</p></div>
<div class="pane p-free"><div class="tiles">
${tile('Free people using AI', String(free.people), 'this month')}
${tile('Their AI cost so far', dollars(free.dollars), 'this month')}
${tile('About this much a month', dollars(freeProjected), 'at this month\'s pace', orange)}
${tile('Each free person costs', dollars(perFree), 'about, a month')}
${tile('You, testing', dollars(owner.dollars), `${owner.people} of your numbers · not counted as free`)}</div>
<p class="note">This is what Huddle pays to keep the free plan going. Paying people's profit should be bigger than this.</p></div>
<div class="pane p-credit"><div class="tiles">
${tile('Claude credit left', left === undefined ? '–' : dollars(left), left === undefined ? 'type what you added: HUDDLE_AI_CREDIT_USD' : `about: ${dollars(credit)} added${since ? ` on ${since}` : ''} − ${dollars(spentSince)} spent`, left === undefined ? '' : left < keepIn ? red : green)}
${tile('All AI spent this month', dollars(spentMonth), `${dollars(shared)} not tied to anyone: news, translations, checks`)}
${tile('About this much a month', dollars(projected), 'at this month\'s pace')}
${tile('Keep at least this in Claude', dollars(keepIn), 'a month\'s AI + 25% spare', orange)}</div>
<p class="note">Claude doesn't let Huddle read the exact balance: it's in the <a href="https://console.anthropic.com/settings/billing" target="_blank" rel="noopener noreferrer">Claude Console, under Billing</a>. Turn on auto-reload there so AI never stops.${left !== undefined && left < keepIn ? ' <b style="color:#ff6961">Add credit: less than a month\'s AI is left.</b>' : ''}</p></div>
</div>`;
}

/**
 * Every outside service Huddle pays for or relies on: what it costs, what's used this month, whether it renews or tops
 * up by itself, and when it needs an upgrade. The same list as docs/SERVICES.md; update both together.
 */
export function servicesSection({ video, aiMonth = 0, codes = 0, keys = {}, today }) {
  const dollars = (value) => `$${(Math.round(value * 100) / 100).toFixed(2)}`;
  const daysTo = (day) => Math.round((Date.parse(`${day}T00:00:00Z`) - Date.parse(`${today}T00:00:00Z`)) / 86_400_000);
  const soon = (day, label) => { const left = daysTo(day); return left < 0 ? `<b style="color:#ff6961">${label} ${-left} days ago</b>` : left <= 30 ? `<b style="color:#ffb340">${label} in ${left} days</b>` : `${label} in ${left} days`; };
  const videoLeft = video?.hasVideo ? video.freeMinutes - video.minutes : undefined;
  const rows = [
    ['Claude (Anthropic)', 'Huddle AI answers, checks, news, translations', `${dollars(aiMonth)} this month`, 'Prepaid credit', 'Auto-reload: turn on in Console → Billing (Huddle can\'t see if it\'s on)', aiMonth > 0 ? 'Keep a month of AI + 25% in credit (see Claude credit tab)' : '–', 'https://console.anthropic.com/settings/billing'],
    ['OpenAI', 'Clear voice-to-text for the AI mic', 'In the Claude/AI total above · about $0.006 a minute', 'Prepaid credit', 'Auto-recharge: platform.openai.com → Billing', 'Key limit $10 a month while testing: raise before launch', 'https://platform.openai.com/settings/organization/billing/overview'],
    ['Twilio', 'Sign-in codes by text', `${codes} codes this month${keys.twilio ? '' : ' · off'}`, 'Free trial (about 40 codes, verified numbers only)', 'No auto-pay on trial', soon('2027-01-28', 'Trial ends') + ': upgrade before launch, then about $0.05 a code', 'https://console.twilio.com/'],
    ['LiveKit Cloud', 'Live video: CineChat Live, calls, dating', videoLeft === undefined ? 'Off' : `${video.minutes} used · ${videoLeft} of ${video.freeMinutes} free minutes left`, 'Free Build plan', 'No card: video pauses when the free minutes run out', videoLeft !== undefined && videoLeft < video.freeMinutes * 0.3 ? '<b style="color:#ffb340">Low: add a paid plan or our own LiveKit server</b>' : 'Before launch: our own LiveKit server', 'https://cloud.livekit.io/'],
    ['AWS Lightsail', 'The server, its fixed address and nightly backups', 'About $13–15 a month', '$12 a month server + backups', 'Monthly bill, automatic (card on AWS)', 'Budget alert at $25 a month · bigger server once many people use Huddle', 'https://lightsail.aws.amazon.com/'],
    ['Apple Developer', 'App Store, TestFlight, push alerts', '$99 a year', 'Individual', 'Renews by itself', soon('2027-12-29', 'Renews'), 'https://developer.apple.com/account'],
    ['huddlechat.org', 'Web address and support@ email (Cloudflare)', '$8.50 first year, then $11.20 a year', 'Cloudflare Registrar', 'Auto-renew on', soon('2027-12-29', 'Renews'), 'https://dash.cloudflare.com/'],
    ['Resend', 'Owner alert emails', keys.resend ? 'On' : 'Not set up', 'Free: 3,000 emails a month', 'No card', '–', 'https://resend.com/'],
  ];
  return `<h2>Services and bills</h2>
<p class="note">Everything Huddle pays for or relies on. Amounts with "about" are estimates; each service's own billing page is exact.</p>
<div class="box" style="overflow-x:auto"><table><tr><th>Service</th><th>Used this month</th><th>Plan</th><th>Pays by itself?</th><th>When to upgrade or renew</th></tr>
${rows.map(([name, what, used, plan, auto, upgrade, link]) => `<tr><td><a href="${link}" target="_blank" rel="noopener noreferrer"><b>${name}</b></a><br><span class="note">${what}</span></td><td>${used}</td><td>${plan}</td><td>${auto}</td><td>${upgrade}</td></tr>`).join('')}
</table></div>`;
}

export function makeOwnerStats({ isBehindProxy, usage, referrals, groups, pages, ads, spending, videoUse, aiMoney, aiCredit = {}, codesSent, keys = {}, health, plusReport, goals, password, now = Date.now }) {
  const hasPassword = typeof password === 'string' && password.length >= 12;
  let wrong = [];
  return async (req, res, url, { reply }) => {
    const isLocalName = /^(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/.test(req.headers.host ?? '');
    const isHere = !isBehindProxy && !req.headers['x-forwarded-for'] && isLoopback(req.socket.remoteAddress) && isLocalName;
    if (!isHere) {
      if (!hasPassword) { reply(res, 404, { error: 'Not found' }); return true; }
      wrong = wrong.filter((at) => at > now() - 15 * 60_000);
      const given = /^Basic (.+)$/.exec(req.headers.authorization ?? '')?.[1];
      const typed = given ? Buffer.from(given, 'base64').toString('utf8').split(':').slice(1).join(':') : '';
      if (wrong.length >= 10 || !given || !same(typed, password)) {
        if (given) wrong.push(now());
        res.writeHead(401, { 'www-authenticate': 'Basic realm="Huddle stats", charset="UTF-8"', 'content-type': 'text/plain', 'cache-control': 'no-store' });
        res.end(wrong.length >= 10 ? 'Too many wrong tries. Wait 15 minutes.' : 'Huddle stats: type your password.');
        return true;
      }
    }
    if (url.pathname === '/stats/goals' && req.method === 'POST') {
      let text = '';
      for await (const part of req) { text += part; if (text.length > 2000) break; }
      goals?.set(new URLSearchParams(text));
      res.writeHead(303, { location: '/stats?tab=overview', 'cache-control': 'no-store' });
      res.end();
      return true;
    }
    if (url.pathname !== '/stats') return false;
    const days = [7, 30, 90].includes(Number(url.searchParams.get('days'))) ? Number(url.searchParams.get('days')) : 30;
    const tab = ['overview', 'money', 'people', 'services'].includes(url.searchParams.get('tab')) ? url.searchParams.get('tab') : 'overview';
    const asked = url.searchParams.get('month');
    const month = /^\d{4}-\d{2}$/.test(asked ?? '') ? asked : new Date(now()).toISOString().slice(0, 7);
    const usageMonth = usage?.month?.(month);
    const ai = aiMoney?.();
    const totals = monthTotals({ month, usageMonth, aiDays: ai?.days ?? {} });
    const plus = plusReport?.();
    const report = usage?.report(days);
    const business = pages?.ownerReport?.();
    const promos = ads?.();
    const spent = spending?.();
    // LiveKit video minutes this month, against the free 5,000: a warning at the top from 70%.
    const video = videoUse?.();
    const videoShare = video?.hasVideo && video.freeMinutes ? video.minutes / video.freeMinutes : 0;
    const tile = (label, value, note = '') => `<div class="tile"><b>${value}</b><span>${escape(label)}</span>${note ? `<i>${escape(note)}</i>` : ''}</div>`;
    const comeBack = (one, label) => tile(label, one?.share !== undefined ? `${one.share}%` : '–', one?.share !== undefined ? `${number(one.back)} of ${number(one.started)}` : 'no new people yet');
    const live = (name) => report?.features.find((one) => one.name === name)?.count ?? 0;
    const allMoney = report?.money ?? [];
    const promoCents = Math.round((promos?.dollars ?? 0) * 100);
    const totalCents = allMoney.reduce((sum, one) => sum + one.cents, 0) + promoCents;
    res.writeHead(200, { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' });
    res.end(`<!DOCTYPE html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Huddle · How it's doing</title><style>
  body{font:15px -apple-system,system-ui,sans-serif;background:#000;color:#f5f5f7;margin:0;padding:24px;max-width:960px}
  h1{font-size:26px;margin:0 0 4px} h2{font-size:19px;margin:30px 0 10px} .note{color:#8e8e93;font-size:13px;margin:4px 0 12px}
  .tiles{display:grid;grid-template-columns:repeat(auto-fill,minmax(150px,1fr));gap:10px} .tile{background:#1c1c1e;border:1px solid #2c2c2e;border-radius:14px;padding:12px;display:flex;flex-direction:column;gap:2px}
  .tile b{font-size:24px} .tile span{color:#aeaeb2;font-size:13px} .tile i{color:#8e8e93;font-size:12px;font-style:normal}
  table{border-collapse:collapse;width:100%;font-size:14px} th,td{text-align:left;padding:7px 8px;border-bottom:1px solid #2c2c2e} th{color:#8e8e93;font-weight:600} td.n{text-align:right}
  .tabbar{display:flex;gap:8px;flex-wrap:wrap;margin:16px 0 4px;position:sticky;top:0;background:#000;padding:10px 0;z-index:2} .tabbar a{padding:9px 16px;border-radius:20px;background:#1c1c1e;border:1px solid #2c2c2e;color:#f5f5f7;text-decoration:none;font-weight:600} .tabbar a.on{background:#f5f5f7;color:#000}
  .box{background:#1c1c1e;border:1px solid #2c2c2e;border-radius:14px;padding:14px} nav a{color:#9ec2ff;margin-right:14px} a{color:#9ec2ff}
</style></head><body>
<h1>How Huddle is doing</h1>
<p class="note">Exact totals, for you only, from phones with “Help improve Huddle” on. No names, phone numbers, chats or places: each phone is counted with a code that changes every day.</p>
${tab === 'services' && video?.hasVideo ? `<div class="box" style="margin:12px 0;${videoShare >= 0.7 ? `border-color:${videoShare >= 1 ? '#ff453a' : '#ff9f0a'}` : ''}">
<p class="note" style="margin:0 0 4px">LiveKit live video · ${escape(video.month)}</p>
<b style="font-size:28px;color:${videoShare >= 1 ? '#ff6961' : videoShare >= 0.7 ? '#ffb340' : '#30d158'}">${number(Math.max(0, video.freeMinutes - video.minutes))}</b> <span style="color:#aeaeb2">free minutes left this month</span>
<p class="note" style="margin:6px 0 0">${number(video.minutes)} of ${number(video.freeMinutes)} used (${Math.round(videoShare * 100)}%). One person in a live or call for one minute uses one minute. ${videoShare >= 1 ? '<b style="color:#ff6961">Used up: new lives wait until next month. Add a paid LiveKit plan to keep video on.</b>' : videoShare >= 0.7 ? '<b style="color:#ffb340">Running low.</b>' : 'The count starts again on the 1st.'}</p></div>` : ''}
<div class="tabbar">${[['overview', 'Overview'], ['money', 'Money'], ['people', 'People'], ['services', 'Services & health']].map(([id, label]) => `<a href="/stats?tab=${id}&month=${month}"${id === tab ? ' class="on"' : ''}>${label}</a>`).join('')}${isHere ? '<a href="/review">Reports →</a>' : ''}</div>
${tab === 'overview' ? `${goalsSection({ goals: goals?.get() ?? {}, people: totals.people, paying: plus?.payingNow ?? 0, profit: totals.profit })}
${businessSection({ month, usageMonth, aiDays: ai?.days ?? {} })}` : ''}
${tab === 'money' ? `${aiMoneySection(ai, { ...aiCredit, today: new Date(now()).toISOString().slice(0, 10) })}
${growthSection({ plus, month, aiMoney: ai, moneyCents: Math.round(totals.moneyIn * 100), people: totals.people })}
${featuresMoneySection({ money: report?.money ?? [], aiPaying: ai?.kinds?.paying?.dollars ?? 0, videoMinutes: video?.minutes ?? 0, freeVideo: video?.freeMinutes ?? 5000 })}` : ''}
${tab === 'people' ? `${funnelSection({ funnel: usageMonth?.funnel })}${countriesSection({ countries: usageMonth?.countries })}` : ''}
${tab === 'services' ? `${healthSection({ health: health?.(), outOfCreditAt: spent?.outOfCreditAt, now: now() })}` : ''}
${tab === 'people' ? `<p class="note" style="margin-top:20px">${[7, 30, 90].map((one) => `<a href="/stats?tab=people&days=${one}"${one === days ? ' style="font-weight:700;color:#fff"' : ''}>Last ${one} days</a>`).join(' · ')}</p>` : ''}

${tab === 'people' ? `<h2>People</h2>
${report ? `<div class="tiles">${tile('Using Huddle today', number(report.today))}${tile('This week', number(report.week))}${tile('This month', number(report.month))}${tile(`New in ${days} days`, number(report.newInAll))}
${comeBack(report.comeBack.day1, 'Back the next day')}${comeBack(report.comeBack.day7, 'Back after 7 days')}${comeBack(report.comeBack.day30, 'Back after 30 days')}</div>
<div class="box" style="margin-top:12px"><p class="note" style="margin-top:0">People each day</p>${bars(report.daily, 'active', '#0a84ff')}<p class="note">New people each day</p>${bars(report.daily, 'new', '#30d158')}</div>` : '<p class="note">Off.</p>'}
<p class="note">Downloads are counted by the stores: <a href="https://appstoreconnect.apple.com" target="_blank" rel="noopener noreferrer">App Store Connect</a> (Analytics) and <a href="https://play.google.com/console" target="_blank" rel="noopener noreferrer">Google Play Console</a> (Statistics), once Huddle is published.</p>` : ''}

${tab === 'money' ? `<h2>All money in · last ${days} days</h2>
<div class="tiles">${tile(`All paid in ${days} days`, money(totalCents), 'test purchases until real payments are on')}
${allMoney.map((one) => tile(productNames[one.kind] ?? one.kind, money(one.cents), `${number(one.count)} purchases${one.isTest ? ' · test' : ''}`)).join('')}
${tile('Promotions (all time)', money(promoCents), `${number(promos?.bought ?? 0)} bought · sample prices`)}</div>
${spent ? `<p class="note">Huddle AI cost today: <b>${money(Math.round(spent.dollars * 100))}</b> of a ${money(Math.round(spent.cap * 100))} daily cap${spent.noLimits ? ' (not applied while testing)' : ''}.</p>` : ''}
<p class="note">Live coins and Plus are in US dollars only; purchases in other currencies aren't added here yet. Once Apple, Google or Stripe payments are on, their own reports are the true totals.</p>` : ''}

${tab === 'services' ? (() => { const today = new Date(now()).toISOString().slice(0, 10); const one = aiMoney?.(); const aiMonth = one ? Object.entries(one.days).filter(([day]) => day.startsWith(one.month)).reduce((sum, [, value]) => sum + value, 0) : 0;
  return servicesSection({ video, aiMonth, codes: codesSent?.() ?? 0, keys, today }); })() : ''}

${tab === 'people' ? `<h2>Groups</h2>
${(() => { const one = groups?.ownerReport(); return one ? `<div class="tiles">${tile('Groups', number(one.groups), `${number(one.public)} public`)}${tile('Members in groups', number(one.members))}${tile('Private trip chats', number(one.directChats))}${tile('Group messages', number(one.messages), 'kept 90 days')}</div>
${Object.keys(one.kinds).length ? `<p class="note">By kind: ${Object.entries(one.kinds).map(([kind, n]) => `${escape(kind)} ${number(n)}`).join(' · ')}</p>` : ''}` : '<p class="note">Off: the AI server isn\'t running.</p>'; })()}

<h2>Invite rewards</h2>
${(() => { const one = referrals?.report(); return one ? `<div class="tiles">${tile('Invite codes used', number(one.used))}${tile('Friends who bought', number(one.rewarded), 'both got credit')}${tile('Credit given', money(one.given))}${tile('Credit spent', money(one.spent))}${tile('Credit not spent yet', money(one.credit))}</div>
<p class="note">$3 Huddle credit each, for the friend and the person who invited them, after the friend's first purchase. Spent in Huddle, not cash.</p>` : '<p class="note">Off.</p>'; })()}

<h2>Live</h2>
<div class="tiles">${tile('Lives started', number(live('liveStart')))}${tile('Star lives', number(live('starLive')))}${tile('Times Live was opened', number(live('live')))}${tile('Lives watched', number(live('liveWatch')))}
${video?.hasVideo ? tile('Video minutes this month', `${number(video.minutes)}`, `of ${number(video.freeMinutes)} free · ${Math.round(videoShare * 100)}%`) : tile('Video minutes this month', '–', 'live video is off')}${tile('Gifts sent', number(live('liveGift')))}${tile('Live Connect calls', number(live('liveConnect')))}${tile('Charity gifts', number(live('charityGift')))}${tile('Coins bought', money(allMoney.find((one) => one.kind === 'coins')?.cents ?? 0))}</div>

<h2>Businesses</h2>
${business ? `<div class="tiles">${tile('Business pages', number(business.pages), `${number(business.live)} live · ${number(business.checked)} checked by website`)}${tile('Followers', number(business.followers))}
${tile('People on teams', number(business.team))}${tile('Customer chats', number(business.chats), `${number(business.messages)} messages`)}${tile('Booking requests', number(business.bookings), `${number(business.confirmed)} confirmed`)}
${tile('Follower posts', number(business.posts))}${tile('Promotions live now', number(promos?.live ?? 0), `${number(promos?.scheduled ?? 0)} scheduled · ${number(promos?.turnedDown ?? 0)} turned down`)}${tile('Promotion views', number(promos?.views ?? 0))}</div>
${Object.keys(business.kinds).length ? `<p class="note">Live pages by kind: ${Object.entries(business.kinds).map(([kind, count]) => `${escape(kind)} ${number(count)}`).join(' · ')}</p>` : ''}` : '<p class="note">Off: the AI server isn\'t running.</p>'}

<h2>Features used · last ${days} days</h2>
${report?.features.length ? `<table><tr><th>Feature</th><th style="text-align:right">Times</th><th style="text-align:right">People-days</th></tr>${report.features.map((one) => `<tr><td>${escape(featureNames[one.name] ?? one.name)}</td><td class="n">${number(one.count)}</td><td class="n">${number(one.peopleDays)}</td></tr>`).join('')}</table>
<p class="note">People-days: each person counts once for each day they used it.</p>` : '<p class="note">Nothing counted yet. Counts arrive from phones a minute after they’re used.</p>'}` : ''}
</body></html>`);
    return true;
  };
}

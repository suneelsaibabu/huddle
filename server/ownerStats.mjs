// The owner's dashboard: how Huddle is doing. People a day, week and month, new people and how many come back, which
// features are used, Live, business pages and promotions, and money by product. Only totals. Like /review, it opens
// only on this computer, by the name localhost: never through the tunnel or a hosting service.
import { createHash, timingSafeEqual } from 'node:crypto';

const isLoopback = (address) => ['127.0.0.1', '::1', '::ffff:127.0.0.1'].includes(address ?? '');
const escape = (text) => String(text ?? '').replace(/[&<>"']/g, (letter) => `&#${letter.charCodeAt(0)};`);
const number = (value) => (typeof value === 'number' ? value.toLocaleString('en-US') : escape(value));
const money = (cents) => `$${(cents / 100).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

/** What each feature is called on the page. */
const featureNames = {
  chats: 'Chats opened', messages: 'Messages sent', groups: 'Groups opened', calls: 'Calls', askAI: 'Ask AI questions', aiInChat: 'AI in chats', status: 'Status viewed',
  statusPost: 'Status posted', reviews: 'Reviews opened', dealOpen: 'Deals opened', live: 'Live opened', liveStart: 'Lives started', liveWatch: 'Lives watched', liveGift: 'Live gifts sent',
  charityGift: 'Charity gifts', starLive: 'Star lives', liveConnect: 'Live Connect calls', businesses: 'Businesses tab', businessChat: 'Business chats', booking: 'Booking requests',
  seatBooking: 'Seat and ticket requests', businessPage: 'Business pages published', promotion: 'Promotions bought', followerPost: 'Follower posts', cineChat: 'CineChat', dating: 'Dating',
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

/** True when the two texts match, taking the same time whatever they are. */
const same = (a, b) => { const left = createHash('sha256').update(a).digest(); const right = createHash('sha256').update(b).digest(); return timingSafeEqual(left, right); };

/**
 * `password` (HUDDLE_STATS_PASSWORD in server/.env, at least 12 letters) lets the page open from anywhere, such as a
 * phone through the tunnel, after the browser asks for it. Without one it opens only on this computer. After 10 wrong
 * tries in 15 minutes, every try is refused until the 15 minutes are up.
 */
export function makeOwnerStats({ isBehindProxy, usage, referrals, groups, pages, ads, spending, videoUse, password, now = Date.now }) {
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
    const days = [7, 30, 90].includes(Number(url.searchParams.get('days'))) ? Number(url.searchParams.get('days')) : 30;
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
  .box{background:#1c1c1e;border:1px solid #2c2c2e;border-radius:14px;padding:14px} nav a{color:#9ec2ff;margin-right:14px} a{color:#9ec2ff}
</style></head><body>
<h1>How Huddle is doing</h1>
<p class="note">Exact totals, for you only, from phones with “Help improve Huddle” on. No names, phone numbers, chats or places: each phone is counted with a code that changes every day.</p>
${video?.hasVideo ? `<div class="box" style="margin:12px 0;${videoShare >= 0.7 ? `border-color:${videoShare >= 1 ? '#ff453a' : '#ff9f0a'}` : ''}">
<p class="note" style="margin:0 0 4px">LiveKit live video · ${escape(video.month)}</p>
<b style="font-size:28px;color:${videoShare >= 1 ? '#ff6961' : videoShare >= 0.7 ? '#ffb340' : '#30d158'}">${number(Math.max(0, video.freeMinutes - video.minutes))}</b> <span style="color:#aeaeb2">free minutes left this month</span>
<p class="note" style="margin:6px 0 0">${number(video.minutes)} of ${number(video.freeMinutes)} used (${Math.round(videoShare * 100)}%). One person in a live or call for one minute uses one minute. ${videoShare >= 1 ? '<b style="color:#ff6961">Used up: new lives wait until next month. Add a paid LiveKit plan to keep video on.</b>' : videoShare >= 0.7 ? '<b style="color:#ffb340">Running low.</b>' : 'The count starts again on the 1st.'}</p></div>` : ''}
<nav>${[7, 30, 90].map((one) => `<a href="/stats?days=${one}"${one === days ? ' style="font-weight:700;color:#fff"' : ''}>Last ${one} days</a>`).join('')}${isHere ? '<a href="/review">Reports and sign-ups →</a>' : ''}</nav>

<h2>People</h2>
${report ? `<div class="tiles">${tile('Using Huddle today', number(report.today))}${tile('This week', number(report.week))}${tile('This month', number(report.month))}${tile(`New in ${days} days`, number(report.newInAll))}
${comeBack(report.comeBack.day1, 'Back the next day')}${comeBack(report.comeBack.day7, 'Back after 7 days')}${comeBack(report.comeBack.day30, 'Back after 30 days')}</div>
<div class="box" style="margin-top:12px"><p class="note" style="margin-top:0">People each day</p>${bars(report.daily, 'active', '#0a84ff')}<p class="note">New people each day</p>${bars(report.daily, 'new', '#30d158')}</div>` : '<p class="note">Off.</p>'}
<p class="note">Downloads are counted by the stores: <a href="https://appstoreconnect.apple.com" target="_blank" rel="noopener noreferrer">App Store Connect</a> (Analytics) and <a href="https://play.google.com/console" target="_blank" rel="noopener noreferrer">Google Play Console</a> (Statistics), once Huddle is published.</p>

<h2>Money</h2>
<div class="tiles">${tile(`All paid in ${days} days`, money(totalCents), 'test purchases until real payments are on')}
${allMoney.map((one) => tile(productNames[one.kind] ?? one.kind, money(one.cents), `${number(one.count)} purchases${one.isTest ? ' · test' : ''}`)).join('')}
${tile('Promotions (all time)', money(promoCents), `${number(promos?.bought ?? 0)} bought · sample prices`)}</div>
${spent ? `<p class="note">Huddle AI cost today: <b>${money(Math.round(spent.dollars * 100))}</b> of a ${money(Math.round(spent.cap * 100))} daily cap${spent.noLimits ? ' (not applied while testing)' : ''}.</p>` : ''}
<p class="note">Live coins and Plus are in US dollars only; purchases in other currencies aren't added here yet. Once Apple, Google or Stripe payments are on, their own reports are the true totals.</p>

<h2>Groups</h2>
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
<p class="note">People-days: each person counts once for each day they used it.</p>` : '<p class="note">Nothing counted yet. Counts arrive from phones a minute after they’re used.</p>'}
</body></html>`);
    return true;
  };
}

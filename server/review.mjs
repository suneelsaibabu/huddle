// The owner's review page for CineChat reports: http://localhost:8787/review, opened in a browser on the computer
// running the server. Only that computer can open it: phones on the Wi-Fi and the internet are turned away.
import { randomUUID } from 'node:crypto';
import { shown } from './dealStats.mjs';
import { fewestInPlace } from './pollStats.mjs';

const isLoopback = (address) => ['127.0.0.1', '::1', '::ffff:127.0.0.1'].includes(address ?? '');
const escape = (text) => String(text ?? '').replace(/[&<>"']/g, (letter) => `&#${letter.charCodeAt(0)};`);
const when = (at) => (at ? new Date(at).toLocaleString('en-US', { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }) : '');

/** Answers /review and /review/decide, and says whether it did. */
export function makeReview({ talk, isBehindProxy, dealStats, pollStats, spending, videoUse }) {
  // A new secret each start, written into the page: another website open in the same browser can't read it, so it can't press the buttons.
  const secret = randomUUID();
  return async (req, res, url, { bodyOf, reply }) => {
    if (url.pathname !== '/review' && url.pathname !== '/review/decide' && url.pathname !== '/review/polls.csv') return false;
    // Asked for by the name localhost too, so a website can't reach it by pointing its own name at this computer.
    const isLocalName = /^(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/.test(req.headers.host ?? '');
    if (isBehindProxy || req.headers['x-forwarded-for'] || !isLoopback(req.socket.remoteAddress) || !isLocalName) { reply(res, 404, { error: 'Not found' }); return true; }
    // Poll totals by place as a spreadsheet, to share with a business. Only numbers, with small places folded in.
    if (url.pathname === '/review/polls.csv') {
      res.writeHead(200, { 'content-type': 'text/csv; charset=utf-8', 'content-disposition': 'attachment; filename="huddle-poll-totals.csv"', 'cache-control': 'no-store' });
      res.end(pollStats ? pollStats.csv({ category: url.searchParams.get('category') || undefined }) : 'category,question,about,choice,country,state,city,votes\n');
      return true;
    }
    if (url.pathname === '/review/decide') {
      if (req.method !== 'POST' || req.headers['x-review-secret'] !== secret) { reply(res, 403, { error: 'Not allowed' }); return true; }
      const body = await bodyOf(req, res);
      if (!body) return true;
      const { id, decision, note } = body.json ?? {};
      const isSignUp = decision === 'approve' || decision === 'decline';
      const isCall = decision === 'call-block' || decision === 'call-keep';
      const isPhoto = decision === 'photo-hide' || decision === 'photo-keep';
      if (decision === 'profile-hide' || decision === 'profile-keep') { const done = talk.decideProfilePhoto?.(id, decision.slice('profile-'.length)); reply(res, done ? 200 : 400, {}); return true; }
      if (decision === 'charity-resume') { talk.resumeCharity?.(id); reply(res, 200, {}); return true; }
      const done = isSignUp ? talk.decideApplication(id, decision, note) : isCall ? talk.decideCallReport(id, decision.slice('call-'.length))
        : isPhoto ? talk.decideDatingPhoto(id, decision.slice('photo-'.length)) : talk.decide(id, decision);
      reply(res, done ? 200 : 400, {});
      return true;
    }
    const cases = talk.cases();
    const label = { checking: 'AI is checking', blocked: 'Writer blocked', kept: 'Kept', waiting: 'Needs your decision', lifted: 'Block lifted' };
    const rows = cases.map((one) => `
      <article class="${one.status}">
        <header><b>${escape(one.name)}</b> in ${escape(one.where)} · ${escape(when(one.sentAt))}<span class="tag">${escape(label[one.status] ?? one.status)}</span></header>
        <p>${escape(one.text) || '<i>(a GIF or sticker)</i>'}</p>
        <footer>
          AI: <b>${escape(one.verdict ?? '…')}</b> · ${one.reports} report${one.reports === 1 ? '' : 's'} on this · ${one.reportsAgainst} people reported this writer · ${one.strikes} strike${one.strikes === 1 ? '' : 's'} in 90 days
          ${one.blockedUntil ? ` · blocked until ${escape(when(one.blockedUntil))}` : ''}${one.decidedBy ? ' · decided by you' : ''}
        </footer>
        <div class="buttons">
          <button data-id="${escape(one.id)}" data-decision="block">Block writer (${one.strikes ? '1 week' : '24 hours'})</button>
          <button data-id="${escape(one.id)}" data-decision="keep">Keep, it’s fine</button>
          ${one.blockedUntil ? `<button data-id="${escape(one.id)}" data-decision="lift">Lift block</button>` : ''}
        </div>
      </article>`).join('');
    // Sign-ups to go live: Live Connect providers and stars. The badge or tick shows only after you approve.
    const topicNames = { motivation: 'Motivation', friendship: 'Friendship', travel: 'Travel', general: 'General talk', love: 'Love and relationships', fitness: 'Fitness' };
    const signUpLabel = { waiting: 'Needs your decision', approved: 'Approved', declined: 'Declined' };
    const signUps = talk.applications().map((one) => `
      <article class="${one.status === 'waiting' ? 'waiting' : one.status === 'approved' ? 'kept' : 'blocked'}">
        <header><b>${escape(one.name)}</b> · ${one.kind === 'star' ? 'Star Live' : 'Live Connect'} · ${escape(one.country)} · age ${escape(one.age)} · ${escape(when(one.at))}<span class="tag">${escape(signUpLabel[one.status] ?? one.status)}</span></header>
        ${one.kind === 'star' ? `<p><b>Known for:</b> ${escape(one.knownFor)}${one.link ? ` · <a href="${escape(one.link)}" target="_blank" rel="noopener noreferrer">${escape(one.link)}</a>` : ''}</p>` : `<p><b>Topics:</b> ${escape(one.topics.map((topic) => topicNames[topic] ?? topic).join(', '))} · <b>Shows under:</b> ${one.gender === 'f' ? 'Women' : 'Men'}</p>`}
        <p><b>Languages:</b> ${escape(one.languages.join(', '))}</p>
        <p>${escape(one.bio)}</p>
        <footer>ID check: <b>${one.idCheck === 'passed' ? 'passed' : one.idCheck === 'failed' ? 'failed' : 'not connected yet, so not checked'}</b>${one.note ? ` · your reason: ${escape(one.note)}` : ''}</footer>
        <div class="buttons">
          ${one.status !== 'approved' ? `<button data-id="${escape(one.id)}" data-decision="approve">Approve${one.kind === 'star' ? ' and give the tick' : ' with the Official badge'}</button>` : ''}
          ${one.status !== 'declined' ? `<button data-id="${escape(one.id)}" data-decision="decline" data-asks="1">${one.status === 'approved' ? 'Take the badge away' : 'Decline'}</button>` : ''}
        </div>
      </article>`).join('');
    // Reports from Live Connect calls: who reported whom, and why. The reporter has already blocked them.
    const callReports = talk.callReports().map((one) => `
      <article class="${one.status === 'waiting' ? 'waiting' : one.status === 'blocked' ? 'blocked' : 'kept'}">
        <header><b>${escape(one.fromName)}</b> reported <b>${escape(one.aboutName)}</b> · ${escape(topicNames[one.topic] ?? one.topic ?? 'a call')} · ${escape(when(one.at))}<span class="tag">${one.status === 'waiting' ? 'Needs your decision' : one.status === 'blocked' ? 'Blocked' : 'Kept'}</span></header>
        <p>${escape(one.why) || '<i>(no reason given)</i>'}</p>
        ${one.until ? `<footer>blocked until ${escape(when(one.until))}</footer>` : ''}
        ${one.status === 'waiting' ? `<div class="buttons"><button data-id="${escape(one.id)}" data-decision="call-block">Block them (24 hours, a week if again)</button><button data-id="${escape(one.id)}" data-decision="call-keep">Keep, it’s fine</button></div>` : ''}
      </article>`).join('');
    // Profile photos: reported ones first, then the newest.
    const profilePhotos = (talk.profilePhotos?.() ?? []).map((one) => `
      <figure class="${one.hidden ? 'hidden' : ''}"><img alt="" src="data:image/jpeg;base64,${one.image}"><figcaption>${escape(one.name)}${one.reported ? ' · reported' : ''}${one.hidden ? ' · hidden' : ''}</figcaption>
        <div class="buttons">${!one.hidden ? `<button data-id="${escape(one.id)}" data-decision="profile-hide">Hide</button>` : `<button data-id="${escape(one.id)}" data-decision="profile-keep">Show again</button>`}</div></figure>`).join('');
    // Charity lives on now, and each host's totals. Test mode until a donation partner is set up.
    const charityLives = (talk.charityLives?.() ?? []).map((one) => `
      <article class="${one.isPaused ? 'waiting' : 'kept'}">
        <header><b>${escape(one.host)}</b> for ${escape(one.name)} (${escape(one.cause)})<span class="tag">${one.isPaused ? 'Donations paused' : 'Taking donations'}${one.isTest ? ' · TEST' : ''}</span></header>
        <p>$${one.raised.toLocaleString()} raised${one.goal ? ` of $${one.goal.toLocaleString()}` : ''} from ${one.donors} ${one.donors === 1 ? 'donor' : 'donors'}${one.why ? ` · “${escape(one.why)}”` : ''}</p>
        ${one.isPaused ? `<div class="buttons"><button data-id="${escape(one.hostId)}" data-decision="charity-resume">Resume donations</button></div>` : ''}
      </article>`).join('');
    const charityTotals = (talk.charityTotals?.() ?? []).map((one) => `<li>${escape(one.name)}: $${one.raised.toLocaleString()} across ${one.lives} ${one.lives === 1 ? 'live' : 'lives'}</li>`).join('');
    // Dating photos: reported ones first, then the newest. Until an automatic nudity check is connected, look here.
    const datingPhotos = talk.datingPhotos().map((one) => `
      <figure class="${one.reported ? 'waiting' : one.hidden ? 'blocked' : 'kept'}">
        <img src="data:image/jpeg;base64,${one.jpeg}" alt="">
        <figcaption><b>${escape(one.name)}</b> · ${escape(when(one.at))}${one.reported ? ' · <span class="tag">Reported, hidden</span>' : one.hidden ? ' · Hidden' : ''}</figcaption>
        <div class="buttons">${!one.hidden || one.reported ? `<button data-id="${escape(one.id)}" data-decision="photo-hide">Hide</button>` : ''}${one.hidden ? `<button data-id="${escape(one.id)}" data-decision="photo-keep">Show again</button>` : ''}</div>
      </figure>`).join('');
    res.writeHead(200, { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store', 'content-security-policy': "default-src 'none'; img-src data:; style-src 'unsafe-inline'; script-src 'unsafe-inline'; connect-src 'self'", 'x-frame-options': 'DENY' });
    res.end(`<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Huddle review</title>
<style>
  body{font:15px/1.45 -apple-system,system-ui,sans-serif;background:#000;color:#f5f5f7;max-width:760px;margin:0 auto;padding:24px}
  h1{font-size:26px;margin:0 0 4px} .note{color:#8e8e93;margin:0 0 20px}
  article{background:#1c1c1e;border:1px solid #2c2c2e;border-radius:16px;padding:14px 16px;margin:0 0 12px}
  article.waiting{border-color:#ff9f0a} article.blocked{border-color:#ff453a55} article.kept,article.lifted{opacity:.7}
  header{display:flex;gap:6px;align-items:center;flex-wrap:wrap;color:#aeaeb2} header b{color:#fff}
  .tag{margin-left:auto;font-size:12px;font-weight:700;padding:3px 9px;border-radius:10px;background:#2c2c2e}
  .waiting .tag{background:#ff9f0a33;color:#ffb340} .blocked .tag{background:#ff453a33;color:#ff6961}
  p{margin:8px 0;white-space:pre-wrap;word-break:break-word} footer{color:#8e8e93;font-size:13px}
  .buttons{display:flex;gap:8px;margin-top:10px;flex-wrap:wrap}
  button{font:inherit;font-weight:600;border:0;border-radius:18px;padding:8px 14px;background:#2c2c2e;color:#fff;cursor:pointer}
  button[data-decision=block],button[data-decision=approve],button[data-decision=call-block],button[data-decision=photo-hide]{background:#f5f5f7;color:#000} a{color:#9ec2ff}
  .photos{display:grid;grid-template-columns:repeat(auto-fill,minmax(160px,1fr));gap:12px} figure{margin:0;background:#1c1c1e;border:1px solid #2c2c2e;border-radius:16px;padding:8px}
  table{border-collapse:collapse;width:100%;font-size:13px;margin-bottom:12px} th,td{text-align:left;padding:6px 8px;border-bottom:1px solid #2c2c2e} th{color:#8e8e93;font-weight:600} h2{font-size:16px;margin:16px 0 6px}
  figure.waiting{border-color:#ff9f0a} figure.blocked{opacity:.6} figure img{width:100%;aspect-ratio:4/5;object-fit:cover;border-radius:10px} figcaption{font-size:13px;color:#aeaeb2;margin:6px 2px}
</style></head><body>
<h1>Live sign-ups</h1>
<p class="note">People asking to go live on Live Connect or Star Live. They must be 18 or older. Until an ID check partner is connected, Huddle hasn’t checked their ID or face: approve only people you trust while testing.</p>
${signUps || '<p class="note">No sign-ups yet.</p>'}
<h1 style="margin-top:28px">Call reports</h1>
<p class="note">Reports from Live Connect calls. ${talk.hasVideo ? 'Video is on.' : 'Live video is off until LIVEKIT_URL, LIVEKIT_API_KEY and LIVEKIT_API_SECRET are in server/.env.'}</p>
${callReports || '<p class="note">No call reports yet.</p>'}
<h1 style="margin-top:28px">Profile photos</h1>
<p class="note">Everyone's public profile photo. Reported ones are hidden at once and show first. Hide anything with nudity, a child alone, someone else, or contact details.</p>
${profilePhotos ? `<div class="photos">${profilePhotos}</div>` : '<p class="note">No profile photos yet.</p>'}
${spendingSection(spending?.())}
${videoSection(videoUse?.())}
${pollsSection(pollStats)}
${placesSection(dealStats)}
${dealsSection(dealStats)}
<h1 style="margin-top:28px">Charity lives</h1>
${(() => {
  const partner = talk.charityPartner?.() ?? { isTest: true };
  if (partner.isTest) return '<p class="note">Test mode: the charities are made up and no money moves. Add EVERY_ORG_KEY to server/.env for real US charities. A live reported as a misleading fundraiser stops taking donations until you resume it.</p>';
  return `<p class="note">${escape(partner.partner)}${partner.isStaging ? ' practice site (staging): test cards only, no money moves' : ': real money'}. A live reported as a misleading fundraiser stops taking donations until you resume it.</p>
<p class="note">Webhook address for the partner's developer page (put your server's or tunnel's address in front): <code>${escape(partner.webhookPath ?? '')}</code>. Keep it private.
${partner.hasWebhook ? 'EVERY_ORG_WEBHOOK_TOKEN is set, so gifts are confirmed.' : 'Add EVERY_ORG_WEBHOOK_TOKEN to server/.env: until then no gift can be confirmed or counted.'}</p>`;
})()}
${charityLives || '<p class="note">No charity lives on now.</p>'}
${charityTotals ? `<ul>${charityTotals}</ul>` : ''}
<h1 style="margin-top:28px">Dating photos</h1>
<p class="note">Reported photos are hidden at once and show first. Hide anything with nudity, a child alone, someone else, or contact details. Before release, an automatic nudity check does this first.</p>
${datingPhotos ? `<div class="photos">${datingPhotos}</div>` : '<p class="note">No dating photos yet.</p>'}
<h1 style="margin-top:28px">CineChat reports</h1>
<p class="note">AI checks each reported message. If it breaks the rules, it’s hidden and its writer can’t write in CineChat for 24 hours, or a week if it happens again within 90 days. When AI isn’t sure, you decide here. Only this computer can open this page. Everything resets when the server restarts.</p>
${rows || '<p class="note">No reports yet.</p>'}
<script>
  for (const button of document.querySelectorAll('button')) button.addEventListener('click', async () => {
    button.disabled = true;
    await fetch('/review/decide', { method: 'POST', headers: { 'content-type': 'application/json', 'x-review-secret': ${JSON.stringify(secret)} }, body: JSON.stringify({ id: button.dataset.id, note: button.dataset.asks ? (prompt('Reason they’ll see (optional)') ?? '') : undefined, decision: button.dataset.decision }) });
    location.reload();
  });
</script></body></html>`);
    return true;
  };
}

const percent = (part, whole) => (whole >= 10 ? `${Math.round((part / whole) * 1000) / 10}%` : '–');
/** Reviews poll votes, by country, state and city, for selling as numbers only. Places under 50 votes are folded in. */
function pollsSection(pollStats) {
  if (!pollStats) return '<h1 style="margin-top:28px">Reviews polls</h1><p class="note">Off: the AI server isn\'t running.</p>';
  const polls = pollStats.report().slice(0, 30);
  const body = polls.length ? polls.map((poll) => `<h2>${escape(poll.category)} · ${escape(poll.question)}${poll.about ? ` · ${escape(poll.about)}` : ''} · ${poll.votes.toLocaleString('en-US')} votes</h2>
<table><tr><th>Choice</th><th>Votes</th><th>Share</th><th>Top places (country · state · city · votes)</th></tr>${poll.options.map((choice) => `<tr><td>${escape(choice.title)}</td><td>${choice.votes.toLocaleString('en-US')}</td><td>${percent(choice.votes, poll.votes)}</td><td>${choice.places.slice(0, 8).map((place) => `${escape(place.country)} · ${escape(place.state)}${place.city ? ` · ${escape(place.city)}` : ''} · ${place.votes.toLocaleString('en-US')}`).join('<br>') || '<span class="note">No place has 50 votes yet</span>'}</td></tr>`).join('')}</table>`).join('') : '<p class="note">No votes yet.</p>';
  return `<h1 style="margin-top:28px">Reviews polls by place</h1>
<p class="note">Every vote from everyone. Places come only from phones with “Help improve Reviews” on. No names, numbers or exact places; a city under ${fewestInPlace} votes is added into its state, and a state under ${fewestInPlace} into its country. <a href="/review/polls.csv">Download all as a spreadsheet (CSV)</a></p>
${body}`;
}

/** Interest in Reviews items by country, state and city: shown, opened, Tickets or Buy taps. Places under 50 are folded in. */
function placesSection(dealStats) {
  if (!dealStats?.byPlace) return '';
  const items = dealStats.byPlace(30).filter((item) => item.places.length).slice(0, 15);
  return `<h1 style="margin-top:28px">Interest by place · last 30 days</h1>
<p class="note">From phones with “Help improve Reviews” on. Buy taps are Tickets for movies and Buy for products. A city under 50 shown and opened is added into its state, and a state into its country.</p>
${items.length ? items.map((item) => `<h2>${escape(item.name)}</h2><table><tr><th>Country</th><th>State</th><th>City</th><th>Shown</th><th>Opened</th><th>Tickets or Buy taps</th><th>Shared</th></tr>${item.places.slice(0, 12).map((place) => `<tr><td>${escape(place.country)}</td><td>${escape(place.state)}</td><td>${escape(place.city)}</td><td>${place.seen.toLocaleString('en-US')}</td><td>${place.opened.toLocaleString('en-US')}</td><td>${place.buy.toLocaleString('en-US')}</td><td>${place.shared.toLocaleString('en-US')}</td></tr>`).join('')}</table>`).join('') : '<p class="note">Nothing by place yet.</p>'}`;
}

/** Deal and product stats, for showing companies what Huddle's Reviews do: the last 7 and 30 days. Counts under 10 show as "under 10". */
function dealsSection(dealStats) {
  if (!dealStats) return '<h1 style="margin-top:28px">Deal and product stats</h1><p class="note">Off: the AI server isn\'t running.</p>';
  const table = (rows, label) => (rows.length ? `<table><tr><th>${label}</th><th>People</th><th>Shown</th><th>Opened</th><th>Buy taps</th><th>Shared</th><th>Buy rate</th></tr>${rows.map((row) => `<tr><td>${escape(row.name)}</td><td>${shown(row.people)}</td><td>${shown(row.seen)}</td><td>${shown(row.opened)}</td><td>${shown(row.buy)}</td><td>${shown(row.shared)}</td><td>${percent(row.buy, row.seen)}</td></tr>`).join('')}</table>` : '<p class="note">Nothing yet.</p>');
  return [7, 30].map((days) => {
    const report = dealStats.report(days);
    const { all } = report;
    return `<h1 style="margin-top:28px">Deal and product stats · last ${days} days</h1>
<p class="note">Totals only, from phones with “Help improve Reviews” on. No names or numbers; people are counted with a code that changes every day. ${shown(all.people)} people · shown ${shown(all.seen)} · opened ${shown(all.opened)} (${percent(all.opened, all.seen)}) · buy taps ${shown(all.buy)} (${percent(all.buy, all.seen)}) · shared ${shown(all.shared)}</p>
<h2>Top items</h2>${table(report.item, 'Item')}
<h2>Brands</h2>${table(report.brand, 'Brand')}
<h2>Stores</h2>${table(report.store, 'Store')}
<h2>Categories</h2>${table(report.category, 'Category')}
<h2>Countries</h2>${table(report.country, 'Country')}`;
  }).join('');
}

/** LiveKit video minutes this month, against the free amount. */
function videoSection(use) {
  if (!use?.hasVideo) return '';
  const share = use.freeMinutes ? use.minutes / use.freeMinutes : 0;
  return `<h1 style="margin-top:28px">Live video minutes</h1>
<p class="note">${escape(use.month)}: <b>${use.minutes.toLocaleString('en-US')}</b> of ${use.freeMinutes.toLocaleString('en-US')} free LiveKit minutes (${Math.round(share * 100)}%)${share >= 1 ? ' · <b style="color:#ff6961">used up: new lives wait until next month</b>' : share >= 0.7 ? ' · <b style="color:#ffb340">getting close</b>' : ''}.</p>`;
}

/** What Huddle AI cost today, for the owner only. People in the app only ever see answers and searches left, never money. */
function spendingSection(spent) {
  if (!spent) return '';
  const money = (dollars) => `$${dollars.toFixed(2)}`;
  const isRecent = spent.outOfCreditAt && Date.now() - spent.outOfCreditAt < 3_600_000;
  const share = spent.cap ? spent.dollars / spent.cap : 0;
  return `<h1 style="margin-top:28px">Huddle AI spending</h1>
${isRecent ? '<p class="note" style="color:#ff6961"><b>The Claude account is out of credit.</b> Every AI answer is paused for everyone until you add credit in the Claude Console, under Plans and Billing.</p>' : ''}
<p class="note">Today (${escape(spent.day ?? '')}): <b>${money(spent.dollars)}</b>, of which news ${money(spent.news)} · daily cap ${money(spent.cap)}${spent.noLimits ? ' (not applied: testing without limits)' : share >= 0.8 ? ' · <b style="color:#ffb340">close to the cap</b>' : ''}.
Restarting the server loses saved deal lists and product searches, so testing costs more than real use.</p>
${spent.searchCost?.count ? `<p class="note">One person's web search (product prices, places, events) costs <b>${money(spent.searchCost.dollars / spent.searchCost.count)}</b> on average, over ${spent.searchCost.count} searches. Prices in the app assume $0.03: if this stays lower, Plus can give more searches.</p>` : ''}`;
}

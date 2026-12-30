// More of the owner's stats page: Plus sign-ups and cancels, free to paid, money per person, which features make money,
// where new people drop off, countries, the server's health, goals and the Monday email. Totals only, no one's name.
import { existsSync, readFileSync, writeFileSync } from 'node:fs';

const escape = (text) => String(text ?? '').replace(/[&<>"']/g, (one) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[one]);
const number = (value) => (typeof value === 'number' ? value.toLocaleString('en-US') : escape(value));
const dollars = (value) => `${value < 0 ? '−' : ''}$${Math.abs(Math.round(value * 100) / 100).toFixed(2)}`;
const share = (part, whole) => (whole ? `${Math.round((part / whole) * 100)}%` : '–');
const tile = (label, value, note = '', tone = '') => `<div class="tile"><b${tone ? ` style="color:${tone}"` : ''}>${value}</b><span>${escape(label)}</span>${note ? `<i>${escape(note)}</i>` : ''}</div>`;
const green = '#30d158'; const red = '#ff6961'; const orange = '#ffb340';

/** Plus each month, how many stay, how long free people take to pay, and money against cost per person. */
export function growthSection({ plus, month, aiMoney, moneyCents = 0, people = 0, storeShare = 0.15 }) {
  if (!plus) return '';
  const thisMonth = plus.months[month] ?? { started: 0, cancelled: 0, firstPaid: 0, daysToPay: 0 };
  const months = Object.entries(plus.months).sort(([a], [b]) => b.localeCompare(a)).slice(0, 6);
  const paying = aiMoney?.kinds?.paying ?? { dollars: 0, people: 0 };
  const free = aiMoney?.kinds?.free ?? { dollars: 0, people: 0 };
  const moneyIn = moneyCents / 100;
  const kept = moneyIn * (1 - storeShare);
  return `<h2>Plus and paying people</h2>
<div class="tiles">${tile('Have Plus now', number(plus.payingNow), `of ${number(plus.people)} phones`)}${tile('Started Plus', number(thisMonth.started), 'this month')}
${tile('Cancelled Plus', number(thisMonth.cancelled), 'this month', thisMonth.cancelled > thisMonth.started ? red : '')}
${tile('Still on Plus after 1 month', share(plus.after1.still, plus.after1.started), `${number(plus.after1.still)} of ${number(plus.after1.started)}`)}
${tile('Still on Plus after 3 months', share(plus.after3.still, plus.after3.started), `${number(plus.after3.still)} of ${number(plus.after3.started)}`)}
${tile('Free → paid', number(thisMonth.firstPaid), 'first purchase this month')}
${tile('Days before paying', thisMonth.firstPaid ? (thisMonth.daysToPay / thisMonth.firstPaid).toFixed(1) : '–', 'on average, from their first day')}</div>
${months.length ? `<div class="box" style="margin-top:12px;overflow-x:auto"><table><tr><th>Month</th><th class="n">Started Plus</th><th class="n">Cancelled</th><th class="n">Free → paid</th></tr>
${months.map(([id, one]) => `<tr><td>${escape(id)}</td><td class="n">${number(one.started)}</td><td class="n">${number(one.cancelled)}</td><td class="n">${number(one.firstPaid)}</td></tr>`).join('')}</table></div>` : ''}
<h2>Money per person · this month</h2>
<div class="tiles">${tile('Money in for each person', people ? dollars(moneyIn / people) : '–', `${number(people)} people this month`)}
${tile('Money in for each paying person', paying.people ? dollars(moneyIn / paying.people) : '–', `${number(paying.people)} paying people used AI`)}
${tile('AI cost for each paying person', paying.people ? dollars(paying.dollars / paying.people) : '–')}
${tile('AI cost for each free person', free.people ? dollars(free.dollars / free.people) : '–')}
${tile('Kept for each paying person', paying.people ? dollars((kept - paying.dollars) / paying.people) : '–', 'after the store and their AI', paying.people && kept < paying.dollars ? red : green)}</div>
<p class="note">Purchases are test purchases until real App Store and Google Play payments are on.</p>`;
}

/** Each kind of thing people pay for: money in, what it costs Huddle, and the profit. */
export function featuresMoneySection({ money = [], aiPaying = 0, videoMinutes = 0, freeVideo = 5000, storeShare = 0.15 }) {
  const names = { plus: 'Huddle Plus (AI)', coins: 'Live coins', businessPlan: 'Business plans', promotion: 'Promotions', callMinutes: 'Business call minutes', locationPlan: 'Brand locations', liveTicket: 'Live tickets', other: 'Other' };
  const videoCost = Math.max(0, videoMinutes - freeVideo) * 0.0005;
  const costOf = { plus: aiPaying, coins: videoCost, liveTicket: 0 };
  const rows = [...new Set([...money.map((one) => one.kind), 'plus', 'coins'])].map((kind) => {
    const paid = (money.find((one) => one.kind === kind)?.cents ?? 0) / 100;
    const cost = costOf[kind] ?? 0;
    return { kind, paid, cost, profit: paid * (1 - storeShare) - cost };
  }).sort((a, b) => b.profit - a.profit);
  return `<h2>Which features make money</h2>
<div class="box" style="overflow-x:auto"><table><tr><th>Feature</th><th class="n">Money in</th><th class="n">Costs Huddle</th><th class="n">Profit</th></tr>
${rows.map((one) => `<tr><td>${escape(names[one.kind] ?? one.kind)}</td><td class="n">${dollars(one.paid)}</td><td class="n">${dollars(one.cost)}</td><td class="n" style="color:${one.profit >= 0 ? green : red}">${dollars(one.profit)}</td></tr>`).join('')}
</table></div>
<p class="note">Profit is after the store's ${Math.round(storeShare * 100)}%. Plus costs what paying people's AI costs; lives cost LiveKit minutes past the free ${number(freeVideo)} (about $0.0005 a minute). Free people's AI is on the Money tab.</p>`;
}

/** Of the new people this month: who wrote a message, asked AI, and came back the next day. */
export function funnelSection({ funnel }) {
  if (!funnel) return '';
  const steps = [
    ['Signed up', funnel.newPeople],
    ['Opened chats', funnel.firstDay.chats ?? 0],
    ['Sent a message', funnel.firstDay.messages ?? 0],
    ['Asked Huddle AI', funnel.firstDay.askAI ?? 0],
    ['Came back the next day', funnel.backNext],
  ];
  const most = Math.max(1, funnel.newPeople);
  return `<h2>Where new people drop off · this month</h2>
<div class="box">${steps.map(([label, count], i) => `<div style="margin:6px 0"><div style="display:flex;justify-content:space-between;font-size:14px"><span>${i + 1}. ${escape(label)}</span><span>${number(count)} · ${share(count, funnel.newPeople)}</span></div>
<div style="height:10px;background:#2c2c2e;border-radius:5px;margin-top:4px"><div style="height:10px;width:${Math.min(100, (count / most) * 100)}%;background:${i === steps.length - 1 ? green : '#0a84ff'};border-radius:5px"></div></div></div>`).join('')}</div>
<p class="note">Steps 2 to 4 count what new people did on their first day. The biggest drop between two steps is the first thing to make easier.</p>`;
}

/** People and money by the country people picked. */
export function countriesSection({ countries = {} }) {
  const rows = Object.entries(countries).sort(([, a], [, b]) => b.peopleDays - a.peopleDays);
  return `<h2>Countries · this month</h2>
${rows.length ? `<div class="box" style="overflow-x:auto"><table><tr><th>Country</th><th class="n">People-days</th><th class="n">Money in</th><th class="n">Money for each person-day</th></tr>
${rows.map(([code, one]) => `<tr><td>${escape(code)}</td><td class="n">${number(one.peopleDays)}</td><td class="n">${dollars(one.cents / 100)}</td><td class="n">${one.peopleDays ? dollars(one.cents / 100 / one.peopleDays) : '–'}</td></tr>`).join('')}</table></div>
<p class="note">People-days: each person counts once for each day they used Huddle. A country with many people but little money may need lower prices.</p>` : '<p class="note">Nothing yet: phones send their country with the next counts, from this version on.</p>'}`;
}

/** The server: AI errors, slow answers, out of credit, memory and time up. */
export function healthSection({ health, outOfCreditAt, now = Date.now() }) {
  if (!health) return '';
  const today = health.days.at(-1) ?? { requests: 0, errors: 0, slow: 0, slowest: 0 };
  const usedMemory = 1 - health.freeMB / Math.max(1, health.totalMB);
  const recentCredit = outOfCreditAt && now - outOfCreditAt < 86_400_000;
  return `<h2>Health</h2>
${recentCredit ? `<div class="box" style="border-color:#ff453a;margin-bottom:12px"><b style="color:${red}">Claude ran out of credit in the last day.</b> AI answers stop until you add credit in the Claude Console.</div>` : ''}
<div class="tiles">${tile('AI requests today', number(today.requests))}${tile('Errors today', number(today.errors), share(today.errors, today.requests), today.errors ? red : green)}
${tile('Slow answers today', number(today.slow), 'over 10 seconds', today.slow ? orange : '')}${tile('Slowest today', `${(today.slowest / 1000).toFixed(1)}s`)}
${tile('Server memory used', `${Math.round(usedMemory * 100)}%`, `${number(health.totalMB - health.freeMB)} of ${number(health.totalMB)} MB · Huddle ${number(health.serverMB)} MB`, usedMemory > 0.85 ? red : usedMemory > 0.7 ? orange : green)}
${tile('Server busy', String(health.load), 'jobs waiting (2 CPUs: under 2 is fine)', health.load > 2 ? orange : '')}${tile('Up for', health.upHours < 48 ? `${health.upHours.toFixed(1)} h` : `${Math.floor(health.upHours / 24)} days`, 'since the last restart')}</div>
${health.days.length > 1 ? `<div class="box" style="margin-top:12px;overflow-x:auto"><table><tr><th>Day</th><th class="n">Requests</th><th class="n">Errors</th><th class="n">Slow</th></tr>
${health.days.slice().reverse().map((one) => `<tr><td>${escape(one.date)}</td><td class="n">${number(one.requests)}</td><td class="n">${number(one.errors)}</td><td class="n">${number(one.slow)}</td></tr>`).join('')}</table></div>` : ''}
<p class="note">Counted since the server last started, kept 14 days. If memory stays over 85%, move to a bigger Lightsail server.</p>`;
}

/** Goals the owner sets on the page, kept in data/goals.json. */
export function makeGoals({ file }) {
  let goals = {};
  try { if (file && existsSync(file)) goals = JSON.parse(readFileSync(file, 'utf8')); } catch { goals = {}; }
  return {
    get: () => goals,
    set(form) {
      const pick = (key) => { const value = Number(form.get(key)); return Number.isFinite(value) && value > 0 ? Math.min(value, 1e9) : undefined; };
      goals = { people: pick('people'), paying: pick('paying'), profit: pick('profit') };
      if (file) try { writeFileSync(file, JSON.stringify(goals)); } catch { /* kept until the next restart */ }
    },
  };
}

export function goalsSection({ goals, people = 0, paying = 0, profit = 0 }) {
  const bar = (label, value, goal, isMoney) => `<div style="margin:10px 0"><div style="display:flex;justify-content:space-between;font-size:14px"><span>${escape(label)}</span><span>${isMoney ? dollars(value) : number(value)}${goal ? ` of ${isMoney ? dollars(goal) : number(goal)} · ${share(Math.max(0, value), goal)}` : ' · no goal set'}</span></div>
<div style="height:12px;background:#2c2c2e;border-radius:6px;margin-top:4px"><div style="height:12px;width:${goal ? Math.min(100, Math.max(0, (value / goal) * 100)) : 0}%;background:${value >= goal && goal ? green : '#0a84ff'};border-radius:6px"></div></div></div>`;
  const input = (name, label, value) => `<label style="display:flex;flex-direction:column;gap:4px;font-size:13px;color:#aeaeb2">${label}<input name="${name}" type="number" min="0" step="any" value="${value ?? ''}" style="font:15px -apple-system,system-ui,sans-serif;background:#000;color:#f5f5f7;border:1px solid #3a3a3c;border-radius:10px;padding:8px 10px;width:140px"></label>`;
  return `<h2>Goals · this month</h2>
<div class="box">${bar('People this month', people, goals.people)}${bar('Paying people', paying, goals.paying)}${bar('Profit this month', profit, goals.profit, true)}
<form method="post" action="/stats/goals" style="display:flex;gap:12px;flex-wrap:wrap;align-items:flex-end;margin-top:14px">${input('people', 'People goal', goals.people)}${input('paying', 'Paying people goal', goals.paying)}${input('profit', 'Profit goal ($)', goals.profit)}
<button style="font:600 15px -apple-system,system-ui,sans-serif;background:#f5f5f7;color:#000;border:0;border-radius:10px;padding:9px 16px;cursor:pointer">Save goals</button></form></div>`;
}

/** The Monday email: last week's people, money, AI, profit and warnings, as plain text. */
export function weeklySummary({ week, people, newPeople, moneyIn, ai, profit, payingNow, videoLeft, warnings = [] }) {
  return [
    `Huddle: your week (${week})`,
    '',
    `People using Huddle: ${people} (${newPeople} new)`,
    `Have Plus now: ${payingNow}`,
    `Money in: ${dollars(moneyIn)} (test purchases until real payments are on)`,
    `AI spent: ${dollars(ai)}`,
    `${profit >= 0 ? 'Profit' : 'Loss'} after the store and costs: ${dollars(Math.abs(profit))}`,
    videoLeft === undefined ? '' : `Free live video minutes left this month: ${videoLeft}`,
    ...(warnings.length ? ['', 'Needs you:', ...warnings.map((one) => `- ${one}`)] : []),
    '',
    'More on https://api.huddlechat.org/stats',
  ].filter((line, i, all) => line !== '' || all[i - 1] !== '').join('\n');
}

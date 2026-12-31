// Splits: shared bills in a chat or group, kept on Huddle's server. Each chat has a ledger of expenses and payments,
// worked out in whole cents (see src/core/splits.ts). People are known to the phone only by a code for that ledger,
// never by their account. Someone who isn't on Huddle can be added by name to one ledger. Balances stay after someone
// leaves the group, and they can still see and settle them. Huddle never moves money: a payment is only a note.
import { createHash, randomBytes } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';
import { categoryOf, moneyOf, netOf, nextRepeat, owedBy, pairwise, paidOk, settledIDs, simplify, splitCategories, splitLimits } from '../src/core/splits.ts';

const newID = () => randomBytes(6).toString('hex');
const clean = (value, most) => (typeof value === 'string' ? value.replace(/[\u0000-\u001f<>]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, most) : '');
const isDay = (value) => typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value) && !Number.isNaN(Date.parse(`${value}T00:00:00Z`));
const isCents = (value) => Number.isInteger(value) && value > 0 && value <= splitLimits.most;
const isCurrency = (value) => typeof value === 'string' && /^[A-Z]{3}$/.test(value) && (() => { try { new Intl.NumberFormat('en-US', { style: 'currency', currency: value }); return true; } catch { return false; } })();
const hows = ['cash', 'online', 'other'];
const howWords = { cash: 'cash', online: 'online transfer', other: 'another way' };

export function makeSplits({ file, now = Date.now, groups, notify = () => {} } = {}) {
  let saved = { secret: randomBytes(24).toString('hex'), ledgers: {}, made: {}, reminded: {} };
  if (file && existsSync(file)) { try { saved = { ...saved, ...JSON.parse(readFileSync(file, 'utf8')) }; } catch { /* starts again */ } }
  let isDirty = false;
  const save = () => {
    if (!file || !isDirty) return;
    isDirty = false;
    mkdirSync(dirname(file), { recursive: true });
    writeFileSync(`${file}.new`, JSON.stringify(saved));
    renameSync(`${file}.new`, file);
  };
  const timer = file ? setInterval(save, 10_000) : undefined;
  timer?.unref?.();
  const changed = () => { isDirty = true; };
  const today = () => new Date(now()).toISOString().slice(0, 10);

  const keyOf = (groupID, who) => createHash('sha256').update(`${saved.secret}|${groupID}|${who}`).digest('base64url').slice(0, 10);
  const money = (ledger, cents) => moneyOf(cents, ledger.currency);
  const nameIn = (ledger, who) => ledger.people[who]?.name ?? 'Someone';

  /**
   * The ledger and what this person may do with it: members add and change; someone who left (or whose group is gone)
   * can still see and settle what's theirs.
   */
  const open = (id, groupID, { currency } = {}) => {
    if (typeof groupID !== 'string' || !groupID) return undefined;
    const info = groups.splitInfo(id, groupID);
    let ledger = saved.ledgers[groupID];
    if (!info?.isMember && !ledger?.people[id]) return undefined;
    if (!ledger) {
      if (!info?.isMember) return undefined;
      ledger = saved.ledgers[groupID] = { currency: isCurrency(currency) ? currency : 'USD', simplify: !info.isDirect, people: {}, expenses: [], payments: [] };
      changed();
    }
    if (info) {
      ledger.name = info.isDirect ? undefined : info.name;
      ledger.isDirect = info.isDirect;
      for (const member of info.members) if (ledger.people[member.id]?.name !== member.name || ledger.people[member.id]?.isGuest) { ledger.people[member.id] = { name: member.name }; changed(); }
    }
    runRepeats(ledger);
    return { ledger, info, canChange: !!info?.isMember };
  };
  const nameFor = (id, groupID, ledger) => groups.splitInfo(id, groupID)?.name ?? ledger.name ?? 'Chat';

  /** Repeating bills: each one's next copy is added on its day, catching up at most a year. */
  const runRepeats = (ledger) => {
    for (const one of ledger.expenses) {
      for (let n = 0; one.repeat && !one.deletedAt && one.repeatNext && one.repeatNext <= today() && n < 12; n += 1) {
        ledger.expenses.push({ ...one, id: newID(), day: one.repeatNext, at: Date.parse(`${one.repeatNext}T12:00:00Z`), repeat: undefined, repeatNext: undefined, repeatOf: one.id, history: [{ at: now(), by: one.by, what: 'added (repeats)' }] });
        one.repeatNext = nextRepeat(one.repeatNext, one.repeat, one.repeatFirst);
        changed();
      }
    }
    if (ledger.expenses.length > 2000) ledger.expenses = ledger.expenses.slice(-2000);
  };

  const forMath = (ledger) => ({
    expenses: ledger.expenses.map((one) => ({ id: one.id, amount: one.amount, paid: one.paid, owe: one.owe, at: one.at, isDeleted: !!one.deletedAt })),
    payments: ledger.payments.map((one) => ({ id: one.id, from: one.from, to: one.to, amount: one.amount, at: one.at, status: one.status })),
  });
  const debtsOf = (ledger) => {
    const { expenses, payments } = forMath(ledger);
    return ledger.simplify ? simplify(netOf(expenses, payments)) : pairwise(expenses, payments);
  };

  /** A code from the phone back to a person; "new:Name" adds someone who isn't on Huddle to this ledger. */
  const personOf = (ledger, groupID, key, { canAdd = false } = {}) => {
    if (typeof key !== 'string') return undefined;
    if (key.startsWith('new:')) {
      const name = clean(key.slice(4), splitLimits.guestName);
      if (!name || !canAdd) return undefined;
      const found = Object.entries(ledger.people).find(([, one]) => one.isGuest && one.name.toLowerCase() === name.toLowerCase());
      if (found) return found[0];
      if (Object.keys(ledger.people).length >= 1100) return undefined;
      const who = `g_${newID()}`;
      ledger.people[who] = { name, isGuest: true };
      return who;
    }
    return Object.keys(ledger.people).find((who) => keyOf(groupID, who) === key);
  };

  /** A bill as sent by the phone, checked and worked out, or why not. */
  const tidyExpense = (ledger, groupID, body) => {
    const title = clean(body?.title, splitLimits.title);
    const amount = body?.amount;
    if (!title) return { problem: 'Add what it was for.' };
    if (!isCents(amount)) return { problem: 'Add an amount.' };
    const method = ['equal', 'percent', 'shares', 'exact', 'items'].includes(body.method) ? body.method : 'equal';
    const map = (keys) => (Array.isArray(keys) ? keys.slice(0, splitLimits.people).map((key) => personOf(ledger, groupID, key, { canAdd: true })) : []);
    const people = map(body.people);
    if (!people.length || people.some((who) => !who)) return { problem: 'Pick who is in this split.' };
    const paid = {};
    for (const [key, cents] of Object.entries(body.paid ?? {}).slice(0, splitLimits.people)) { const who = personOf(ledger, groupID, key, { canAdd: true }); if (!who) return { problem: 'Pick who paid.' }; paid[who] = (paid[who] ?? 0) + cents; }
    if (!paidOk(paid, amount)) return { problem: 'What each person paid needs to add up to the total.' };
    const values = {};
    for (const [key, value] of Object.entries(body.values ?? {}).slice(0, splitLimits.people)) { const who = personOf(ledger, groupID, key, { canAdd: true }); if (who && Number.isFinite(value)) values[who] = value; }
    const items = (Array.isArray(body.items) ? body.items : []).slice(0, splitLimits.items).map((item) => ({ name: clean(item?.name, splitLimits.itemName) || 'Item', price: item?.price, people: map(item?.people).filter(Boolean) }));
    const tax = body.tax ?? 0, tip = body.tip ?? 0;
    const extrasBy = body.extrasBy === 'share' ? 'share' : 'equal';
    const worked = owedBy({ amount, people, method, values, items, tax, tip, extrasBy });
    if ('problem' in worked) return worked;
    const category = splitCategories.includes(body.category) ? body.category : categoryOf(title);
    const day = isDay(body.day) && body.day <= today() ? body.day : today();
    const repeat = ['weekly', 'monthly'].includes(body.repeat) ? body.repeat : undefined;
    return { title, amount, method, people, paid, owe: worked.owe, values, items: method === 'items' ? items : undefined, tax: method === 'items' ? tax : undefined, tip: method === 'items' ? tip : undefined, extrasBy, category, day, repeat };
  };

  const post = (id, groupID, text) => { const info = groups.splitInfo(id, groupID); if (info?.isMember && !info.isSelf) { try { groups.send(id, { id: groupID, text }); } catch { /* the line is only a note */ } } };
  const canTouch = (one, id) => one.by === id || one.paid[id] !== undefined || one.owe[id] !== undefined;

  const api = {
    /** A chat's Splits, as this person sees it. */
    view(id, body) {
      const opened = open(id, body?.id, body);
      if (!opened) return { problem: 'gone' };
      const { ledger, canChange } = opened;
      const groupID = body.id;
      const key = (who) => keyOf(groupID, who);
      const { expenses, payments } = forMath(ledger);
      const net = netOf(expenses, payments);
      const settled = settledIDs(expenses, payments);
      const keyed = (map) => Object.fromEntries(Object.entries(map ?? {}).map(([who, cents]) => [key(who), cents]));
      const members = new Set(opened.info?.members.map((one) => one.id) ?? []);
      return {
        me: key(id), name: nameFor(id, groupID, ledger), isDirect: !!ledger.isDirect, currency: ledger.currency, simplify: ledger.simplify, canChange,
        balance: net[id] ?? 0,
        people: Object.entries(ledger.people).map(([who, one]) => ({ key: key(who), name: one.name, isMe: who === id, isGuest: !!one.isGuest, isMember: members.has(who), balance: net[who] ?? 0 })),
        debts: debtsOf(ledger).map((one) => ({ from: key(one.from), to: key(one.to), amount: one.amount })),
        expenses: ledger.expenses.slice(-400).reverse().map((one) => ({
          id: one.id, title: one.title, category: one.category, day: one.day, at: one.at, amount: one.amount, method: one.method,
          paid: keyed(one.paid), owe: keyed(one.owe), people: one.people.map(key), values: keyed(one.values),
          ...(one.items && { items: one.items.map((item) => ({ ...item, people: item.people.map(key) })), tax: one.tax, tip: one.tip, extrasBy: one.extrasBy }),
          by: key(one.by), ...(one.repeat && { repeat: one.repeat, repeatNext: one.repeatNext }), ...(one.repeatOf && { isRepeat: true }),
          isSettled: settled.has(one.id), ...(one.deletedAt && { deletedAt: one.deletedAt }), canChange: canChange && canTouch(one, id),
          history: (one.history ?? []).slice(-20).map((step) => ({ at: step.at, by: nameIn(ledger, step.by), what: step.what })),
        })),
        payments: ledger.payments.slice(-400).reverse().map((one) => ({
          id: one.id, from: key(one.from), to: key(one.to), amount: one.amount, how: one.how, day: one.day, at: one.at, by: key(one.by), status: one.status,
          canReject: one.status === 'ok' && one.by !== id && (one.from === id || one.to === id), canUnpay: one.status === 'ok' && one.by === id,
        })),
      };
    },
    /** A new bill. One short line goes in the chat. */
    add(id, body) {
      const opened = open(id, body?.id, body);
      if (!opened?.canChange) return { problem: 'gone' };
      const made = (saved.made[id] = saved.made[id]?.day === today() ? saved.made[id] : { day: today(), count: 0 });
      if (made.count >= splitLimits.perDay) return { problem: 'too-many' };
      const { ledger } = opened;
      const tidied = tidyExpense(ledger, body.id, body.expense);
      if ('problem' in tidied) return tidied;
      made.count += 1;
      const one = { id: newID(), ...tidied, by: id, at: now(), history: [{ at: now(), by: id, what: 'added it' }] };
      if (one.repeat) { one.repeatNext = nextRepeat(one.day, one.repeat); one.repeatFirst = Number(one.day.slice(8, 10)); }
      ledger.expenses.push(one);
      changed();
      const count = Object.keys(one.owe).length;
      post(id, body.id, `🧾 ${tidied.title} · ${money(ledger, tidied.amount)}${count > 1 ? ` · split ${count} ways` : ''}${one.repeat ? ` · every ${one.repeat === 'weekly' ? 'week' : 'month'}` : ''}`);
      return { ...api.view(id, body), added: one.id };
    },
    /** Changes a bill; each change is kept in its history. No line in the chat. */
    edit(id, body) {
      const opened = open(id, body?.id);
      const one = opened?.ledger.expenses.find((item) => item.id === body.expense);
      if (!one || !opened.canChange || !canTouch(one, id) || one.deletedAt) return { problem: 'request' };
      const { ledger } = opened;
      const tidied = tidyExpense(ledger, body.id, body.changes);
      if ('problem' in tidied) return tidied;
      const what = [];
      if (tidied.amount !== one.amount) what.push(`changed the amount from ${money(ledger, one.amount)} to ${money(ledger, tidied.amount)}`);
      if (tidied.title !== one.title) what.push(`renamed it from “${one.title}”`);
      if (JSON.stringify(tidied.paid) !== JSON.stringify(one.paid)) what.push('changed who paid');
      if (JSON.stringify(tidied.owe) !== JSON.stringify(one.owe)) what.push('changed the split');
      if (tidied.day !== one.day) what.push(`moved it to ${tidied.day}`);
      if (tidied.category !== one.category) what.push(`changed the category to ${tidied.category}`);
      if (tidied.repeat !== one.repeat) what.push(tidied.repeat ? `made it repeat every ${tidied.repeat === 'weekly' ? 'week' : 'month'}` : 'stopped it repeating');
      Object.assign(one, tidied);
      if (one.repeat && !one.repeatNext) { one.repeatNext = nextRepeat(one.day, one.repeat); one.repeatFirst = Number(one.day.slice(8, 10)); }
      if (!one.repeat) { one.repeatNext = undefined; }
      one.history = [...(one.history ?? []), { at: now(), by: id, what: what.join(', ') || 'saved it' }].slice(-50);
      changed();
      return api.view(id, body);
    },
    /** Deletes a bill into History, where it can be restored. */
    remove(id, body) {
      const opened = open(id, body?.id);
      const one = opened?.ledger.expenses.find((item) => item.id === body.expense);
      if (!one || !opened.canChange || !canTouch(one, id) || one.deletedAt) return { problem: 'request' };
      one.deletedAt = now();
      one.history = [...(one.history ?? []), { at: now(), by: id, what: 'deleted it' }].slice(-50);
      changed();
      return api.view(id, body);
    },
    restore(id, body) {
      const opened = open(id, body?.id);
      const one = opened?.ledger.expenses.find((item) => item.id === body.expense);
      if (!one || !opened.canChange || !canTouch(one, id) || !one.deletedAt) return { problem: 'request' };
      one.deletedAt = undefined;
      one.history = [...(one.history ?? []), { at: now(), by: id, what: 'restored it' }].slice(-50);
      changed();
      return api.view(id, body);
    },
    /**
     * A payment between two people, one of them the person noting it. The other is told, and can remove it if it's
     * wrong. One short line goes in the chat.
     */
    settle(id, body) {
      const opened = open(id, body?.id);
      if (!opened) return { problem: 'gone' };
      const { ledger } = opened;
      const from = personOf(ledger, body.id, body.from), to = personOf(ledger, body.id, body.to);
      if (!from || !to || from === to || (from !== id && to !== id) || !isCents(body.amount)) return { problem: 'request' };
      const how = hows.includes(body.how) ? body.how : 'cash';
      const day = isDay(body.day) && body.day <= today() ? body.day : today();
      const one = { id: newID(), from, to, amount: body.amount, how, day, at: now(), by: id, status: 'ok', history: [{ at: now(), by: id, what: 'noted it' }] };
      ledger.payments.push(one);
      if (ledger.payments.length > 2000) ledger.payments = ledger.payments.slice(-2000);
      changed();
      const line = `✅ ${nameIn(ledger, from)} paid ${nameIn(ledger, to)} ${money(ledger, one.amount)}`;
      post(id, body.id, line);
      const other = from === id ? to : from;
      if (!ledger.people[other]?.isGuest) notify([other], { title: 'Splits', body: `${nameIn(ledger, id)} noted: ${nameIn(ledger, from)} paid ${nameIn(ledger, to)} ${money(ledger, one.amount)} (${howWords[how]}). Not right? Open Splits to remove it.`, data: { kind: 'splits', group: body.id } });
      return api.view(id, body);
    },
    /** For the other person in a payment: it's wrong, so it comes off and the balance goes back. The one who noted it is told. */
    reject(id, body) {
      const opened = open(id, body?.id);
      const one = opened?.ledger.payments.find((item) => item.id === body.payment);
      if (!one || one.status !== 'ok' || one.by === id || (one.from !== id && one.to !== id)) return { problem: 'request' };
      one.status = 'rejected';
      one.history = [...one.history, { at: now(), by: id, what: 'said it isn’t right' }];
      changed();
      const { ledger } = opened;
      if (!ledger.people[one.by]?.isGuest) notify([one.by], { title: 'Splits', body: `${nameIn(ledger, id)} says the ${money(ledger, one.amount)} payment isn’t right. It’s back in the balance.`, data: { kind: 'splits', group: body.id } });
      return api.view(id, body);
    },
    /** For the one who noted a payment: it wasn't paid after all. It's owed again, and nobody is told. */
    unpay(id, body) {
      const opened = open(id, body?.id);
      const one = opened?.ledger.payments.find((item) => item.id === body.payment);
      if (!one || one.status !== 'ok' || one.by !== id) return { problem: 'request' };
      one.status = 'unpaid';
      one.history = [...one.history, { at: now(), by: id, what: 'marked it not paid' }];
      changed();
      return api.view(id, body);
    },
    /** A reminder in the chat, such as "Ravi, $25.00 pending", at most once a day for each person. */
    remind(id, body) {
      const opened = open(id, body?.id);
      if (!opened?.canChange) return { problem: 'gone' };
      const { ledger } = opened;
      const who = personOf(ledger, body.id, body.person);
      const owed = debtsOf(ledger).filter((one) => one.from === who && one.to === id).reduce((all, one) => all + one.amount, 0);
      if (!who || !owed) return { problem: 'request' };
      const mark = `${body.id}|${id}|${who}`;
      if (saved.reminded[mark] === today()) return { problem: 'too-many' };
      saved.reminded[mark] = today();
      if (Object.keys(saved.reminded).length > 20_000) saved.reminded = {};
      changed();
      post(id, body.id, `🧾 ${nameIn(ledger, who)}, ${money(ledger, owed)} pending in Splits`);
      if (!ledger.people[who]?.isGuest) notify([who], { title: nameFor(who, body.id, ledger), body: `${nameIn(ledger, id)}: ${nameIn(ledger, who)}, ${money(ledger, owed)} pending in Splits`, data: { kind: 'splits', group: body.id } });
      return { ...api.view(id, body), reminded: true };
    },
    /** The chat's currency, and whether debts are simplified. */
    settings(id, body) {
      const opened = open(id, body?.id);
      if (!opened?.canChange) return { problem: 'gone' };
      if (body.currency !== undefined) { if (!isCurrency(body.currency)) return { problem: 'request' }; opened.ledger.currency = body.currency; }
      if (typeof body.simplify === 'boolean') opened.ledger.simplify = body.simplify;
      changed();
      return api.view(id, body);
    },
    /** Names in a chat's Splits, for AI to match what was said: the person asking first. */
    namesFor(id, body) {
      const opened = open(id, body?.id);
      if (!opened) return undefined;
      const { ledger } = opened;
      const members = new Set(opened.info?.members.map((one) => one.id) ?? []);
      return { currency: ledger.currency, people: Object.entries(ledger.people).filter(([who]) => members.has(who) || ledger.people[who].isGuest).map(([who, one]) => ({ key: keyOf(body.id, who), name: one.name, isMe: who === id, isGuest: !!one.isGuest })) };
    },
    /** For the profile's Splits tab: my balance with each person across every chat, and my bills day by day. */
    mine(id) {
      const people = new Map();
      const days = [];
      let total = 0;
      for (const [groupID, ledger] of Object.entries(saved.ledgers)) {
        if (!ledger.people[id]) continue;
        const name = nameFor(id, groupID, ledger);
        for (const one of debtsOf(ledger)) {
          if (one.from !== id && one.to !== id) continue;
          const other = one.from === id ? one.to : one.from;
          const amount = one.to === id ? one.amount : -one.amount;
          total += amount;
          const person = ledger.people[other]?.isGuest ? `${groupID}|${other}` : other;
          const row = people.get(person) ?? { name: ledger.people[other]?.name ?? 'Someone', isGuest: !!ledger.people[other]?.isGuest, amount: 0, chats: [] };
          row.amount += amount;
          row.chats.push({ id: groupID, name, amount, currency: ledger.currency });
          people.set(person, row);
        }
        for (const one of ledger.expenses) {
          if (one.deletedAt || (one.paid[id] === undefined && one.owe[id] === undefined)) continue;
          days.push({ kind: 'expense', chat: groupID, chatName: name, currency: ledger.currency, title: one.title, category: one.category, day: one.day, at: one.at, amount: one.amount, paidBy: Object.keys(one.paid).map((who) => (who === id ? 'You' : nameIn(ledger, who))), mine: (one.paid[id] ?? 0) - (one.owe[id] ?? 0) });
        }
        for (const one of ledger.payments) {
          if (one.status !== 'ok' || (one.from !== id && one.to !== id)) continue;
          days.push({ kind: 'payment', chat: groupID, chatName: name, currency: ledger.currency, title: `${one.from === id ? 'You' : nameIn(ledger, one.from)} paid ${one.to === id ? 'you' : nameIn(ledger, one.to)}`, day: one.day, at: one.at, amount: one.amount, how: one.how, mine: one.from === id ? one.amount : -one.amount });
        }
      }
      const currencies = new Set(Object.values(saved.ledgers).filter((ledger) => ledger.people[id]).map((ledger) => ledger.currency));
      return {
        total, isMixed: currencies.size > 1, currency: [...currencies][0] ?? 'USD',
        people: [...people.values()].filter((row) => row.amount !== 0).sort((a, b) => Math.abs(b.amount) - Math.abs(a.amount)).slice(0, 200),
        days: days.sort((a, b) => b.day.localeCompare(a.day) || b.at - a.at).slice(0, 300),
      };
    },
    /** When an account is deleted: their name stays on old bills so others' balances still add up. */
    forget(id) {
      for (const ledger of Object.values(saved.ledgers)) if (ledger.people[id]) { ledger.people[id] = { name: 'Deleted account' }; changed(); }
      save();
    },
    save,
  };
  return api;
}

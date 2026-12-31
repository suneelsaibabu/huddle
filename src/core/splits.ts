// Splits: sharing bills in a chat or group, worked out in whole cents so totals always match. Used by Huddle's server
// (which keeps the expenses and payments) and by the phone (to show each person's share while a bill is written).
// Huddle never moves money: a payment is only a note that someone paid, by cash, online transfer or another way.

export type Cents = number;
export type SplitMethod = 'equal' | 'percent' | 'shares' | 'exact' | 'items';
export type Repeat = 'weekly' | 'monthly';
export type PaidHow = 'cash' | 'online' | 'other';
export const splitCategories = ['Food', 'Groceries', 'Travel', 'Home', 'Fun', 'Shopping', 'Other'] as const;
export type SplitCategory = (typeof splitCategories)[number];
export const categoryEmoji: Record<SplitCategory, string> = { Food: '🍕', Groceries: '🛒', Travel: '🚕', Home: '🏠', Fun: '🎬', Shopping: '🛍️', Other: '🧾' };
export const splitLimits = { title: 60, most: 100_000_000, people: 50, items: 60, itemName: 60, perDay: 200, guestName: 40 };

/** A bill item from a photo: who had it. Nobody ticked means everyone shares it. */
export type SplitItem = { name: string; price: Cents; people: string[] };
export type SplitInput = {
  amount: Cents; people: string[]; method: SplitMethod;
  /** percent: 0–100 each; shares: any positive numbers; exact: cents each. */
  values?: Record<string, number>;
  items?: SplitItem[]; tax?: Cents; tip?: Cents; extrasBy?: 'equal' | 'share';
};

const isCents = (value: unknown): value is number => Number.isInteger(value) && (value as number) >= 0 && (value as number) <= splitLimits.most;

/** Splits cents by weights, the leftover cents going to the largest remainders (then in order), so it adds up exactly. */
export function byWeights(total: Cents, weights: [string, number][]): Record<string, Cents> {
  const sum = weights.reduce((all, [, weight]) => all + weight, 0);
  const out: Record<string, Cents> = {};
  if (!weights.length || sum <= 0) return out;
  const raw = weights.map(([who, weight], i) => { const exact = (total * weight) / sum; return { who, i, base: Math.floor(exact), rest: exact - Math.floor(exact) }; });
  let left = total - raw.reduce((all, one) => all + one.base, 0);
  for (const one of [...raw].sort((a, b) => b.rest - a.rest || a.i - b.i)) { if (left <= 0) break; one.base += 1; left -= 1; }
  for (const one of raw) out[one.who] = (out[one.who] ?? 0) + one.base;
  return out;
}
const equally = (total: Cents, people: string[]) => byWeights(total, people.map((who) => [who, 1]));
const add = (into: Record<string, Cents>, from: Record<string, Cents>) => { for (const [who, cents] of Object.entries(from)) into[who] = (into[who] ?? 0) + cents; return into; };

/** What each person owes for a bill, or why it doesn't add up. Shares of 0 are left out. */
export function owedBy(input: SplitInput): { owe: Record<string, Cents> } | { problem: string } {
  const people = [...new Set(input.people)];
  if (!isCents(input.amount) || input.amount <= 0) return { problem: 'Add an amount.' };
  if (!people.length) return { problem: 'Pick who is in this split.' };
  if (people.length > splitLimits.people) return { problem: 'Too many people in one split.' };
  const values = input.values ?? {};
  const tidy = (owe: Record<string, Cents>) => ({ owe: Object.fromEntries(Object.entries(owe).filter(([, cents]) => cents > 0)) });
  if (input.method === 'equal') return tidy(equally(input.amount, people));
  if (input.method === 'percent') {
    const total = people.reduce((all, who) => all + (values[who] ?? 0), 0);
    if (people.some((who) => !((values[who] ?? 0) >= 0)) || Math.abs(total - 100) > 0.01) return { problem: 'The percents need to add up to 100.' };
    return tidy(byWeights(input.amount, people.map((who) => [who, values[who] ?? 0])));
  }
  if (input.method === 'shares') {
    if (people.some((who) => !((values[who] ?? 0) >= 0)) || !people.some((who) => (values[who] ?? 0) > 0)) return { problem: 'Give at least one person a share.' };
    return tidy(byWeights(input.amount, people.map((who) => [who, values[who] ?? 0])));
  }
  if (input.method === 'exact') {
    if (people.some((who) => !isCents(values[who] ?? 0))) return { problem: 'Check the amounts.' };
    const total = people.reduce((all, who) => all + (values[who] ?? 0), 0);
    if (total !== input.amount) return { problem: total < input.amount ? 'The amounts are less than the total.' : 'The amounts are more than the total.' };
    return tidy(Object.fromEntries(people.map((who) => [who, values[who] ?? 0])));
  }
  // Items: each ticked item is shared by those who had it; the rest of the bill (untick items, and anything not listed)
  // is shared by everyone. Tax and tip are shared equally, or by how much each person had.
  const items = input.items ?? [];
  const tax = input.tax ?? 0, tip = input.tip ?? 0;
  if (items.length > splitLimits.items || !isCents(tax) || !isCents(tip) || items.some((item) => !isCents(item.price))) return { problem: 'Check the bill.' };
  const ticked = items.filter((item) => item.people.some((who) => people.includes(who)));
  const tickedTotal = ticked.reduce((all, item) => all + item.price, 0);
  const shared = input.amount - tax - tip - tickedTotal;
  if (shared < 0) return { problem: 'The items cost more than the total.' };
  const own: Record<string, Cents> = {};
  for (const item of ticked) add(own, equally(item.price, item.people.filter((who) => people.includes(who))));
  add(own, equally(shared, people));
  const extras = tax + tip;
  if (extras) add(own, input.extrasBy === 'share' ? byWeights(extras, people.map((who) => [who, own[who] ?? 0])) : equally(extras, people));
  return tidy(own);
}

/** Who paid: one or more people, adding up to the amount. */
export function paidOk(paid: Record<string, Cents>, amount: Cents) {
  const values = Object.values(paid);
  return values.length > 0 && values.every((cents) => isCents(cents) && cents > 0) && values.reduce((all, cents) => all + cents, 0) === amount;
}

export type Expense = { id: string; amount: Cents; paid: Record<string, Cents>; owe: Record<string, Cents>; at: number; isDeleted?: boolean };
export type Payment = { id: string; from: string; to: string; amount: Cents; at: number; status: 'ok' | 'rejected' | 'unpaid' };
export type Transfer = { from: string; to: string; amount: Cents };

/** Each person's balance: above 0 they get money back, below 0 they owe. */
export function netOf(expenses: Expense[], payments: Payment[]): Record<string, Cents> {
  const net: Record<string, Cents> = {};
  for (const one of expenses) {
    if (one.isDeleted) continue;
    for (const [who, cents] of Object.entries(one.paid)) net[who] = (net[who] ?? 0) + cents;
    for (const [who, cents] of Object.entries(one.owe)) net[who] = (net[who] ?? 0) - cents;
  }
  for (const one of payments) if (one.status === 'ok') { net[one.from] = (net[one.from] ?? 0) + one.amount; net[one.to] = (net[one.to] ?? 0) - one.amount; }
  return net;
}

/** Fewest payments that settle everyone: the biggest debtor pays the biggest creditor, and so on. */
export function simplify(net: Record<string, Cents>): Transfer[] {
  const owes = Object.entries(net).filter(([, cents]) => cents < 0).map(([who, cents]) => ({ who, left: -cents })).sort((a, b) => b.left - a.left || a.who.localeCompare(b.who));
  const gets = Object.entries(net).filter(([, cents]) => cents > 0).map(([who, cents]) => ({ who, left: cents })).sort((a, b) => b.left - a.left || a.who.localeCompare(b.who));
  const out: Transfer[] = [];
  let i = 0, j = 0;
  while (i < owes.length && j < gets.length) {
    const amount = Math.min(owes[i]!.left, gets[j]!.left);
    if (amount > 0) out.push({ from: owes[i]!.who, to: gets[j]!.who, amount });
    owes[i]!.left -= amount; gets[j]!.left -= amount;
    if (!owes[i]!.left) i += 1;
    if (!gets[j]!.left) j += 1;
  }
  return out;
}

/** Without simplifying: who owes whom from each bill, each person's share owed to the payers in proportion, less payments. */
export function pairwise(expenses: Expense[], payments: Payment[]): Transfer[] {
  const debt = new Map<string, number>();
  const move = (from: string, to: string, cents: number) => {
    if (from === to || !cents) return;
    const [a, b, sign] = from < to ? [from, to, 1] : [to, from, -1];
    debt.set(`${a}\u0000${b}`, (debt.get(`${a}\u0000${b}`) ?? 0) + sign * cents);
  };
  for (const one of expenses) {
    if (one.isDeleted) continue;
    const payers = Object.entries(one.paid);
    for (const [who, cents] of Object.entries(one.owe)) for (const [payer, part] of Object.entries(byWeights(cents, payers))) move(who, payer, part);
  }
  for (const one of payments) if (one.status === 'ok') move(one.to, one.from, one.amount);
  const out: Transfer[] = [];
  for (const [key, cents] of debt) {
    const [a, b] = key.split('\u0000') as [string, string];
    if (cents > 0) out.push({ from: a, to: b, amount: cents });
    else if (cents < 0) out.push({ from: b, to: a, amount: -cents });
  }
  return out.sort((x, y) => y.amount - x.amount);
}

/**
 * Bills that are settled, to strike through: everything before the last moment everyone was square, and any bill
 * whose people are all square now.
 */
export function settledIDs(expenses: Expense[], payments: Payment[]): Set<string> {
  const live = expenses.filter((one) => !one.isDeleted);
  const events = [...live.map((one) => ({ at: one.at, expense: one })), ...payments.filter((one) => one.status === 'ok').map((one) => ({ at: one.at, payment: one }))].sort((a, b) => a.at - b.at);
  const net: Record<string, number> = {};
  const settled = new Set<string>();
  const pending: string[] = [];
  for (const event of events) {
    if ('expense' in event && event.expense) {
      pending.push(event.expense.id);
      for (const [who, cents] of Object.entries(event.expense.paid)) net[who] = (net[who] ?? 0) + cents;
      for (const [who, cents] of Object.entries(event.expense.owe)) net[who] = (net[who] ?? 0) - cents;
    } else if ('payment' in event && event.payment) {
      net[event.payment.from] = (net[event.payment.from] ?? 0) + event.payment.amount;
      net[event.payment.to] = (net[event.payment.to] ?? 0) - event.payment.amount;
    }
    if (pending.length && Object.values(net).every((cents) => cents === 0)) { for (const id of pending) settled.add(id); pending.length = 0; }
  }
  const now = netOf(expenses, payments);
  for (const one of live) if ([...Object.keys(one.paid), ...Object.keys(one.owe)].every((who) => !now[who])) settled.add(one.id);
  return settled;
}

/** The next day of a repeating bill, as YYYY-MM-DD. Monthly keeps the date, or the month's last day. */
export function nextRepeat(day: string, repeat: Repeat, firstDate = Number(day.slice(8, 10))): string {
  const date = new Date(`${day}T12:00:00Z`);
  if (repeat === 'weekly') return new Date(date.getTime() + 7 * 86_400_000).toISOString().slice(0, 10);
  const year = date.getUTCFullYear(), month = date.getUTCMonth() + 1;
  const last = new Date(Date.UTC(year, month + 1, 0)).getUTCDate();
  return new Date(Date.UTC(year, month, Math.min(firstDate, last), 12)).toISOString().slice(0, 10);
}

/** A guess at the category from a bill's name, before AI or the person picks one. */
export function categoryOf(title: string): SplitCategory {
  const name = title.toLowerCase();
  if (/grocer|supermarket|walmart|costco|vegetable|milk|bigbasket|dmart/.test(name)) return 'Groceries';
  if (/pizza|dinner|lunch|breakfast|food|restaurant|coffee|cafe|biryani|drinks?|beer|bar\b|snack|burger|swiggy|zomato|doordash|tea\b/.test(name)) return 'Food';
  if (/uber|lyft|ola\b|taxi|cab|flight|train|bus\b|gas\b|fuel|petrol|parking|toll|hotel|airbnb|trip/.test(name)) return 'Travel';
  if (/rent|electric|power bill|water bill|wifi|internet|utilities|cleaning|maid|furniture/.test(name)) return 'Home';
  if (/movie|cinema|ticket|netflix|spotify|concert|game|party|bowling/.test(name)) return 'Fun';
  if (/amazon|shopping|clothes|shoes|gift|mall/.test(name)) return 'Shopping';
  return 'Other';
}

/**
 * A message that sounds like a bill the person paid, such as "I paid 40 for pizza" or "spent ₹600 on dinner", read on
 * the phone so nothing is sent anywhere until they tap Add.
 */
export function spotExpense(text: string): { amount: Cents; title: string } | undefined {
  const words = text.trim();
  if (words.length > 200) return undefined;
  const money = String.raw`(?:\$|₹|€|£|rs\.?\s?|inr\s?|usd\s?)?\s?(\d{1,7}(?:[.,]\d{1,2})?)\s?(?:\$|dollars?|bucks|rupees|rs\.?|euros?)?`;
  const found = words.match(new RegExp(String.raw`\b(?:i|we|i've|i have|i just)?\s*(?:just\s+)?(?:paid|spent|covered|put in|paid for)\s+${money}\s+(?:for|on)\s+(?:the\s+|a\s+|our\s+)?([\p{L}\p{N}' &-]{2,40}?)(?:[.!,]|\s+(?:today|tonight|yesterday|split|for us)|$)`, 'iu'))
    ?? words.match(new RegExp(String.raw`\b(?:i|we)\s+(?:just\s+)?paid\s+(?:for\s+)?(?:the\s+|a\s+)?([\p{L}\p{N}' &-]{2,30}?)\s*[,:-]?\s*${money}(?:[.!,]|\s|$)`, 'iu'));
  if (!found) return undefined;
  const isAmountFirst = /^\d/.test(found[1]!);
  const amountText = (isAmountFirst ? found[1] : found[2])!.replace(',', '.');
  const title = (isAmountFirst ? found[2] : found[1])!.trim();
  const amount = Math.round(Number(amountText) * 100);
  if (!(amount > 0) || amount > splitLimits.most || !title) return undefined;
  return { amount, title: title.charAt(0).toUpperCase() + title.slice(1) };
}

/** Money as the phone's language writes it, such as $40.00 or ₹600.00. */
export function moneyOf(cents: Cents, currency: string, locale = 'en-US') {
  try { return new Intl.NumberFormat(locale, { style: 'currency', currency }).format(cents / 100); } catch { return `${currency} ${(cents / 100).toFixed(2)}`; }
}
export const currencies = ['USD', 'INR', 'EUR', 'GBP', 'CAD', 'AUD', 'AED', 'SGD'] as const;

// What the phone gets from Huddle's server. People are codes for one chat (`key`), never accounts.
export type SplitPerson = { key: string; name: string; isMe: boolean; isGuest: boolean; isMember: boolean; balance: Cents };
export type SplitExpense = {
  id: string; title: string; category: SplitCategory; day: string; at: number; amount: Cents; method: SplitMethod;
  paid: Record<string, Cents>; owe: Record<string, Cents>; people: string[]; values: Record<string, number>;
  items?: SplitItem[]; tax?: Cents; tip?: Cents; extrasBy?: 'equal' | 'share'; by: string; repeat?: Repeat; repeatNext?: string; isRepeat?: boolean;
  isSettled: boolean; deletedAt?: number; canChange: boolean; history: { at: number; by: string; what: string }[];
};
export type SplitPayment = { id: string; from: string; to: string; amount: Cents; how: PaidHow; day: string; at: number; by: string; status: 'ok' | 'rejected' | 'unpaid'; canReject: boolean; canUnpay: boolean };
export type SplitsView = {
  me: string; name: string; isDirect: boolean; currency: string; simplify: boolean; canChange: boolean; balance: Cents;
  people: SplitPerson[]; debts: Transfer[]; expenses: SplitExpense[]; payments: SplitPayment[]; added?: string; reminded?: boolean;
};
/** A bill being written, as sent to the server: people by key, or "new:Name" for someone not on Huddle. */
export type BillDraft = {
  title: string; category?: SplitCategory; day?: string; amount: Cents; paid: Record<string, Cents>; people: string[]; method: SplitMethod;
  values?: Record<string, number>; items?: SplitItem[]; tax?: Cents; tip?: Cents; extrasBy?: 'equal' | 'share'; repeat?: Repeat; needsAmounts?: boolean;
};
export type SplitAsk = { kind: 'expense'; expense: BillDraft; guests: string[] } | { kind: 'payment'; payment: { from: string; to: string; amount: Cents; how: PaidHow } } | { kind: 'question' } | { kind: 'unclear' };
export type Receipt = { title: string; items: { name: string; price: Cents }[]; tax: Cents; tip: Cents; total: Cents };
export type MySplits = {
  total: Cents; isMixed: boolean; currency: string;
  people: { name: string; isGuest: boolean; amount: Cents; chats: { id: string; name: string; amount: Cents; currency: string }[] }[];
  days: { kind: 'expense' | 'payment'; chat: string; chatName: string; currency: string; title: string; category?: SplitCategory; day: string; at: number; amount: Cents; paidBy?: string[]; how?: PaidHow; mine: Cents }[];
};

/** Typed money such as "12.50" or "₹600" in cents, or undefined. */
export function centsOf(typed: string): Cents | undefined {
  const plain = typed.replace(/[^\d.,]/g, '').replace(/,(\d{1,2})$/, '.$1').replace(/,/g, '');
  if (!plain) return undefined;
  const value = Math.round(Number(plain) * 100);
  return Number.isFinite(value) && value >= 0 && value <= splitLimits.most ? value : undefined;
}

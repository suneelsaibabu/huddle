// Everything Huddle sells, with the product ID each store uses and the US price, for the owner's Prices & sales tab.
// The IDs are the ones to make in App Store Connect (and Google Play); the app and server use the same names, so
// sales of each one are counted on their own. Apple and Google keep 15% (Small Business Program); Stripe about 2.9% + 30¢.

export const catalog = [
  { id: 'org.huddlechat.app.plus.month', name: 'Huddle Plus, monthly', type: 'Subscription', store: 'apple', usd: 4.99, group: 'Huddle Plus' },
  { id: 'org.huddlechat.app.plus.year', name: 'Huddle Plus, yearly', type: 'Subscription', store: 'apple', usd: 49.99, group: 'Huddle Plus' },
  { id: 'org.huddlechat.app.live.month', name: 'Live Connect Plus, monthly', type: 'Subscription', store: 'apple', usd: 4.99, group: 'Live Connect Plus' },
  { id: 'org.huddlechat.app.live.year', name: 'Live Connect Plus, yearly', type: 'Subscription', store: 'apple', usd: 49.99, group: 'Live Connect Plus' },
  { id: 'org.huddlechat.app.coins.100', name: '100 Live coins', type: 'Consumable', store: 'apple', usd: 0.99, group: 'Live coins' },
  { id: 'org.huddlechat.app.coins.500', name: '550 Live coins', type: 'Consumable', store: 'apple', usd: 4.99, group: 'Live coins' },
  { id: 'org.huddlechat.app.coins.1000', name: '1,200 Live coins', type: 'Consumable', store: 'apple', usd: 9.99, group: 'Live coins' },
  { id: 'org.huddlechat.app.coins.5000', name: '6,500 Live coins', type: 'Consumable', store: 'apple', usd: 49.99, group: 'Live coins' },
  { id: 'org.huddlechat.app.coins.10000', name: '13,500 Live coins', type: 'Consumable', store: 'apple', usd: 99.99, group: 'Live coins' },
  { id: 'org.huddlechat.app.coins.20000', name: '28,000 Live coins', type: 'Consumable', store: 'apple', usd: 199.99, group: 'Live coins' },
  { id: 'org.huddlechat.app.ai.50', name: '50 more AI answers', type: 'Consumable', store: 'apple', usd: 0.99, group: 'AI extras' },
  { id: 'org.huddlechat.app.search.20', name: '20 web searches', type: 'Consumable', store: 'apple', usd: 0.99, group: 'AI extras' },
  { id: 'org.huddlechat.app.search.50', name: '50 web searches', type: 'Consumable', store: 'apple', usd: 2.49, group: 'AI extras' },
  { id: 'org.huddlechat.app.star.verified', name: 'Verified star tick (not built yet)', type: 'Non-consumable', store: 'apple', usd: 9.99, group: 'Stars' },
  { id: 'web.promotion', name: 'Business card promotions (5 hours $5 · 1 day $10 · 3 days $25 · 7 days $50)', type: 'Web payment', store: 'stripe', usd: undefined, group: 'Businesses', kind: 'promotion' },
  { id: 'web.businessPlan', name: 'Business plans', type: 'Web payment', store: 'stripe', usd: undefined, group: 'Businesses', kind: 'businessPlan' },
];

/** The product ID for an item the app buys today: a Live plan or coin pack, or a Huddle Plus or AI purchase. */
export const productOf = (item) => ({
  plan: 'org.huddlechat.app.live.month', 'plan-year': 'org.huddlechat.app.live.year',
  'coins-100': 'org.huddlechat.app.coins.100', 'coins-500': 'org.huddlechat.app.coins.500', 'coins-1000': 'org.huddlechat.app.coins.1000',
  'coins-5000': 'org.huddlechat.app.coins.5000', 'coins-10000': 'org.huddlechat.app.coins.10000', 'coins-20000': 'org.huddlechat.app.coins.20000',
  month: 'org.huddlechat.app.plus.month', year: 'org.huddlechat.app.plus.year', topUp: 'org.huddlechat.app.ai.50',
  search20: 'org.huddlechat.app.search.20', search50: 'org.huddlechat.app.search.50',
}[item]);

/** What Huddle keeps of a payment after the store's or Stripe's fee. */
export const keptOf = (cents, count, store) => (store === 'stripe' ? cents - Math.round(cents * 0.029) - 30 * count : Math.round(cents * 0.85));

/** How much Huddle AI a person gets each day. With Plus, the first `strong` answers come from a stronger model. Sample amounts: set real ones before charging anyone. */
export const plans = { free: 100, plus: 500, topUp: 50, strong: 10 };

/**
 * Sample prices, lower where incomes are lower. In the finished app, set these as each country's price in the App Store and
 * Google Play. They use the country of the person's store account, so nobody can pick a cheaper one.
 */
export const countryPrices = [
  { id: 'US', name: 'United States', phone: '+1', currency: 'USD', month: 4.99, topUp: 0.99 },
  { id: 'IN', name: 'India', phone: '+91', currency: 'INR', month: 99, topUp: 19 },
  { id: 'GB', name: 'United Kingdom', phone: '+44', currency: 'GBP', month: 3.99, topUp: 0.79 },
  { id: 'ES', name: 'España', phone: '+34', currency: 'EUR', month: 3.99, topUp: 0.79 },
  { id: 'IT', name: 'Italia', phone: '+39', currency: 'EUR', month: 3.99, topUp: 0.79 },
  { id: 'MX', name: 'México', phone: '+52', currency: 'MXN', month: 49, topUp: 10 },
  { id: 'BR', name: 'Brasil', phone: '+55', currency: 'BRL', month: 12.9, topUp: 2.9 },
  { id: 'ID', name: 'Indonesia', phone: '+62', currency: 'IDR', month: 29000, topUp: 6000 },
  { id: 'PH', name: 'Pilipinas', phone: '+63', currency: 'PHP', month: 99, topUp: 20 },
  { id: 'PK', name: 'Pakistan', phone: '+92', currency: 'PKR', month: 299, topUp: 60 },
  { id: 'BD', name: 'Bangladesh', phone: '+880', currency: 'BDT', month: 129, topUp: 25 },
  { id: 'NG', name: 'Nigeria', phone: '+234', currency: 'NGN', month: 1200, topUp: 250 },
  { id: 'KE', name: 'Kenya', phone: '+254', currency: 'KES', month: 150, topUp: 30 },
  { id: 'ZA', name: 'South Africa', phone: '+27', currency: 'ZAR', month: 39, topUp: 8 },
];
export type CountryPrices = (typeof countryPrices)[number];

/** A phone number starts with its country code and a space. Countries not listed use US prices. */
export const pricesFor = (phone = '') => countryOf(phone) ?? countryPrices[0];
export const countryOf = (phone = '') => countryPrices.find((item) => item.phone === phone.split(' ')[0]);

/** A year costs ten months, so two are free. */
export function priceLabels({ currency, month, topUp }: CountryPrices, locale: string) {
  const show = (amount: number) => new Intl.NumberFormat(locale, {
    style: 'currency', currency, minimumFractionDigits: Number.isInteger(month) ? 0 : 2, maximumFractionDigits: 2,
  }).format(amount);
  return { month: show(month), year: show(Math.round(month * 1000) / 100), topUp: show(topUp) };
}

export type Period = 'month' | 'year';

/** `extra` answers were added by a top-up. They and `used` belong to `day` only. */
export type AIUse = { day: string; used: number; extra: number; plus?: Period; /** When Huddle's server starts the count again. */ resetsAt?: number };

const dayOf = (now: Date) => `${now.getFullYear()}-${now.getMonth() + 1}-${now.getDate()}`;

/** The use for today. It starts again when the server says, or else at midnight on this phone. */
export function usageToday(saved: AIUse | undefined, now: Date): AIUse {
  const day = dayOf(now);
  const isToday = saved?.resetsAt ? now.getTime() < saved.resetsAt : saved?.day === day;
  return saved && isToday ? saved : { day, used: 0, extra: 0, plus: saved?.plus };
}

export const totalFor = (use: AIUse) => (use.plus ? plans.plus : plans.free) + use.extra;
export const answersLeft = (use: AIUse) => Math.max(0, totalFor(use) - use.used);

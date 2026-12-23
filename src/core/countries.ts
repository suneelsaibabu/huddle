// Where a ride or delivery is, and its money. The rates only make sample prices look right: real prices come from the service there.

/** `rate` is about how much of the local money a sample dollar becomes. */
export const countries = [
  { id: 'US', name: 'United States', sign: '$', rate: 1, words: /\b(usa|u\.s\.|united states)\b/i },
  { id: 'IN', name: 'India', sign: '₹', rate: 22, words: /\b(india|hyderabad|delhi|mumbai|bengaluru|bangalore|chennai|kolkata|pune|ahmedabad|vijayawada|visakhapatnam|vizag|jaipur|kochi)\b/i },
  { id: 'GB', name: 'United Kingdom', sign: '£', rate: 0.8, words: /\b(uk|united kingdom|england|scotland|wales|london|manchester|edinburgh)\b/i },
  { id: 'CA', name: 'Canada', sign: 'CA$', rate: 1.3, words: /\b(canada|toronto|vancouver|montreal|calgary)\b/i },
  { id: 'AU', name: 'Australia', sign: 'A$', rate: 1.5, words: /\b(australia|sydney|melbourne|brisbane|perth)\b/i },
  { id: 'AE', name: 'United Arab Emirates', sign: 'AED ', rate: 3.5, words: /\b(uae|united arab emirates|dubai|abu dhabi|sharjah)\b/i },
  { id: 'DE', name: 'Germany', sign: '€', rate: 0.9, words: /\b(germany|berlin|munich|frankfurt|hamburg)\b/i },
  { id: 'FR', name: 'France', sign: '€', rate: 0.9, words: /\b(france|paris|lyon|marseille)\b/i },
  { id: 'ES', name: 'España', sign: '€', rate: 0.8, words: /\b(spain|españa|madrid|barcelona|valencia|sevilla)\b/i },
  { id: 'IT', name: 'Italia', sign: '€', rate: 0.8, words: /\b(italy|italia|rome|roma|milan|milano|naples|napoli)\b/i },
  { id: 'MX', name: 'México', sign: 'MX$', rate: 11, words: /\b(mexico|méxico|guadalajara|monterrey|cancun)\b/i },
  { id: 'BR', name: 'Brasil', sign: 'R$', rate: 3, words: /\b(brazil|brasil|são paulo|sao paulo|rio de janeiro)\b/i },
  { id: 'JP', name: 'Japan', sign: '¥', rate: 100, words: /\b(japan|tokyo|osaka|kyoto)\b/i },
  { id: 'SG', name: 'Singapore', sign: 'S$', rate: 1.3, words: /\bsingapore\b/i },
  { id: 'ID', name: 'Indonesia', sign: 'Rp ', rate: 5000, words: /\b(indonesia|jakarta|bali|surabaya)\b/i },
  { id: 'PH', name: 'Pilipinas', sign: '₱', rate: 25, words: /\b(philippines|pilipinas|manila|cebu)\b/i },
  { id: 'PK', name: 'Pakistan', sign: 'Rs ', rate: 70, words: /\b(pakistan|karachi|lahore|islamabad)\b/i },
  { id: 'BD', name: 'Bangladesh', sign: '৳', rate: 35, words: /\b(bangladesh|dhaka|chittagong)\b/i },
  { id: 'NG', name: 'Nigeria', sign: '₦', rate: 500, words: /\b(nigeria|lagos|abuja)\b/i },
  { id: 'KE', name: 'Kenya', sign: 'KSh ', rate: 45, words: /\b(kenya|nairobi|mombasa)\b/i },
  { id: 'ZA', name: 'South Africa', sign: 'R', rate: 8, words: /\b(south africa|johannesburg|cape town|durban)\b/i },
  /** Anywhere not listed, in dollars. */
  { id: 'OTHER', name: 'Another country', sign: '$', rate: 1, words: /(?!)/ },
] as const;
export type Region = (typeof countries)[number]['id'];

export const findCountry = (id?: string) => countries.find((country) => country.id === id);
/** The country a request or an address names, such as "in India" or "Dubai". */
export const regionIn = (text: string): Region | undefined => countries.find((country) => country.words.test(text))?.id;

/** A sample price in local money, in hundredths, rounded the way prices there are. */
export function localCents(cents: number, region?: Region): number {
  const rate = findCountry(region)?.rate ?? 1;
  if (rate === 1) return cents;
  const amount = (cents / 100) * rate;
  const step = rate >= 1000 ? 1000 : rate >= 20 ? 10 : rate >= 5 ? 1 : 0.1;
  return Math.round(Math.round(amount / step) * step * 100);
}

/** Two decimals where small amounts matter, none where they don't. */
export function moneyIn(cents: number, region?: Region): string {
  const { sign, rate } = findCountry(region) ?? countries[0];
  const digits = rate >= 5 ? 0 : 2;
  return `${sign}${(cents / 100).toLocaleString('en-US', { minimumFractionDigits: digits, maximumFractionDigits: digits })}`;
}

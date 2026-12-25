/** Where each screen was, such as how far down it was scrolled, so coming back lands in the same place. Kept while the app is open. */
const kept = new Map<string, number>();
export const recall = (key: string) => kept.get(key) ?? 0;
export const remember = (key: string, value: number) => { kept.set(key, value); };

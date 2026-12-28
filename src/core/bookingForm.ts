// What a business asks for when someone books: always how many people, then the business's own questions, such as a
// ticket type, food to add at a cinema, or travel insurance on a flight. Each business edits its own form, and customers
// fill it in while booking. A business that would rather take bookings on its own site gives its link instead.
import { offerCents, type HuddleOffer } from './listing.ts';
import type { BusinessKind } from './business.ts';
import type { BookingKind, BookingRules, Extra, ExtraLine, MyBooking } from './bookings.ts';
import type { Picture } from './pictures.ts';

/**
 * `choice` picks one option, such as Indoor or Outdoor. `times` is a choice of start times, such as 7:00 PM.
 * `extras` adds any number of each option, such as popcorn. `yesno` is one thing to add or not, such as insurance.
 * `text` is a note from the customer, such as an allergy.
 */
export type FieldKind = 'times' | 'choice' | 'extras' | 'yesno' | 'text';
export const fieldKinds: FieldKind[] = ['times', 'choice', 'extras', 'yesno', 'text'];
export const fieldKindNames: Record<FieldKind, string> = {
  times: 'Start times', choice: 'Pick one', extras: 'Add-ons', yesno: 'Yes or no', text: 'A note',
};
export const fieldKindHints: Record<FieldKind, string> = {
  times: 'Such as 6:00 PM, 7:30 PM', choice: 'Such as a ticket type or a room', extras: 'Such as popcorn or an extra bag, each with a price',
  yesno: 'Such as travel insurance, with a price', text: 'Such as allergies or a special request',
};

/** Prices are in cents. `perPerson` multiplies the price by the number of people, such as insurance for each traveler. */
export type FieldOption = { id: string; name: string; cents?: number };
export type BookingField = { id: string; kind: FieldKind; label: string; required?: boolean; perPerson?: boolean; options: FieldOption[]; cents?: number };
export type BookingForm = {
  /** What the count is called, such as Guests, Passengers or Tickets, and how many can book at once. */
  people: { label: string; min: number; max: number };
  fields: BookingField[];
  /** The business's own booking page, for customers who'd rather book there. */ siteLink?: string;
  /** Customers book only on the business's site: Huddle shows the link instead of the form. */ siteOnly?: boolean;
};

export const formLimits = { fields: 12, options: 12, label: 40, people: 50, text: 200, cents: 10_000_00 };

let made = 0;
const newID = (prefix: string) => `${prefix}-${Date.now().toString(36)}${(made++).toString(36)}`;
const option = (name: string, dollars?: number): FieldOption => ({ id: newID('o'), name, ...(dollars !== undefined && { cents: Math.round(dollars * 100) }) });
const field = (kind: FieldKind, label: string, options: FieldOption[] = [], more: Partial<BookingField> = {}): BookingField => ({ id: newID('f'), kind, label, options, ...more });

/** A ready form for each kind of business, to start from and change. */
export function formFor(kind: BusinessKind): BookingForm {
  switch (kind) {
    case 'Cinema': return {
      people: { label: 'Tickets', min: 1, max: 10 },
      fields: [
        field('times', 'Show time', ['1:00 PM', '4:00 PM', '7:00 PM', '9:30 PM'].map((time) => option(time)), { required: true }),
        field('extras', 'Food and drinks', [option('Popcorn', 6), option('Drink', 4), option('Popcorn and drink combo', 9), option('Nachos', 7)]),
      ],
    };
    case 'Airline': return {
      people: { label: 'Passengers', min: 1, max: 9 },
      fields: [
        field('text', 'From', [], { required: true }),
        field('text', 'To', [], { required: true }),
        field('choice', 'Cabin', [option('Economy'), option('Premium economy', 120), option('Business', 450)], { required: true, perPerson: true }),
        field('extras', 'Bags and extras', [option('Checked bag', 35), option('Extra legroom seat', 40), option('Priority boarding', 15)]),
        field('choice', 'Meal', [option('Regular'), option('Vegetarian'), option('Vegan'), option('Gluten free')]),
        field('yesno', 'Travel insurance', [], { perPerson: true, cents: 2500 }),
      ],
    };
    case 'Bus company': return {
      people: { label: 'Passengers', min: 1, max: 10 },
      fields: [
        field('text', 'From', [], { required: true }),
        field('text', 'To', [], { required: true }),
        field('times', 'Departure', ['6:00 AM', '10:00 AM', '2:00 PM', '9:00 PM'].map((time) => option(time)), { required: true }),
        field('extras', 'Extras', [option('Extra bag', 10), option('Snack box', 6)]),
        field('yesno', 'Travel insurance', [], { perPerson: true, cents: 300 }),
      ],
    };
    case 'Hotel': return {
      people: { label: 'Guests', min: 1, max: 8 },
      fields: [
        field('choice', 'Room', [option('Standard'), option('Deluxe', 40), option('Suite', 120)], { required: true }),
        field('choice', 'Bed', [option('One king bed'), option('Two queen beds')]),
        field('yesno', 'Breakfast', [], { perPerson: true, cents: 1800 }),
        field('text', 'Arrival time or requests'),
      ],
    };
    case 'Restaurant': return {
      people: { label: 'Guests', min: 1, max: 20 },
      fields: [
        field('times', 'Time', ['12:00 PM', '1:00 PM', '6:00 PM', '7:00 PM', '8:00 PM', '9:00 PM'].map((time) => option(time)), { required: true }),
        field('choice', 'Seating', [option('Indoor'), option('Outdoor'), option('Bar')]),
        field('text', 'Allergies or occasion'),
      ],
    };
    case 'Event venue': return {
      people: { label: 'Tickets', min: 1, max: 10 },
      fields: [
        field('choice', 'Ticket type', [option('General'), option('VIP', 60)], { required: true, perPerson: true }),
        field('extras', 'Extras', [option('Parking', 15), option('Drink voucher', 8)]),
      ],
    };
    case 'Clinic': case 'Salon': return {
      people: { label: 'People', min: 1, max: 4 },
      fields: [
        field('choice', 'Service', kind === 'Salon' ? [option('Haircut', 35), option('Color', 90), option('Nails', 30)] : [option('Checkup', 80), option('Follow-up', 50)], { required: true, perPerson: true }),
        field('times', 'Time', ['9:00 AM', '11:00 AM', '2:00 PM', '4:00 PM'].map((time) => option(time)), { required: true }),
        field('text', kind === 'Clinic' ? 'Reason for the visit (optional)' : 'Anything we should know'),
      ],
    };
    default: return {
      people: { label: 'People', min: 1, max: 10 },
      fields: [field('times', 'Time', ['10:00 AM', '2:00 PM', '5:00 PM'].map((time) => option(time)), { required: true }), field('text', 'Anything we should know')],
    };
  }
}

// Editing, by the business. Each returns a new form.

export const newField = (kind: FieldKind): BookingField =>
  field(kind, fieldKindNames[kind], kind === 'times' ? [option('7:00 PM')] : kind === 'choice' || kind === 'extras' ? [option('Option 1')] : [], kind === 'yesno' ? { cents: 0 } : {});
export const newOption = (name = 'New option') => option(name);
export const addField = (form: BookingForm, kind: FieldKind): BookingForm => (form.fields.length >= formLimits.fields ? form : { ...form, fields: [...form.fields, newField(kind)] });
export const changeField = (form: BookingForm, id: string, change: Partial<BookingField>): BookingForm => ({ ...form, fields: form.fields.map((item) => (item.id === id ? { ...item, ...change } : item)) });
export const removeField = (form: BookingForm, id: string): BookingForm => ({ ...form, fields: form.fields.filter((item) => item.id !== id) });
export function moveField(form: BookingForm, id: string, by: -1 | 1): BookingForm {
  const at = form.fields.findIndex((item) => item.id === id);
  const to = at + by;
  if (at < 0 || to < 0 || to >= form.fields.length) return form;
  const fields = [...form.fields];
  [fields[at], fields[to]] = [fields[to]!, fields[at]!];
  return { ...form, fields };
}
export const hasOptions = (kind: FieldKind) => kind === 'times' || kind === 'choice' || kind === 'extras';
export const hasPrices = (kind: FieldKind) => kind === 'choice' || kind === 'extras' || kind === 'yesno';

const isLink = (link: string) => /^https:\/\/[a-z0-9.-]+\.[a-z]{2,}(\/\S*)?$/i.test(link.trim());
const tidyLabel = (label: string) => label.replace(/\s+/g, ' ').trim().slice(0, formLimits.label);
const tidyCents = (cents?: number) => (cents === undefined || !Number.isFinite(cents) ? undefined : Math.min(formLimits.cents, Math.max(0, Math.round(cents))));

/** What's wrong with the form before it can be saved, if anything. */
export function formProblem(form: BookingForm): string | undefined {
  const { min, max } = form.people;
  if (!tidyLabel(form.people.label)) return 'Name what you’re counting, such as Guests or Tickets.';
  if (!(min >= 1) || !(max >= min) || max > formLimits.people) return 'People must be from 1 to 50, with the most at least the fewest.';
  if (form.siteLink?.trim() && !isLink(form.siteLink)) return 'Use your booking page’s https link.';
  if (form.siteOnly && !form.siteLink?.trim()) return 'Add your booking page’s link to send customers there.';
  for (const item of form.fields) {
    if (!tidyLabel(item.label)) return 'Every question needs a name.';
    if (hasOptions(item.kind) && !item.options.some((choice) => tidyLabel(choice.name))) return 'Give “{field}” at least one option.';
  }
  return undefined;
}
/** The question a problem names, to fill it in. */
export const problemField = (form: BookingForm) => form.fields.find((item) => !tidyLabel(item.label) || (hasOptions(item.kind) && !item.options.some((choice) => tidyLabel(choice.name))));

/** A form as it's saved: tidy names and prices, no empty options, within the limits. */
export function tidyForm(form: BookingForm): BookingForm {
  const people = { label: tidyLabel(form.people.label) || 'People', min: Math.max(1, Math.round(form.people.min) || 1), max: Math.min(formLimits.people, Math.max(1, Math.round(form.people.max) || 1)) };
  return {
    people: { ...people, max: Math.max(people.min, people.max) },
    fields: form.fields.slice(0, formLimits.fields).map((item) => ({
      ...item, label: tidyLabel(item.label),
      options: hasOptions(item.kind) ? item.options.filter((choice) => tidyLabel(choice.name)).slice(0, formLimits.options).map((choice) => ({ id: choice.id, name: tidyLabel(choice.name), ...(tidyCents(choice.cents) && { cents: tidyCents(choice.cents) }) })) : [],
      ...(item.kind === 'yesno' ? { cents: tidyCents(item.cents) ?? 0 } : { cents: undefined }),
    })),
    ...(form.siteLink?.trim() && { siteLink: form.siteLink.trim() }),
    ...(form.siteOnly && form.siteLink?.trim() && { siteOnly: true }),
  };
}

// Filling it in, by the customer.

/** A choice's option id, add-ons by option id and count, a yes or no, or a note. */
export type Answer = string | Record<string, number> | boolean;
export type Answers = { people: number; day: number; picks: Record<string, Answer> };
export const startAnswers = (form: BookingForm): Answers => ({ people: Math.max(form.people.min, Math.min(2, form.people.max)), day: 0, picks: {} });

const isAnswered = (item: BookingField, answer?: Answer) =>
  item.kind === 'text' ? typeof answer === 'string' && !!answer.trim()
    : item.kind === 'extras' ? !!answer && typeof answer === 'object' && Object.values(answer).some((count) => count > 0)
      : item.kind === 'yesno' ? typeof answer === 'boolean'
        : typeof answer === 'string' && item.options.some((choice) => choice.id === answer);

/** What the customer still needs to fill in, if anything. */
export function answersProblem(form: BookingForm, answers: Answers): { text: string; values?: Record<string, string | number> } | undefined {
  if (!(answers.people >= form.people.min && answers.people <= form.people.max)) return { text: 'Pick from {min} to {max}.', values: { min: form.people.min, max: form.people.max } };
  const missing = form.fields.find((item) => item.required && !isAnswered(item, answers.picks[item.id]));
  if (missing) return { text: 'Pick {field}.', values: { field: missing.label } };
  const note = form.fields.find((item) => item.kind === 'text' && typeof answers.picks[item.id] === 'string' && (answers.picks[item.id] as string).length > formLimits.text);
  if (note) return { text: 'Keep “{field}” shorter.', values: { field: note.label } };
  return undefined;
}

/** Each priced thing picked, with its cost, for the total and the receipt. */
export function pricedLines(form: BookingForm, answers: Answers): { name: string; count: number; cents: number }[] {
  return form.fields.flatMap((item) => {
    const answer = answers.picks[item.id];
    const times = item.perPerson ? answers.people : 1;
    if (item.kind === 'choice' && typeof answer === 'string') {
      const picked = item.options.find((choice) => choice.id === answer);
      return picked?.cents ? [{ name: `${item.label}: ${picked.name}`, count: times, cents: picked.cents * times }] : [];
    }
    if (item.kind === 'extras' && answer && typeof answer === 'object') {
      return item.options.flatMap((choice) => {
        const count = Math.max(0, Math.min(formLimits.people, Math.round(answer[choice.id] ?? 0)));
        return count && choice.cents ? [{ name: choice.name, count: count * times, cents: choice.cents * count * times }] : [];
      });
    }
    if (item.kind === 'yesno' && answer === true && item.cents) return [{ name: item.label, count: times, cents: item.cents * times }];
    return [];
  });
}
export const answersCents = (form: BookingForm, answers: Answers) => pricedLines(form, answers).reduce((sum, line) => sum + line.cents, 0);

/** The picks in plain words, for the booking and the business, such as "Seating: Outdoor". */
export function answerLines(form: BookingForm, answers: Answers): string[] {
  return [`${form.people.label}: ${answers.people}`, ...form.fields.flatMap((item) => {
    const answer = answers.picks[item.id];
    if ((item.kind === 'choice' || item.kind === 'times') && typeof answer === 'string') {
      const picked = item.options.find((choice) => choice.id === answer);
      return picked ? [`${item.label}: ${picked.name}`] : [];
    }
    if (item.kind === 'extras' && answer && typeof answer === 'object') {
      const picked = item.options.filter((choice) => (answer[choice.id] ?? 0) > 0).map((choice) => `${answer[choice.id]} × ${choice.name}`);
      return picked.length ? [`${item.label}: ${picked.join(', ')}`] : [];
    }
    if (item.kind === 'yesno' && typeof answer === 'boolean') return [`${item.label}: ${answer ? 'Yes' : 'No'}`];
    if (item.kind === 'text' && typeof answer === 'string' && answer.trim()) return [`${item.label}: ${answer.trim().slice(0, formLimits.text)}`];
    return [];
  })];
}

/** The start time picked, such as 7:30 PM, as hours; noon when the form has no times. */
export function startHour(form: BookingForm, answers: Answers): number {
  const times = form.fields.find((item) => item.kind === 'times');
  const picked = times?.options.find((choice) => choice.id === answers.picks[times.id]);
  const match = picked?.name.match(/(\d{1,2})(?::(\d{2}))?\s*(am|pm)?/i);
  if (!match) return 12;
  const given = Number(match[1]);
  const half = match[3]?.toLowerCase();
  const hour = half ? given % 12 + (half === 'pm' ? 12 : 0) : given;
  return Math.min(23.99, hour + Number(match[2] ?? 0) / 60);
}

/** The add-ons as booking extras, so changing or cancelling the booking prices them the same way. */
export function asExtras(form: BookingForm, answers: Answers): { menu: Extra[]; extras: ExtraLine[] } {
  const lines = pricedLines(form, answers);
  return {
    menu: lines.map((line, i) => ({ id: `x${i}`, name: line.name, cents: Math.round(line.cents / Math.max(1, line.count)) })),
    extras: lines.map((line, i) => ({ id: `x${i}`, count: line.count })),
  };
}

export const bookingKindOf = (kind: BusinessKind): BookingKind => (kind === 'Airline' || kind === 'Bus company' ? 'flight' : kind === 'Cinema' || kind === 'Event venue' ? 'movie' : kind === 'Hotel' ? 'room' : 'table');

/** A booking made from the form, kept in the customer's My bookings so they can change or cancel it under the business's rules. */
export function bookingFrom(form: BookingForm, answers: Answers, business: { id: string; name: string; kind: BusinessKind; rules: BookingRules; picture?: Picture; /** The business's own discount for Huddle users. */ offer?: HuddleOffer }, now: Date, code: string): MyBooking {
  const day = new Date(now.getFullYear(), now.getMonth(), now.getDate() + answers.day);
  const hour = startHour(form, answers);
  const startsAt = new Date(day.getFullYear(), day.getMonth(), day.getDate(), Math.floor(hour), Math.round((hour % 1) * 60)).getTime();
  const { menu, extras } = asExtras(form, answers);
  const full = answersCents(form, answers);
  const paid = full - offerCents(business.offer, full);
  return {
    code, businessID: business.id, businessName: business.name, kind: bookingKindOf(business.kind),
    title: '{people} at {business}', titleValues: { people: `${answers.people} ${form.people.label.toLowerCase()}`, business: business.name },
    detail: answerLines(form, answers).join(' · '), startsAt: Math.max(startsAt, now.getTime() + 60_000), bookedAt: now.getTime(),
    people: answers.people, seats: [], extras, menu, baseCents: 0, rules: business.rules, paidCents: paid, status: 'upcoming',
    history: [{ text: 'Booked', at: now.getTime(), ...(paid && { chargeCents: paid }) }], ...(business.picture && { picture: business.picture }),
  };
}
/** A short code a customer reads out, such as HB4K7P. */
export const bookingCodeOf = (random = Math.random) => `HB${Array.from({ length: 4 }, () => '23456789ABCDEFGHJKLMNPQRSTUVWXYZ'[Math.floor(random() * 32)]).join('')}`;

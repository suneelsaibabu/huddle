// A business's own seat maps: each theater screen, bus or hall drawn once by the business, with prices by kind of seat.
// A map is a grid, one letter a cell, so any shape fits: aisles, gaps, a wider back row, a sleeper's two decks.
// Seats are numbered the way people read them: the row's name, then the seat's place in that row counting only seats, like G7.

export type SeatKind = 'regular' | 'premium' | 'wheelchair' | 'couple' | 'sleeper';
export type Cell = SeatKind | 'gap';
export type PlanKind = 'cinema' | 'bus' | 'hall';

/** One letter a cell, so a map is small to keep and to send. */
export const cellLetters: Record<Cell, string> = { regular: 's', premium: 'p', wheelchair: 'w', couple: 'c', sleeper: 'b', gap: '.' };
const cellOfLetter = Object.fromEntries(Object.entries(cellLetters).map(([cell, letter]) => [letter, cell])) as Record<string, Cell>;
export const cellOf = (letter: string): Cell => cellOfLetter[letter] ?? 'gap';

export type PlanRow = { label: string; cells: string };
/** A sleeper bus has a lower and an upper deck. Most maps have one. `prefix` comes before each seat on it, such as U for upper. */
export type Deck = { name: string; prefix: string; rows: PlanRow[] };
export type SeatPlan = {
  id: string; name: string; kind: PlanKind;
  decks: Deck[];
  /** What a seat of each kind costs, in cents. A kind without a price isn't sold. */
  prices: Partial<Record<SeatKind, number>>;
};
export type PlanSeat = { id: string; kind: SeatKind; deck: number; row: number; column: number };

export const seatKinds: SeatKind[] = ['regular', 'premium', 'wheelchair', 'couple', 'sleeper'];
export const seatKindNames: Record<SeatKind, string> = { regular: 'Regular', premium: 'Premium', wheelchair: 'Wheelchair space', couple: 'Couple seat', sleeper: 'Sleeper berth' };
/** What's at the front, so customers know which way they face. */
export const frontOf: Record<PlanKind, string> = { cinema: 'SCREEN', bus: 'DRIVER', hall: 'STAGE' };
export const planKindNames: Record<PlanKind, string> = { cinema: 'Theater screen', bus: 'Bus', hall: 'Hall or venue' };

export const limits = { rows: 40, columns: 32, decks: 2, seats: 600, name: 40 };

/** Every seat with its number. Gaps aren't seats. */
export function seatsOf(plan: SeatPlan): PlanSeat[] {
  return plan.decks.flatMap((deck, d) => deck.rows.flatMap((row, r) => {
    let n = 0;
    return [...row.cells].flatMap((letter, c) => {
      const kind = cellOf(letter);
      if (kind === 'gap') return [];
      n += 1;
      return [{ id: `${deck.prefix}${row.label}${n}`, kind, deck: d, row: r, column: c }];
    });
  }));
}
export const seatIn = (plan: SeatPlan, id: string) => seatsOf(plan).find((seat) => seat.id === id);
export const priceOfSeat = (plan: SeatPlan, id: string) => { const seat = seatIn(plan, id); return seat ? plan.prices[seat.kind] : undefined; };
export const totalOf = (plan: SeatPlan, ids: string[]) => ids.reduce((sum, id) => sum + (priceOfSeat(plan, id) ?? 0), 0);
export const width = (deck: Deck) => Math.max(0, ...deck.rows.map((row) => row.cells.length));

/** Why a map can't be saved yet, if it can't. */
export function planProblem(plan: SeatPlan): string | undefined {
  if (!plan.name.trim()) return 'Give the map a name, such as Screen 1 or Bus 12.';
  const seats = seatsOf(plan);
  if (!seats.length) return 'Add at least one seat.';
  if (seats.length > limits.seats) return 'A map can have up to 600 seats.';
  if (new Set(seats.map((seat) => seat.id)).size !== seats.length) return 'Two rows have the same name. Give each row its own.';
  const unpriced = [...new Set(seats.map((seat) => seat.kind))].filter((kind) => !(Number(plan.prices[kind]) >= 0));
  if (unpriced.length) return `Set a price for ${unpriced.map((kind) => seatKindNames[kind]).join(', ')}.`;
  return undefined;
}

// Editing, as the business taps the grid. Each returns a new map.

const editDeck = (plan: SeatPlan, d: number, change: (deck: Deck) => Deck): SeatPlan => ({ ...plan, decks: plan.decks.map((deck, i) => (i === d ? change(deck) : deck)) });
const padded = (cells: string, to: number) => cells.padEnd(to, '.').slice(0, to);

export function setCell(plan: SeatPlan, d: number, r: number, c: number, cell: Cell): SeatPlan {
  return editDeck(plan, d, (deck) => ({ ...deck, rows: deck.rows.map((row, i) => (i !== r ? row : { ...row, cells: padded(row.cells, width(deck)).slice(0, c) + cellLetters[cell] + padded(row.cells, width(deck)).slice(c + 1) })) }));
}
/** Row names go A, B, C… skipping I and O, which look like 1 and 0. Buses count 1, 2, 3. */
const letters = 'ABCDEFGHJKLMNPQRSTUVWXYZ';
export const rowLabel = (kind: PlanKind, i: number) => (kind === 'bus' ? String(i + 1) : i < letters.length ? letters[i] : `${letters[Math.floor(i / letters.length) - 1]}${letters[i % letters.length]}`);

export function addRow(plan: SeatPlan, d: number): SeatPlan {
  return editDeck(plan, d, (deck) => {
    if (deck.rows.length >= limits.rows) return deck;
    const last = deck.rows.at(-1);
    return { ...deck, rows: [...deck.rows, { label: rowLabel(plan.kind, deck.rows.length), cells: last ? last.cells.replace(/[^.]/g, 's') : 'ssss' }] };
  });
}
export const removeRow = (plan: SeatPlan, d: number): SeatPlan => editDeck(plan, d, (deck) => (deck.rows.length > 1 ? { ...deck, rows: deck.rows.slice(0, -1) } : deck));
/** Removes one row. Rows still named A, B, C… in order are renamed to close the gap; names the business chose stay. */
export function removeRowAt(plan: SeatPlan, d: number, r: number): SeatPlan {
  return editDeck(plan, d, (deck) => {
    if (deck.rows.length <= 1 || r < 0 || r >= deck.rows.length) return deck;
    const isInOrder = deck.rows.every((row, i) => row.label === rowLabel(plan.kind, i));
    const rows = deck.rows.filter((_, i) => i !== r);
    return { ...deck, rows: isInOrder ? rows.map((row, i) => ({ ...row, label: rowLabel(plan.kind, i) })) : rows };
  });
}
/** Removes one column, such as a whole aisle, from every row. */
export function removeColumnAt(plan: SeatPlan, d: number, c: number): SeatPlan {
  return editDeck(plan, d, (deck) => {
    const columns = width(deck);
    if (columns <= 1 || c < 0 || c >= columns) return deck;
    return { ...deck, rows: deck.rows.map((row) => { const cells = padded(row.cells, columns); return { ...row, cells: cells.slice(0, c) + cells.slice(c + 1) }; }) };
  });
}
export function addColumn(plan: SeatPlan, d: number): SeatPlan {
  return editDeck(plan, d, (deck) => (width(deck) >= limits.columns ? deck : { ...deck, rows: deck.rows.map((row) => ({ ...row, cells: padded(row.cells, width(deck)) + 's' })) }));
}
export function removeColumn(plan: SeatPlan, d: number): SeatPlan {
  return editDeck(plan, d, (deck) => (width(deck) <= 1 ? deck : { ...deck, rows: deck.rows.map((row) => ({ ...row, cells: padded(row.cells, width(deck) - 1) })) }));
}
export const renameRow = (plan: SeatPlan, d: number, r: number, label: string): SeatPlan =>
  editDeck(plan, d, (deck) => ({ ...deck, rows: deck.rows.map((row, i) => (i === r ? { ...row, label: label.replace(/[^A-Za-z0-9]/g, '').slice(0, 3).toUpperCase() } : row)) }));
export function toggleUpperDeck(plan: SeatPlan): SeatPlan {
  if (plan.decks.length > 1) return { ...plan, decks: [{ ...plan.decks[0], name: 'Seats', prefix: '' }] };
  const lower = plan.decks[0];
  return { ...plan, decks: [{ ...lower, name: 'Lower deck', prefix: 'L' }, { name: 'Upper deck', prefix: 'U', rows: lower.rows.map((row) => ({ ...row, cells: row.cells.replace(/[^.]/g, 'b') })) }] };
}

// Starting points, so most businesses only change a few seats.

const grid = (kind: PlanKind, lines: string[]): PlanRow[] => lines.map((cells, i) => ({ label: rowLabel(kind, i), cells }));
const repeat = (line: string, times: number) => Array.from({ length: times }, () => line);

export type Template = { id: string; name: string; detail: string; make: () => Omit<SeatPlan, 'id' | 'name'> };
export const templates: Template[] = [
  {
    id: 'cinema-small', name: 'Small screen', detail: '96 seats, two aisles', make: () => ({
      kind: 'cinema', prices: { regular: 1200, premium: 1600, wheelchair: 1200, couple: 2600 },
      decks: [{ name: 'Seats', prefix: '', rows: grid('cinema', ['ww.ssssssss.ww', ...repeat('sss.ssssssss.sss', 5).map((line) => line.slice(1, 15)), 'pp.pppppppp.pp', 'pp.pppppppp.pp', 'cc.cccccccc.cc']) }],
    }),
  },
  {
    id: 'cinema-recliner', name: 'Recliner screen', detail: '48 wide recliners', make: () => ({
      kind: 'cinema', prices: { premium: 2200, wheelchair: 2200, couple: 4200 },
      decks: [{ name: 'Seats', prefix: '', rows: grid('cinema', ['ww.pppppp.ww', ...repeat('pp.pppppp.pp', 3), 'cc.cccccc.cc']) }],
    }),
  },
  {
    id: 'bus-seater', name: 'Bus, 2 + 2 seats', detail: '45 seats, one aisle', make: () => ({
      kind: 'bus', prices: { regular: 3500, premium: 4500, wheelchair: 3500 },
      decks: [{ name: 'Seats', prefix: '', rows: grid('bus', ['pp.pp', 'pp.pp', ...repeat('ss.ss', 7), 'ww.ss', 'sssss']) }],
    }),
  },
  {
    id: 'bus-sleeper', name: 'Sleeper bus, 2 + 1', detail: 'Two decks of berths', make: () => ({
      kind: 'bus', prices: { sleeper: 5500, regular: 3500 },
      decks: [
        { name: 'Lower deck', prefix: 'L', rows: grid('bus', repeat('b.bb', 6)) },
        { name: 'Upper deck', prefix: 'U', rows: grid('bus', repeat('b.bb', 6)) },
      ],
    }),
  },
  {
    id: 'hall', name: 'Event hall', detail: '120 seats in rows', make: () => ({
      kind: 'hall', prices: { regular: 2500, premium: 6000, wheelchair: 2500 },
      decks: [{ name: 'Seats', prefix: '', rows: grid('hall', [...repeat('pppp.pppppppp.pppp', 2), ...repeat('ssss.ssssssss.ssss', 5).map((line, i) => (i === 4 ? 'wwss.ssssssss.ssww' : line))]) }],
    }),
  },
];

export function planFrom(template: Template, id: string, name = template.name): SeatPlan {
  return { id, name, ...template.make() };
}

/** A map someone sent, made safe: known letters only, sizes within limits, prices whole cents. Undefined when nothing usable is left. */
export function tidyPlan(input: unknown): SeatPlan | undefined {
  const raw = input as Partial<SeatPlan> | undefined;
  if (!raw || typeof raw.id !== 'string' || typeof raw.name !== 'string' || !Array.isArray(raw.decks)) return undefined;
  const kind: PlanKind = raw.kind === 'bus' || raw.kind === 'hall' ? raw.kind : 'cinema';
  const decks = raw.decks.slice(0, limits.decks).map((deck): Deck => ({
    name: String(deck?.name ?? 'Seats').slice(0, 20), prefix: String(deck?.prefix ?? '').replace(/[^A-Z]/g, '').slice(0, 2),
    rows: (Array.isArray(deck?.rows) ? deck.rows : []).slice(0, limits.rows).map((row) => ({
      label: String(row?.label ?? '').replace(/[^A-Za-z0-9]/g, '').slice(0, 3).toUpperCase(),
      cells: String(row?.cells ?? '').slice(0, limits.columns).replace(/[^spwcb.]/g, '.'),
    })),
  }));
  const prices: SeatPlan['prices'] = {};
  for (const kindOf of seatKinds) {
    const cents = Number(raw.prices?.[kindOf]);
    if (Number.isFinite(cents) && cents >= 0 && cents <= 10_000_000) prices[kindOf] = Math.round(cents);
  }
  const plan: SeatPlan = { id: raw.id.slice(0, 60), name: raw.name.trim().slice(0, limits.name), kind, decks, prices };
  return seatsOf(plan).length && seatsOf(plan).length <= limits.seats ? plan : undefined;
}

/** What AI read from a photo of a floor plan: rows from the front, one letter a cell, and what it wasn't sure of. */
export type PlanReading = { rows: { label: string; cells: string }[]; printedSeats: number; unsure: string[] };

/**
 * A seat map from AI's reading of a floor plan, for the business to check and fix before saving. Rows are lined up to
 * the same width so aisles stay straight, and labelled A, B, C from the front when the plan had no letters.
 */
export function planFromReading(reading: PlanReading, name: string, kind: PlanKind, id: string): SeatPlan {
  const rows = reading.rows.slice(0, limits.rows).map((row) => ({ label: row.label, cells: String(row.cells).toLowerCase().replace(/[^spwc.]/g, '.').slice(0, limits.columns) }))
    .filter((row) => /[spwc]/.test(row.cells));
  const wide = Math.max(0, ...rows.map((row) => row.cells.length));
  const labels = rows.map((row) => String(row.label ?? '').replace(/[^A-Za-z0-9]/g, '').slice(0, 3).toUpperCase());
  const isLabelled = labels.every(Boolean) && new Set(labels).size === labels.length;
  const letters = (i: number) => (i < 26 ? String.fromCharCode(65 + i) : `A${String.fromCharCode(65 + i - 26)}`);
  return {
    id, name: name.slice(0, limits.name), kind,
    decks: [{ name: 'Seats', prefix: '', rows: rows.map((row, i) => ({ label: isLabelled ? labels[i]! : letters(i), cells: row.cells.padEnd(wide, '.') })) }],
    prices: {},
  };
}

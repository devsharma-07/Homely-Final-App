// Reading amounts like "½ cup", "1 can (15 oz)", or "2 fillets (about 300 g)", and converting between units.

/** What a measurement is counted in underneath: grams, millilitres, or whole pieces (slices, portions, cans…). */
export type BaseUnit = "g" | "ml" | "piece";

interface UnitInfo {
  base: BaseUnit;
  /** How many base units one of this is. */
  factor: number;
}

const UNITS: Record<string, UnitInfo> = {
  g: { base: "g", factor: 1 },
  kg: { base: "g", factor: 1000 },
  oz: { base: "g", factor: 28.35 },
  lb: { base: "g", factor: 453.6 },
  ml: { base: "ml", factor: 1 },
  l: { base: "ml", factor: 1000 },
  tsp: { base: "ml", factor: 4.93 },
  tbsp: { base: "ml", factor: 14.79 },
  cup: { base: "ml", factor: 240 },
  "fl oz": { base: "ml", factor: 29.57 },
  pint: { base: "ml", factor: 473 },
  quart: { base: "ml", factor: 946 },
  gallon: { base: "ml", factor: 3785 },
  piece: { base: "piece", factor: 1 },
};

const ALIASES: Record<string, string> = {
  gram: "g",
  grams: "g",
  kilogram: "kg",
  kilograms: "kg",
  kgs: "kg",
  ounce: "oz",
  ounces: "oz",
  pound: "lb",
  pounds: "lb",
  lbs: "lb",
  millilitre: "ml",
  milliliter: "ml",
  millilitres: "ml",
  milliliters: "ml",
  litre: "l",
  liter: "l",
  litres: "l",
  liters: "l",
  teaspoon: "tsp",
  teaspoons: "tsp",
  tablespoon: "tbsp",
  tablespoons: "tbsp",
  cups: "cup",
  pints: "pint",
  quarts: "quart",
  gallons: "gallon",
  gal: "gallon",
  pieces: "piece",
  slice: "piece",
  slices: "piece",
  portion: "piece",
  portions: "piece",
  serving: "piece",
  servings: "piece",
  fillet: "piece",
  fillets: "piece",
  can: "piece",
  cans: "piece",
  ball: "piece",
  block: "piece",
  breast: "piece",
  breasts: "piece",
};

/** The unit a word names, like "tablespoons" → "tbsp", or null when it isn't a unit Homely can measure. */
export function unitKey(word: string): string | null {
  const lower = word.trim().toLowerCase().replace(/\.$/, "");
  if (lower in UNITS) return lower;
  return ALIASES[lower] ?? null;
}

export function unitInfo(unit: string): UnitInfo | null {
  const key = unitKey(unit);
  return key ? UNITS[key] : null;
}

/** The units someone can pick for a package's size. */
export const SIZE_UNITS: { value: string; label: string }[] = [
  { value: "g", label: "g" },
  { value: "kg", label: "kg" },
  { value: "oz", label: "oz" },
  { value: "lb", label: "lb" },
  { value: "ml", label: "ml" },
  { value: "l", label: "L" },
  { value: "fl oz", label: "fl oz" },
  { value: "cup", label: "cups" },
  { value: "gallon", label: "gallons" },
  { value: "piece", label: "pieces / slices / portions" },
];

const FRACTIONS: Record<string, number> = { "½": 0.5, "¼": 0.25, "¾": 0.75, "⅓": 1 / 3, "⅔": 2 / 3, "⅛": 0.125 };
const NUMBER = String.raw`(\d+(?:\.\d+)?)?\s*([½¼¾⅓⅔⅛])?`;

function readNumber(whole?: string, fraction?: string): number | null {
  if (!whole && !fraction) return null;
  return (whole ? Number(whole) : 0) + (fraction ? FRACTIONS[fraction] : 0);
}

/** "1 1/2" → "1.5" and "3/4" → "0.75", so typed fractions read like decimals. */
function decimalFractions(text: string): string {
  const asDecimal = (numerator: string, denominator: string) => (Number(denominator) > 0 ? Number(numerator) / Number(denominator) : 0);
  return text
    .replace(/(\d+)\s+(\d+)\/(\d+)/g, (_match, whole: string, numerator: string, denominator: string) => String(Number(whole) + asDecimal(numerator, denominator)))
    .replace(/(\d+)\/(\d+)/g, (_match, numerator: string, denominator: string) => String(asDecimal(numerator, denominator)));
}

export interface Amount {
  value: number;
  /** A unit key like "cup" or "g", or null for a plain number of things ("3", "1 large"). */
  unit: string | null;
}

const MEASURE_IN_BRACKETS = new RegExp(String.raw`\(\s*(?:about\s+)?${NUMBER}\s*(fl oz|[a-z]+)`, "i");
const LEADING = new RegExp(String.raw`^\s*${NUMBER}\s*(fl oz|[a-z]+)?`, "i");

/**
 * Reads a recipe amount. A weight or volume in brackets wins, since it's the most exact ("1 can (15 oz)" is 15 oz).
 * Words that aren't units ("3 cloves", "1 large") keep their number with no unit, except cloves, kept as "clove".
 */
export function parseAmount(rawText: string): Amount | null {
  const text = decimalFractions(rawText);
  const bracket = text.match(MEASURE_IN_BRACKETS);
  if (bracket) {
    const value = readNumber(bracket[1], bracket[2]);
    const unit = unitKey(bracket[3]);
    if (value !== null && unit && UNITS[unit].base !== "piece") return { value, unit };
  }
  const leading = text.match(LEADING);
  if (!leading) return null;
  const value = readNumber(leading[1], leading[2]);
  if (value === null || value <= 0) return null;
  const word = leading[3]?.toLowerCase();
  if (word === "clove" || word === "cloves") return { value, unit: "clove" };
  return { value, unit: word ? unitKey(word) : null };
}

/** Converts an amount to grams, millilitres, or pieces. Density (grams per millilitre) lets weights and volumes meet. */
export function toBase(amount: Amount, target: BaseUnit, density: number): number | null {
  if (amount.unit === null || amount.unit === "clove") return target === "piece" ? amount.value : null;
  const info = UNITS[amount.unit];
  if (!info) return null;
  const value = amount.value * info.factor;
  if (info.base === target) return value;
  if (info.base === "ml" && target === "g") return value * density;
  if (info.base === "g" && target === "ml") return value / density;
  return null;
}

function trimNumber(value: number): string {
  if (value >= 10) return String(Math.round(value));
  const rounded = Math.round(value * 10) / 10;
  return String(rounded);
}

/** "1.6 kg", "3 cups", "12 pieces": an amount in base units, shown in the unit the person chose. */
export function formatInUnit(baseValue: number, unit: string): string {
  const key = unitKey(unit) ?? "g";
  const value = baseValue / UNITS[key].factor;
  const label = SIZE_UNITS.find((option) => option.value === key)?.label ?? key;
  if (key === "piece") return `${trimNumber(value)} ${value === 1 ? "piece" : "pieces"}`;
  if (key === "cup") return `${trimNumber(value)} ${value === 1 ? "cup" : "cups"}`;
  if (key === "gallon") return `${trimNumber(value)} ${value === 1 ? "gallon" : "gallons"}`;
  return `${trimNumber(value)} ${label}`;
}

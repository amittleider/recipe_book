/**
 * The units a recipe measures in, as data.
 *
 * This is one table, not a set of regexes. The matcher in `scan.ts` builds a
 * *single* alternation out of the spellings below, longest first, so what gets
 * maintained here is vocabulary rather than code — the same bargain
 * `search/lexicon.ts` strikes with the food words.
 *
 * Spellings are written **without accents and in lower case**. `scan.ts` expands
 * each vowel into its accented variants and matches case-insensitively, so one
 * entry covers « cuillère » and "cuillere" both ways round. A space in a
 * spelling matches any run of spaces and periods, which is what lets `c a soupe`
 * answer to « c. à soupe », « c.à.s » and « càs » without three entries.
 */

export type Dimension = 'mass' | 'volume' | 'length' | 'temperature'
export type System = 'metric' | 'imperial'

export type Unit = {
  id: string
  dimension: Dimension
  /**
   * Which system this spelling belongs to. This is the whole of the "is there
   * anything to do?" question: a unit already in the cook's system is left
   * exactly as written, which is why a French recipe read in metric is not
   * touched at all.
   */
  system: System
  /** Scale to the dimension's base: g, ml, mm, or °C. */
  base: number
  /** Added after scaling, so Fahrenheit is a unit rather than a special case. */
  offset: number
  /** How this unit is written when the app is the one writing it. */
  label: string
  /** Only the units whose label inflects need this. */
  plural?: string
  names: string[]
}

/**
 * Deliberately absent, and why:
 *
 * - **Bare `t` and `T`** for teaspoon and tablespoon. Case is the only thing
 *   separating them, so a misread costs a factor of three on salt or baking
 *   soda. The gain is a handful of old American recipes; the cost is dinner.
 * - **Time** (`h`, `min`, `heures`). A minute is a minute in both systems, so
 *   matching it could only ever do harm.
 * - **Spelled-out « quart »**, which in French is a quarter, not 946 ml. `qt`
 *   is kept because nothing else spells it that way.
 * - **Bare `c`** for Celsius, because « 2 c. de farine » is a spoonful of flour
 *   and not two degrees. Bare `f` *is* kept: no French unit is spelled that
 *   way, and `350F` is how half the web writes an oven.
 * - **« livre »**, which is both a pound and a book, and in French kitchens
 *   means 500 g rather than 453.6.
 */
export const UNITS: readonly Unit[] = [
  // --- mass -----------------------------------------------------------------
  {
    id: 'gram', dimension: 'mass', system: 'metric', base: 1, offset: 0, label: 'g',
    names: ['g', 'gr', 'gramme', 'grammes', 'gram', 'grams'],
  },
  {
    id: 'kilogram', dimension: 'mass', system: 'metric', base: 1000, offset: 0, label: 'kg',
    names: ['kg', 'kilo', 'kilos', 'kilogramme', 'kilogrammes', 'kilogram', 'kilograms'],
  },
  {
    id: 'ounce', dimension: 'mass', system: 'imperial', base: 28.349523125, offset: 0, label: 'oz',
    names: ['oz', 'ounce', 'ounces', 'once', 'onces'],
  },
  {
    id: 'pound', dimension: 'mass', system: 'imperial', base: 453.59237, offset: 0, label: 'lb',
    names: ['lb', 'lbs', 'pound', 'pounds'],
  },

  // --- volume ---------------------------------------------------------------
  {
    id: 'millilitre', dimension: 'volume', system: 'metric', base: 1, offset: 0, label: 'ml',
    names: ['ml', 'millilitre', 'millilitres', 'milliliter', 'milliliters'],
  },
  {
    id: 'centilitre', dimension: 'volume', system: 'metric', base: 10, offset: 0, label: 'cl',
    names: ['cl', 'centilitre', 'centilitres', 'centiliter', 'centiliters'],
  },
  {
    id: 'decilitre', dimension: 'volume', system: 'metric', base: 100, offset: 0, label: 'dl',
    names: ['dl', 'decilitre', 'decilitres', 'deciliter', 'deciliters'],
  },
  {
    id: 'litre', dimension: 'volume', system: 'metric', base: 1000, offset: 0, label: 'l',
    names: ['l', 'litre', 'litres', 'liter', 'liters'],
  },
  // The French spoons are metric units: a « cuillère à soupe » is defined as
  // 15 ml, where an American tablespoon is 14.79. Filing them as metric is what
  // keeps a French recipe from being "converted" into the same thing it says.
  {
    id: 'cuillere-a-cafe', dimension: 'volume', system: 'metric', base: 5, offset: 0, label: 'c. à café',
    names: ['c a cafe', 'c a c', 'cuil a cafe', 'cuiller a cafe', 'cuillere a cafe', 'cuilleres a cafe', 'cuillere a the', 'petite cuillere'],
  },
  {
    id: 'cuillere-a-soupe', dimension: 'volume', system: 'metric', base: 15, offset: 0, label: 'c. à soupe',
    names: ['c a soupe', 'c a s', 'cuil a soupe', 'cuiller a soupe', 'cuillere a soupe', 'cuilleres a soupe', 'cuillere a table', 'grande cuillere'],
  },
  // « tasse » is the Canadian metric cup — 250 ml exactly, not 236.6.
  {
    id: 'tasse', dimension: 'volume', system: 'metric', base: 250, offset: 0, label: 'tasse', plural: 'tasses',
    names: ['tasse', 'tasses'],
  },
  {
    id: 'fluid-ounce', dimension: 'volume', system: 'imperial', base: 29.5735295625, offset: 0, label: 'fl oz',
    names: ['fl oz', 'fl ozs', 'fluid ounce', 'fluid ounces'],
  },
  {
    id: 'teaspoon', dimension: 'volume', system: 'imperial', base: 4.92892159375, offset: 0, label: 'tsp',
    names: ['tsp', 'tsps', 'teaspoon', 'teaspoons'],
  },
  {
    id: 'tablespoon', dimension: 'volume', system: 'imperial', base: 14.78676478125, offset: 0, label: 'tbsp',
    names: ['tbsp', 'tbsps', 'tbs', 'tablespoon', 'tablespoons'],
  },
  {
    id: 'cup', dimension: 'volume', system: 'imperial', base: 236.5882365, offset: 0, label: 'cup', plural: 'cups',
    names: ['cup', 'cups'],
  },
  {
    id: 'pint', dimension: 'volume', system: 'imperial', base: 473.176473, offset: 0, label: 'pt',
    names: ['pt', 'pint', 'pints'],
  },
  {
    id: 'quart', dimension: 'volume', system: 'imperial', base: 946.352946, offset: 0, label: 'qt',
    names: ['qt', 'qts'],
  },
  {
    id: 'gallon', dimension: 'volume', system: 'imperial', base: 3785.411784, offset: 0, label: 'gal',
    names: ['gal', 'gallon', 'gallons'],
  },

  // --- length ---------------------------------------------------------------
  {
    id: 'millimetre', dimension: 'length', system: 'metric', base: 1, offset: 0, label: 'mm',
    names: ['mm', 'millimetre', 'millimetres', 'millimeter', 'millimeters'],
  },
  {
    id: 'centimetre', dimension: 'length', system: 'metric', base: 10, offset: 0, label: 'cm',
    names: ['cm', 'centimetre', 'centimetres', 'centimeter', 'centimeters'],
  },
  // Bare `in` is left out — it is an English word, and "cut 1 in 4" is not a
  // measurement. A page that means inches almost always says so, or writes `9"`.
  {
    id: 'inch', dimension: 'length', system: 'imperial', base: 25.4, offset: 0, label: 'inch', plural: 'inches',
    names: ['inch', 'inches', 'pouce', 'pouces', '"'],
  },

  // --- temperature ----------------------------------------------------------
  {
    id: 'celsius', dimension: 'temperature', system: 'metric', base: 1, offset: 0, label: '°C',
    names: ['° c', '℃', 'celsius', 'degres celsius', 'degres c', 'degrees celsius', 'degrees c', 'deg c'],
  },
  {
    id: 'fahrenheit', dimension: 'temperature', system: 'imperial', base: 5 / 9, offset: -160 / 9, label: '°F',
    names: ['° f', '℉', 'f', 'fahrenheit', 'degres fahrenheit', 'degrees fahrenheit', 'degrees f', 'deg f'],
  },
]

/**
 * A degree sign with no letter after it. « 180° » is Celsius and "350°" is
 * Fahrenheit, and the only thing that tells them apart is how hot it is: no
 * oven bakes at 180 °F and none at 350 °C. `scan.ts` resolves this against
 * `AMBIGUOUS_CEILING` and never reports it as a unit in its own right.
 *
 * The one case this reads wrong is a slow American roast written « 250° », which
 * is taken for Celsius. That is what « Tel quel » is for.
 */
export const AMBIGUOUS_DEGREE = {
  id: 'degree',
  names: ['°', 'degres', 'degrees', 'deg'],
} as const

/** At or below this, a bare degree is Celsius; above it, Fahrenheit. */
export const AMBIGUOUS_CEILING = 260

const BY_ID = new Map(UNITS.map((unit) => [unit.id, unit]))

export function unitById(id: string): Unit {
  const unit = BY_ID.get(id)
  if (!unit) throw new Error(`unknown unit: ${id}`)
  return unit
}

/** The value in the dimension's base unit — g, ml, mm or °C. */
export function toBase(value: number, unit: Unit): number {
  return value * unit.base + unit.offset
}

/** The inverse, for writing a converted value back out in `unit`. */
export function fromBase(base: number, unit: Unit): number {
  return (base - unit.offset) / unit.base
}

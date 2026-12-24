/**
 * Turning a converted amount into a number a cook can measure.
 *
 * This is the part that matters. `250 ml → 8.45 fl oz` is worse than leaving the
 * recipe alone, because it is both unusable and confident. What a cook needs is
 * "1 cup".
 *
 * So nothing is rounded to a number of decimal places. Metric lands on the gram
 * and millilitre steps a kitchen scale and a measuring jug actually offer, and
 * imperial lands on the fractions a set of measuring cups actually has. The
 * grids are chosen so the canonical values fall out on their own rather than
 * being special-cased: a teaspoon comes back as 5 ml and not 4.93, and 350 °F
 * comes back as 180 °C, because that is where those grids put them.
 */

import { densityFor } from './density'
import type { Measurement } from './scan'
import { fromBase, toBase, unitById, type Dimension, type System, type Unit } from './units'

/** The step, in the dimension's base unit, that a metric amount is rounded to. */
function metricStep(dimension: Dimension, base: number): number {
  const size = Math.abs(base)
  switch (dimension) {
    case 'mass':
      // 5 g up to 250 keeps 8 oz at the canonical 225; 10 g above it keeps a
      // pound at 450 rather than an odd 455.
      if (size < 10) return 1
      if (size < 250) return 5
      if (size < 750) return 10
      return 50
    case 'volume':
      if (size < 10) return 1
      if (size < 100) return 5
      if (size < 1000) return 10
      return 50
    case 'length':
      if (size < 10) return 1
      if (size < 100) return 5
      return 10
    case 'temperature':
      // The 10 °C grid is the one every oven dial and every recipe uses, and it
      // maps the whole Fahrenheit baking ladder onto its conventional partner.
      return 10
  }
}

function metricTarget(dimension: Dimension, base: number): Unit {
  const size = Math.abs(base)
  switch (dimension) {
    case 'mass':
      return unitById(size >= 1000 ? 'kilogram' : 'gram')
    case 'volume':
      return unitById(size >= 1000 ? 'litre' : 'millilitre')
    case 'length':
      return unitById(size >= 10 ? 'centimetre' : 'millimetre')
    case 'temperature':
      return unitById('celsius')
  }
}

/**
 * Which imperial unit an amount belongs in. A cook does not measure 48
 * teaspoons, so the unit is chosen by size and the thresholds sit where a
 * kitchen would change implement.
 */
function imperialTarget(dimension: Dimension, base: number): Unit {
  const size = Math.abs(base)
  switch (dimension) {
    case 'mass':
      return unitById(size >= 453.59237 ? 'pound' : 'ounce')
    case 'volume':
      if (size < 15) return unitById('teaspoon')
      if (size < 60) return unitById('tablespoon')
      if (size < 950) return unitById('cup')
      return unitById('quart')
    case 'length':
      return unitById('inch')
    case 'temperature':
      return unitById('fahrenheit')
  }
}

/** Whole, and the fractions a measuring cup is actually marked with. */
const FRACTIONS: ReadonlyArray<readonly [number, string]> = [
  [0, ''],
  [1 / 8, '⅛'],
  [1 / 4, '¼'],
  [1 / 3, '⅓'],
  [1 / 2, '½'],
  [2 / 3, '⅔'],
  [3 / 4, '¾'],
  [7 / 8, '⅞'],
  [1, ''],
]

type Rendered = { text: string; value: number }

/**
 * A metric amount. The decimal separator is a comma because the app speaks
 * French, and the step the value was rounded to is always a clean multiple of
 * the unit being printed, so nothing needs trimming.
 */
function metricNumber(amount: number): Rendered {
  const value = Math.round(amount * 100) / 100
  return { text: String(value).replace('.', ','), value }
}

/** An imperial amount, snapped to a fraction a cook owns a cup for. */
function imperialNumber(amount: number): Rendered {
  if (amount >= 20) {
    const value = Math.round(amount)
    return { text: String(value), value }
  }
  const whole = Math.floor(amount)
  const remainder = amount - whole
  let best = FRACTIONS[0] as readonly [number, string]
  for (const candidate of FRACTIONS) {
    if (Math.abs(candidate[0] - remainder) < Math.abs(best[0] - remainder)) best = candidate
  }
  const carried = best[0] === 1 ? whole + 1 : whole
  const glyph = best[0] === 1 ? '' : best[1]
  const value = carried + (glyph ? best[0] : 0)
  if (!glyph) return { text: String(carried), value }
  return { text: carried ? `${carried}${glyph}` : glyph, value }
}

/**
 * Imperial oven temperatures come in 25 °F steps — that is what the dial is
 * marked in — so 180 °C goes back to the 350 °F it was almost certainly
 * translated from. Below the baking range a 5 °F step is closer to useful.
 */
function imperialTemperature(celsius: number): Rendered {
  const step = celsius < 120 ? 5 : 25
  const value = Math.round(fromBase(celsius, unitById('fahrenheit')) / step) * step
  return { text: String(value), value }
}

/**
 * Where the recipe measures a thing one way and the cook's system measures it
 * the other. Going metric, a cup of flour becomes grams; coming back, 250 g of
 * flour becomes cups. Everything the density table does not know stays in its
 * own dimension, which is an honest volume-to-volume conversion.
 */
function crossover(
  unit: Unit,
  system: System,
  density: number | null,
): { dimension: Dimension; scale: number } {
  if (density) {
    if (unit.dimension === 'volume' && system === 'metric') return { dimension: 'mass', scale: density }
    if (unit.dimension === 'mass' && system === 'imperial') return { dimension: 'volume', scale: 1 / density }
  }
  return { dimension: unit.dimension, scale: 1 }
}

function render(base: number, dimension: Dimension, system: System, target: Unit): Rendered {
  if (system === 'metric') {
    const step = metricStep(dimension, base)
    return metricNumber(fromBase(Math.round(base / step) * step, target))
  }
  if (dimension === 'temperature') return imperialTemperature(base)
  return imperialNumber(fromBase(base, target))
}

/**
 * The replacement text for one measurement, or null when there is nothing to do.
 *
 * `following` is the rest of the line, which is where the food's name is; see
 * `densityFor` for how little of it is read and why.
 */
export function convertMeasurement(
  measurement: Measurement,
  system: System,
  following: string,
): string | null {
  const { unit, value, high, pair } = measurement
  if (unit.system === system) return null

  const { dimension, scale } = crossover(unit, system, densityFor(following))
  const low = toBase(value, unit) * scale
  const top = high === undefined ? low : toBase(high, unit) * scale

  // A range picks its unit from the larger end, so « 2-3 cups » cannot come back
  // measured half in tablespoons and half in cups.
  const target = system === 'metric'
    ? metricTarget(dimension, Math.max(Math.abs(low), Math.abs(top)))
    : imperialTarget(dimension, Math.max(Math.abs(low), Math.abs(top)))

  const first = render(low, dimension, system, target)
  const second = high === undefined ? null : render(top, dimension, system, target)

  const biggest = second ? Math.max(first.value, second.value) : first.value
  const label = biggest > 1 && target.plural ? target.plural : target.label
  const amount = second ? `${first.text}${pair ? 'x' : '-'}${second.text}` : first.text

  return `${amount} ${label}`
}

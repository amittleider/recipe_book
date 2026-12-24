/**
 * Rewriting a recipe into the system the cook reads in.
 *
 * Nothing here ever reaches Drive. The folder is shared between a family that
 * cooks in grams and one that cooks in cups, so the stored `recipe.md` is left
 * exactly as it was written and the conversion happens on its way to the screen,
 * on this device only. A wrong conversion then costs a glance rather than
 * corrupting a recipe for everybody — the same bargain the importers strike by
 * stopping at a filled-in editor instead of saving.
 *
 * Only measurement substrings are replaced, so markdown structure, image
 * references and the `parse` → `serialize` round-trip are all untouched.
 */

import type { RecipeDocument } from '../lib/recipeDocument'
import { convertMeasurement } from './format'
import { scan } from './scan'
import type { System } from './units'

/** What the cook has chosen. `original` is the opt-out: convert nothing. */
export type Preference = System | 'original'

/**
 * How much of the line after an amount is handed to the density table. Four
 * words is all `densityFor` reads, so this only has to be comfortably longer
 * than four words.
 */
const CONTEXT = 80

export function convertText(text: string, system: System): { text: string; changed: boolean } {
  const measurements = scan(text)
  if (!measurements.length) return { text, changed: false }

  let out = ''
  let cursor = 0
  let changed = false

  for (const measurement of measurements) {
    // The food's name is on the same line as its amount; a following line is a
    // different ingredient and must not lend its density to this one.
    const following = (text.slice(measurement.end, measurement.end + CONTEXT).split('\n')[0] ?? '')
    const replacement = convertMeasurement(measurement, system, following)
    if (replacement === null || replacement === measurement.source) continue
    out += text.slice(cursor, measurement.start) + replacement
    cursor = measurement.end
    changed = true
  }

  return { text: out + text.slice(cursor), changed }
}

/**
 * The document as the cook should read it, and whether anything moved.
 *
 * `changed` is what decides whether the screen offers « Tel quel » at all: a
 * French recipe read in metric converts nothing, and a control offering to undo
 * nothing is just noise in the margin.
 *
 * The title and the meta fields are left alone on purpose. « Portions » is a
 * count and « Temps » is a duration, neither of which has a system, and a title
 * naming a size is doing it as part of a name.
 */
export function convertDocument(
  document: RecipeDocument,
  system: System,
): { document: RecipeDocument; changed: boolean } {
  let changed = false

  const convert = (value: string): string => {
    const result = convertText(value, system)
    if (result.changed) changed = true
    return result.text
  }

  const sections = document.sections.map((section) =>
    section.kind === 'text'
      ? { ...section, body: convert(section.body) }
      : { ...section, items: section.items.map((item) => ({ ...item, text: convert(item.text) })) },
  )

  return { document: { ...document, preamble: convert(document.preamble), sections }, changed }
}

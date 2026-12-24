/**
 * Finding the measurements in a line of recipe text.
 *
 * One regex, generated from `UNITS`, rather than a set of hand-written ones.
 * The spellings are sorted longest first so `lb` is never read as `l`, and
 * `° C` never as a bare degree.
 *
 * Refusing is as much of the job as matching. A number with no unit is a count
 * of eggs or a step number and is left alone; so is a unit this table does not
 * know, and so is anything inside a URL. Everything this module does not return
 * is text the cook wrote and will keep seeing exactly as they wrote it.
 */

import {
  AMBIGUOUS_CEILING,
  AMBIGUOUS_DEGREE,
  UNITS,
  unitById,
  type Unit,
} from './units'

export type Measurement = {
  /** Offsets into the text handed to `scan`. */
  start: number
  end: number
  /** As written, which is what « Tel quel » shows and what a failure falls back to. */
  source: string
  value: number
  /** Set when the source gave a range, as « 180–200 °C » does. */
  high?: number
  /** `9x13 inch`: a pan, written back as a pair rather than as a range. */
  pair?: true
  unit: Unit
}

/** Space, tab and non-breaking space — never a newline, which means something. */
const S = '[ \\t\\u00a0]'

/**
 * Vowels expand to their accented forms, so a spelling written « cuillere » in
 * the table still matches « cuillère » on the page. Doing it this way round is
 * what keeps the table readable and keeps offsets honest: folding the *text*
 * with `searchKey` would renumber every character after an accent.
 */
const ACCENTS: Record<string, string> = {
  a: 'aàâä',
  c: 'cç',
  e: 'eéèêë',
  i: 'iîï',
  o: 'oôö',
  u: 'uùûü',
}

function namePattern(name: string): string {
  let out = ''
  for (const character of name) {
    if (character === ' ') {
      // A space in a spelling matches spaces *and* periods, which is the whole
      // reason `c a soupe` answers to « c. à soupe », « c.à.s » and « càs ».
      out += `[ \\t.\\u00a0]*`
      continue
    }
    const accented = ACCENTS[character]
    out += accented ? `[${accented}]` : character.replace(/[\\^$.*+?()[\]{}|/]/g, '\\$&')
  }
  return out
}

type NameEntry = { name: string; pattern: string; unitId: string | null }

/** Every spelling in the book, longest first. `null` is the ambiguous degree. */
const NAMES: readonly NameEntry[] = [
  ...UNITS.flatMap((unit) => unit.names.map((name) => ({ name, pattern: namePattern(name), unitId: unit.id }))),
  ...AMBIGUOUS_DEGREE.names.map((name) => ({ name, pattern: namePattern(name), unitId: null })),
].sort((a, b) => b.name.length - a.name.length)

const ANCHORED: ReadonlyArray<{ test: RegExp; unitId: string | null }> = NAMES.map((entry) => ({
  test: new RegExp(`^(?:${entry.pattern})$`, 'iu'),
  unitId: entry.unitId,
}))

const VULGAR: Record<string, number> = {
  '½': 1 / 2, '⅓': 1 / 3, '⅔': 2 / 3, '¼': 1 / 4, '¾': 3 / 4,
  '⅕': 1 / 5, '⅖': 2 / 5, '⅗': 3 / 5, '⅘': 4 / 5, '⅙': 1 / 6, '⅚': 5 / 6,
  '⅛': 1 / 8, '⅜': 3 / 8, '⅝': 5 / 8, '⅞': 7 / 8,
}

const VULGAR_CLASS = `[${Object.keys(VULGAR).join('')}]`
const DECIMAL = `\\d+(?:[.,]\\d+)?`
const RATIO = `\\d+${S}*/${S}*\\d+`
/** Mixed forms first, or `1 1/2` is read as a bare `1`. */
const NUMBER = `(?:${DECIMAL}${S}*${VULGAR_CLASS}|${DECIMAL}${S}+${RATIO}|${RATIO}|${VULGAR_CLASS}|${DECIMAL})`

/**
 * « 2 à 3 », "2 to 3", `180–200`, and the `x` of a pan. The written-out words go
 * through `namePattern` for the same reason the units do: « à » is the common
 * one and it is the accented form that appears on the page.
 */
const SEPARATOR = `${S}*(?:-|–|—|${['to', 'a', 'ou'].map(namePattern).join('|')}|x|×)${S}*`
/** A hyphen may sit between the amount and the unit, as in "9-inch". */
const GAP = `${S}*-?${S}*`

const UNIT_ALTERNATION = NAMES.map((entry) => entry.pattern).join('|')

const MEASUREMENT = new RegExp(
  `(${NUMBER})(?:(${SEPARATOR})(${NUMBER}))?(${GAP})(${UNIT_ALTERNATION})(?![\\p{Letter}\\d])`,
  'giu',
)

/** `1½` and `½` both, with the whole part optional. */
const MIXED_VULGAR = new RegExp(`^(.*?) *(${VULGAR_CLASS})$`, 'u')

/**
 * A number as a cook writes it.
 *
 * A comma is a decimal point in French and a thousands separator in English, and
 * the two are told apart by how many digits follow: « 1,5 kg » is one and a half,
 * "1,500 g" is fifteen hundred. Three digits is the only shape a thousands
 * separator takes.
 */
function decimalValue(text: string): number {
  const match = text.match(/^(\d+)(?:([.,])(\d+))?$/)
  if (!match?.[1]) return Number.NaN
  const [, whole, separator, fraction] = match
  if (!separator || !fraction) return Number(whole)
  if (separator === ',' && fraction.length === 3) return Number(whole + fraction)
  return Number(`${whole}.${fraction}`)
}

export function parseNumber(raw: string): number {
  // The same whitespace `S` lets through, folded to one kind. Text pasted off a
  // web page is full of non-breaking spaces, French typography especially.
  const text = raw.replace(/[ \t\u00a0]/g, ' ').trim()

  const vulgar = text.match(MIXED_VULGAR)
  if (vulgar?.[2]) {
    const head = (vulgar[1] ?? '').trim()
    const whole = head ? decimalValue(head) : 0
    return Number.isNaN(whole) ? Number.NaN : whole + (VULGAR[vulgar[2]] ?? 0)
  }

  const ratio = text.match(/^(?:(\d+) +)?(\d+) *\/ *(\d+)$/)
  if (ratio?.[2] && ratio[3]) {
    const denominator = Number(ratio[3])
    if (!denominator) return Number.NaN
    return (ratio[1] ? Number(ratio[1]) : 0) + Number(ratio[2]) / denominator
  }

  return decimalValue(text)
}

/**
 * Spans that are addresses and file names rather than prose. They are blanked
 * out to the same length, so every offset still points where it did.
 *
 * A recipe's `Source :` line is written plain, and a path like
 * `/350f-oven-chicken` is not an oven temperature. Image references matter more:
 * `mediaName` builds a name from a timestamp and four random base-36 characters,
 * so roughly one photo in fifty is called something like
 * `photo-20250110-123456-129f.jpg` — and rewriting that `129f` into Celsius
 * would point the reference at a file that does not exist and lose the picture.
 */
const MASKED: readonly RegExp[] = [
  /https?:\/\/\S+/gi,
  // Markdown links and image references, label and target both.
  /!?\[[^\]]*\]\([^)]*\)/g,
]

function mask(text: string): string {
  return MASKED.reduce(
    (masked, pattern) => masked.replace(pattern, (span) => 'x'.repeat(span.length)),
    text,
  )
}

function resolve(unitText: string, value: number): Unit | null {
  const entry = ANCHORED.find(({ test }) => test.test(unitText))
  if (!entry) return null
  if (entry.unitId) return unitById(entry.unitId)
  // A bare degree, resolved by how hot it is.
  return unitById(value <= AMBIGUOUS_CEILING ? 'celsius' : 'fahrenheit')
}

/**
 * Whether an amount starts where an amount can start.
 *
 * A digit glued to the end of a word is part of the word — « farine T55 ». A
 * hyphen is allowed before an amount only when nothing is attached on the far
 * side of it, which is what separates the bullet of "- 9 inch tin" from the
 * middle of a file name like `photo-20250110-129f.jpg`. A hyphen *after* the
 * amount is a different matter and is handled by `GAP`, so "9-inch" is untouched
 * by this.
 */
function startsCleanly(masked: string, index: number): boolean {
  const before = masked[index - 1]
  if (!before) return true
  if (/[\p{Letter}\d]/u.test(before)) return false
  if (before !== '-') return true
  const beforeThat = masked[index - 2]
  return !beforeThat || !/[\p{Letter}\d]/u.test(beforeThat)
}

export function scan(text: string): Measurement[] {
  const masked = mask(text)
  const found: Measurement[] = []

  MEASUREMENT.lastIndex = 0
  for (let match = MEASUREMENT.exec(masked); match; match = MEASUREMENT.exec(masked)) {
    const [whole, first = '', separator, second, , unitText = ''] = match

    if (!startsCleanly(masked, match.index)) continue

    const value = parseNumber(first)
    if (Number.isNaN(value)) continue

    const unit = resolve(unitText, value)
    if (!unit) continue

    const high = second === undefined ? Number.NaN : parseNumber(second)
    const paired = separator !== undefined && /[x×]/i.test(separator)
    const end = match.index + whole.length

    // `9x13 inch` is a pan and converts as a pair. `2 x 400 g` is two tins of
    // 400 g, where the 2 is a count and not a weight — so the match is re-read
    // as the second amount alone and the `2 x ` is left exactly as written.
    if (paired && unit.dimension !== 'length') {
      if (second === undefined || Number.isNaN(high)) continue
      const start = match.index + first.length + (separator?.length ?? 0)
      found.push({ start, end, source: text.slice(start, end), value: high, unit })
      continue
    }

    found.push({
      start: match.index,
      end,
      source: text.slice(match.index, end),
      value,
      ...(second !== undefined && !Number.isNaN(high) ? { high } : {}),
      ...(paired ? { pair: true as const } : {}),
      unit,
    })
  }

  return found
}

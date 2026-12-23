/**
 * Comparing words the way a cook types them.
 *
 * A cookbook written in French is full of accents the phone keyboard only
 * offers on a long press, and the search field deliberately has correction
 * turned off, so nothing is going to put them there on the cook's behalf.
 * "poelee" therefore has to find « Poêlée ». Case and accents are folded away
 * for comparison only — what gets shown is always the cook's own spelling.
 *
 * This module imports nothing, so the parser, the document model and the
 * screens can all depend on it without a cycle.
 */

/**
 * Ligatures NFD leaves alone. Decomposition splits a letter from its accent,
 * but « œ » is a letter in its own right, so « Bœuf » survives the fold intact
 * and the "boeuf" a phone keyboard types never reaches it.
 */
const LIGATURES: Record<string, string> = { œ: 'oe', æ: 'ae', ø: 'o', ß: 'ss' }

/**
 * The key two words are matched by: lower case, no accents, no ligatures, no
 * surrounding space. Decomposing to NFD splits "é" into "e" plus its accent,
 * which the `\p{Diacritic}` class then removes; a precomposed character would
 * survive a plain character-class strip untouched.
 *
 * Locale-aware lower casing would make no difference here — the pairs it
 * changes (Turkish dotted I and friends) are not pairs a French or English
 * cookbook distinguishes, and the accents it would preserve are stripped on
 * the next step anyway.
 */
export function searchKey(value: string): string {
  return value
    .trim()
    .toLowerCase()
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .replace(/[œæøß]/g, (ligature) => LIGATURES[ligature] ?? ligature)
}

/**
 * One word reduced to the form it shares with its own plural.
 *
 * This is **not** a stemmer and makes no claim to be linguistically right: its
 * only job is that a word and the same word written plural land on one key, in
 * either language, so "tomatoes" finds « tomate » and « choux » finds "chou".
 * Correctness is therefore symmetry, not grammar — "pois" folding to "poi" is
 * fine as long as the text folds the same way.
 *
 * The length guards are what keep two different foods apart. Stripping a
 * trailing "e" from a four-letter word would make « aile » (wing) and « ail »
 * (garlic) the same word, and searching for garlic would turn up chicken wings.
 */
export function wordKey(word: string): string {
  let key = word
  if (key.length >= 4 && (key.endsWith('s') || key.endsWith('x'))) key = key.slice(0, -1)
  if (key.length >= 5 && key.endsWith('e')) key = key.slice(0, -1)
  // "berries" has already lost its "s" and "e" by here, so "berri" is what
  // "berry" has to become as well.
  return key.endsWith('y') ? `${key.slice(0, -1)}i` : key
}

/**
 * A phrase as a list of comparable words. Apostrophes and hyphens separate
 * words rather than belonging to them, so « l'ail » offers "ail" and
 * « chou-fleur » offers both of its halves.
 */
export function searchWords(value: string): string[] {
  return searchKey(value)
    .split(/[^\p{Letter}\p{Number}]+/u)
    .filter(Boolean)
    .map(wordKey)
}

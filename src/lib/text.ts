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
 * The key two words are matched by: lower case, no accents, no surrounding
 * space. Decomposing to NFD splits "é" into "e" plus its accent, which the
 * `\p{Diacritic}` class then removes; a precomposed character would survive a
 * plain character-class strip untouched.
 *
 * Locale-aware lower casing would make no difference here — the pairs it
 * changes (Turkish dotted I and friends) are not pairs a French or English
 * cookbook distinguishes, and the accents it would preserve are stripped on
 * the next step anyway.
 */
export function searchKey(value: string): string {
  return value.trim().toLowerCase().normalize('NFD').replace(/\p{Diacritic}/gu, '')
}

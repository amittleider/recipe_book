/**
 * Searching the cookbook.
 *
 * Three things are searched — the title, the tags and the ingredients — and all
 * three are searched in both languages, so "chicken" finds « Poulet basquaise »
 * and « poulet » finds "Chicken pot pie". Nothing here touches Drive or the
 * disk: the manifest already holds everything this needs, which is what keeps
 * the results arriving on the keystroke rather than after it.
 *
 * The matching rules fall out of one asymmetry. The word the cook *typed* is
 * probably half-finished, so it matches as a prefix — "poul" has to find
 * « poulet », and typing « pomme » reaches « pommes de terre » because the cook
 * may well be on their way there. A word the *lexicon* supplied was never typed
 * and is therefore complete, so it matches whole words only: translating
 * "garlic" must not drag « ailes » in behind « ail », and "apple" must never
 * reach a potato.
 */

import { searchWords } from '../lib/text'
import { completions, foldPhrases, isTerm, LONGEST_TERM, translations } from './lexicon'

/**
 * Words carrying no food in them, dropped so a query reads as the ingredients
 * it names. They are folded through `searchWords` rather than written as keys,
 * so this list stays something a person can read.
 *
 * « Thé » is the reason "the" is missing: it folds to the English article, and
 * dropping it would make tea unsearchable in both languages at once. Exported
 * so the lexicon's tests can sweep every term against it — a food that folds to
 * a stopword would be a word the search quietly throws away.
 */
export const STOPWORDS = new Set(
  ['de', 'du', 'des', 'le', 'la', 'les', 'un', 'une', 'au', 'aux', 'et', 'ou', 'en', 'dans',
   'of', 'and', 'or', 'with', 'for', 'to', 'in', 'on', 'at', 'a', 'an']
    .flatMap(searchWords),
)

/** One thing the cook asked for: as they typed it, and as the lexicon renames it. */
type QueryUnit = { typed: string; others: string[] }

export type Searchable = {
  title: string
  tags?: string[]
  ingredients?: string[]
}

type Entry<T> = {
  recipe: T
  title: string
  tags: string
  /** The line as written, beside the form it is matched by. */
  ingredients: Array<{ text: string; key: string }>
}

export type SearchIndex<T> = ReadonlyArray<Entry<T>>

export type SearchHit<T> = {
  recipe: T
  /**
   * The ingredient that answered the query, when the title and the tags did
   * not. Searching across languages means a recipe can match on a word the cook
   * never typed and cannot see anywhere on the row, so the match has to be able
   * to explain itself.
   */
  ingredient: string
}

/**
 * Text in the form everything is compared in: folded words, each padded by a
 * space so a term can be looked for as a whole word or as a word's opening.
 */
function matchable(value: string): string {
  return ` ${foldPhrases(searchWords(value)).join(' ')} `
}

/**
 * The query, cut into the things it names.
 *
 * Multi-word names are found before single words are, so "green bean" is one
 * ingredient rather than a colour and a legume — which matters, because only
 * the whole phrase knows it is called « haricot vert » in the other language.
 */
function parseQuery(query: string): QueryUnit[] {
  const words = foldPhrases(searchWords(query))
  const units: string[] = []
  for (let at = 0; at < words.length; ) {
    let size = Math.min(LONGEST_TERM, words.length - at)
    for (; size > 1; size -= 1) {
      if (isTerm(words.slice(at, at + size).join(' '))) break
    }
    units.push(words.slice(at, at + size).join(' '))
    at += size
  }

  // A query of nothing but stopwords is kept as typed: "le" is how "lemon"
  // starts, and dropping it would leave the cook looking at the whole cookbook.
  const named = units.filter((unit) => !STOPWORDS.has(unit))
  return (named.length ? named : units).map((unit) => ({
    typed: unit,
    others: [...new Set([...translations(unit), ...completions(unit)])],
  }))
}

function matches(text: string, unit: QueryUnit): boolean {
  if (text.includes(` ${unit.typed}`)) return true
  return unit.others.some((term) => text.includes(` ${term} `))
}

/**
 * The cookbook in the form the search reads it. Built once per change to the
 * recipe list rather than once per keystroke: folding every ingredient of every
 * recipe is cheap, but not cheap enough to do between two letters.
 */
export function buildSearchIndex<T extends Searchable>(recipes: readonly T[]): SearchIndex<T> {
  return recipes.map((recipe) => ({
    recipe,
    title: matchable(recipe.title),
    tags: matchable((recipe.tags ?? []).join(' ')),
    ingredients: (recipe.ingredients ?? []).map((line) => ({ text: line, key: matchable(line) })),
  }))
}

/**
 * Where a recipe answered the query, or null if it did not answer all of it.
 * Every unit has to be found somewhere: each word the cook adds narrows the
 * shelf, the same way each selected tag does.
 */
function match<T>(entry: Entry<T>, units: QueryUnit[]): { rank: number; ingredient: string } | null {
  let rank = 0
  let ingredient = ''
  for (const unit of units) {
    if (matches(entry.title, unit)) continue
    if (matches(entry.tags, unit)) {
      rank = Math.max(rank, 1)
      continue
    }
    const line = entry.ingredients.find((item) => matches(item.key, unit))
    if (!line) return null
    rank = 2
    if (!ingredient) ingredient = line.text
  }
  return { rank, ingredient }
}

/**
 * The recipes answering a query, named ones first.
 *
 * A recipe *called* « Poulet rôti » is a better answer to "chicken" than one
 * that merely uses some, and a cook with an ingredient in hand may well get
 * twenty hits — so the three places a match can come from are also the three
 * tiers the results are grouped in. Within a tier the cookbook's own order is
 * kept, which is alphabetical and does not move around under the finger.
 */
export function searchRecipes<T extends Searchable>(
  index: SearchIndex<T>,
  query: string,
): Array<SearchHit<T>> {
  const units = parseQuery(query)
  if (!units.length) return index.map((entry) => ({ recipe: entry.recipe, ingredient: '' }))

  const tiers: Array<Array<SearchHit<T>>> = [[], [], []]
  for (const entry of index) {
    const found = match(entry, units)
    if (found) tiers[found.rank]!.push({ recipe: entry.recipe, ingredient: found.ingredient })
  }
  return tiers.flat()
}

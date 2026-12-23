import { test } from 'node:test'
import assert from 'node:assert/strict'
import { searchKey, searchWords, wordKey } from './text'
import { tagKey } from './tags'

/**
 * The fold the recipe search compares words by. It is pure, so it is one of the
 * few pieces of screen behaviour that can be checked without a device — and it
 * is worth checking, because the search field has correction and accent
 * suggestions turned off and this is the only thing standing between the cook
 * and an unreachable « Poêlée ». Everything the lexicon does is built on top of
 * it: two words cannot be found to mean the same thing until they can be
 * spelled the same way.
 */

test('case and accents are folded away', () => {
  assert.equal(searchKey('Poêlée'), 'poelee')
  assert.equal(searchKey('CRÈME BRÛLÉE'), 'creme brulee')
  assert.equal(searchKey('  Épicé  '), 'epice')
})

test('a title is reachable by typing it without accents', () => {
  for (const [title, typed] of [
    ['Poêlée de légumes', 'poelee'],
    ['Crème pâtissière', 'patissiere'],
    ['Bœuf bourguignon', 'bourguignon'],
    ['Gâteau à la châtaigne', 'chataigne'],
  ] as const) {
    assert.ok(searchKey(title).includes(searchKey(typed)), title)
  }
})

test('precomposed and decomposed spellings of one word match', () => {
  // Spelled with U+00EA, and with an e plus a combining circumflex: Drive may
  // hand back either form — macOS filenames are famously decomposed — and a
  // phone keyboard types the other. Written as escapes so the difference
  // survives an editor that normalises the file.
  assert.equal(searchKey('Cr\u00EApe'), 'crepe')
  assert.equal(searchKey('Cre\u0302pe'), 'crepe')
})

test('a word with nothing to fold is left alone', () => {
  assert.equal(searchKey('poulet'), 'poulet')
  assert.equal(searchKey(''), '')
})

test('a ligature is folded to the letters a keyboard offers', () => {
  // NFD splits a letter from its accent, but « œ » is a letter in its own right
  // and comes through decomposition untouched — so « Bœuf » stayed unreachable
  // by anything a phone can type, and "beef" could never be taught to find it.
  assert.equal(searchKey('Bœuf bourguignon'), 'boeuf bourguignon')
  assert.equal(searchKey('Œufs à la neige'), 'oeufs a la neige')
  assert.ok(searchKey('Bœuf bourguignon').includes(searchKey('boeuf')))
})

test('a word and its plural fold to one key', () => {
  for (const [singular, plural] of [
    ['tomate', 'tomates'],
    ['tomato', 'tomatoes'],
    ['chou', 'choux'],
    ['gateau', 'gateaux'],
    ['oeuf', 'oeufs'],
    ['egg', 'eggs'],
    ['berry', 'berries'],
    ['dish', 'dishes'],
    ['peach', 'peaches'],
    ['pomme', 'pommes'],
    ['citron', 'citrons'],
  ] as const) {
    assert.equal(wordKey(singular), wordKey(plural), `${singular} / ${plural}`)
  }
})

test('two different foods keep two different keys', () => {
  // Each of these pairs is one careless rule away from being the same word, and
  // each would send a search somewhere the cook did not ask for.
  for (const [one, other] of [
    ['ail', 'aile'], // garlic, wing
    ['poire', 'poireau'], // pear, leek
    ['pois', 'poisson'], // pea, fish
    ['riz', 'ris'], // rice, sweetbread
    ['chou', 'chocolat'], // cabbage, chocolate
  ] as const) {
    assert.notEqual(wordKey(one), wordKey(other), `${one} / ${other}`)
  }
})

test('apostrophes and hyphens separate words rather than joining them', () => {
  assert.deepEqual(searchWords('l’ail'), ['l', 'ail'])
  assert.deepEqual(searchWords('chou-fleur'), ['chou', 'fleur'])
  assert.deepEqual(searchWords('200 g de farine'), ['200', 'g', 'de', 'farin'])
  assert.deepEqual(searchWords('   '), [])
})

test('tags are compared by the same fold the search uses', () => {
  assert.equal(tagKey('Épicé'), searchKey('epice'))
  assert.equal(tagKey('DESSERT'), searchKey('dessert'))
})

import { test } from 'node:test'
import assert from 'node:assert/strict'
import { searchKey } from './text'
import { tagKey } from './tags'

/**
 * The fold the recipe search matches titles by. It is pure, so it is one of the
 * few pieces of screen behaviour that can be checked without a device — and it
 * is worth checking, because the search field has correction and accent
 * suggestions turned off and this is the only thing standing between the cook
 * and an unreachable « Poêlée ».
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

test('tags are compared by the same fold the search uses', () => {
  assert.equal(tagKey('Épicé'), searchKey('epice'))
  assert.equal(tagKey('DESSERT'), searchKey('dessert'))
})

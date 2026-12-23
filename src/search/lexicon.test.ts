import { test } from 'node:test'
import assert from 'node:assert/strict'
import { FOLDED_PHRASES, isTerm, termKey, translations, VOCABULARY } from './lexicon'
import { STOPWORDS } from './recipeSearch'

/**
 * Invariants over the whole vocabulary, rather than spot checks of it.
 *
 * The lexicon is data, and data grows: the next cook to add « topinambour »
 * will not re-derive what makes a term safe. These sweep every concept, so a
 * term that would quietly break the search cannot be added without a test
 * going red — which is the only thing keeping a few hundred hand-written
 * translations honest.
 */

const TERMS = VOCABULARY.flat()

test('every term folds to something matchable', () => {
  for (const term of TERMS) {
    assert.ok(termKey(term), `${term} folds away to nothing`)
    assert.ok(isTerm(termKey(term)), `${term} is not findable as itself`)
  }
})

test('no term is a word every recipe already contains', () => {
  // « Thé » is the cautionary tale: it folds to the English article, so adding
  // tea to the lexicon would make one query match the entire cookbook.
  for (const term of TERMS) {
    assert.ok(!STOPWORDS.has(termKey(term)), `${term} is a stopword`)
  }
})

test('translation is mutual', () => {
  // Each concept is one bag, so « poulet » finding "chicken" and "chicken"
  // finding « poulet » are the same fact. Asserting it keeps a future
  // one-directional shortcut from being bolted on.
  for (const concept of VOCABULARY) {
    for (const term of concept) {
      const others = translations(termKey(term))
      for (const sibling of concept) {
        if (termKey(sibling) === termKey(term)) continue
        assert.ok(others.includes(termKey(sibling)), `${term} does not reach ${sibling}`)
      }
    }
  }
})

test('a folded phrase is still nameable', () => {
  // Folding takes a phrase's head word out of circulation, so « pomme » stops
  // reaching « pomme de terre ». If nothing then names the phrase itself, the
  // fold has made a food unsearchable rather than unambiguous.
  for (const phrase of FOLDED_PHRASES) {
    assert.ok(isTerm(termKey(phrase)), `nothing names ${phrase}`)
  }
})

test('only the false friends mean two things at once', () => {
  // Two concepts sharing a name is almost always a mistake — a typo, or one
  // food folded onto another. These five are not: each is a word that really
  // does mean two things, or a pair French spells the same way either side of
  // an accent the search strips. Anything else turning up here is a bug.
  const owners = new Map<string, string[]>()
  VOCABULARY.forEach((concept) => {
    for (const term of concept) {
      const held = owners.get(termKey(term)) ?? []
      if (!held.includes(concept[0]!)) held.push(concept[0]!)
      owners.set(termKey(term), held)
    }
  })
  const shared = [...owners]
    .filter(([, concepts]) => concepts.length > 1)
    .map(([key, concepts]) => `${key}: ${concepts.join(' + ')}`)
    .sort()
  assert.deepEqual(shared, [
    // « Épice » and « épicé » differ by the accent the fold removes.
    'epic: spice + spicy',
    // « Piment » and « pimenté », likewise.
    'piment: chili + spicy',
    // A prune is a plum in French and a dried one in English. Belonging to both
    // means the cook sees both, whichever they meant.
    'prun: plum + prune',
    // « Raisin » is a grape in French and a dried one in English.
    'raisin: grape + raisin',
  ])
})

test('the vocabulary covers what a bilingual kitchen actually asks for', () => {
  // A handful of pairs spelled out, so the sweeps above are not the only thing
  // standing between the lexicon and an empty file.
  for (const [typed, expected] of [
    ['poulet', 'chicken'],
    ['chicken', 'poulet'],
    ['boeuf', 'beef'],
    ['oeuf', 'egg'],
    ['farine', 'flour'],
    ['beurre', 'butter'],
    ['courgette', 'zucchini'],
    ['aubergine', 'eggplant'],
    ['champignon', 'mushroom'],
    ['crevette', 'shrimp'],
    ['gateau', 'cake'],
    ['miel', 'honey'],
    ['noisette', 'hazelnut'],
    ['cannelle', 'cinnamon'],
  ] as const) {
    assert.ok(
      translations(termKey(typed)).includes(termKey(expected)),
      `${typed} does not reach ${expected}`,
    )
  }
})

import { test } from 'node:test'
import assert from 'node:assert/strict'
import { parseIngredients } from './markdown'

/**
 * Pulling the ingredients out of a `recipe.md` for the manifest.
 *
 * The search can only look at what the manifest holds, so a recipe whose
 * ingredients are missed here is one the cook cannot find by what is in it.
 * The shapes below are all real: one written in this app's editor, one
 * imported from an English site, one photographed out of a book that grouped
 * its list, and one typed by somebody who never made a list at all.
 */

test('the shape this app writes', () => {
  const markdown = `# Poulet basquaise

**Serves:** 4  **Time:** 1 h  **Tags:** Plat, Facile

## Ingrédients

- 1 poulet fermier
- 2 poivrons rouges
- 3 tomates

## Méthode

1. Découper le poulet.
2. Faire revenir les poivrons.
`
  assert.deepEqual(parseIngredients(markdown), ['1 poulet fermier', '2 poivrons rouges', '3 tomates'])
})

test('the steps are never mistaken for the list', () => {
  // The method is the longest part of a recipe and mentions every ingredient in
  // it. Indexing it would make "chicken" match a recipe that merely says to
  // serve the thing with some.
  const markdown = `# Soupe

## Ingredients

- 2 carrots

## Method

1. Add the chicken stock and the beef.
2. Serve with bread.
`
  assert.deepEqual(parseIngredients(markdown), ['2 carrots'])
})

test('a list split into groups, with no heading saying « ingrédients »', () => {
  // What a photographed cookbook page produces, and what the importer writes
  // when a site groups its ingredients. A bullet is taken for an ingredient and
  // a numbered line for a step — a typographic rule, not a positional one.
  const markdown = `# Tarte au citron

## Pour la pâte

- 250 g de farine
- 125 g de beurre

## Pour la garniture

- 3 citrons
- 150 g de sucre

## Préparation

1. Étaler la pâte.
`
  assert.deepEqual(parseIngredients(markdown), [
    '250 g de farine',
    '125 g de beurre',
    '3 citrons',
    '150 g de sucre',
  ])
})

test('an ingredients section and a separate group both count', () => {
  const markdown = `# Crumble

## Ingrédients

- 6 pommes

## Topping

- 100 g de farine
`
  assert.deepEqual(parseIngredients(markdown), ['6 pommes', '100 g de farine'])
})

test('an ingredients section that was never a list', () => {
  // Free text, which is how a recipe copied out of a message arrives. Every
  // line of it counts: imposing a shape here would be deciding that a cook who
  // did not use bullets does not get to search their own recipe.
  const markdown = `# Pancakes

## Ingredients

2 eggs, 300 ml milk, 150 g flour
A pinch of salt

## Method

Whisk and fry.
`
  assert.deepEqual(parseIngredients(markdown), ['2 eggs, 300 ml milk, 150 g flour', 'A pinch of salt'])
})

test('photos and notes are not ingredients', () => {
  const markdown = `# Gratin

## Photos

![](photo-1712-ab.jpg)

## Ingrédients

- 1 kg de pommes de terre

## Notes

- Se réchauffe très bien
- Essayer avec du comté
`
  assert.deepEqual(parseIngredients(markdown), ['1 kg de pommes de terre'])
})

test('a recipe with nothing in it yields nothing', () => {
  assert.deepEqual(parseIngredients(''), [])
  assert.deepEqual(parseIngredients('# Recette\n\n## Méthode\n\n1. Rien\n'), [])
})

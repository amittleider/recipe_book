import { test } from 'node:test'
import assert from 'node:assert/strict'
import { convertDocument, convertText } from './convert'
import { DENSITIES, matchable } from './density'
import { scan } from './scan'
import { AMBIGUOUS_DEGREE, UNITS } from './units'
import { parse, serialize } from '../lib/recipeDocument'

/**
 * The whole transform, over a real recipe, plus the invariants that keep the
 * tables honest.
 */

const AMERICAN = `# Banana bread

**Serves:** 8  **Time:** 1 h 15  **Tags:** Dessert

## Ingredients

- 2 cups all-purpose flour
- 1 cup sugar
- 1/2 cup butter, softened
- 1 tsp baking soda
- 1/2 tsp salt
- 3 ripe bananas
- 1/4 cup milk

## Method

1. Preheat the oven to 350°F and grease a 9x13 inch pan.
2. Beat the butter and sugar, then add the bananas.
3. Bake for 55 minutes.
`

test('an American recipe, read in metric', () => {
  const { document, changed } = convertDocument(parse(AMERICAN), 'metric')
  assert.equal(changed, true)

  const ingredients = document.sections.find((section) => section.name === 'Ingredients')
  assert.deepEqual(ingredients?.items.map((item) => item.text), [
    '250 g all-purpose flour',
    '200 g sugar',
    '115 g butter, softened',
    '5 ml baking soda',
    '2 ml salt',
    '3 ripe bananas',
    '60 ml milk',
  ])

  const method = document.sections.find((section) => section.name === 'Method')
  assert.equal(
    method?.items[0]?.text,
    'Preheat the oven to 180 °C and grease a 23x33 cm pan.',
  )
  // A count is not an amount and a duration has no system.
  assert.equal(method?.items[2]?.text, 'Bake for 55 minutes.')
})

/**
 * The invariant that protects the other family's cookbook: a recipe already in
 * the cook's system comes back untouched, byte for byte, and says so.
 */
test('a French recipe read in metric is not touched at all', () => {
  const french = `# Poulet basquaise

**Serves:** 4  **Time:** 1 h  **Tags:** Plat

## Ingrédients

- 1 poulet fermier
- 250 g de tomates
- 2 c. à soupe d'huile d'olive
- 20 cl de vin blanc

## Méthode

1. Découper le poulet.
2. Enfourner à 180 °C pendant 45 min.
`
  const { document, changed } = convertDocument(parse(french), 'metric')
  assert.equal(changed, false)
  assert.equal(serialize(document), serialize(parse(french)))
})

/** Converting twice is converting once; a converted recipe has nothing left to do. */
test('conversion is idempotent', () => {
  const once = convertDocument(parse(AMERICAN), 'metric')
  const twice = convertDocument(once.document, 'metric')
  assert.equal(twice.changed, false)
  assert.equal(serialize(twice.document), serialize(once.document))
})

/**
 * Only measurement substrings move. Everything else — markdown, punctuation,
 * the cook's own wording — survives character for character.
 */
test('nothing outside a measurement is disturbed', () => {
  const { text } = convertText('- 1/2 cup butter, softened (room temperature)', 'metric')
  assert.equal(text, '- 115 g butter, softened (room temperature)')

  const untouched = '## Méthode\n\n1. Découper le poulet.\n'
  assert.equal(convertText(untouched, 'metric').text, untouched)
})

test('a free-text section is converted like any other', () => {
  const document = parse('# Tarte\n\n## Notes\n\nUse a 9-inch tin and bake at 375°F.\nServes 6.\n')
  const converted = convertDocument(document, 'metric')
  assert.equal(
    converted.document.sections[0]?.body,
    'Use a 23 cm tin and bake at 190 °C.\nServes 6.',
  )
})

test('a photo reference is not a measurement', () => {
  const markdown = '# Tarte\n\n## Photos\n\n![photo-1736-2a.jpg](photo-1736-2a.jpg)\n'
  const document = parse(markdown)
  const converted = convertDocument(document, 'metric')
  assert.equal(converted.changed, false)
  assert.deepEqual(converted.document.media, ['photo-1736-2a.jpg'])
})

// --- the tables -------------------------------------------------------------

/**
 * Every spelling must be reachable. A name shadowed by a longer one that happens
 * to be a prefix of it would be dead vocabulary, and nothing else would say so.
 */
test('every spelling in the table finds its own unit', () => {
  for (const unit of UNITS) {
    for (const name of unit.names) {
      const found = scan(`1 ${name}`)
      assert.equal(found.length, 1, `"1 ${name}" found ${found.length} measurements`)
      assert.equal(found[0]?.unit.id, unit.id, `"1 ${name}" resolved to ${found[0]?.unit.id}`)
    }
  }
})

test('no two units claim the same spelling', () => {
  const seen = new Map<string, string>()
  for (const unit of [...UNITS, { id: AMBIGUOUS_DEGREE.id, names: [...AMBIGUOUS_DEGREE.names] }]) {
    for (const name of unit.names) {
      const owner = seen.get(name)
      assert.equal(owner, undefined, `"${name}" is claimed by both ${owner} and ${unit.id}`)
      seen.set(name, unit.id)
    }
  }
})

/**
 * A unit with no counterpart in the other system can be matched but never
 * converted, which is worse than not knowing it: the scanner would claim the
 * text and the formatter would hand it straight back.
 */
test('every dimension is spoken in both systems', () => {
  for (const unit of UNITS) {
    const counterpart = UNITS.some(
      (other) => other.dimension === unit.dimension && other.system !== unit.system,
    )
    assert.ok(counterpart, `${unit.id} has no ${unit.dimension} counterpart to convert into`)
  }
})

/**
 * A density spelling that is also a unit spelling would be read as the unit and
 * the food would never be found.
 */
test('no density spelling collides with a unit spelling', () => {
  const units = new Set(UNITS.flatMap((unit) => unit.names.map((name) => matchable(name))))
  for (const density of DENSITIES) {
    for (const name of density.names) {
      assert.ok(!units.has(matchable(name)), `"${name}" is both a food and a unit`)
    }
  }
})

test('no food is given two densities', () => {
  const seen = new Set<string>()
  for (const density of DENSITIES) {
    for (const name of density.names) {
      const key = matchable(name)
      assert.ok(!seen.has(key), `"${name}" is listed twice in the density table`)
      seen.add(key)
    }
  }
})

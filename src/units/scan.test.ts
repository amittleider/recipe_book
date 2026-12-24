import { test } from 'node:test'
import assert from 'node:assert/strict'
import { parseNumber, scan } from './scan'

/**
 * Finding the measurements in a line of recipe text.
 *
 * Refusing is half of this module's job, so the refusals below are as load
 * bearing as the matches. Every line here is a shape that actually appears in
 * this cookbook: a French list, an American one imported from a website, and a
 * method paragraph with an oven in it.
 */

const found = (text: string) => scan(text).map((m) => `${m.source} → ${m.unit.id}`)

test('the metric shapes a French recipe is written in', () => {
  assert.deepEqual(found('250 g de farine'), ['250 g → gram'])
  assert.deepEqual(found('1,5 kg de pommes de terre'), ['1,5 kg → kilogram'])
  assert.deepEqual(found('20 cl de crème'), ['20 cl → centilitre'])
  assert.deepEqual(found('1 l de lait'), ['1 l → litre'])
  assert.deepEqual(found('2 c. à soupe d’huile'), ['2 c. à soupe → cuillere-a-soupe'])
  assert.deepEqual(found('1 c. à café de sel'), ['1 c. à café → cuillere-a-cafe'])
  assert.deepEqual(found('3 càs de sucre'), ['3 càs → cuillere-a-soupe'])
  assert.deepEqual(found('2 cuillères à soupe de miel'), ['2 cuillères à soupe → cuillere-a-soupe'])
  assert.deepEqual(found('Enfourner à 180 °C'), ['180 °C → celsius'])
})

test('the imperial shapes an American recipe is written in', () => {
  assert.deepEqual(found('2 cups flour'), ['2 cups → cup'])
  assert.deepEqual(found('8 oz butter'), ['8 oz → ounce'])
  assert.deepEqual(found('1 lb ground beef'), ['1 lb → pound'])
  assert.deepEqual(found('1 tbsp olive oil'), ['1 tbsp → tablespoon'])
  assert.deepEqual(found('1/2 tsp salt'), ['1/2 tsp → teaspoon'])
  assert.deepEqual(found('4 fl oz milk'), ['4 fl oz → fluid-ounce'])
  assert.deepEqual(found('Bake at 350°F'), ['350°F → fahrenheit'])
  assert.deepEqual(found('Bake at 350 F for an hour'), ['350 F → fahrenheit'])
  assert.deepEqual(found('a 9-inch pan'), ['9-inch → inch'])
  assert.deepEqual(found('roll to 1/4 inch'), ['1/4 inch → inch'])
  assert.deepEqual(found('a 9" tin'), ['9" → inch'])
})

test('a half-written number is still a number', () => {
  assert.equal(scan('1½ cups sugar')[0]?.value, 1.5)
  assert.equal(scan('½ cup sugar')[0]?.value, 0.5)
  assert.equal(scan('1 1/2 cups sugar')[0]?.value, 1.5)
  assert.equal(scan('⅜ tsp')[0]?.value, 0.375)
  assert.equal(scan('2.5 oz')[0]?.value, 2.5)
})

/**
 * A comma is a decimal point in French and a thousands separator in English. The
 * only thing that tells them apart is how many digits follow, and three is the
 * only shape a thousands separator takes.
 */
test('a comma is read by what follows it', () => {
  assert.equal(scan('1,5 kg')[0]?.value, 1.5)
  assert.equal(scan('1,500 g')[0]?.value, 1500)
})

test('a range stays a range, and a pan stays a pan', () => {
  const range = scan('180–200 °C')[0]
  assert.equal(range?.value, 180)
  assert.equal(range?.high, 200)
  assert.equal(range?.pair, undefined)

  const alternatives = scan('2 à 3 c. à soupe')[0]
  assert.equal(alternatives?.value, 2)
  assert.equal(alternatives?.high, 3)

  const pan = scan('a 9x13 inch dish')[0]
  assert.equal(pan?.value, 9)
  assert.equal(pan?.high, 13)
  assert.equal(pan?.pair, true)
})

/**
 * « 2 x 400 g » is two tins of 400 g each. The 2 is a count, not a weight, so
 * the match has to give up its first number rather than convert it.
 */
test('a multiplier is not a pair', () => {
  const measurements = scan('2 x 400 g tomatoes')
  assert.equal(measurements.length, 1)
  assert.equal(measurements[0]?.source, '400 g')
  assert.equal(measurements[0]?.high, undefined)
})

/**
 * A bare degree is Celsius in a French recipe and Fahrenheit in an American one,
 * and the only thing that separates them is that no oven bakes at 180 °F.
 */
test('a bare degree is resolved by how hot it is', () => {
  assert.equal(scan('à 180°')[0]?.unit.id, 'celsius')
  assert.equal(scan('at 350°')[0]?.unit.id, 'fahrenheit')
  assert.equal(scan('à 180 degrés')[0]?.unit.id, 'celsius')
  assert.equal(scan('at 425 degrees')[0]?.unit.id, 'fahrenheit')
})

test('a number with no unit is left alone', () => {
  assert.deepEqual(found('3 eggs'), [])
  assert.deepEqual(found('3 œufs'), [])
  assert.deepEqual(found('2. Faire revenir les poivrons'), [])
  assert.deepEqual(found('Serves 4'), [])
  assert.deepEqual(found('Préchauffer le four à 180'), [])
  assert.deepEqual(found('1 pincée de sel'), [])
  assert.deepEqual(found('2 gousses d’ail'), [])
  assert.deepEqual(found('1 botte de persil'), [])
})

/**
 * Time is the same in both systems, so matching it could only ever do harm.
 */
test('time is never a measurement', () => {
  assert.deepEqual(found('Cuire 45 min'), [])
  assert.deepEqual(found('Laisser reposer 1 h 30'), [])
  assert.deepEqual(found('Bake for 2 hours'), [])
})

/**
 * Case is the only thing separating an American `t` from a `T`, and reading one
 * as the other is a factor of three on the salt. Neither is matched at all.
 */
test('the abbreviations that differ only by case are refused', () => {
  assert.deepEqual(found('1 t salt'), [])
  assert.deepEqual(found('1 T butter'), [])
})

/**
 * « 2 c. de farine » is a spoonful, not two degrees, which is why bare `c` is
 * not a Celsius spelling.
 */
test('a bare c is not a temperature', () => {
  assert.deepEqual(found('2 c de farine'), [])
})

test('an address is not a recipe', () => {
  assert.deepEqual(found('Source : https://example.com/350f-oven-chicken'), [])
  assert.deepEqual(found('See https://example.com/recipes/2-cups-flour for more'), [])
})

test('a number welded to a word is part of the word', () => {
  assert.deepEqual(found('farine T55 de tradition'), [])
  assert.deepEqual(found('a 2L bottle'), ['2L → litre'])
})

/**
 * `mediaName` builds a photo's name from a timestamp and four random base-36
 * characters, so about one in fifty lands on something that reads as a unit.
 * Rewriting the name would point the reference at a file that does not exist and
 * lose the picture, which is the worst thing this feature could possibly do.
 */
test('a file name is never a measurement', () => {
  assert.deepEqual(found('![](photo-20250110-123456-129f.jpg)'), [])
  assert.deepEqual(found('![](photo-20250110-123456-21l.jpg)'), [])
  assert.deepEqual(found('![](video-20250110-123456-4oz.mp4)'), [])
  assert.deepEqual(found('photo-20250110-123456-129f.jpg'), [])
  assert.deepEqual(found('Voir photo-20250110-123456-8cm.jpg dans le dossier'), [])
})

/** The bullet of a list is not the hyphen of a file name. */
test('a bulleted amount still reads as one', () => {
  assert.deepEqual(found('- 9 inch tin'), ['9 inch → inch'])
  assert.deepEqual(found('- 250 g de farine'), ['250 g → gram'])
})

test('a unit welded to the next word is not that unit', () => {
  assert.deepEqual(found('100 grated carrots'), [])
  assert.deepEqual(found('2 fois par jour'), [])
})

/**
 * A page pasted off the web is full of these, French typography especially.
 * Written as escapes because a test should not turn on an invisible character.
 */
test('a non-breaking space is still a space', () => {
  assert.deepEqual(found('250\u00a0g de farine'), ['250\u00a0g \u2192 gram'])
  assert.equal(scan('1\u00a01/2 cups')[0]?.value, 1.5)
  assert.equal(scan('180\u00a0\u00b0C')[0]?.unit.id, 'celsius')
  assert.equal(scan('2 c.\u00a0\u00e0 soupe')[0]?.unit.id, 'cuillere-a-soupe')
})

test('parseNumber folds every shape onto one scale', () => {
  assert.equal(parseNumber('1'), 1)
  assert.equal(parseNumber('1.5'), 1.5)
  assert.equal(parseNumber('1,5'), 1.5)
  assert.equal(parseNumber('1,250'), 1250)
  assert.equal(parseNumber('½'), 0.5)
  assert.equal(parseNumber('1½'), 1.5)
  assert.equal(parseNumber('3/4'), 0.75)
  assert.equal(parseNumber('2 1/4'), 2.25)
})

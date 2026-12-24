import { test } from 'node:test'
import assert from 'node:assert/strict'
import { convertText } from './convert'

/**
 * The rounding, which is the whole point.
 *
 * Every expectation below is a number a cook would recognise rather than one a
 * calculator would produce. Where a canonical value exists — a teaspoon is 5 ml,
 * a cup of flour is 125 g, an oven at 350 °F is at 180 °C — the grids in
 * `format.ts` are expected to land on it without a special case, so these tests
 * are what pin the grids in place. Nudging a threshold to rescue one line has to
 * keep the rest of the table passing.
 */

const metric = (text: string) => convertText(text, 'metric').text
const imperial = (text: string) => convertText(text, 'imperial').text

test('spoons land on the values every metric recipe prints', () => {
  assert.equal(metric('1 tsp salt'), '5 ml salt')
  assert.equal(metric('1 tbsp olive oil'), '15 ml olive oil')
  assert.equal(metric('2 tbsp water'), '30 ml water')
  assert.equal(metric('1/2 tsp vanilla'), '2 ml vanilla')
})

test('cups of a liquid stay a volume', () => {
  assert.equal(metric('1 cup milk'), '240 ml milk')
  assert.equal(metric('1/2 cup milk'), '120 ml milk')
  assert.equal(metric('1/4 cup water'), '60 ml water')
  assert.equal(metric('1 fl oz rum'), '30 ml rum')
})

/**
 * The reason the density table exists: nobody has ever measured 480 ml of flour.
 */
test('cups of a dry good become a weight', () => {
  assert.equal(metric('2 cups flour'), '250 g flour')
  assert.equal(metric('1 cup flour'), '125 g flour')
  assert.equal(metric('2 cups all-purpose flour'), '250 g all-purpose flour')
  assert.equal(metric('1 cup sugar'), '200 g sugar')
  assert.equal(metric('1 cup butter'), '225 g butter')
  assert.equal(metric('1/2 cup butter'), '115 g butter')
  assert.equal(metric('1 cup brown sugar'), '200 g brown sugar')
  assert.equal(metric('1 cup rolled oats'), '95 g rolled oats')
})

/** « sucre glace » has to be found before « sucre ». */
test('the longest name in the density table wins', () => {
  assert.equal(metric('1 cup icing sugar'), '120 g icing sugar')
  assert.notEqual(metric('1 cup icing sugar'), metric('1 cup sugar'))
})

test('weights convert without needing a density at all', () => {
  assert.equal(metric('1 oz chocolate'), '30 g chocolate')
  assert.equal(metric('4 oz cream cheese'), '115 g cream cheese')
  assert.equal(metric('8 oz butter'), '225 g butter')
  assert.equal(metric('1 lb ground beef'), '450 g ground beef')
  assert.equal(metric('2 lb potatoes'), '900 g potatoes')
})

test('the oven ladder maps onto its conventional partner', () => {
  assert.equal(metric('Bake at 325°F'), 'Bake at 160 °C')
  assert.equal(metric('Bake at 350°F'), 'Bake at 180 °C')
  assert.equal(metric('Bake at 375°F'), 'Bake at 190 °C')
  assert.equal(metric('Bake at 400°F'), 'Bake at 200 °C')
  assert.equal(metric('Bake at 425°F'), 'Bake at 220 °C')
  assert.equal(metric('Bake at 450°F'), 'Bake at 230 °C')
})

test('pans and thicknesses', () => {
  assert.equal(metric('a 9x13 inch dish'), 'a 23x33 cm dish')
  assert.equal(metric('a 9-inch tin'), 'a 23 cm tin')
  assert.equal(metric('an 8 inch tin'), 'an 20 cm tin')
  assert.equal(metric('roll to 1/4 inch'), 'roll to 6 mm')
  assert.equal(metric('1 inch thick'), '2,5 cm thick')
})

test('a range keeps both ends in one unit', () => {
  assert.equal(metric('2-3 cups water'), '470-710 ml water')
  assert.equal(imperial('180–200 °C'), '350-400 °F')
})

test('litres and kilos', () => {
  assert.equal(metric('1 qt stock'), '950 ml stock')
  assert.equal(metric('2 qt stock'), '1,9 l stock')
  assert.equal(imperial('1,5 kg de pommes de terre'), '3⅓ lb de pommes de terre')
})

/**
 * « un quart de litre » is 250 ml and "a quart of stock" is 946, so the
 * spelled-out word is not a unit here at all. `qt` is, because nothing else
 * spells it that way.
 */
test('a spelled-out quart is refused in both languages', () => {
  assert.equal(metric('1 quart stock'), '1 quart stock')
  assert.equal(metric('un quart de litre'), 'un quart de litre')
})

/** The decimal separator follows the app, which speaks French. */
test('a metric decimal is written with a comma', () => {
  assert.equal(metric('3 lb flour'), '1,35 kg flour')
  assert.equal(metric('1 inch thick'), '2,5 cm thick')
})

test('going the other way, amounts snap to fractions a cup is marked with', () => {
  assert.equal(imperial('250 g de farine'), '2 cups de farine')
  assert.equal(imperial('125 g de farine'), '1 cup de farine')
  assert.equal(imperial('240 ml de lait'), '1 cup de lait')
  assert.equal(imperial('15 ml de vinaigre'), '1 tbsp de vinaigre')
  assert.equal(imperial('5 ml de sel'), '1 tsp de sel')
  assert.equal(imperial('180 °C'), '350 °F')
  assert.equal(imperial('23 cm'), '9 inches')
  assert.equal(imperial('1 l de bouillon'), '1 qt de bouillon')
})

/** A unit already in the cook's own system is never touched. */
test('nothing happens when the recipe is already in the right system', () => {
  assert.equal(convertText('250 g de farine', 'metric').changed, false)
  assert.equal(convertText('2 c. à soupe d’huile', 'metric').changed, false)
  assert.equal(convertText('Enfourner à 180 °C', 'metric').changed, false)
  assert.equal(convertText('2 cups flour', 'imperial').changed, false)
  assert.equal(convertText('Bake at 350°F', 'imperial').changed, false)
})

/**
 * A « cuillère à soupe » is defined as 15 ml where an American tablespoon is
 * 14.79, so filing the French spoons as metric units is what keeps a French
 * recipe from being converted into the thing it already said.
 */
test('the French spoons are metric and stay put', () => {
  assert.equal(metric('2 c. à soupe de sucre'), '2 c. à soupe de sucre')
  assert.equal(imperial('2 c. à soupe de sucre'), '2 tbsp de sucre')
  assert.equal(imperial('1 c. à café de sel'), '1 tsp de sel')
})

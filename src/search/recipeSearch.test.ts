import { test } from 'node:test'
import assert from 'node:assert/strict'
import { buildSearchIndex, searchRecipes, type Searchable } from './recipeSearch'

/**
 * Searching a cookbook kept in two languages at once.
 *
 * The matcher is pure, so the behaviour the cook actually sees can be checked
 * here rather than on a phone: these are the searches a French and an American
 * family really types, and the mistakes worth guarding against are the ones
 * where a word in one language quietly means something else in the other.
 */

const COOKBOOK = [
  {
    title: 'Poulet basquaise',
    tags: ['Plat principal'],
    ingredients: ['1 poulet fermier', '2 poivrons rouges', '3 tomates', 'Riz'],
  },
  {
    title: 'Chicken pot pie',
    tags: ['Dinner'],
    ingredients: ['2 chicken breasts', '1 cup of peas', 'Puff pastry'],
  },
  {
    title: 'Chicken wings',
    tags: [],
    ingredients: ['12 ailes de poulet', 'Sauce barbecue'],
  },
  {
    title: 'Gâteau au chocolat',
    tags: ['Dessert'],
    ingredients: ['200 g de chocolat noir', '3 œufs', '100 g de beurre'],
  },
  {
    title: 'Tarte aux pommes',
    tags: ['Dessert'],
    ingredients: ['4 pommes', 'Pâte brisée', 'Sucre', 'Zeste de citron'],
  },
  {
    title: 'Gratin dauphinois',
    tags: [],
    ingredients: ['1 kg de pommes de terre', 'Crème fraîche', '1 gousse d’ail'],
  },
  {
    title: 'Soupe de légumes',
    ingredients: ['2 carottes', '1 poireau', '3 pommes de terre'],
  },
  {
    title: 'Bœuf bourguignon',
    ingredients: ['1 kg de bœuf', 'Vin rouge', 'Lardons', 'Champignons de Paris'],
  },
  {
    title: 'Lemon drizzle cake',
    tags: ['Dessert'],
    ingredients: ['2 lemons', '225 g butter', '4 eggs', 'Self-raising flour'],
  },
] satisfies Searchable[]

const index = buildSearchIndex(COOKBOOK)

const found = (query: string): string[] =>
  searchRecipes(index, query).map((hit) => hit.recipe.title)

const because = (query: string, title: string): string =>
  searchRecipes(index, query).find((hit) => hit.recipe.title === title)?.ingredient ?? '(no hit)'

test('an ingredient finds the recipes using it', () => {
  assert.deepEqual(found('tomate'), ['Poulet basquaise'])
  assert.deepEqual(found('carotte'), ['Soupe de légumes'])
})

test('an ingredient is found in the other language', () => {
  // The whole point: chicken in the fridge, recipes in two languages.
  assert.deepEqual(found('chicken').sort(), ['Chicken pot pie', 'Chicken wings', 'Poulet basquaise'])
  assert.deepEqual(found('poulet').sort(), ['Chicken pot pie', 'Chicken wings', 'Poulet basquaise'])
  assert.deepEqual(found('tomato'), ['Poulet basquaise'])
  assert.deepEqual(found('butter').sort(), ['Gâteau au chocolat', 'Lemon drizzle cake'])
  assert.deepEqual(found('beurre').sort(), ['Gâteau au chocolat', 'Lemon drizzle cake'])
})

test('plurals, accents and ligatures are all the same word', () => {
  for (const query of ['oeuf', 'œufs', 'egg', 'eggs']) {
    assert.deepEqual(found(query).sort(), ['Gâteau au chocolat', 'Lemon drizzle cake'], query)
  }
  for (const query of ['boeuf', 'bœuf', 'beef']) {
    assert.deepEqual(found(query), ['Bœuf bourguignon'], query)
  }
  for (const query of ['tomate', 'tomates', 'tomato', 'tomatoes']) {
    assert.deepEqual(found(query), ['Poulet basquaise'], query)
  }
})

test('a half-typed word still finds the recipe', () => {
  // Nothing fills in the rest of the word: the field has correction off, and the
  // results have to be useful while the cook is still typing.
  assert.deepEqual(found('poul').sort(), ['Chicken pot pie', 'Chicken wings', 'Poulet basquaise'])
  assert.deepEqual(found('choco'), ['Gâteau au chocolat'])
})

test('« pomme de terre » is not a kind of pomme', () => {
  // Translating "apple" must never reach a potato: the two share a word in
  // French, and a cookbook has far more potatoes in it than apples.
  assert.deepEqual(found('apple'), ['Tarte aux pommes'])
  assert.deepEqual(found('potato').sort(), ['Gratin dauphinois', 'Soupe de légumes'])
  assert.deepEqual(found('pommes de terre').sort(), ['Gratin dauphinois', 'Soupe de légumes'])
  // Typed, « pomme » reaches both, because a cook four letters in may still be
  // heading for the potatoes. Naming either one in full settles it.
  assert.deepEqual(found('pomme').sort(), ['Gratin dauphinois', 'Soupe de légumes', 'Tarte aux pommes'])
})

test('« ail » is garlic and « ailes » are wings', () => {
  // Garlic is three letters long, so a translation that matched loosely would
  // hand back chicken wings. Typing it is a different matter: those three
  // letters really could be the start of « ailes », and the row that turns up
  // says « 12 ailes de poulet » on its face, so nothing about it is a mystery.
  assert.deepEqual(found('garlic'), ['Gratin dauphinois'])
  assert.deepEqual(found('ail').sort(), ['Chicken wings', 'Gratin dauphinois'])
  assert.equal(because('ail', 'Chicken wings'), '12 ailes de poulet')
})

test('a translated word matches whole words only', () => {
  // "pepper" means « poivre », so it must not reach « poivrons » — and nothing
  // in this cookbook has any pepper in it.
  assert.deepEqual(found('pepper'), [])
  assert.deepEqual(found('poivron'), ['Poulet basquaise'])
  assert.deepEqual(found('bell pepper'), ['Poulet basquaise'])
  // « Pois » must not reach « poisson », nor « poireau »: there is no fish here.
  assert.deepEqual(found('peas'), ['Chicken pot pie'])
})

test('a phrase is looked up before its words are', () => {
  // Only the whole phrase knows it is called « haricot vert » in the other
  // language; "green" on its own would find nothing in a French recipe.
  const beans = buildSearchIndex([
    { title: 'Salade niçoise', ingredients: ['Haricots verts', 'Thon', 'Œufs durs'] },
  ])
  assert.deepEqual(searchRecipes(beans, 'green beans').map((hit) => hit.recipe.title), ['Salade niçoise'])
})

test('every word of a query has to be answered', () => {
  assert.deepEqual(found('poulet riz'), ['Poulet basquaise'])
  assert.deepEqual(found('chicken peas'), ['Chicken pot pie'])
  assert.deepEqual(found('chicken chocolate'), [])
  // Mixing the two languages in one query is not a special case; each word is
  // translated on its own.
  assert.deepEqual(found('chocolate beurre'), ['Gâteau au chocolat'])
  assert.deepEqual(found('chicken poivron'), ['Poulet basquaise'])
})

test('a recipe named after the query comes before one that merely uses it', () => {
  // Twenty hits is normal for an ingredient, so the ones a cook meant are first.
  // The tart comes earlier in the cookbook and only has zest in it, so this is
  // the tiers overruling the cookbook's own order — in either language.
  assert.deepEqual(found('lemon'), ['Lemon drizzle cake', 'Tarte aux pommes'])
  assert.deepEqual(found('citron'), ['Lemon drizzle cake', 'Tarte aux pommes'])
  assert.equal(because('lemon', 'Tarte aux pommes'), 'Zeste de citron')
  // « Poulet basquaise » is a title match too, in the other language, so all
  // three stay in the cookbook's own order rather than the English ones first.
  assert.deepEqual(found('chicken'), ['Poulet basquaise', 'Chicken pot pie', 'Chicken wings'])

  // Tags rank between a title and an ingredient.
  assert.deepEqual(found('dessert'), ['Gâteau au chocolat', 'Tarte aux pommes', 'Lemon drizzle cake'])
})

test('a hit says which ingredient answered the query', () => {
  // Found by a word that appears nowhere the cook can see, so the row has to be
  // able to explain itself.
  assert.equal(because('chicken', 'Chicken wings'), '')
  assert.equal(because('tomato', 'Poulet basquaise'), '3 tomates')
  assert.equal(because('cream', 'Gratin dauphinois'), 'Crème fraîche')
  assert.equal(because('eggs', 'Gâteau au chocolat'), '3 œufs')
  // A title or a tag needs no explaining.
  assert.equal(because('gratin', 'Gratin dauphinois'), '')
  assert.equal(because('dessert', 'Tarte aux pommes'), '')
})

test('an empty query is every recipe, in the cookbook’s own order', () => {
  for (const query of ['', '   ']) {
    assert.deepEqual(
      searchRecipes(index, query).map((hit) => hit.recipe.title),
      COOKBOOK.map((recipe) => recipe.title),
      query,
    )
  }
})

test('a word nothing uses finds nothing', () => {
  assert.deepEqual(found('saumon'), [])
  assert.deepEqual(found('salmon'), [])
  assert.deepEqual(found('zzz'), [])
})

test('a recipe with no ingredients cached yet is still searched by title', () => {
  // Every manifest written before this feature existed looks like this, until
  // the next sync fills the ingredients in from the body already on disk.
  const old = buildSearchIndex([{ title: 'Poulet rôti' }])
  assert.deepEqual(searchRecipes(old, 'chicken').map((hit) => hit.recipe.title), ['Poulet rôti'])
  assert.deepEqual(searchRecipes(old, 'thym'), [])
})

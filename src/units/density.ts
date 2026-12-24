/**
 * What a cup of something weighs.
 *
 * An imperial recipe measures dry goods by volume and a metric one by weight, so
 * a dimensionally honest `2 cups flour → 480 ml` is useless: nobody has ever
 * measured 480 ml of flour. Reaching grams needs the ingredient's density, which
 * means reading the food word off the same line as the amount.
 *
 * **Membership in this table is itself the signal.** It holds only what a metric
 * cook actually weighs. Liquids — milk, water, cream, oil — are absent because
 * they are measured in millilitres in every country, and so are the things that
 * come by the spoonful everywhere: salt, baking powder, vanilla, spices. Those
 * fall through to an honest volume-to-volume conversion, and no entry needs a
 * flag saying so.
 *
 * It deliberately does *not* reuse `search/lexicon.ts`. The lexicon's bags are
 * equivalence classes built for recall, so « crème » and « crème fraîche » are
 * one concept there — right for finding a recipe, wrong for a density. Recall
 * and exactness want different tables.
 *
 * Figures are the conventional kitchen ones rather than the physical ones: a
 * stick of butter is half a cup and weighs 113 g, which implies 0.96 g/ml for
 * butter as it is actually packed, not the 0.911 of the solid fat.
 */

import { searchWords } from '../lib/text'

export type Density = {
  /** Grams per millilitre. */
  gramsPerMl: number
  /** Bilingual spellings, written without accents — `searchWords` folds both. */
  names: string[]
}

export const DENSITIES: readonly Density[] = [
  { gramsPerMl: 0.53, names: ['farine', 'flour', 'farine de ble', 'all purpose flour', 'plain flour', 'bread flour'] },
  { gramsPerMl: 0.85, names: ['sucre', 'sugar', 'sucre en poudre', 'sucre semoule', 'granulated sugar', 'caster sugar'] },
  { gramsPerMl: 0.85, names: ['cassonade', 'sucre roux', 'sucre brun', 'vergeoise', 'brown sugar'] },
  { gramsPerMl: 0.50, names: ['sucre glace', 'icing sugar', 'powdered sugar', 'confectioners sugar'] },
  { gramsPerMl: 0.96, names: ['beurre', 'butter'] },
  { gramsPerMl: 0.42, names: ['cacao', 'cocoa', 'cocoa powder', 'poudre de cacao'] },
  { gramsPerMl: 0.85, names: ['riz', 'rice'] },
  { gramsPerMl: 0.40, names: ['avoine', 'oats', 'rolled oats', 'porridge oats', 'flocons d avoine'] },
  { gramsPerMl: 1.42, names: ['miel', 'honey'] },
  { gramsPerMl: 0.60, names: ['pepites de chocolat', 'chocolate chips'] },
  { gramsPerMl: 0.50, names: ['noix', 'nuts', 'walnuts', 'pecans', 'amandes', 'almonds', 'noisettes', 'hazelnuts'] },
  { gramsPerMl: 0.40, names: ['fromage rape', 'parmesan rape', 'grated cheese', 'grated parmesan'] },
  { gramsPerMl: 0.45, names: ['chapelure', 'breadcrumbs', 'bread crumbs'] },
  { gramsPerMl: 0.60, names: ['maizena', 'fecule de mais', 'cornstarch', 'corn starch', 'cornflour'] },
  { gramsPerMl: 0.67, names: ['semoule', 'semolina'] },
  { gramsPerMl: 0.67, names: ['polenta', 'cornmeal', 'semoule de mais'] },
  { gramsPerMl: 0.63, names: ['raisins secs', 'sultanas'] },
  { gramsPerMl: 0.35, names: ['noix de coco rapee', 'coco rape', 'desiccated coconut', 'shredded coconut'] },
  { gramsPerMl: 0.85, names: ['lentilles', 'lentils'] },
]

/** A phrase as the space-padded folded form two spellings are compared by. */
function matchable(value: string): string {
  return ` ${searchWords(value).join(' ')} `
}

const ENTRIES: ReadonlyArray<{ key: string; words: number; gramsPerMl: number }> = DENSITIES.flatMap(
  (density) =>
    density.names.map((name) => {
      const words = searchWords(name)
      return { key: ` ${words.join(' ')} `, words: words.length, gramsPerMl: density.gramsPerMl }
    }),
)
  // Longest first, so « sucre glace » is found before « sucre ».
  .slice()
  .sort((a, b) => b.words - a.words)

/**
 * How many words after the amount are read looking for the food.
 *
 * An ingredient names its food right after the amount — "2 cups sifted
 * all-purpose flour" — so a short window finds it. A long one is actively
 * harmful: "add 1 cup of milk to the flour" would otherwise weigh the milk as
 * flour, which is exactly the kind of confident wrongness this feature cannot
 * afford.
 */
const WINDOW = 4

/**
 * The density of the food named just after an amount, if it is one this table
 * knows. `following` is the rest of the line; only its first clause is read,
 * because an ingredient's qualifiers come after a comma and its *next* food
 * comes after a conjunction.
 */
export function densityFor(following: string): number | null {
  const clause = following.split(/[,.;:(]/)[0] ?? ''
  const words = searchWords(clause).slice(0, WINDOW)
  if (!words.length) return null
  const haystack = ` ${words.join(' ')} `
  return ENTRIES.find((entry) => haystack.includes(entry.key))?.gramsPerMl ?? null
}

/** Exposed for the table's own tests, which pin it against the unit spellings. */
export { matchable }

/**
 * What one ingredient is called, in every language the cookbook is written in.
 *
 * The folder is shared by a French and an American family, so the same shelf
 * holds « Poulet rôti aux herbes » and "Chicken pot pie". A cook with chicken
 * in the fridge means to find both, and types whichever word comes to mind.
 *
 * A concept is a bag of equivalent spellings with no language attached to any
 * of them. That is deliberate: matching never needs to know which language a
 * word came from, only that two words mean one thing — so a third language is
 * added by lengthening a bag, never by touching the matcher. It also lets
 * regional synonyms ("cilantro", "coriander") sit beside translations without
 * being a special case.
 *
 * Translation is a lookup table rather than a model or an API because the whole
 * application works offline from cache, and because a cookbook's vocabulary is
 * small, closed and slow to change: a few hundred foods cover everything a
 * family actually cooks. A wrong lookup here is also cheap — searching is not
 * writing, so the worst a miss costs is a recipe the cook scrolls past.
 */

import { searchWords } from '../lib/text'

/**
 * The separator that welds a folded phrase into one word.
 *
 * It cannot be a space (the haystack is space-joined, so the phrase would stay
 * two words) and it cannot be a letter or digit (`searchWords` splits on
 * everything else, so it would never survive the fold).
 */
const JOIN = '_'

/**
 * Phrases that must not be read as the words they are made of.
 *
 * « Pomme de terre » is not a kind of pomme, and a cook looking for apple
 * recipes would otherwise be handed every potato in the book. Each of these is
 * welded into a single word before anything is matched, which takes its head
 * word out of circulation — so « pomme » matches apples only, and potatoes are
 * reachable only by naming them.
 *
 * Only phrases whose head word names a *different* food belong here. « Crème
 * fraîche » really is a cream and « vin rouge » really is a wine, so folding
 * those would cost recall and buy nothing.
 */
const OPAQUE_PHRASES = [
  'pomme de terre',
  'chou-fleur',
  'chou de bruxelles',
  'choux de bruxelles',
  'noix de coco',
  'noix de muscade',
  'noix de cajou',
  'noix de saint-jacques',
  'noix de pécan',
  'citron vert',
  'levure chimique',
  'bell pepper',
  'sweet pepper',
  'green pepper',
  'sweet potato',
]

/**
 * The vocabulary. Grouped only so a person can read it; nothing in the matcher
 * cares which block a concept sits in.
 *
 * Variants of one food stay in one bag on purpose. "Wine" has to reach a recipe
 * that only ever says « vin blanc », and a cook with beans in the cupboard is
 * not drawing a line between « haricot blanc » and a green one. Telling those
 * apart would cost the recall that makes the feature worth having.
 *
 * Deliberately absent: tea. « Thé » folds to "the", which is a word in every
 * English recipe ever written, so teaching the lexicon that pair would make one
 * query match the entire cookbook.
 */
const CONCEPTS: string[][] = [
  // --- poultry, meat, fish ---
  ['chicken', 'poulet', 'volaille', 'poultry', 'blanc de poulet'],
  ['turkey', 'dinde', 'dindon', 'escalope de dinde'],
  ['duck', 'canard', 'magret', 'confit de canard'],
  ['beef', 'bœuf', 'steak', 'bifteck', 'entrecôte', 'faux-filet', 'rumsteck'],
  ['ground beef', 'viande hachée', 'steak haché', 'hachis', 'minced beef', 'bœuf haché'],
  ['veal', 'veau', 'escalope de veau'],
  ['lamb', 'agneau', 'mouton', 'mutton', 'gigot'],
  ['pork', 'porc', 'cochon', 'échine', 'filet mignon'],
  ['ham', 'jambon', 'prosciutto'],
  ['bacon', 'lardons', 'poitrine fumée', 'pancetta'],
  ['sausage', 'saucisse', 'saucisson', 'chipolata', 'merguez', 'andouille'],
  ['chorizo'],
  ['liver', 'foie', 'foie gras'],
  ['rabbit', 'lapin'],
  ['fish', 'poisson'],
  ['salmon', 'saumon'],
  ['tuna', 'thon'],
  ['cod', 'cabillaud', 'morue'],
  ['trout', 'truite'],
  ['sea bass', 'bar', 'loup de mer'],
  ['shrimp', 'prawn', 'crevette', 'gambas'],
  ['scallop', 'noix de saint-jacques', 'saint-jacques', 'coquille saint-jacques'],
  ['mussel', 'moule'],
  ['oyster', 'huître'],
  ['crab', 'crabe'],
  ['lobster', 'homard'],
  ['squid', 'calamar', 'calmar', 'encornet'],
  ['clam', 'palourde'],
  ['anchovy', 'anchois'],
  ['sardine'],
  ['egg', 'œuf', 'blanc d’œuf', 'jaune d’œuf', 'egg white', 'egg yolk'],

  // --- dairy ---
  ['milk', 'lait'],
  ['butter', 'beurre'],
  ['cream', 'crème', 'crème fraîche', 'crème liquide', 'crème entière', 'heavy cream', 'whipping cream', 'sour cream'],
  ['cheese', 'fromage'],
  ['parmesan', 'parmigiano'],
  ['gruyère', 'emmental', 'comté', 'swiss cheese'],
  ['goat cheese', 'chèvre', 'fromage de chèvre'],
  ['mozzarella'],
  ['cheddar'],
  ['blue cheese', 'roquefort', 'gorgonzola', 'fourme'],
  ['cream cheese', 'fromage frais', 'fromage à tartiner', 'ricotta', 'mascarpone'],
  ['yogurt', 'yoghurt', 'yaourt', 'fromage blanc'],

  // --- vegetables ---
  ['onion', 'oignon', 'ognon', 'spring onion', 'green onion', 'oignon nouveau'],
  ['shallot', 'échalote'],
  ['garlic', 'ail', 'gousse d’ail'],
  ['leek', 'poireau'],
  ['carrot', 'carotte'],
  ['potato', 'pomme de terre', 'patate', 'ratte', 'charlotte'],
  ['sweet potato', 'patate douce'],
  ['tomato', 'tomate', 'tomate cerise', 'cherry tomato'],
  ['zucchini', 'courgette'],
  ['eggplant', 'aubergine'],
  ['bell pepper', 'poivron', 'sweet pepper', 'green pepper', 'capsicum'],
  ['chili', 'chilli', 'piment', 'jalapeño', 'piment d’espelette', 'hot pepper'],
  ['cucumber', 'concombre'],
  ['lettuce', 'laitue', 'salade verte', 'roquette', 'arugula', 'mâche'],
  ['spinach', 'épinard'],
  ['cabbage', 'chou', 'chou rouge', 'chou blanc'],
  ['cauliflower', 'chou-fleur'],
  ['broccoli', 'brocoli'],
  ['brussels sprout', 'chou de bruxelles', 'choux de bruxelles'],
  ['green bean', 'haricot vert', 'string bean'],
  ['bean', 'haricot', 'white bean', 'haricot blanc', 'kidney bean', 'haricot rouge', 'flageolet'],
  ['pea', 'petit pois', 'pois', 'green pea'],
  ['mushroom', 'champignon', 'cèpe', 'girolle', 'porcini', 'champignon de paris'],
  ['pumpkin', 'potiron', 'citrouille', 'courge', 'squash', 'butternut'],
  ['celery', 'céleri'],
  ['fennel', 'fenouil'],
  ['turnip', 'navet'],
  ['beet', 'betterave', 'beetroot'],
  ['radish', 'radis'],
  ['asparagus', 'asperge'],
  ['artichoke', 'artichaut'],
  ['corn', 'maïs', 'sweetcorn'],
  ['avocado', 'avocat'],
  ['olive'],
  ['endive', 'chicorée', 'chicory'],
  ['kale', 'chou frisé', 'chou kale'],
  ['parsnip', 'panais'],
  ['lentil', 'lentille'],
  ['chickpea', 'pois chiche', 'garbanzo'],
  ['pickle', 'cornichon', 'gherkin'],
  ['caper', 'câpre'],
  ['horseradish', 'raifort'],

  // --- fruit ---
  ['apple', 'pomme', 'compote de pommes', 'applesauce'],
  ['pear', 'poire'],
  ['peach', 'pêche', 'nectarine', 'brugnon'],
  ['apricot', 'abricot'],
  ['plum', 'prune', 'quetsche', 'mirabelle'],
  ['prune', 'pruneau', 'dried plum'],
  ['cherry', 'cerise', 'griotte'],
  ['strawberry', 'fraise'],
  ['raspberry', 'framboise'],
  ['blueberry', 'myrtille'],
  ['blackberry', 'mûre'],
  ['blackcurrant', 'cassis'],
  ['currant', 'groseille', 'redcurrant'],
  ['grape', 'raisin'],
  ['raisin', 'raisin sec', 'sultana', 'dried grape'],
  ['banana', 'banane'],
  ['orange', 'orange sanguine', 'blood orange'],
  ['lemon', 'citron'],
  ['lime', 'citron vert'],
  ['grapefruit', 'pamplemousse'],
  ['clementine', 'mandarine', 'tangerine', 'satsuma'],
  ['pineapple', 'ananas'],
  ['mango', 'mangue'],
  ['melon', 'cantaloupe'],
  ['watermelon', 'pastèque'],
  ['fig', 'figue'],
  ['date', 'datte'],
  ['rhubarb', 'rhubarbe'],
  ['quince', 'coing'],
  ['chestnut', 'châtaigne', 'marron'],
  ['coconut', 'noix de coco', 'coco', 'lait de coco', 'coconut milk'],
  ['kiwi'],
  ['pomegranate', 'grenade'],

  // --- nuts and seeds ---
  ['almond', 'amande', 'poudre d’amandes', 'almond flour'],
  ['walnut', 'noix'],
  ['hazelnut', 'noisette'],
  ['pistachio', 'pistache'],
  ['peanut', 'cacahuète', 'arachide'],
  ['cashew', 'noix de cajou'],
  ['pecan', 'noix de pécan'],
  ['pine nut', 'pignon', 'pignon de pin'],
  ['sesame', 'sésame', 'tahini'],
  ['sunflower seed', 'graine de tournesol', 'tournesol'],
  ['poppy seed', 'pavot', 'graine de pavot'],
  ['flaxseed', 'graine de lin', 'lin'],
  ['pumpkin seed', 'graine de courge'],

  // --- grains, pasta, bread ---
  ['flour', 'farine'],
  ['bread', 'pain', 'baguette'],
  ['breadcrumb', 'chapelure', 'panko'],
  ['pasta', 'pâtes', 'noodle', 'nouille', 'spaghetti', 'tagliatelle', 'penne', 'macaroni', 'fusilli', 'linguine', 'lasagne', 'lasagna'],
  ['rice', 'riz', 'risotto', 'arborio'],
  ['couscous', 'semoule', 'semolina'],
  ['quinoa'],
  ['oat', 'avoine', 'oatmeal', 'flocons d’avoine', 'porridge'],
  ['barley', 'orge'],
  ['buckwheat', 'sarrasin', 'blé noir'],
  ['polenta', 'cornmeal', 'semoule de maïs'],
  ['wheat', 'blé'],
  ['cornstarch', 'maïzena', 'fécule de maïs', 'corn starch', 'fécule'],
  ['puff pastry', 'pâte feuilletée', 'feuilletée'],
  ['shortcrust', 'pâte brisée', 'pâte sablée', 'pie crust', 'shortcrust pastry'],
  ['tortilla', 'wrap'],

  // --- pantry and baking ---
  ['sugar', 'sucre'],
  ['brown sugar', 'cassonade', 'vergeoise', 'sucre roux', 'muscovado'],
  ['icing sugar', 'sucre glace', 'powdered sugar', 'confectioners sugar'],
  ['vanilla', 'vanille'],
  ['honey', 'miel'],
  ['maple syrup', 'sirop d’érable'],
  ['syrup', 'sirop'],
  ['chocolate', 'chocolat', 'cocoa', 'cacao', 'pépites de chocolat', 'chocolate chip'],
  ['yeast', 'levure', 'levure de boulanger', 'levain', 'sourdough'],
  ['baking powder', 'levure chimique'],
  ['baking soda', 'bicarbonate', 'bicarbonate de soude'],
  ['salt', 'sel', 'fleur de sel'],
  ['pepper', 'poivre', 'black pepper', 'peppercorn'],
  ['oil', 'huile', 'huile d’olive', 'olive oil', 'huile de tournesol', 'vegetable oil'],
  ['vinegar', 'vinaigre', 'balsamic', 'balsamique'],
  ['mustard', 'moutarde'],
  ['mayonnaise', 'mayo'],
  ['ketchup'],
  ['soy sauce', 'sauce soja', 'sauce de soja'],
  ['stock', 'broth', 'bouillon', 'fond de veau', 'fond de volaille'],
  ['tomato paste', 'concentré de tomate', 'tomato puree', 'coulis de tomate', 'passata'],
  ['gelatin', 'gélatine', 'agar'],
  ['wine', 'vin', 'vin rouge', 'vin blanc', 'red wine', 'white wine'],
  ['beer', 'bière'],
  ['rum', 'rhum'],
  ['water', 'eau'],
  ['coffee', 'café', 'espresso'],

  // --- herbs and spices ---
  ['parsley', 'persil'],
  ['cilantro', 'coriander', 'coriandre'],
  ['basil', 'basilic', 'pesto'],
  ['thyme', 'thym'],
  ['rosemary', 'romarin'],
  ['oregano', 'origan'],
  ['mint', 'menthe'],
  ['sage', 'sauge'],
  ['bay leaf', 'laurier', 'feuille de laurier'],
  ['tarragon', 'estragon'],
  ['dill', 'aneth'],
  ['chive', 'ciboulette'],
  ['herb', 'herbes', 'herbes de provence', 'fines herbes', 'bouquet garni'],
  ['cinnamon', 'cannelle'],
  ['nutmeg', 'muscade', 'noix de muscade'],
  ['clove', 'girofle', 'clou de girofle'],
  ['cumin'],
  ['curry', 'masala', 'garam masala'],
  ['turmeric', 'curcuma'],
  ['paprika'],
  ['saffron', 'safran'],
  ['cardamom', 'cardamome'],
  ['anise', 'anis', 'star anise', 'badiane'],
  ['ginger', 'gingembre'],
  ['spice', 'épice', 'quatre-épices'],

  // --- what a dish is, for titles and tags ---
  ['cake', 'gâteau'],
  ['pie', 'tart', 'tarte', 'tourte'],
  ['cookie', 'biscuit', 'sablé'],
  ['soup', 'soupe', 'potage', 'velouté'],
  ['stew', 'ragoût', 'daube', 'mijoté', 'blanquette'],
  ['salad', 'salade'],
  ['roast', 'rôti'],
  ['grilled', 'grillé', 'barbecue', 'bbq', 'plancha'],
  ['pan-fried', 'poêlé', 'poêlée', 'sautéed', 'sauté'],
  ['gratin'],
  ['quiche'],
  ['omelette', 'omelet'],
  ['pancake', 'crêpe', 'galette'],
  ['waffle', 'gaufre'],
  ['muffin'],
  ['brownie'],
  ['ice cream', 'glace', 'sorbet'],
  ['mousse'],
  ['custard', 'crème anglaise', 'flan'],
  ['jam', 'confiture', 'marmalade', 'marmelade'],
  ['bake', 'baked', 'au four', 'cuit au four'],
  ['dessert'],
  ['starter', 'appetizer', 'apéritif', 'apéro', 'amuse-bouche'],
  ['main course', 'plat principal', 'plat'],
  ['side dish', 'accompagnement', 'garniture'],
  ['breakfast', 'petit déjeuner'],
  ['lunch', 'déjeuner'],
  ['dinner', 'dîner', 'souper'],
  ['snack', 'goûter', 'en-cas'],
  ['vegetarian', 'végétarien'],
  ['vegan', 'végétalien'],
  ['gluten free', 'sans gluten'],
  ['spicy', 'épicé', 'piquant', 'pimenté'],
  ['quick', 'rapide', 'express'],
  ['easy', 'facile', 'simple'],
  ['vegetable', 'légume'],
  ['fruit'],
]

/**
 * The vocabulary as written, for the tests that sweep all of it. Nothing in the
 * application reads this: the matcher only ever asks about one word at a time.
 */
export const VOCABULARY: ReadonlyArray<readonly string[]> = CONCEPTS

/** The phrases folded away, for the test that keeps each of them nameable. */
export const FOLDED_PHRASES: readonly string[] = OPAQUE_PHRASES

/** `pomm de terr` → `pomm_de_terr`, keyed by the folded words of each phrase. */
const PHRASES = new Map<string, string>()
let longestPhrase = 1
for (const phrase of OPAQUE_PHRASES) {
  const words = searchWords(phrase)
  if (words.length < 2) continue
  PHRASES.set(words.join(' '), words.join(JOIN))
  longestPhrase = Math.max(longestPhrase, words.length)
}

/**
 * Welds every opaque phrase in a list of folded words into one word, longest
 * first. Both sides of every comparison go through this, so a phrase in the
 * lexicon, in a recipe and in the search field all come out identical.
 */
export function foldPhrases(words: string[]): string[] {
  const folded: string[] = []
  for (let at = 0; at < words.length; ) {
    let taken = 0
    for (let size = Math.min(longestPhrase, words.length - at); size >= 2; size -= 1) {
      const phrase = PHRASES.get(words.slice(at, at + size).join(' '))
      if (phrase) {
        folded.push(phrase)
        taken = size
        break
      }
    }
    if (!taken) {
      folded.push(words[at]!)
      taken = 1
    }
    at += taken
  }
  return folded
}

/** A word or phrase reduced to the single string everything is compared by. */
export function termKey(value: string): string {
  return foldPhrases(searchWords(value)).join(' ')
}

/** Concept index to its terms' keys, and every key back to the concepts holding it. */
const CONCEPT_TERMS: string[][] = CONCEPTS.map((concept) => concept.map(termKey).filter(Boolean))
const BY_TERM = new Map<string, number[]>()
CONCEPT_TERMS.forEach((terms, concept) => {
  for (const term of terms) {
    const holders = BY_TERM.get(term)
    if (holders) {
      if (!holders.includes(concept)) holders.push(concept)
    } else BY_TERM.set(term, [concept])
  }
})

/** The longest term, in words, so a query knows how far to look ahead. */
export const LONGEST_TERM = CONCEPT_TERMS.reduce(
  (longest, terms) => terms.reduce((best, term) => Math.max(best, term.split(' ').length), longest),
  1,
)

/** Whether the lexicon knows this key at all, which is what lets a query segment itself. */
export function isTerm(key: string): boolean {
  return BY_TERM.has(key)
}

/**
 * Shortest prefix worth translating. Fewer letters than this names nothing in
 * particular, and the cook has barely started typing.
 */
const MIN_PREFIX = 3

/**
 * The other names for a word the cook has not finished typing — but only when
 * every term it could still become means one thing.
 *
 * Without this, crossing languages would only start working on the last letter
 * of a word: "poule" finds nothing English until the "t" arrives. With it,
 * "poul" can only be « poulet » or "poultry", which are the same bird, so the
 * English recipes appear as soon as the word is unmistakable.
 *
 * Ambiguity is answered with silence rather than with everything. "Poi" could
 * be starting « pois », « poire », « poireau », « poisson », « poivre » or
 * « poitrine », and translating all six would bury the cook in a cookbook's
 * worth of hits. Until the word says which, only the text itself is matched.
 */
export function completions(prefix: string): string[] {
  if (prefix.length < MIN_PREFIX) return []
  let found: number | null = null
  for (const [term, holders] of BY_TERM) {
    if (!term.startsWith(prefix)) continue
    for (const concept of holders) {
      if (found !== null && found !== concept) return []
      found = concept
    }
  }
  return found === null ? [] : CONCEPT_TERMS[found]!.filter((term) => term !== prefix)
}

/**
 * Every other way of naming the same thing.
 *
 * A term in two concepts contributes both, which is how the false friends are
 * handled rather than avoided: « prune » is a plum in French and a dried one in
 * English, « raisin » a grape in French and a dried one in English. Each sits
 * in both bags, so whichever the cook meant, the recipe they were after is in
 * the results — a little noise beats the word finding nothing at all.
 */
export function translations(key: string): string[] {
  const holders = BY_TERM.get(key)
  if (!holders) return []
  const terms = new Set<string>()
  for (const concept of holders) {
    for (const term of CONCEPT_TERMS[concept]!) terms.add(term)
  }
  terms.delete(key)
  return [...terms]
}

import { collectMediaRefs } from './media'
import { parseTagList } from './tags'
import { searchKey } from './text'

export function parseTitle(markdown: string, fallback: string) {
  const match = markdown.match(/^#\s+(.+)$/m)
  return match?.[1]?.trim() || slugToTitle(fallback)
}

export function parseTime(markdown: string) {
  return markdown.match(/\*\*Time:\*\*\s*([^\n*]+)/i)?.[1]?.trim() || ''
}

/**
 * Tags off the meta line, without building a whole document. The list screen
 * filters from the manifest, so this has to be as cheap as `parseTime`.
 */
export function parseTags(markdown: string): string[] {
  return parseTagList(markdown.match(/\*\*Tags:\*\*\s*([^\n*]+)/i)?.[1] ?? '')
}

export function slugToTitle(slug: string) {
  return slug.replace(/-/g, ' ').replace(/\b\w/g, (letter) => letter.toUpperCase())
}

export function titleToSlug(title: string) {
  return title
    .toLowerCase()
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
}

/**
 * The media a recipe references, in order, for the manifest.
 *
 * Like `parseTags`, this reads the raw markdown rather than building a document:
 * it runs over every recipe on every sync, and the list screen must never pay
 * for a parse it does not need. It deliberately collects image references from
 * anywhere in the file, not just the `## Photos` section, so a picture placed
 * beside a step is cached like any other.
 */
export function parseMedia(markdown: string): string[] {
  return collectMediaRefs(markdown)
}

/** Section headings, in either language, that hold a list of ingredients. */
const INGREDIENT_SECTIONS = ['ingredients', 'ingredient', 'ingredientes']

/**
 * Headings whose bullets are something other than ingredients. Everything not
 * listed here is treated as a possible ingredient group, because a recipe that
 * splits its shopping list into « Pour la pâte » and « Pour la garniture » never
 * writes the word "ingrédients" anywhere.
 */
const OTHER_SECTIONS = [
  'methode', 'method', 'preparation', 'instructions', 'etapes', 'steps', 'directions',
  'notes', 'note', 'conseils', 'astuces', 'tips', 'variantes', 'variations', 'source',
  'photos', 'photo', 'images', 'image', 'medias', 'media',
]

const HEADING = /^#{1,6}\s+(.*)$/
const BULLET_LINE = /^[-*+]\s+(.*)$/

function headingIs(heading: string, names: string[]): boolean {
  const key = searchKey(heading).replace(/\s*:\s*$/, '')
  return names.some((name) => key === name || key.startsWith(`${name} `))
}

/**
 * The ingredients a recipe lists, for the manifest.
 *
 * Like `parseTags`, this reads the raw markdown rather than building a document:
 * it runs over every recipe on every sync. The search needs it there because the
 * list screen is answered from the manifest alone — reading three hundred bodies
 * off the disk between two keystrokes is not something a search field can do.
 *
 * Two ways in, because headings cannot be relied on. A section actually called
 * « Ingrédients » contributes every line it holds, whatever its shape. Anywhere
 * else, a *bullet* is taken for an ingredient and a numbered line is taken for a
 * step — a typographic rule rather than a positional one, which is the same
 * thing the photographed-page parser leans on. Both are collected: a recipe can
 * have an ingredients section and a separate group for its topping.
 *
 * Erring towards too much is deliberate. A line that is not really an
 * ingredient costs one unexpected hit, while a missing one costs a recipe the
 * cook will never find.
 */
export function parseIngredients(markdown: string): string[] {
  const listed: string[] = []
  const bulleted: string[] = []
  let heading = ''

  for (const raw of markdown.replace(/\r\n/g, '\n').split('\n')) {
    const line = raw.trim()
    if (!line) continue
    const found = line.match(HEADING)
    if (found) {
      heading = (found[1] ?? '').trim()
      continue
    }
    if (headingIs(heading, INGREDIENT_SECTIONS)) {
      listed.push(line.replace(BULLET_LINE, '$1').trim())
      continue
    }
    if (heading && headingIs(heading, OTHER_SECTIONS)) continue
    const bullet = line.match(BULLET_LINE)?.[1]?.trim()
    if (bullet) bulleted.push(bullet)
  }

  return [...listed, ...bulleted].filter(Boolean)
}

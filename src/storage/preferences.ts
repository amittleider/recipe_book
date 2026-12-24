import { File, Paths } from 'expo-file-system'
import type { Preference } from '../units/convert'

/**
 * The handful of choices the cook has made about the app itself.
 *
 * A display preference is ordinary user content rather than a credential, so it
 * lives in a plain application-sandbox file for the same reason the recipe
 * bodies do — see `recipeCache.ts`. Being synchronous matters here on its own
 * account: the unit system is needed for the *first* paint of a recipe, and an
 * awaited read would show the cook a flash of the recipe as written before
 * swapping it out underneath them.
 *
 * It sits beside `recipe-cache/` rather than inside it. `clearAllCaches` and
 * `dropOtherRoots` delete everything under that root, and changing Drive folder
 * or signing out should not silently put the units back.
 */

const FILE_NAME = 'preferences.json'

export type Preferences = {
  units: Preference
}

/** The cookbook is mostly metric, so metric is what an untouched install does. */
export const DEFAULT_PREFERENCES: Preferences = { units: 'metric' }

const UNIT_VALUES: readonly Preference[] = ['metric', 'imperial', 'original']

function isPreference(value: unknown): value is Preference {
  return typeof value === 'string' && (UNIT_VALUES as readonly string[]).includes(value)
}

function preferencesFile(): File {
  return new File(Paths.document, FILE_NAME)
}

export function readPreferences(): Preferences {
  try {
    const file = preferencesFile()
    if (!file.exists) return DEFAULT_PREFERENCES
    const parsed = JSON.parse(file.textSync()) as Partial<Preferences>
    return { units: isPreference(parsed.units) ? parsed.units : DEFAULT_PREFERENCES.units }
  } catch {
    return DEFAULT_PREFERENCES
  }
}

export function writePreferences(preferences: Preferences) {
  try {
    const file = preferencesFile()
    if (!file.exists) file.create({ intermediates: true })
    file.write(JSON.stringify(preferences))
  } catch {
    // A preference that cannot be saved still applies for this run.
  }
}

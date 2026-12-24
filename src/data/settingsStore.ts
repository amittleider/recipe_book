import { useSyncExternalStore } from 'react'
import { readPreferences, writePreferences } from '../storage/preferences'
import type { Preference } from '../units/convert'

/**
 * The cook's own settings, as a module singleton.
 *
 * Same shape as `recipeStore` and `mediaStore`, and for the same reason: the
 * unit system is read deep inside `RecipeView`, where an ingredient line is
 * drawn, and prop-drilling it from `App.tsx` through two screens to get there
 * would touch every component in between. There is no React context anywhere in
 * this app and this is not the feature that should introduce one.
 *
 * The read is synchronous and lazy, so importing this module costs nothing and
 * the first recipe to paint is already in the right system.
 */

let units: Preference | null = null
const listeners = new Set<() => void>()

function notify() {
  for (const listener of listeners) listener()
}

function subscribe(listener: () => void) {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}

export function getUnitSystem(): Preference {
  if (units === null) units = readPreferences().units
  return units
}

export function setUnitSystem(next: Preference) {
  if (next === getUnitSystem()) return
  units = next
  writePreferences({ units: next })
  notify()
}

export function useUnitSystem(): Preference {
  return useSyncExternalStore(subscribe, getUnitSystem, getUnitSystem)
}

import { useEffect } from 'react'
import { AppState } from 'react-native'
import { activateKeepAwakeAsync, deactivateKeepAwake } from 'expo-keep-awake'

/**
 * How long the cook may leave the screen untouched before iOS is allowed to
 * dim and lock it again. A recipe propped against the mixer is *read* between
 * steps rather than scrolled continuously, and the phone's own minute or two
 * expires somewhere in the middle of creaming the butter; ten minutes covers a
 * step without leaving the screen burning on the counter all evening, which is
 * what disabling the idle timer outright would do.
 */
const IDLE_LIMIT_MS = 10 * 60 * 1000

/**
 * The lock is held under a tag of our own. The module reference-counts tags, so
 * naming ours keeps it independent of anything else that might take one out.
 */
const TAG = 'nos-recettes-cooking'

// One screen, one idle timer: the state lives beside the functions rather than
// in a component, because every screen shares the single answer.
let lastActivity = 0
let timer: ReturnType<typeof setTimeout> | null = null
let awake = false

function stayAwake() {
  if (awake) return
  awake = true
  // iOS turns the idle timer back on by itself whenever the app leaves the
  // foreground and restores it on return, so the tag records an intention and
  // never a phone left awake in a pocket.
  activateKeepAwakeAsync(TAG).catch(() => {})
}

function allowSleep() {
  if (!awake) return
  awake = false
  deactivateKeepAwake(TAG).catch(() => {})
}

/**
 * Releases the screen once the window has actually elapsed, and otherwise waits
 * out whatever is left of it. Touches only move `lastActivity`; the countdown
 * re-arms itself from that timestamp when it fires. A scroll reports a touch
 * continuously, and restarting a timer on each one is churn to no purpose.
 */
function countdown() {
  if (timer) clearTimeout(timer)
  const remaining = IDLE_LIMIT_MS - (Date.now() - lastActivity)
  if (remaining <= 0) {
    timer = null
    allowSleep()
    return
  }
  timer = setTimeout(countdown, remaining)
}

function noteActivity() {
  lastActivity = Date.now()
  stayAwake()
  if (!timer) countdown()
}

/**
 * Keeps the screen on while the app is being used, for ten minutes past the
 * last touch. Returns the handler that reports those touches: hand it to the
 * capture phase of the root view, where every touch in the app passes through
 * on its way to whatever actually handles it.
 */
export function useScreenWake(): () => void {
  useEffect(() => {
    // Opening the app is itself an interaction, and so is coming back to it:
    // a cook who unlocks the phone mid-recipe gets the full window again
    // without having to tap the screen first.
    noteActivity()
    const subscription = AppState.addEventListener('change', (next) => {
      if (next === 'active') noteActivity()
    })
    return () => {
      subscription.remove()
      if (timer) clearTimeout(timer)
      timer = null
      allowSleep()
    }
  }, [])
  return noteActivity
}

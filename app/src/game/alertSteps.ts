import type { Card } from '../../shared/howToPlay.js'
import type { Platform } from './device'
import type { PushSupport } from './push'

/**
 * The doodled guide to turning on check-in alerts (design 2026-12-10): the steps for this phone, or null when there's
 * nothing to walk through (alerts can be turned on with one tap, or this browser can't get them at all).
 */
export function alertSteps(support: PushSupport, platform: Platform): Card[] | null {
  if (support === 'needs-install') return IOS_INSTALL
  if (support === 'denied') return platform === 'ios' ? IOS_BLOCKED : BROWSER_BLOCKED
  return null
}

const IOS_INSTALL: Card[] = [
  { scene: 'alerts-share', headline: 'Tap Share', line: 'In Safari, tap <b>Share</b>: the square with an arrow, at the bottom.' },
  { scene: 'alerts-add', headline: 'Add to Home Screen', line: 'Scroll down, tap <b>Add to Home Screen</b>, then <b>Add</b>.' },
  { scene: 'alerts-open', headline: 'Open kejar. from the icon', line: 'Go to your Home Screen and <b>open kejar. from its new icon</b>, not from Safari.' },
  { scene: 'alerts-turn-on', headline: 'Tap Turn on', line: 'Back in the game, tap <b>Turn on</b>, then <b>Allow</b>.' },
]

const IOS_BLOCKED: Card[] = [
  { scene: 'alerts-ios-settings', headline: 'Open Settings', line: "Open your iPhone's <b>Settings</b> app, then tap <b>Notifications</b>." },
  { scene: 'alerts-ios-app', headline: 'Find kejar.', line: 'Scroll down the list of apps and tap <b>kejar.</b>' },
  { scene: 'alerts-allow', headline: 'Allow Notifications', line: 'Switch on <b>Allow Notifications</b>, then come back to the game.' },
]

const BROWSER_BLOCKED: Card[] = [
  { scene: 'alerts-address', headline: 'Tap the icon by the address', line: 'At the top, tap the <b>icon left of the web address</b>.' },
  { scene: 'alerts-permissions', headline: 'Open Permissions', line: 'Tap <b>Permissions</b> (or Site settings), then <b>Notifications</b>.' },
  { scene: 'alerts-allow', headline: 'Allow, then reload', line: 'Pick <b>Allow</b>, then <b>reload the page</b>.' },
]

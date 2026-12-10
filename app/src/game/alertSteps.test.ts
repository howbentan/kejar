import { describe, expect, it } from 'vitest'
import { alertSteps } from './alertSteps'

const heads = (s: ReturnType<typeof alertSteps>) => s?.map((c) => c.headline)

describe('alertSteps', () => {
  it('iPhone in Safari: add to the Home Screen, open from the icon, then turn on', () => {
    expect(heads(alertSteps('needs-install', 'ios'))).toEqual(['Tap Share', 'Add to Home Screen', 'Open kejar. from the icon', 'Tap Turn on'])
  })

  it('iPhone, blocked: the Settings app, Notifications, kejar., Allow', () => {
    expect(heads(alertSteps('denied', 'ios'))).toEqual(['Open Settings', 'Find kejar.', 'Allow Notifications'])
  })

  it.each(['android', 'other'] as const)('%s, blocked: the icon by the web address, Permissions, Allow', (platform) => {
    expect(heads(alertSteps('denied', platform))).toEqual(['Tap the icon by the address', 'Open Permissions', 'Allow, then reload'])
  })

  it.each(['ok', 'unsupported'] as const)('%s: no guide, there is nothing to walk through', (support) => {
    expect(alertSteps(support, 'ios')).toBeNull()
  })

  it('every step has its own doodle, and says what to tap in bold', () => {
    for (const steps of [alertSteps('needs-install', 'ios'), alertSteps('denied', 'ios'), alertSteps('denied', 'android')]) {
      for (const s of steps!) {
        expect(s.scene).toMatch(/^alerts-/)
        expect(s.line).toMatch(/<b>.+<\/b>/)
      }
    }
  })
})

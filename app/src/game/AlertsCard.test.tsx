import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const env = vi.hoisted(() => ({ support: 'needs-install' as string }))
vi.mock('./push', () => ({
  currentPushEnv: () => ({}),
  pushSupport: () => env.support,
  subscribe: async () => ({}),
  NotificationsDeniedError: class extends Error {},
}))
vi.mock('./api', () => ({ call: vi.fn() }))
const device = vi.hoisted(() => ({ platform: 'ios' as string }))
vi.mock('./device', () => ({ platformOf: () => device.platform }))
vi.mock('./doodles', () => ({ Scene: ({ id }: { id: string }) => <div data-scene={id} /> }))

import AlertsCard from './AlertsCard'
import { testView } from '../screens/testView'

beforeEach(() => {
  env.support = 'needs-install'
  device.platform = 'ios'
  localStorage.setItem('kejar.alertsGuideSeen', '1')
})
afterEach(() => {
  cleanup()
  localStorage.clear()
})

describe('AlertsCard', () => {
  it('in Safari on an iPhone, shows how to add kejar. to the Home Screen so alerts can reach it', () => {
    const view = testView()
    render(<AlertsCard code="ABC234" view={{ ...view, settings: { ...view.settings, checkinMode: 'push' }, me: { ...view.me, push: null } }} />)
    const steps = screen.getAllByRole('listitem').map((li) => li.textContent)
    expect(steps).toEqual(['Tap Share', 'Add to Home Screen', 'Open kejar. from the icon', 'Tap Turn on'])
  })
})

// The doodled guide (owner, 2026-12-10): people didn't know how to turn alerts on without one.
describe('AlertsCard guide', () => {
  const pushView = () => {
    const view = testView()
    return { ...view, settings: { ...view.settings, checkinMode: 'push' as const }, me: { ...view.me, push: null } }
  }

  it('Show me how opens the guide for this phone, one doodled step at a time', () => {
    render(<AlertsCard code="ABC234" view={pushView()} />)
    fireEvent.click(screen.getByRole('button', { name: 'Show me how' }))
    const guide = screen.getByRole('dialog', { name: 'How to turn on alerts' })
    expect(guide).toHaveTextContent('Tap Share')
    expect(guide.querySelector('[data-scene="alerts-share"]')).not.toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'Next step' }))
    expect(guide).toHaveTextContent('Add to Home Screen')
    fireEvent.click(screen.getByRole('button', { name: 'Previous step' }))
    expect(guide).toHaveTextContent('Tap Share')
  })

  it('the last step closes with Got it', () => {
    env.support = 'denied'
    device.platform = 'android'
    render(<AlertsCard code="ABC234" view={pushView()} />)
    fireEvent.click(screen.getByRole('button', { name: 'Show me how' }))
    fireEvent.click(screen.getByRole('button', { name: 'Next step' }))
    fireEvent.click(screen.getByRole('button', { name: 'Next step' }))
    expect(screen.getByRole('dialog')).toHaveTextContent('Allow, then reload')
    fireEvent.click(screen.getByRole('button', { name: 'Got it' }))
    expect(screen.queryByRole('dialog')).toBeNull()
  })

  it('opens on its own the first time this phone sees the card, and only then', () => {
    localStorage.removeItem('kejar.alertsGuideSeen')
    render(<AlertsCard code="ABC234" view={pushView()} />)
    expect(screen.getByRole('dialog', { name: 'How to turn on alerts' })).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Close' }))
    cleanup()
    render(<AlertsCard code="ABC234" view={pushView()} />)
    expect(screen.queryByRole('dialog')).toBeNull()
  })

  it.each(['ok', 'unsupported'])('%s: no guide button', (support) => {
    env.support = support
    render(<AlertsCard code="ABC234" view={pushView()} />)
    expect(screen.queryByRole('button', { name: 'Show me how' })).toBeNull()
  })
})

// Comic kit (owner, 2026-12-12): the full card once, then a small "turn on alerts" chip everywhere after.
describe('AlertsCard chip', () => {
  const pushView = () => {
    const view = testView()
    return { ...view, settings: { ...view.settings, checkinMode: 'push' as const }, me: { ...view.me, push: null } }
  }

  it('shows the full card the first time, then only the chip', () => {
    render(<AlertsCard code="ABC234" view={pushView()} />)
    expect(screen.getByText('Turn on check-in alerts')).toBeInTheDocument()
    cleanup()
    render(<AlertsCard code="ABC234" view={pushView()} />)
    expect(screen.queryByText('Turn on check-in alerts')).toBeNull()
    expect(screen.getByRole('button', { name: 'Turn on alerts' })).toBeInTheDocument()
  })

  it('the chip opens the doodled guide when alerts need setting up', () => {
    localStorage.setItem('kejar.alertsCardSeen', '1')
    env.support = 'denied'
    device.platform = 'android'
    render(<AlertsCard code="ABC234" view={pushView()} />)
    fireEvent.click(screen.getByRole('button', { name: 'Turn on alerts' }))
    expect(screen.getByRole('dialog', { name: 'How to turn on alerts' })).toBeInTheDocument()
  })

  it('the chip asks the phone straight away when it can', async () => {
    localStorage.setItem('kejar.alertsCardSeen', '1')
    env.support = 'ok'
    const onDone = vi.fn()
    render(<AlertsCard code="ABC234" view={pushView()} onDone={onDone} />)
    fireEvent.click(screen.getByRole('button', { name: 'Turn on alerts' }))
    await vi.waitFor(() => expect(onDone).toHaveBeenCalled())
  })

  it('on a browser with no alerts, the chip opens the short note', () => {
    localStorage.setItem('kejar.alertsCardSeen', '1')
    env.support = 'unsupported'
    render(<AlertsCard code="ABC234" view={pushView()} />)
    fireEvent.click(screen.getByRole('button', { name: 'Turn on alerts' }))
    expect(screen.getByText('No alerts on this browser. Keep the page open.')).toBeInTheDocument()
  })
})

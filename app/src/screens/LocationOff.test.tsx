import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'

vi.mock('../game/useWakeLock', () => ({ useWakeLock: vi.fn() }))
vi.mock('../game/Map', () => ({ default: () => null }))
vi.mock('../game/Scanner', () => ({ default: () => null }))
vi.mock('../game/api', () => ({ call: vi.fn(async () => ({})), ApiError: class extends Error {} }))
vi.mock('../game/here', () => ({ currentCoords: async () => ({ lat: 3.1, lng: 101.1, accuracy_m: 8 }) }))
vi.mock('../game/push', () => ({
  subscribe: vi.fn(),
  pushSupport: () => 'ok',
  currentPushEnv: () => ({}),
  NotificationsDeniedError: class extends Error {},
}))

import ChaserChase from './ChaserChase'
import Hide from './Hide'
import HouseArrest from './HouseArrest'
import { testView } from './testView'

afterEach(cleanup)

// A blocked location used to warn only on the Dikejar chase screen: a hiding player, a Kejar or a runner under house
// arrest saw nothing, though their location is being sent (or should be) on every one of those screens.
const hiding = (role: 'runner' | 'chaser') => {
  const base = testView()
  return testView({ phase: 'hiding', me: { ...base.me, role } })
}
const chasing = () => {
  const base = testView()
  return testView({ me: { ...base.me, id: 'c1', name: 'Ben', role: 'chaser', tag_id: null } })
}
const arrested = testView({ arrest: { endsAt: 231_000, center: { lat: 3.1, lng: 101.1 }, openBy: null } })

describe('location is off', () => {
  it.each([
    ['a hiding Dikejar', () => render(<Hide code="ABC234" view={hiding('runner')} locationOff />)],
    ['a hiding Kejar', () => render(<Hide code="ABC234" view={hiding('chaser')} locationOff />)],
    ['a chasing Kejar', () => render(<ChaserChase code="ABC234" view={chasing()} refresh={() => {}} locationOff />)],
    ['a Dikejar under house arrest', () => render(<HouseArrest code="ABC234" view={arrested} locationOff />)],
  ])('%s is told, and can close it', (_who, draw) => {
    draw()
    expect(screen.getByRole('alert')).toHaveTextContent(/Location is off/)
    fireEvent.click(screen.getByRole('button', { name: 'Hide the location warning' }))
    expect(screen.queryByText(/Location is off/)).toBeNull()
  })

  it.each([
    ['Hide', () => render(<Hide code="ABC234" view={hiding('runner')} />)],
    ['ChaserChase', () => render(<ChaserChase code="ABC234" view={chasing()} refresh={() => {}} />)],
    ['HouseArrest', () => render(<HouseArrest code="ABC234" view={arrested} />)],
  ])('%s shows nothing while location works', (_s, draw) => {
    draw()
    expect(screen.queryByText(/Location is off/)).toBeNull()
  })
})

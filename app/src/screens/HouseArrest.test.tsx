import { act, cleanup, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const call = vi.hoisted(() => vi.fn(async () => ({})))
const mapProps = vi.hoisted(() => ({ last: null as Record<string, unknown> | null }))
const wake = vi.hoisted(() => vi.fn())
vi.mock('../game/api', () => ({ call, ApiError: class extends Error {} }))
vi.mock('../game/Map', () => ({
  default: (p: Record<string, unknown>) => {
    mapProps.last = p
    return null
  },
}))
vi.mock('../game/here', () => ({ currentCoords: async () => ({ lat: 3.1, lng: 101.1, accuracy_m: 8 }) }))
vi.mock('../game/useWakeLock', () => ({ useWakeLock: wake }))
import HouseArrest, { ARREST_PING_MS } from './HouseArrest'
import { testView } from './testView'

beforeEach(() => {
  localStorage.setItem('kejar.game.ABC234', JSON.stringify({ token: 't1' }))
  call.mockClear()
  wake.mockClear()
  // Fake timers and a fixed Date.now: the countdowns tick off `useServerNow`'s 1 s interval, so a slow run on real
  // timers could shift the value under an assertion.
  vi.useFakeTimers({ now: 5_000_000 })
})
afterEach(() => {
  cleanup()
  localStorage.clear()
  vi.useRealTimers()
})

const centre = { lat: 3.1, lng: 101.1 }
// testView's clock is at 100 000 ms.
const running = testView({ arrest: { endsAt: 231_000, center: centre, openBy: null, firedAt: new Date(0).toISOString() } })
const waiting = testView({ arrest: { endsAt: null, center: null, openBy: 148_000, firedAt: new Date(0).toISOString() } })

describe('HouseArrest (new power-ups §6.2)', () => {
  it('shows the big countdown, one line, and the one rule; no feed', () => {
    const { container } = render(<HouseArrest code="ABC234" view={running} />)
    expect(screen.getByText('2:11')).toBeInTheDocument()
    expect(screen.getByText("stay inside. then you're free.")).toBeInTheDocument()
    expect(screen.getByText('step out or lose gps = penjara')).toBeInTheDocument()
    expect(screen.queryByText('Keep Kejar open.')).toBeNull()
    expect(container.querySelector('.feed')).toBeNull()
  })

  it('the ring round the countdown shows the time left', () => {
    const { container } = render(<HouseArrest code="ABC234" view={running} />)
    // 131 s of 156 s left.
    expect(container.querySelector('.arrest-ring')).toHaveAttribute('data-left', (131 / 156).toFixed(3))
  })

  it('a bar says how far I am from the edge of the circle', () => {
    // About 11 m north of the centre: 15 m to the edge.
    const me = { id: 'r1', kind: 'me' as const, lat: 3.1001, lng: 101.1, at: '', revealedBy: null }
    render(<HouseArrest code="ABC234" view={{ ...running, dots: [me] }} />)
    expect(screen.getByText('15 m to the edge')).toBeInTheDocument()
  })

  it('draws the 26 m circle on the map with my own dot', () => {
    const me = { id: 'r1', kind: 'me' as const, lat: 3.1001, lng: 101.1, at: '', revealedBy: null }
    render(<HouseArrest code="ABC234" view={{ ...running, dots: [me] }} />)
    expect(mapProps.last?.circle).toEqual({ ...centre, radiusM: 26 })
    expect(mapProps.last?.dots).toEqual([me])
  })

  it('the countdown holds still while paused', () => {
    render(<HouseArrest code="ABC234" view={{ ...running, paused: true }} />)
    act(() => vi.advanceTimersByTime(5_000))
    expect(screen.getByText('2:11')).toBeInTheDocument()
  })

  it('waiting: asks them to open Kejar, with the seconds left, and no circle yet', () => {
    render(<HouseArrest code="ABC234" view={waiting} />)
    expect(screen.getByRole('heading', { name: 'Open Kejar to start house arrest' })).toBeInTheDocument()
    expect(screen.getByText('48 s')).toBeInTheDocument()
    expect(mapProps.last?.circle ?? null).toBeNull()
  })

  it('keeps the screen awake and sends a fresh fix straight away, then every few seconds', async () => {
    render(<HouseArrest code="ABC234" view={waiting} />)
    expect(wake).toHaveBeenCalledWith(true)
    await act(async () => {})
    expect(call).toHaveBeenCalledWith('location', { code: 'ABC234', token: 't1', lat: 3.1, lng: 101.1, accuracy_m: 8 })
    const first = call.mock.calls.length
    await act(async () => vi.advanceTimersByTime(ARREST_PING_MS))
    expect(call.mock.calls.length).toBeGreaterThan(first)
  })

  it('both countdowns tick with the clock', () => {
    const { rerender } = render(<HouseArrest code="ABC234" view={running} />)
    act(() => vi.advanceTimersByTime(5_000))
    expect(screen.getByText('2:06')).toBeInTheDocument()
    rerender(<HouseArrest code="ABC234" view={{ ...waiting, now: 100_001 }} />)
    expect(screen.getByText('48 s')).toBeInTheDocument()
    act(() => vi.advanceTimersByTime(3_000))
    expect(screen.getByText('45 s')).toBeInTheDocument()
  })

  it('waiting with no deadline leaves the seconds out instead of reading 0 s', () => {
    render(<HouseArrest code="ABC234" view={testView({ arrest: { endsAt: null, center: null, openBy: null, firedAt: new Date(0).toISOString() } })} />)
    expect(screen.getByRole('heading', { name: 'Open Kejar to start house arrest' })).toBeInTheDocument()
    expect(screen.queryByText(/^\d+ s$/)).toBeNull()
  })

  it('released: the Super Ring pop, with the photo, bebas!, and the two lines', () => {
    const { container } = render(<HouseArrest code="ABC234" view={testView()} released />)
    expect(container.querySelector('.rp-pop')).not.toBeNull()
    expect(container.querySelector('.rp-photo img')).not.toBeNull()
    expect(screen.getByText('bebas!')).toBeInTheDocument()
    expect(screen.getByText('house arrest over. lari!')).toBeInTheDocument()
    expect(screen.getByText('super ring spent.')).toBeInTheDocument()
  })
})

import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { MamakState } from '../../shared/views.js'
import { testView } from './testView'

const api = vi.hoisted(() => ({ call: vi.fn() }))
vi.mock('../game/api', () => ({ call: api.call, ApiError: class extends Error {} }))
vi.mock('../game/auth', () => ({ credentials: () => ({ token: 't' }) }))
vi.mock('../game/PinPicker', () => ({
  default: (p: { onPick: (pin: { lat: number; lng: number }, name: string) => void }) => (
    <button type="button" onClick={() => p.onPick({ lat: 3.02, lng: 101 }, 'Pak Abu')}>
      fake pick
    </button>
  ),
}))

import JomMamak from './JomMamak'

const opts = ['Nasi Kandar Pelita', 'Syed Bistro', 'Penang Kayu'].map((name, k) => ({
  id: `node/${k}`,
  name,
  at: { lat: 3.01 + k * 0.001, lng: 101.0 },
  distM: 400 + k * 200,
  walkMin: 6 + k * 3,
  driveMin: 2 + k,
  allDay: k !== 1,
}))
const base: MamakState = { closesAt: 9e12, options: opts, myVote: null, voted: 8, voters: 11, counts: null, locked: null, coming: 11, declined: 0, iDeclined: false }
const show = (m: Partial<MamakState>, isHost = false) =>
  render(<JomMamak code="ABC234" view={testView({ phase: 'ended', mamak: { ...base, ...m } })} isHost={isHost} onClose={() => {}} />)

let assign: ReturnType<typeof vi.fn>
beforeEach(() => {
  api.call.mockReset().mockResolvedValue({ ok: true })
  assign = vi.fn()
  Object.defineProperty(window, 'location', { configurable: true, value: { ...window.location, assign } })
})
afterEach(() => {
  cleanup()
  vi.useRealTimers()
})

describe('JomMamak', () => {
  it('shows "finding mamaks…" while options are null, and asks for them on mount', () => {
    show({ options: null })
    expect(screen.getByText('finding mamaks…')).toBeTruthy()
    expect(api.call).toHaveBeenCalledWith('mamakOptions', { code: 'ABC234', token: 't' })
  })

  it('shows "no mamak nearby" with no options, and the organiser gets "drop a pin"', () => {
    show({ options: [] })
    expect(screen.getByText('no mamak nearby')).toBeTruthy()
    expect(screen.queryByText('drop a pin')).toBeNull()
    cleanup()
    show({ options: [], counts: [] }, true)
    expect(screen.getByText('drop a pin')).toBeTruthy()
  })

  it('tapping a ballot box votes for that mamak, and the X sits in the tapped box', async () => {
    show({})
    fireEvent.click(screen.getByRole('button', { name: 'Vote for Syed Bistro' }))
    await waitFor(() => expect(api.call).toHaveBeenCalledWith('mamakVote', { code: 'ABC234', token: 't', option: 1 }))
    expect(screen.getByRole('button', { name: 'Vote for Syed Bistro' }).getAttribute('aria-pressed')).toBe('true')
    expect(screen.getByRole('button', { name: 'Vote for Penang Kayu' }).getAttribute('aria-pressed')).toBe('false')
  })

  it("your first tap counts at once, before the server's next answer; a changed vote doesn't count twice", async () => {
    show({})
    fireEvent.click(screen.getByRole('button', { name: 'Vote for Syed Bistro' }))
    expect(screen.getByText('dah undi. 9 of 11 voted')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Vote for Penang Kayu' }))
    expect(screen.getByText('dah undi. 9 of 11 voted')).toBeTruthy()
    await waitFor(() => expect(api.call).toHaveBeenCalled())
  })

  it('once the server has your vote, its count is the count', () => {
    show({ myVote: 0, voted: 9 })
    fireEvent.click(screen.getByRole('button', { name: 'Vote for Syed Bistro' }))
    expect(screen.getByText('dah undi. 9 of 11 voted')).toBeTruthy()
  })

  it('after voting it reads "dah undi. 8 of 11 voted"', () => {
    show({ myVote: 0 })
    expect(screen.getByText('dah undi. 8 of 11 voted')).toBeTruthy()
  })

  it('the organiser sees the count and locks the leader, or another row they tap', async () => {
    show({ counts: [2, 5, 1] }, true)
    expect(screen.getByText('5 undi')).toBeTruthy()
    expect(screen.getByRole('button', { name: 'kunci syed bistro!' })).toBeTruthy()
    fireEvent.click(screen.getByText('Penang Kayu'))
    fireEvent.click(screen.getByRole('button', { name: 'kunci penang kayu!' }))
    await waitFor(() => expect(api.call).toHaveBeenCalledWith('mamakLock', { code: 'ABC234', token: 't', option: 2 }))
  })

  it('drop a pin opens the picker and locks the pin', async () => {
    show({ counts: [2, 5, 1] }, true)
    fireEvent.click(screen.getByRole('button', { name: 'drop a pin' }))
    fireEvent.click(screen.getByRole('button', { name: 'fake pick' }))
    await waitFor(() => expect(api.call).toHaveBeenCalledWith('mamakLock', { code: 'ABC234', token: 't', pin: { lat: 3.02, lng: 101 }, name: 'Pak Abu' }))
  })

  it('tells the organiser when locking fails', async () => {
    show({ counts: [2, 5, 1] }, true)
    api.call.mockRejectedValueOnce(new Error('Jom mamak is closed'))
    fireEvent.click(screen.getByRole('button', { name: 'kunci syed bistro!' }))
    expect(await screen.findByRole('alert')).toHaveProperty('textContent', 'Jom mamak is closed')
  })

  it('tells the organiser when locking a dropped pin fails', async () => {
    show({ counts: [2, 5, 1] }, true)
    api.call.mockRejectedValueOnce(new Error('No signal. Try again.'))
    fireEvent.click(screen.getByRole('button', { name: 'drop a pin' }))
    fireEvent.click(screen.getByRole('button', { name: 'fake pick' }))
    expect(await screen.findByRole('alert')).toHaveProperty('textContent', 'No signal. Try again.')
  })

  it('keeps asking for the mamaks every 20 s while none have come', async () => {
    vi.useFakeTimers()
    show({ options: null })
    expect(api.call.mock.calls.filter((c) => c[0] === 'mamakOptions')).toHaveLength(1)
    await vi.advanceTimersByTimeAsync(20_000)
    expect(api.call.mock.calls.filter((c) => c[0] === 'mamakOptions')).toHaveLength(2)
    vi.useRealTimers()
  })

  it('the organiser can drop a pin while the mamaks are still being found', () => {
    show({ options: null }, true)
    expect(screen.getByRole('button', { name: 'drop a pin' })).toBeTruthy()
  })

  it('the organiser can change a locked mamak', () => {
    show({ locked: { name: 'Pelita', at: { lat: 3.13, lng: 101.67 }, distM: 450, allDay: true }, counts: [2, 5, 1] }, true)
    fireEvent.click(screen.getByRole('button', { name: 'change' }))
    expect(screen.getByText('kira undi')).toBeTruthy()
  })

  it("the locked card links to Waze and shows who's coming", () => {
    show({ locked: { name: 'Nasi Kandar Pelita', at: { lat: 3.13, lng: 101.67 }, distM: 450, allDay: true }, coming: 8, declined: 2 })
    expect(screen.getByText('jom!')).toBeTruthy()
    expect(screen.getByRole('link', { name: 'bawa aku ke sana' }).getAttribute('href')).toBe('https://waze.com/ul?ll=3.13,101.67&navigate=yes')
    expect(screen.getByText('8 datang · 2 tak')).toBeTruthy()
  })

  it('"i\'m good" declines and goes home; the organiser just goes home', async () => {
    const locked = { name: 'Pelita', at: { lat: 3.13, lng: 101.67 }, distM: 450, allDay: true }
    show({ locked })
    fireEvent.click(screen.getByRole('button', { name: "i'm good" }))
    await waitFor(() => expect(assign).toHaveBeenCalledWith('/'))
    expect(api.call).toHaveBeenCalledWith('mamakDecline', { code: 'ABC234', token: 't' })
    cleanup()
    api.call.mockClear()
    show({ locked }, true)
    fireEvent.click(screen.getByRole('button', { name: "i'm good" }))
    await waitFor(() => expect(assign).toHaveBeenCalledTimes(2))
    expect(api.call).not.toHaveBeenCalledWith('mamakDecline', expect.anything())
  })
})

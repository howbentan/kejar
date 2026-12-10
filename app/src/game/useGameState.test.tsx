import { act, cleanup, renderHook } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const call = vi.hoisted(() => vi.fn())
vi.mock('./api', () => ({ call, ApiError: class extends Error {} }))

import { useGameState } from './useGameState'

let visibility: DocumentVisibilityState = 'visible'

beforeEach(() => {
  vi.useFakeTimers()
  call.mockReset()
  call.mockResolvedValue({ phase: 'lobby' })
  visibility = 'visible'
  Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => visibility })
  localStorage.setItem('kejar.game.ABC234', JSON.stringify({ token: 't1' }))
})

afterEach(() => {
  cleanup()
  vi.useRealTimers()
  localStorage.clear()
})

const stateCalls = () => call.mock.calls.filter(([action]) => action === 'state')

describe('useGameState', () => {
  it('polls the game state every 3 s with the stored token', async () => {
    renderHook(() => useGameState('ABC234', { sendLocation: 'never' }))
    await act(async () => {})
    expect(stateCalls()).toHaveLength(1)
    expect(stateCalls()[0][1]).toEqual({ code: 'ABC234', token: 't1' })
    // Polls give up sooner than other requests, so a stuck one can't hold the screen for long.
    expect(stateCalls()[0][2]).toBe(10_000)
    await act(async () => {
      await vi.advanceTimersByTimeAsync(6_000)
    })
    expect(stateCalls()).toHaveLength(3)
  })

  it('stops polling while the page is hidden', async () => {
    renderHook(() => useGameState('ABC234', { sendLocation: 'never' }))
    await act(async () => {})
    visibility = 'hidden'
    await act(async () => {
      await vi.advanceTimersByTimeAsync(9_000)
    })
    expect(stateCalls()).toHaveLength(1)
  })

  it('sends a location once when a check-in window opens, even if the phone gave no new fix', async () => {
    let onFix: (p: unknown) => void = () => {}
    Object.defineProperty(navigator, 'geolocation', {
      configurable: true,
      value: {
        watchPosition: (ok: (p: unknown) => void) => ((onFix = ok), 1),
        clearWatch: () => {},
        // The first fix is 30 s old when the window opens, so the phone asks for a fresh one.
        getCurrentPosition: (ok: (p: unknown) => void) => ok({ timestamp: Date.now(), coords: { latitude: 3, longitude: 101, accuracy: 8 } }),
      },
    })
    const alertAt = Date.now() + 30_000
    call.mockImplementation(async (action: string) => (action === 'state' ? { phase: 'chasing', now: Date.now(), nextAlertAt: alertAt } : { ok: true }))
    renderHook(() => useGameState('ABC234', { sendLocation: 'when-open' }))
    await act(async () => {})
    act(() => onFix({ timestamp: Date.now(), coords: { latitude: 3, longitude: 101, accuracy: 8 } }))
    const locationCalls = () => call.mock.calls.filter(([a]) => a === 'location').length
    expect(locationCalls()).toBe(1)
    // The runner stays still: no more fixes. The window opens at +30 s.
    await act(async () => {
      await vi.advanceTimersByTimeAsync(33_000)
    })
    expect(locationCalls()).toBe(2)
    await act(async () => {
      await vi.advanceTimersByTimeAsync(9_000)
    })
    expect(locationCalls()).toBe(2) // once per window
  })

  it('Banjir Kilat: sends a location once when the 30 s in the water runs out, even if the phone gave no new fix', async () => {
    let onFix: (p: unknown) => void = () => {}
    Object.defineProperty(navigator, 'geolocation', {
      configurable: true,
      value: {
        watchPosition: (ok: (p: unknown) => void) => ((onFix = ok), 1),
        clearWatch: () => {},
        getCurrentPosition: (ok: (p: unknown) => void) => ok({ timestamp: Date.now(), coords: { latitude: 3, longitude: 101, accuracy: 8 } }),
      },
    })
    const wetUntil = Date.now() + 30_000
    call.mockImplementation(async (action: string) => (action === 'state' ? { phase: 'chasing', now: Date.now(), wetUntil } : { ok: true }))
    renderHook(() => useGameState('ABC234', { sendLocation: 'when-open' }))
    await act(async () => {})
    act(() => onFix({ timestamp: Date.now(), coords: { latitude: 3, longitude: 101, accuracy: 8 } }))
    const locationCalls = () => call.mock.calls.filter(([a]) => a === 'location').length
    expect(locationCalls()).toBe(1)
    // Standing still in the water: no more fixes. The 30 s runs out at +30 s.
    await act(async () => {
      await vi.advanceTimersByTimeAsync(33_000)
    })
    expect(locationCalls()).toBe(2)
    await act(async () => {
      await vi.advanceTimersByTimeAsync(9_000)
    })
    expect(locationCalls()).toBe(2) // once per run-out
  })

  it('reports location off when the phone refuses or fails to give a position, and clears it on a fix', async () => {
    let onFix: (p: unknown) => void = () => {}
    let onError: (e: unknown) => void = () => {}
    Object.defineProperty(navigator, 'geolocation', {
      configurable: true,
      value: {
        watchPosition: (ok: (p: unknown) => void, bad: (e: unknown) => void) => {
          onFix = ok
          onError = bad
          return 1
        },
        clearWatch: () => {},
      },
    })
    const { result } = renderHook(() => useGameState('ABC234', { sendLocation: 'when-open' }))
    await act(async () => {})
    expect(result.current.locationOff).toBe(false)
    act(() => onError({ code: 1, message: 'denied' }))
    expect(result.current.locationOff).toBe('blocked')
    act(() => onError({ code: 2, message: 'unavailable' }))
    expect(result.current.locationOff).toBe('no-signal')
    act(() => onError({ code: 3, message: 'timeout' }))
    expect(result.current.locationOff).toBe('no-signal')
    act(() => onFix({ coords: { latitude: 3, longitude: 101, accuracy: 8 } }))
    expect(result.current.locationOff).toBe(false)
  })

  // Before: a refused watch was never started again, so a player who turned location on (as the warning says) and
  // came back to the game stayed "off" until they reloaded.
  it('asks for location again when the player comes back to the game after refusing it', async () => {
    const watches: { ok: (p: unknown) => void; bad: (e: unknown) => void }[] = []
    const clearWatch = vi.fn()
    Object.defineProperty(navigator, 'geolocation', {
      configurable: true,
      value: {
        watchPosition: (ok: (p: unknown) => void, bad: (e: unknown) => void) => watches.push({ ok, bad }),
        clearWatch,
      },
    })
    const { result } = renderHook(() => useGameState('ABC234', { sendLocation: 'when-open' }))
    await act(async () => {})
    act(() => watches[0].bad({ code: 1, message: 'denied' }))
    expect(result.current.locationOff).toBe('blocked')
    // Off to the browser's settings and back.
    visibility = 'hidden'
    act(() => void document.dispatchEvent(new Event('visibilitychange')))
    visibility = 'visible'
    await act(async () => void document.dispatchEvent(new Event('visibilitychange')))
    expect(watches).toHaveLength(2)
    expect(clearWatch).toHaveBeenCalledWith(1)
    act(() => watches[1].ok({ coords: { latitude: 3, longitude: 101, accuracy: 8 } }))
    expect(result.current.locationOff).toBe(false)
  })

  it('does not restart a watch that is working when the player comes back', async () => {
    const watchPosition = vi.fn((ok: (p: unknown) => void) => {
      ok({ coords: { latitude: 3, longitude: 101, accuracy: 8 } })
      return 1
    })
    Object.defineProperty(navigator, 'geolocation', { configurable: true, value: { watchPosition, clearWatch: () => {} } })
    renderHook(() => useGameState('ABC234', { sendLocation: 'when-open' }))
    await act(async () => {})
    await act(async () => void document.dispatchEvent(new Event('visibilitychange')))
    expect(watchPosition).toHaveBeenCalledTimes(1)
  })

  // Before: once the game had loaded, failed polls were dropped silently, so a phone without signal kept showing an
  // old game with nothing to say so.
  it('says the phone has no signal once polls have failed for over 10 s, and clears it when one gets through', async () => {
    const { result } = renderHook(() => useGameState('ABC234', { sendLocation: 'never' }))
    await act(async () => {})
    expect(result.current.noSignal).toBe(false)
    // What api.call throws for a request that never got an answer (offline, or timed out).
    call.mockRejectedValue(Object.assign(new Error('No connection. Check your signal.'), { status: 0 }))
    await act(async () => void vi.advanceTimersByTime(9_000))
    expect(result.current.noSignal).toBe(false) // a blip says nothing
    await act(async () => void vi.advanceTimersByTime(3_000))
    expect(result.current.noSignal).toBe(true)
    call.mockResolvedValue({ phase: 'lobby' })
    await act(async () => void vi.advanceTimersByTime(3_000))
    expect(result.current.noSignal).toBe(false)
  })

  it('a limited poll (429) is not "no signal"', async () => {
    const { result } = renderHook(() => useGameState('ABC234', { sendLocation: 'never' }))
    await act(async () => {})
    call.mockRejectedValue(Object.assign(new Error('Too many'), { status: 429 }))
    await act(async () => void vi.advanceTimersByTime(15_000))
    expect(result.current.noSignal).toBe(false)
  })

  it('retries quietly on the next poll when a poll is limited (429)', async () => {
    const limited = Object.assign(new Error('Too many taps. Wait a moment.'), { status: 429 })
    call.mockRejectedValueOnce(limited)
    const { result } = renderHook(() => useGameState('ABC234', { sendLocation: 'never' }))
    await act(async () => {})
    expect(result.current.error).toBeNull()
    await act(async () => {
      await vi.advanceTimersByTimeAsync(3_000)
    })
    expect(stateCalls()).toHaveLength(2)
    expect(result.current.error).toBeNull()
    expect(result.current.view).not.toBeNull()
  })

  it('still shows other poll errors', async () => {
    call.mockRejectedValueOnce(Object.assign(new Error('Something went wrong'), { status: 500 }))
    const { result } = renderHook(() => useGameState('ABC234', { sendLocation: 'never' }))
    await act(async () => {})
    expect(result.current.error).toBe('Something went wrong')
  })

  it('stops polling for good when the server says this phone is no longer in the game (401)', async () => {
    // A phone whose game moved to another phone: its token is dead, and every poll would count as a wrong guess.
    call.mockRejectedValue(Object.assign(new Error('Not in this game'), { status: 401 }))
    const { result } = renderHook(() => useGameState('ABC234', { sendLocation: 'never' }))
    await act(async () => {})
    expect(result.current.error).toBe('Not in this game')
    await act(async () => {
      await vi.advanceTimersByTimeAsync(9_000)
    })
    visibility = 'hidden'
    visibility = 'visible'
    await act(async () => {
      document.dispatchEvent(new Event('visibilitychange'))
    })
    expect(stateCalls()).toHaveLength(1)
  })

  it('skips a poll while the last one is still waiting for an answer', async () => {
    let answer: (v: unknown) => void = () => {}
    call.mockImplementationOnce(() => new Promise((ok) => (answer = ok)))
    renderHook(() => useGameState('ABC234', { sendLocation: 'never' }))
    await act(async () => {})
    await act(async () => {
      await vi.advanceTimersByTimeAsync(9_000)
    })
    expect(stateCalls()).toHaveLength(1)
    await act(async () => {
      answer({ phase: 'lobby' })
    })
    await act(async () => {
      await vi.advanceTimersByTimeAsync(3_000)
    })
    expect(stateCalls()).toHaveLength(2)
  })

  describe('check-in re-send', () => {
    const fixAt = (timestamp: number) => ({ timestamp, coords: { latitude: 3, longitude: 101, accuracy: 8 } })
    const locationCalls = () => call.mock.calls.filter(([a]) => a === 'location')
    const setup = (getCurrentPosition: (ok: (p: unknown) => void, bad: (e: unknown) => void, o: unknown) => void) => {
      let onFix: (p: unknown) => void = () => {}
      Object.defineProperty(navigator, 'geolocation', {
        configurable: true,
        value: { watchPosition: (ok: (p: unknown) => void) => ((onFix = ok), 1), clearWatch: () => {}, getCurrentPosition },
      })
      // The window opens 2 s in, so the second poll (at 3 s) is the first inside it.
      const alertAt = Date.now() + 2_000
      call.mockImplementation(async (action: string) => (action === 'state' ? { phase: 'chasing', now: Date.now(), nextAlertAt: alertAt } : { ok: true }))
      renderHook(() => useGameState('ABC234', { sendLocation: 'when-open' }))
      return (p: unknown) => act(() => onFix(p))
    }

    it('re-sends a last fix that is 5 s old', async () => {
      const getCurrentPosition = vi.fn()
      const deliver = setup(getCurrentPosition)
      await act(async () => {})
      deliver(fixAt(Date.now() - 5_000))
      expect(locationCalls()).toHaveLength(1) // the watch send
      await act(async () => {
        await vi.advanceTimersByTimeAsync(3_000)
      })
      expect(getCurrentPosition).not.toHaveBeenCalled()
      expect(locationCalls()).toHaveLength(2)
    })

    it('asks for a fresh fix when the last one is 3 min old, and sends that', async () => {
      const getCurrentPosition = vi.fn((ok: (p: unknown) => void, _bad?: unknown, _opts?: unknown) => ok({ timestamp: Date.now(), coords: { latitude: 4, longitude: 102, accuracy: 5 } }))
      const deliver = setup(getCurrentPosition)
      await act(async () => {})
      deliver(fixAt(Date.now() - 180_000))
      await act(async () => {
        await vi.advanceTimersByTimeAsync(3_000)
      })
      expect(getCurrentPosition).toHaveBeenCalledTimes(1)
      expect(getCurrentPosition.mock.calls[0][2]).toEqual({ maximumAge: 0, enableHighAccuracy: true, timeout: 15_000 })
      const sent = locationCalls()
      expect(sent).toHaveLength(2)
      expect(sent[1][1]).toMatchObject({ lat: 4, lng: 102, accuracy_m: 5 })
    })

    it('sends nothing and does not throw when the fresh fix fails', async () => {
      const getCurrentPosition = vi.fn((_ok: unknown, bad: (e: unknown) => void) => bad({ code: 3, message: 'timeout' }))
      const deliver = setup(getCurrentPosition)
      await act(async () => {})
      deliver(fixAt(Date.now() - 180_000))
      await act(async () => {
        await vi.advanceTimersByTimeAsync(3_000)
      })
      expect(getCurrentPosition).toHaveBeenCalled()
      expect(locationCalls()).toHaveLength(1) // only the watch send
    })
  })
})

import { act, cleanup, fireEvent, render, renderHook } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { View } from '../../../shared/views.js'
import { testView } from '../../screens/testView'

const reduce = vi.hoisted(() => ({ on: false }))
vi.mock('motion/react', async (orig) => ({ ...(await orig<typeof import('motion/react')>()), useReducedMotion: () => reduce.on }))

import RingIntro, { RING_INTRO_MS, useRingIntro } from './RingIntro'

afterEach(() => {
  reduce.on = false
  cleanup()
  vi.useRealTimers()
  sessionStorage.clear()
})

const arrested = (firedAtMs: number, now = firedAtMs + 1_000): View => {
  const v = testView()
  return { ...v, now, arrest: { endsAt: firedAtMs + 156_000, center: { lat: 3, lng: 101 }, openBy: null, firedAt: new Date(firedAtMs).toISOString() } }
}

describe('useRingIntro (Super Ring, design 2026-12-11)', () => {
  it('plays once when house arrest starts', () => {
    const v = arrested(100_000)
    const { result, rerender } = renderHook(({ view }) => useRingIntro(view), { initialProps: { view: v } })
    expect(result.current.show).toBe(true)
    act(() => result.current.done())
    rerender({ view: { ...v } })
    expect(result.current.show).toBe(false)
  })

  it('plays again for a later catch', () => {
    const { result, rerender } = renderHook(({ view }) => useRingIntro(view), { initialProps: { view: arrested(100_000) } })
    act(() => result.current.done())
    rerender({ view: arrested(500_000) })
    expect(result.current.show).toBe(true)
  })

  it('does not replay after a reload', () => {
    const v = arrested(100_000)
    const first = renderHook(() => useRingIntro(v))
    expect(first.result.current.show).toBe(true)
    first.unmount()
    const second = renderHook(() => useRingIntro(v))
    expect(second.result.current.show).toBe(false)
  })

  it('does not play without house arrest', () => {
    const { result } = renderHook(() => useRingIntro({ ...testView(), arrest: null }))
    expect(result.current.show).toBe(false)
  })
})

describe('RingIntro', () => {
  it('ends on its own and on a tap', () => {
    vi.useFakeTimers()
    const onDone = vi.fn()
    render(<RingIntro onDone={onDone} />)
    act(() => void vi.advanceTimersByTime(RING_INTRO_MS - 1))
    expect(onDone).not.toHaveBeenCalled()
    act(() => void vi.advanceTimersByTime(1))
    expect(onDone).toHaveBeenCalledTimes(1)
    cleanup()
    const early = vi.fn()
    const { getByRole } = render(<RingIntro onDone={early} />)
    fireEvent.click(getByRole('status', { name: 'Super Ring! House arrest.' }))
    expect(early).toHaveBeenCalledTimes(1)
  })

  it('lands on the float: centred on the house arrest ring on screen (design G4)', () => {
    const box = document.createElement('div')
    box.className = 'arrest-ringmap'
    box.getBoundingClientRect = () => ({ left: 25, top: 300, width: 340, height: 260, right: 365, bottom: 560, x: 25, y: 300, toJSON: () => ({}) })
    document.body.appendChild(box)
    try {
      const { container } = render(<RingIntro onDone={() => undefined} />)
      const el = container.querySelector('.ring-intro') as HTMLElement
      expect(el.style.getPropertyValue('--ri-x')).toBe('195px')
      expect(el.style.getPropertyValue('--ri-y')).toBe('420px')
    } finally {
      box.remove()
    }
  })

  it('reduced motion skips it', () => {
    reduce.on = true
    const onDone = vi.fn()
    render(<RingIntro onDone={onDone} />)
    expect(onDone).toHaveBeenCalledTimes(1)
  })
})

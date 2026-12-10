import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const reduce = vi.hoisted(() => ({ on: false }))
vi.mock('motion/react', async (orig) => ({ ...(await orig<typeof import('motion/react')>()), useReducedMotion: () => reduce.on }))

const giggle = vi.hoisted(() => vi.fn())
vi.mock('./sounds', async (orig) => ({ ...(await orig<typeof import('./sounds')>()), playGiggle: giggle }))

import { dipFor } from './LuckyDip'
import TupperwareTakeover, { DONE_AT_MS, FLIP_AT_MS, TAKEOVER_MS } from './TupperwareTakeover'

const vibrate = vi.fn()
beforeEach(() => {
  vi.useFakeTimers()
  Object.defineProperty(navigator, 'vibrate', { value: vibrate, configurable: true })
})
afterEach(() => {
  cleanup()
  vi.useRealTimers()
  vibrate.mockReset()
  reduce.on = false
})

const wait = (ms: number) => act(() => void vi.advanceTimersByTime(ms))
const root = (c: HTMLElement) => c.querySelector('.to') as HTMLElement

describe('the Tupperware unlock', () => {
  it('a good slip scan opens the takeover, for every legendary, before any other moment', () => {
    for (const kind of ['dato', 'ring', 'hijau', 'bomoh'] as const) {
      const { container } = render(<>{dipFor('KEJAR:SLIP:x', { ok: true, kind, slip: true }, 5, () => {})}</>)
      expect(root(container)).toHaveClass(`leg-${kind}`)
      // Not Dato Seri's stash reveal, even for Dato Seri.
      expect(screen.queryByRole('heading', { name: 'Dato Seri.' })).toBeNull()
      cleanup()
    }
  })

  it('a refused slip scan has no moment', () => {
    expect(dipFor('KEJAR:SLIP:x', { ok: false, reason: 'wrong' }, 5, () => {})).toBeNull()
  })

  it('the box, the face-down card in its colour, then the flip to its front; no words and no button', () => {
    const onDone = vi.fn()
    const { container } = render(<>{dipFor('KEJAR:SLIP:x', { ok: true, kind: 'ring', slip: true }, 5, onDone)}</>)
    expect(container.querySelector('.to-tub .tw-lid.open')).not.toBeNull()
    expect(screen.getByLabelText('Face-down card')).toHaveClass('big')
    expect(container.querySelector('.face-front .power-card.legendary.ring')).not.toBeNull()
    expect(screen.queryByText('TUPPERWARE OPENED')).toBeNull()
    expect(screen.queryByText('Tap to skip')).toBeNull()
    wait(TAKEOVER_MS)
    expect(root(container)).toHaveClass('to-end')
    expect(screen.queryByRole('button', { name: 'Keep it' })).toBeNull()
    expect(screen.queryByRole('button', { name: "It's working!" })).toBeNull()
    expect(container.querySelector('.to-sub')).toBeNull()
  })

  it('saves itself into the slot a moment after the flip, for every legendary', () => {
    for (const kind of ['dato', 'ring', 'hijau', 'bomoh'] as const) {
      const onDone = vi.fn()
      render(<TupperwareTakeover kind={kind} onDone={onDone} />)
      wait(DONE_AT_MS - 1)
      expect(onDone).not.toHaveBeenCalled()
      wait(1)
      expect(onDone).toHaveBeenCalledTimes(1)
      cleanup()
    }
  })

  it('a tap before the end jumps to the end; a tap at the end closes it', () => {
    const onDone = vi.fn()
    const { container } = render(<TupperwareTakeover kind="hijau" onDone={onDone} />)
    wait(500)
    fireEvent.click(root(container))
    expect(root(container)).toHaveClass('to-end')
    expect(onDone).not.toHaveBeenCalled()
    fireEvent.click(root(container))
    expect(onDone).toHaveBeenCalledTimes(1)
    wait(DONE_AT_MS)
    expect(onDone).toHaveBeenCalledTimes(1)
  })

  it('buzzes once, at the flip', () => {
    render(<TupperwareTakeover kind="bomoh" onDone={() => {}} />)
    wait(FLIP_AT_MS - 1)
    expect(vibrate).not.toHaveBeenCalled()
    wait(1)
    expect(vibrate).toHaveBeenCalledTimes(1)
    expect(vibrate).toHaveBeenCalledWith([400, 80, 400])
    wait(TAKEOVER_MS)
    expect(vibrate).toHaveBeenCalledTimes(1)
  })

  it('a skip before the flip still buzzes once, as the front shows', () => {
    const { container } = render(<TupperwareTakeover kind="ring" onDone={() => {}} />)
    fireEvent.click(root(container))
    expect(vibrate).toHaveBeenCalledTimes(1)
    wait(TAKEOVER_MS)
    expect(vibrate).toHaveBeenCalledTimes(1)
  })

  it('reduced motion: no shake or flip, the front shows at once', () => {
    reduce.on = true
    const { container } = render(<TupperwareTakeover kind="bomoh" onDone={() => {}} />)
    expect(root(container)).toHaveClass('to-end')
    expect(container.querySelector('.face-front .power-card.legendary.bomoh')).not.toBeNull()
  })
})

describe("Pontianak's unlock", () => {
  it('giggles once at the flip for Pontianak, never for another legendary', () => {
    giggle.mockReset()
    render(<TupperwareTakeover kind="hijau" onDone={() => {}} />)
    wait(FLIP_AT_MS + 10)
    expect(giggle).not.toHaveBeenCalled()
    cleanup()
    render(<TupperwareTakeover kind="bomoh" onDone={() => {}} />)
    wait(FLIP_AT_MS + 10)
    expect(giggle).toHaveBeenCalledTimes(1)
  })
})

import { act, cleanup, fireEvent, render, renderHook, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'

const reduce = vi.hoisted(() => ({ on: false }))
vi.mock('motion/react', async (orig) => ({ ...(await orig<typeof import('motion/react')>()), useReducedMotion: () => reduce.on }))
import { jailbreakText, type FeedItem } from '../../../shared/views.js'
import type { View } from '../../../shared/views.js'
import { testView } from '../../screens/testView'
import JailbreakPop, { POP_AT_MS } from './JailbreakPop'
import SettlePop, { settleFreedFrom, useSettlePop } from './SettlePop'

afterEach(() => {
  reduce.on = false
  cleanup()
  vi.useRealTimers()
  sessionStorage.clear()
})

describe('JailbreakPop', () => {
  it('rescue: the key flies to a shut gate, which opens at the pop, then the stamp', () => {
    vi.useFakeTimers()
    const { container } = render(<JailbreakPop kind="rescue" word="lepas!" />)
    expect(container.querySelector('.jb-key')).not.toBeNull()
    expect(container.querySelector('.jb-card')).toBeNull()
    expect(container.querySelector('.pgate.closed')).not.toBeNull()
    act(() => void vi.advanceTimersByTime(POP_AT_MS))
    expect(container.querySelector('.pgate.open')).not.toBeNull()
    expect(screen.getByText('lepas!')).toHaveClass('jb-stamp')
    expect(screen.getByText('lepas!')).not.toHaveClass('jb-stamp-settle')
  })

  it("settle: Dato Seri's card flies instead, the note flutters off, and the stamp is legendary yellow", () => {
    const { container } = render(<JailbreakPop kind="settle" word="settled!" />)
    expect(container.querySelector('.jb-card')).not.toBeNull()
    expect(container.querySelector('.jb-key')).toBeNull()
    expect(container.querySelector('.jb-note')).not.toBeNull()
    expect(screen.getByText('settled!')).toHaveClass('jb-stamp', 'jb-stamp-settle')
  })

  it('settle pop shows the Dato Seri sticker and its rays', () => {
    const { container } = render(<JailbreakPop kind="settle" word="settled!" />)
    expect(container.querySelector('.jb-dato svg')).not.toBeNull()
    expect(container.querySelector('.jb-rays')).not.toBeNull()
  })

  it('rescue pop has no Dato Seri sticker', () => {
    const { container } = render(<JailbreakPop kind="rescue" word="lepas!" />)
    expect(container.querySelector('.jb-dato')).toBeNull()
  })

  it('reduced motion still shows the sticker, sat as the seal', () => {
    reduce.on = true
    const { container } = render(<JailbreakPop kind="settle" word="settled!" />)
    expect(container.querySelector('.jb-dato')).toHaveClass('jb-dato-seal')
  })

  it('throws out bits at the pop', () => {
    const { container } = render(<JailbreakPop kind="rescue" word="jailbreak!" />)
    expect(container.querySelectorAll('.jb-bit').length).toBeGreaterThanOrEqual(12)
  })
})

const line = (text: string, at: number): FeedItem => ({ at: new Date(at).toISOString(), text, means: null, act: false, label: 'FREE' })
const SETTLED = (n: number) => `Something legendary freed ${n} Dikejar!`

describe('settleFreedFrom: was this freeing Settle?', () => {
  const freedAt = new Date(100_000).toISOString()
  it("yes, when Settle's line is at the same moment", () => {
    expect(settleFreedFrom(testView({ feed: [line(SETTLED(3), 100_300)] }), freedAt)).toEqual({ at: freedAt, freed: 3 })
  })
  it('no, for a jailbreak (that is the rescue ending)', () => {
    expect(settleFreedFrom(testView({ feed: [line(jailbreakText(2), 100_300)] }), freedAt)).toBeNull()
  })
  it('no, for an older Settle', () => {
    expect(settleFreedFrom(testView({ feed: [line(SETTLED(2), 40_000)] }), freedAt)).toBeNull()
  })
})

describe('useSettlePop', () => {
  const jailed = (): View => {
    const v = testView({ feed: [] })
    return { ...v, now: 99_000, me: { ...v.me, role: 'runner', jailed: true, freed_at: null } }
  }
  const freed = (): View => {
    const v = jailed()
    return { ...v, now: 100_500, feed: [line(SETTLED(2), 100_100)], me: { ...v.me, jailed: false, freed_at: new Date(100_000).toISOString() } }
  }

  it('plays once when Settle frees this runner, and not again for the same freeing', () => {
    const { result, rerender } = renderHook(({ view }) => useSettlePop(view), { initialProps: { view: jailed() } })
    expect(result.current.pop).toBeNull()
    rerender({ view: freed() })
    expect(result.current.pop).toMatchObject({ freed: 2 })
    act(() => result.current.done())
    rerender({ view: { ...freed(), now: 103_000 } })
    expect(result.current.pop).toBeNull()
  })

  it('not for a freeing that was a rescue', () => {
    const { result, rerender } = renderHook(({ view }) => useSettlePop(view), { initialProps: { view: jailed() } })
    rerender({ view: { ...freed(), feed: [line(jailbreakText(2), 100_100)] } })
    expect(result.current.pop).toBeNull()
  })
})

describe('SettlePop', () => {
  it('settled!, duit kopi and the head start; a tap ends it', () => {
    const done = vi.fn()
    render(<SettlePop onDone={done} />)
    expect(screen.getByText('settled!')).toBeInTheDocument()
    expect(screen.getByText('Duit kopi sampai.')).toBeInTheDocument()
    expect(screen.getByText('Run. 10 s head start: nobody can catch you yet.')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('status'))
    expect(done).toHaveBeenCalled()
  })

  it('ends by itself', () => {
    vi.useFakeTimers()
    const done = vi.fn()
    render(<SettlePop onDone={done} />)
    act(() => void vi.advanceTimersByTime(5_000))
    expect(done).toHaveBeenCalled()
  })
})

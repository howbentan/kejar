import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import PaintMakCik from './PaintMakCik'

afterEach(() => {
  cleanup()
  vi.useRealTimers()
})

/** Renders her on a 100×100 box at the page's top left, so client coordinates are viewBox percentages. */
function setup(disabled = false) {
  const onSafe = vi.fn()
  const utils = render(<PaintMakCik disabled={disabled} onSafe={onSafe} />)
  const svg = utils.container.querySelector('svg.paint-mak') as SVGSVGElement
  svg.getBoundingClientRect = () => ({ left: 0, top: 0, right: 100, bottom: 100, width: 100, height: 100, x: 0, y: 0, toJSON: () => ({}) }) as DOMRect
  return { ...utils, svg, onSafe }
}

/** One finger stroke across the box at height `y` (0..100). */
function row(svg: Element, y: number) {
  fireEvent.pointerDown(svg, { clientX: 0, clientY: y, pointerId: 1 })
  for (let x = 10; x <= 100; x += 10) fireEvent.pointerMove(svg, { clientX: x, clientY: y, pointerId: 1 })
  fireEvent.pointerUp(svg, { clientX: 100, clientY: y, pointerId: 1 })
}

const bar = () => Number(screen.getByRole('progressbar').getAttribute('aria-valuenow'))

describe('PaintMakCik (paint your mum green, design 2026-12-11)', () => {
  it('scribbling over her fills the bar and calls onSafe once', () => {
    const { svg, onSafe } = setup()
    for (const y of [8, 24, 40, 56, 72, 88, 96]) row(svg, y)
    expect(onSafe).toHaveBeenCalledTimes(1)
    expect(bar()).toBeGreaterThanOrEqual(75)
    row(svg, 50)
    expect(onSafe).toHaveBeenCalledTimes(1)
  })

  it("a light scribble isn't enough", () => {
    const { svg, onSafe } = setup()
    row(svg, 50)
    expect(onSafe).not.toHaveBeenCalled()
    expect(bar()).toBeGreaterThan(0)
  })

  it('disabled ignores touches', () => {
    const { svg, onSafe } = setup(true)
    for (const y of [8, 24, 40, 56, 72, 88, 96]) row(svg, y)
    expect(onSafe).not.toHaveBeenCalled()
    expect(bar()).toBe(0)
  })

  it('the hint hand hides on first touch', () => {
    const { container, svg } = setup()
    expect(container.querySelector('.paint-hint')).not.toBeNull()
    fireEvent.pointerDown(svg, { clientX: 50, clientY: 50, pointerId: 1 })
    expect(container.querySelector('.paint-hint')).toBeNull()
  })

  it('screen-reader fallback', () => {
    vi.useFakeTimers()
    const { onSafe } = setup()
    const sr = screen.getByRole('button', { name: 'Paint her green (hold for 1.5 seconds)' })
    expect(sr).toHaveClass('sr-only')
    fireEvent.pointerDown(sr)
    act(() => void vi.advanceTimersByTime(1000))
    fireEvent.pointerUp(sr)
    act(() => void vi.advanceTimersByTime(1000))
    expect(onSafe).not.toHaveBeenCalled()
    fireEvent.pointerDown(sr)
    act(() => void vi.advanceTimersByTime(1500))
    expect(onSafe).toHaveBeenCalledTimes(1)
  })
})

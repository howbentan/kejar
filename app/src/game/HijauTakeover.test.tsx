import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { testView } from '../screens/testView'
import HijauTakeover, { SAFE_MS } from './HijauTakeover'

const SAFE_LINE = 'You touched green. The Kejar can see where you tapped.'

// Fake timers and a fixed Date.now for every test: the countdown ticks off `useServerNow`'s 1 s interval, so a slow
// run on real timers could shift the value under an assertion.
beforeEach(() => {
  vi.useFakeTimers({ now: 5_000_000 })
})
afterEach(() => {
  cleanup()
  vi.useRealTimers()
})

// testView's clock is at 100 000 ms.
const running = (over: Partial<NonNullable<ReturnType<typeof testView>['hijau']>> = {}) =>
  testView({ hijau: { claimedAt: 90_000, startsAt: 90_000, deadline: 110_000, tapped: false, ...over } })

/** Scribbles her all over (the paint screen's svg, on a 100×100 box) until she's past the line. */
function paintGreen() {
  const svg = document.querySelector('svg.paint-mak') as SVGSVGElement
  svg.getBoundingClientRect = () => ({ left: 0, top: 0, right: 100, bottom: 100, width: 100, height: 100, x: 0, y: 0, toJSON: () => ({}) }) as DOMRect
  for (const y of [8, 24, 40, 56, 72, 88, 96]) {
    fireEvent.pointerDown(svg, { clientX: 0, clientY: y, pointerId: 1 })
    for (let x = 10; x <= 100; x += 10) fireEvent.pointerMove(svg, { clientX: x, clientY: y, pointerId: 1 })
    fireEvent.pointerUp(svg, { clientX: 100, clientY: y, pointerId: 1 })
  }
}
const bar = () => Number(screen.getByRole('progressbar').getAttribute('aria-valuenow'))
const srButton = () => screen.getByRole('button', { name: 'Paint her green' })

describe('HijauTakeover (new power-ups §6.3, tap screen A)', () => {
  it('paint her green: the white mak cik, the bar with its line, the time and the one rule', () => {
    const { container } = render(<HijauTakeover view={running()} onTap={vi.fn()} />)
    expect(screen.getByRole('alertdialog', { name: 'Mak kau hijau!' })).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'mak kau hijau!' })).toBeInTheDocument()
    expect(screen.getByText('paint her green!')).toBeInTheDocument()
    expect(container.querySelector('svg.paint-mak')).not.toBeNull()
    expect(bar()).toBe(0)
    expect(screen.getByText('0:10')).toBeInTheDocument()
    expect(screen.getByText('safe at the line')).toBeInTheDocument()
    expect(screen.getByText('miss it = penjara')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Tap the green' })).toBeNull()
    expect(container.querySelector('.hijau-splat, .hijau-leaf')).toBeNull()
  })

  it('paint reaching the line sends the tap', async () => {
    const onTap = vi.fn(async () => ({ ok: true as const }))
    render(<HijauTakeover view={running()} onTap={onTap} />)
    await act(async () => paintGreen())
    expect(onTap).toHaveBeenCalledTimes(1)
  })

  it('a failed send retries without wiping the paint', async () => {
    const onTap = vi.fn().mockRejectedValueOnce(new Error('offline')).mockResolvedValueOnce({ ok: true })
    render(<HijauTakeover view={running()} onTap={onTap} />)
    await act(async () => paintGreen())
    const painted = bar()
    expect(painted).toBeGreaterThanOrEqual(75)
    await act(async () => vi.advanceTimersByTime(1_000))
    expect(bar()).toBe(painted)
    await act(async () => vi.advanceTimersByTime(1_000))
    expect(onTap).toHaveBeenCalledTimes(2)
    expect(screen.getByText(SAFE_LINE)).toBeInTheDocument()
  })

  it('pause keeps the paint', () => {
    const { rerender } = render(<HijauTakeover view={running()} onTap={vi.fn(() => new Promise<never>(() => {}))} />)
    const svg = document.querySelector('svg.paint-mak') as SVGSVGElement
    svg.getBoundingClientRect = () => ({ left: 0, top: 0, right: 100, bottom: 100, width: 100, height: 100, x: 0, y: 0, toJSON: () => ({}) }) as DOMRect
    fireEvent.pointerDown(svg, { clientX: 0, clientY: 50, pointerId: 1 })
    fireEvent.pointerMove(svg, { clientX: 100, clientY: 50, pointerId: 1 })
    fireEvent.pointerUp(svg, { clientX: 100, clientY: 50, pointerId: 1 })
    const painted = bar()
    expect(painted).toBeGreaterThan(0)
    rerender(<HijauTakeover view={{ ...running(), paused: true }} onTap={vi.fn()} />)
    act(() => vi.advanceTimersByTime(5_000))
    expect(bar()).toBe(painted)
    expect(screen.getByText('0:10')).toBeInTheDocument()
  })

  it('shows nothing with no Mak Kau Hijau, before it starts, or once tapped', () => {
    const { container, rerender } = render(<HijauTakeover view={testView()} onTap={vi.fn()} />)
    expect(container).toBeEmptyDOMElement()
    rerender(<HijauTakeover view={running({ startsAt: 120_000 })} onTap={vi.fn()} />)
    expect(container).toBeEmptyDOMElement()
    rerender(<HijauTakeover view={running({ tapped: true })} onTap={vi.fn()} />)
    expect(container).toBeEmptyDOMElement()
  })

  it('a tap calls touchGreen once, waits while it is in flight, says Safe, then hides', async () => {
    let resolve: (r: { ok: true }) => void = () => {}
    const onTap = vi.fn(() => new Promise<{ ok: true }>((r) => (resolve = r)))
    const { container, rerender } = render(<HijauTakeover view={running()} onTap={onTap} />)
    paintGreen()
    paintGreen()
    expect(onTap).toHaveBeenCalledTimes(1)
    expect(srButton()).toBeDisabled()
    await act(async () => resolve({ ok: true }))
    expect(screen.getByText(SAFE_LINE)).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'safe!' })).toBeInTheDocument()
    expect(screen.getByText('safe!', { selector: '.stamp' })).toBeInTheDocument()
    expect(screen.queryByRole('button')).toBeNull()
    // The next poll says tapped: the Safe line still stays up for its moment.
    rerender(<HijauTakeover view={running({ tapped: true })} onTap={onTap} />)
    expect(screen.getByText(SAFE_LINE)).toBeInTheDocument()
    act(() => vi.advanceTimersByTime(SAFE_MS))
    expect(container).toBeEmptyDOMElement()
    expect(onTap).toHaveBeenCalledTimes(1)
  })

  it('too late shows nothing new (Penjara follows on the next poll)', async () => {
    const onTap = vi.fn(async () => ({ ok: false as const, reason: 'too-late' }))
    render(<HijauTakeover view={running()} onTap={onTap} />)
    await act(async () => paintGreen())
    expect(screen.queryByText(SAFE_LINE)).toBeNull()
    expect(srButton()).toBeDisabled()
  })

  it('the countdown holds still while paused', () => {
    render(<HijauTakeover view={{ ...running(), paused: true }} onTap={vi.fn()} />)
    act(() => vi.advanceTimersByTime(5_000))
    expect(screen.getByText('0:10')).toBeInTheDocument()
  })

  it('the countdown ticks with the clock', () => {
    render(<HijauTakeover view={running()} onTap={vi.fn()} />)
    act(() => vi.advanceTimersByTime(5_000))
    expect(screen.getByText('0:05')).toBeInTheDocument()
  })

  it('after a good tap it stays hidden for that run, even if a slow poll still says not tapped', async () => {
    const onTap = vi.fn(async () => ({ ok: true as const }))
    const { container, rerender } = render(<HijauTakeover view={running()} onTap={onTap} />)
    await act(async () => paintGreen())
    act(() => vi.advanceTimersByTime(SAFE_MS))
    rerender(<HijauTakeover view={{ ...running(), now: 100_000 + SAFE_MS }} onTap={onTap} />)
    expect(container).toBeEmptyDOMElement()
    expect(onTap).toHaveBeenCalledTimes(1)
  })

  it('stays hidden after a pause and resume shifts startsAt and deadline, while a slow poll says not tapped', async () => {
    const onTap = vi.fn(async () => ({ ok: true as const }))
    const { container, rerender } = render(<HijauTakeover view={running()} onTap={onTap} />)
    await act(async () => paintGreen())
    act(() => vi.advanceTimersByTime(SAFE_MS))
    // Paused for 30 s, then resumed: the server moved startsAt and deadline later; claimedAt stays put.
    const resumed = { ...running({ startsAt: 120_000, deadline: 140_000 }), now: 130_000 }
    rerender(<HijauTakeover view={resumed} onTap={onTap} />)
    expect(container).toBeEmptyDOMElement()
    expect(onTap).toHaveBeenCalledTimes(1)
  })

  it('a later Mak Kau Hijau still shows, with a fresh mak cik', async () => {
    const onTap = vi.fn(async () => ({ ok: true as const }))
    const { rerender } = render(<HijauTakeover view={running()} onTap={onTap} />)
    await act(async () => paintGreen())
    act(() => vi.advanceTimersByTime(SAFE_MS))
    const later = testView({ now: 500_000, hijau: { claimedAt: 490_000, startsAt: 490_000, deadline: 510_000, tapped: false } })
    rerender(<HijauTakeover view={later} onTap={onTap} />)
    expect(srButton()).toBeEnabled()
    expect(bar()).toBe(0)
  })

  it('is a modal dialog, and focus moves to its heading when it opens', () => {
    render(<HijauTakeover view={running()} onTap={vi.fn()} />)
    expect(screen.getByRole('alertdialog', { name: 'Mak kau hijau!' })).toHaveAttribute('aria-modal', 'true')
    expect(screen.getByRole('heading', { name: 'mak kau hijau!' })).toHaveFocus()
  })
})

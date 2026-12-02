import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { Checkin } from '../../shared/views.js'
import CheckinBanner from './CheckinBanner'

afterEach(cleanup)

const NOW = 1_000_000
const c = (state: Checkin['state'], missedInRow: 0 | 1 = 0): Checkin => ({ state, alertAt: NOW + 30_000, revealAt: NOW + 44_000, missedInRow })

describe('CheckinBanner', () => {
  it('checked in: says so, and that you can pocket the phone', () => {
    const vibrate = vi.fn()
    Object.defineProperty(navigator, 'vibrate', { value: vibrate, configurable: true })
    render(<CheckinBanner checkin={c('in')} now={NOW} openedByPush={false} />)
    expect(screen.getByText('checked in')).toBeInTheDocument()
    expect(screen.getByText('Done!')).toBeInTheDocument()
    expect(screen.getByText('Pocket your phone')).toBeInTheDocument()
    expect(vibrate).toHaveBeenCalledWith(80)
  })

  it('only Checked in gets the doodled tick, all as comic panels', () => {
    const { container, rerender } = render(<CheckinBanner checkin={c('in')} now={NOW} openedByPush={false} />)
    expect(container.querySelector('.tick-icon')).not.toBeNull()
    expect(container.querySelector('.comic-frame')).not.toBeNull()
    for (const state of ['open', 'missed'] as const) {
      rerender(<CheckinBanner checkin={c(state, 1)} now={NOW} openedByPush={false} />)
      expect(container.querySelector('.tick-icon')).toBeNull()
    }
    rerender(<CheckinBanner checkin={c('early')} now={NOW} openedByPush />)
    expect(container.querySelector('.tick-icon')).toBeNull()
  })

  it('open: check in now', () => {
    render(<CheckinBanner checkin={c('open')} now={NOW} openedByPush={false} />)
    expect(screen.getByText('Check in now!')).toBeInTheDocument()
    expect(screen.getByText('ping in 0:44')).toBeInTheDocument()
  })

  it('early: nothing, unless the check-in push opened the page', () => {
    const { container, unmount } = render(<CheckinBanner checkin={c('early')} now={NOW} openedByPush={false} />)
    expect(container).toBeEmptyDOMElement()
    unmount()
    render(<CheckinBanner checkin={c('early')} now={NOW} openedByPush />)
    expect(screen.getByText('Opens in 0:30')).toBeInTheDocument()
    expect(screen.getByText('Keep Kejar open')).toBeInTheDocument()
  })

  it('missed: says so, and that one more means Penjara', () => {
    render(<CheckinBanner checkin={c('missed', 1)} now={NOW} openedByPush={false} />)
    const panel = screen.getByRole('button', { name: /Missed this check-in/ })
    expect(panel).toHaveTextContent('missed 1 of 2')
    expect(panel).toHaveTextContent('Miss 2 = Penjara')
    fireEvent.click(panel)
    expect(screen.queryByRole('button', { name: /Missed this check-in/ })).toBeNull()
  })

  it('nothing for a runner with no check-in', () => {
    const { container } = render(<CheckinBanner checkin={null} now={NOW} openedByPush={false} />)
    expect(container).toBeEmptyDOMElement()
  })
})

describe('CheckinBanner: out of the way', () => {
  it('a tap hides it', () => {
    render(<CheckinBanner checkin={c('open')} now={NOW} openedByPush={false} />)
    fireEvent.click(screen.getByRole('button', { name: /Check in now/ }))
    expect(screen.queryByText('Check in now!')).toBeNull()
  })
  it('Checked in fades by itself after 5 s', () => {
    vi.useFakeTimers()
    render(<CheckinBanner checkin={c('in')} now={NOW} openedByPush={false} />)
    expect(screen.getByText('Done!')).toBeInTheDocument()
    act(() => {
      vi.advanceTimersByTime(5_000)
    })
    expect(screen.queryByText('Done!')).toBeNull()
    vi.useRealTimers()
  })
  it('a hidden banner comes back for the next check-in', () => {
    const { rerender } = render(<CheckinBanner checkin={c('open')} now={NOW} openedByPush={false} />)
    fireEvent.click(screen.getByRole('button', { name: /Check in now/ }))
    rerender(<CheckinBanner checkin={{ ...c('open'), revealAt: NOW + 200_000 }} now={NOW} openedByPush={false} />)
    expect(screen.getByText('Check in now!')).toBeInTheDocument()
  })
})

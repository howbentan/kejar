import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import ComicPanel, { OPEN_MS, PanelStack } from './ComicPanel'

afterEach(() => {
  cleanup()
  vi.useRealTimers()
})

const panel = (n: number) => <ComicPanel key={n} colour="#fff" ink="#000" caption="c" icon={null} title={`panel ${n}`} />

describe('PanelStack', () => {
  it('shows three panels at most and counts the rest', () => {
    render(<PanelStack>{[1, 2, 3, 4, 5].map(panel)}</PanelStack>)
    expect(screen.getAllByRole('status')).toHaveLength(3)
    expect(screen.getByText('+2 more')).toBeInTheDocument()
  })

  it('draws nothing when no state is on', () => {
    const { container } = render(<PanelStack>{[null, false]}</PanelStack>)
    expect(container).toBeEmptyDOMElement()
  })
})

describe('panels on the map tuck into stickers (design pick B)', () => {
  const check = (extra: object = {}) => <ComicPanel colour="#fff" ink="#000" caption="check-in" icon={<svg data-testid="icon" />} title="Check in" line="in 1:20" tag="1:20" {...extra} />

  it('opens in full, then after a few seconds shows only its icon and the tag; a tap opens it again', () => {
    vi.useFakeTimers()
    render(<PanelStack>{check()}</PanelStack>)
    expect(screen.getByText('Check in')).toBeInTheDocument()
    act(() => vi.advanceTimersByTime(OPEN_MS + 50))
    expect(screen.queryByText('Check in')).toBeNull()
    expect(screen.getByText('1:20')).toBeInTheDocument()
    expect(screen.getByTestId('icon')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Check in. Tap to open.' }))
    expect(screen.getByText('Check in')).toBeInTheDocument()
  })

  it('a warning that needs acting on never tucks, and a panel outside the map never does', () => {
    vi.useFakeTimers()
    render(<PanelStack>{check({ alert: true, title: 'Balik!' })}</PanelStack>)
    render(check({ title: 'On its own' }))
    act(() => vi.advanceTimersByTime(OPEN_MS * 3))
    expect(screen.getByText('Balik!')).toBeInTheDocument()
    expect(screen.getByText('On its own')).toBeInTheDocument()
  })
})

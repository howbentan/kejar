import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import ChaseStart, { CHASE_START_MS, markHid, useChaseStart } from './ChaseStart'

function Harness({ code, side }: { code: string; side: 'runner' | 'chaser' }) {
  const intro = useChaseStart(code)
  return (
    <main data-testid="chase" className={intro.playing ? 'chase chase-intro' : 'chase'}>
      {intro.playing && <ChaseStart side={side} onSkip={intro.skip} />}
    </main>
  )
}

describe('ChaseStart', () => {
  beforeEach(() => {
    sessionStorage.clear()
    vi.useFakeTimers()
  })
  afterEach(() => {
    cleanup()
    vi.useRealTimers()
  })

  it('plays once, the first time the chase opens after this phone saw the hide phase', () => {
    markHid('ABC234')
    render(<Harness code="ABC234" side="runner" />)
    expect(screen.getByTestId('chase')).toHaveClass('chase-intro')
    cleanup()
    render(<Harness code="ABC234" side="runner" />)
    expect(screen.getByTestId('chase')).not.toHaveClass('chase-intro')
  })

  it('never plays for a phone that joins or reloads straight into the chase', () => {
    render(<Harness code="ABC234" side="runner" />)
    expect(screen.queryByText('diam!')).toBeNull()
  })

  it('Dikejar get diam!, and it ends on its own', () => {
    markHid('ABC234')
    render(<Harness code="ABC234" side="runner" />)
    expect(screen.getByText('diam!')).toBeInTheDocument()
    act(() => vi.advanceTimersByTime(CHASE_START_MS))
    expect(screen.queryByText('diam!')).toBeNull()
    expect(screen.getByTestId('chase')).not.toHaveClass('chase-intro')
  })

  it('Kejar get kejar!, and a tap skips straight to the game', () => {
    markHid('ABC234')
    render(<Harness code="ABC234" side="chaser" />)
    fireEvent.click(screen.getByText('kejar!'))
    expect(screen.queryByText('kejar!')).toBeNull()
    expect(screen.getByTestId('chase')).not.toHaveClass('chase-intro')
  })
})

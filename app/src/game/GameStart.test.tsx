import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import GameStart, { START_MS, firstStart, useGameStart } from './GameStart'

function Harness({ code, side }: { code: string; side: 'runner' | 'chaser' }) {
  const start = useGameStart(code)
  return (
    <>
      <span data-testid="count" className={start.playing ? 'gs-count-wait' : 'gs-count-land'} />
      {start.playing && <GameStart side={side} onSkip={start.skip} />}
    </>
  )
}

describe('GameStart', () => {
  beforeEach(() => {
    sessionStorage.clear()
    vi.useFakeTimers()
  })
  afterEach(() => {
    cleanup()
    vi.useRealTimers()
  })

  it('plays once per game code on this phone', () => {
    expect(firstStart('ABC234', sessionStorage)).toBe(true)
    expect(firstStart('ABC234', sessionStorage)).toBe(false)
    expect(firstStart('XYZ789', sessionStorage)).toBe(true)
  })

  it('Dikejar get lari!, then the countdown lands', () => {
    render(<Harness code="ABC234" side="runner" />)
    expect(screen.getByText('lari!')).toBeInTheDocument()
    expect(screen.getByTestId('count')).toHaveClass('gs-count-wait')
    act(() => vi.advanceTimersByTime(START_MS))
    expect(screen.queryByText('lari!')).toBeNull()
    expect(screen.getByTestId('count')).toHaveClass('gs-count-land')
  })

  it('Kejar get tutup mata!, and a tap skips it', () => {
    render(<Harness code="ABC234" side="chaser" />)
    fireEvent.click(screen.getByRole('status'))
    expect(screen.queryByText('tutup mata!')).toBeNull()
    expect(screen.getByTestId('count')).toHaveClass('gs-count-land')
  })

  it('a reload mid-hide goes straight to the countdown', () => {
    firstStart('ABC234', sessionStorage)
    render(<Harness code="ABC234" side="runner" />)
    expect(screen.queryByText('lari!')).toBeNull()
  })
})

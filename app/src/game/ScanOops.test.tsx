import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import ScanOops, { OOPS_PICS, OOPS_STAMPS, pickOops } from './ScanOops'

afterEach(cleanup)

describe('pickOops (scan oops, 2026-12-11)', () => {
  it('picks one of the 7 pictures and one of the stamps', () => {
    expect(OOPS_PICS).toHaveLength(7)
    const o = pickOops(null, () => 0.5)
    expect(OOPS_PICS).toContain(o.pic)
    expect(OOPS_STAMPS).toContain(o.stamp)
  })

  it('never shows the same picture twice in a row', () => {
    for (let i = 0; i < 7; i++) {
      const prev = OOPS_PICS[i]
      for (const r of [0, 0.3, 0.6, 0.99]) expect(pickOops(prev, () => r).pic).not.toBe(prev)
    }
  })
})

describe('ScanOops', () => {
  const oops = { pic: OOPS_PICS[0], stamp: 'aiyo!' }

  it('shows the picture, the stamp and the reason, read out as an alert', () => {
    const { container } = render(<ScanOops oops={oops} message="Too far. Get within 50 m." onAgain={() => {}} onClose={() => {}} />)
    expect(screen.getByRole('alert')).toHaveTextContent('Too far. Get within 50 m.')
    expect(screen.getByText('aiyo!')).toBeInTheDocument()
    expect(container.querySelector('.scan-oops img')).toHaveAttribute('src', OOPS_PICS[0])
  })

  it('scan again reopens the scanner, and a tap anywhere else closes it', () => {
    const onAgain = vi.fn()
    const onClose = vi.fn()
    const { container } = render(<ScanOops oops={oops} message="Nope" onAgain={onAgain} onClose={onClose} />)
    fireEvent.click(screen.getByRole('button', { name: 'scan again' }))
    expect(onAgain).toHaveBeenCalledTimes(1)
    expect(onClose).not.toHaveBeenCalled()
    fireEvent.click(container.querySelector('.scan-oops')!)
    expect(onClose).toHaveBeenCalledTimes(1)
  })
})

import { cleanup, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'
import { Screen } from './ui'

afterEach(cleanup)

// Last bits (owner, 2026-12-12): the screen label is the wordmark, a stamp tag, and the game code.
describe('Screen label', () => {
  it('splits "kejar. · join game ABC234" into the wordmark, a tag and the code', () => {
    render(<Screen eyebrow="kejar. · join game ABC234">x</Screen>)
    expect(document.querySelector('.screen-wm')).not.toBeNull()
    expect(screen.getByText('join game', { selector: 'p.eyebrow' })).toHaveClass('screen-tag')
    expect(document.querySelector('.screen-code')?.textContent).toBe('ABC234')
  })

  it('pulls out a game code with no digit in it', () => {
    render(<Screen eyebrow="kejar. · game KMPRTW">x</Screen>)
    expect(screen.getByText('game', { selector: 'p.eyebrow' })).toBeInTheDocument()
    expect(document.querySelector('.screen-code')?.textContent).toBe('KMPRTW')
  })

  it('never takes the last word of a plain label for a code', () => {
    render(<Screen eyebrow="HOUSE ARREST">x</Screen>)
    expect(screen.getByText('HOUSE ARREST', { selector: 'p.eyebrow' })).toBeInTheDocument()
    expect(document.querySelector('.screen-code')).toBeNull()
  })

  it('keeps a plain label whole, and makes Penjara red', () => {
    render(<Screen eyebrow="PENJARA">x</Screen>)
    expect(screen.getByText('PENJARA', { selector: 'p.eyebrow' })).toHaveClass('screen-tag', 'red')
    expect(document.querySelector('.screen-code')).toBeNull()
  })

  it('"kejar." alone is just the wordmark', () => {
    render(<Screen eyebrow="kejar.">x</Screen>)
    expect(document.querySelector('.screen-wm')).not.toBeNull()
    expect(document.querySelector('p.eyebrow')).toBeNull()
  })
})

import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'
import WhatIsKejar from './WhatIsKejar'

afterEach(cleanup)

describe('what is kejar (its own page, 2026-12-01)', () => {
  it('has a back button to the menu, then the showcase', () => {
    render(<WhatIsKejar />)
    expect(screen.getByRole('link', { name: 'back to menu' })).toHaveAttribute('href', '/')
    expect(screen.getByText('this is your game')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'create a game' })).toHaveAttribute('href', '/host/new')
  })

  it("the full guide opens the Dikejar story; closing it comes back here", () => {
    render(<WhatIsKejar />)
    fireEvent.click(screen.getByRole('button', { name: 'full guide: dikejar' }))
    expect(screen.getByRole('heading', { name: "You're Dikejar." })).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: /close/i }))
    expect(screen.getByText('this is your game')).toBeInTheDocument()
  })

  it('has the Kejar story too', () => {
    render(<WhatIsKejar />)
    fireEvent.click(screen.getByRole('button', { name: 'full guide: kejar' }))
    expect(screen.getByRole('heading', { name: "You're Kejar." })).toBeInTheDocument()
  })
})

import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import App from './App'

describe('App', () => {
  it('shows the kejar logo on the home route', () => {
    window.history.pushState({}, '', '/')
    render(<App />)
    // The home logo is built from its letters (the catch-the-j toy), named as one image.
    expect(screen.getByRole('img', { name: 'kejar.' })).toBeInTheDocument()
  })

  it('a page that does not exist says sesat!, with the lost-face picture and a way home (brand pass, 2026-12-11)', () => {
    window.history.pushState({}, '', '/nope')
    render(<App />)
    expect(screen.getByText('sesat!')).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'This page got lost.' })).toBeInTheDocument()
    expect(document.querySelector('img.dead-photo')).not.toBeNull()
    expect(screen.getByRole('link', { name: 'Home' })).toHaveAttribute('href', '/')
  })
})

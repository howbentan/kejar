import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import HomeShowcase from './HomeShowcase'

afterEach(cleanup)

describe('HomeShowcase (home page design 2026-12-01)', () => {
  it('runs in order: your game, how it plays, the power-ups, the endgame, then create', () => {
    render(<HomeShowcase onGuide={() => {}} />)
    const heads = screen.getAllByRole('heading').map((h) => h.textContent)
    expect(heads).toEqual(['this is your game', 'how kejar plays', 'power-ups from the stations', '10 minutes left: the endgame', 'got a park and 10 friends?'])
  })

  it('the sample park has three power-ups standing on it and a score under it', () => {
    render(<HomeShowcase onGuide={() => {}} />)
    const park = screen.getByTestId('home-park')
    for (const name of ['Durian', 'Toyol', 'Dato Seri']) expect(park.querySelector(`[aria-label="${name}"]`)).not.toBeNull()
    expect(screen.getByText('15:00 survived')).toBeInTheDocument()
    expect(screen.getByText('6/6 check-ins')).toBeInTheDocument()
  })

  it('three steps, all twelve power-ups and the four endgames, named lowercase', () => {
    render(<HomeShowcase onGuide={() => {}} />)
    for (const t of ['1 · dikejar hide', '2 · kejar chase', '3 · break out of penjara']) expect(screen.getByText(t)).toBeInTheDocument()
    const powers = ['durian', 'ponteng', 'pak guard', 'tee and gee', 'abang grab', 'toyol', 'ah long', 'woki toki', 'dato seri', 'super ring', 'pontianak', 'mak kau hijau']
    for (const p of powers) expect(screen.getByText(p)).toBeInTheDocument()
    for (const e of ['bomba', 'hang hebat', 'pkp', 'banjir kilat']) expect(screen.getByText(e)).toBeInTheDocument()
  })

  it('the full guide opens the How to Play story for either side', () => {
    const onGuide = vi.fn()
    render(<HomeShowcase onGuide={onGuide} />)
    expect(screen.getByText('full guide:')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'full guide: dikejar' }))
    fireEvent.click(screen.getByRole('button', { name: 'full guide: kejar' }))
    expect(onGuide.mock.calls).toEqual([['runner'], ['chaser']])
  })

  it('ends with create a game and the handle', () => {
    render(<HomeShowcase onGuide={() => {}} />)
    expect(screen.getByRole('link', { name: 'create a game' })).toHaveAttribute('href', '/host/new')
    expect(screen.getByText(/@play\./).textContent).toBe('@play.kejar')
  })
})

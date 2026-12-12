import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { testView } from './testView'

const api = vi.hoisted(() => ({ call: vi.fn() }))
vi.mock('../game/api', () => ({ call: api.call, ApiError: class extends Error {} }))
vi.mock('../game/auth', () => ({ credentials: () => ({ token: 't' }) }))
const card = vi.hoisted(() => ({ ready: true }))
vi.mock('../game/shareCard/ShareCard', async () => {
  const { useEffect } = await import('react')
  return {
    ShareCardButton: () => <button type="button">Share your card</button>,
    ShareCardInline: (p: { onReady: (r: boolean) => void; onClose: () => void; jom: React.ReactNode }) => {
      useEffect(() => p.onReady(card.ready), [])
      return card.ready ? (
        <div data-testid="inline-card">
          <div className="share-card-foot">
            {p.jom}
            <button type="button" aria-label="Close" onClick={p.onClose} />
          </div>
        </div>
      ) : null
    },
  }
})
const maps = vi.hoisted(() => [] as { stash?: unknown; fit?: unknown }[])
vi.mock('../game/Map', () => ({ default: (p: { stash?: unknown; fit?: unknown }) => (maps.push(p), <div data-testid="box-map" />) }))

import Results from './Results'

afterEach(cleanup)
beforeEach(() => {
  card.ready = true
  api.call.mockReset().mockResolvedValue({ ok: true })
})

const roster = [
  { id: 'r1', name: 'Aina', role: 'runner' as const, tag_id: 7, jailed: false },
  { id: 'c1', name: 'Ben', role: 'chaser' as const, tag_id: null, jailed: false },
  { id: 'r3', name: 'Wei', role: 'runner' as const, tag_id: 11, jailed: false },
]

describe('Results', () => {
  it('shows the winner line and three awards', () => {
    const view = testView({
      phase: 'ended',
      roster,
      results: {
        winner: 'runners',
        survivors: ['r1', 'r3'],
        longestSurvivor: { id: 'r1', ms: 25 * 60_000 },
        mostCatches: { id: 'c1', count: 2 },
        jailbreakHero: { id: 'r3', freed: 1 },
      },
    })
    render(<Results code="ABC234" view={view} isHost={false} />)
    expect(screen.getByText('Dikejar escaped.')).toBeInTheDocument()
    expect(screen.getByText('Aina · 25:00')).toBeInTheDocument()
    expect(screen.getByText('Ben · 2')).toBeInTheDocument()
    expect(screen.getByText('Wei · 1 freed')).toBeInTheDocument()
    // Every player can go home to join or start the next game.
    expect(screen.getByRole('link', { name: 'Home' })).toHaveAttribute('href', '/')
    expect(screen.queryByRole('link', { name: 'Play again' })).toBeNull()
  })

  it('hides awards that are null', () => {
    const view = testView({
      phase: 'ended',
      roster,
      results: { winner: 'chasers', survivors: [], longestSurvivor: null, mostCatches: null, jailbreakHero: null },
    })
    render(<Results code="ABC234" view={view} isHost={false} />)
    expect(screen.getByText('Kejar win.')).toBeInTheDocument()
    expect(screen.queryByText(/most catches/i)).toBeNull()
    expect(screen.queryByText(/jailbreak hero/i)).toBeNull()
  })

  it('renders the post-game feedback: the fun rating and the report link', () => {
    const view = testView({ phase: 'ended', roster, results: null })
    render(<Results code="ABC234" view={view} isHost={false} />)
    expect(screen.getByText('How fun was it?')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Report a player' })).toBeInTheDocument()
  })
})

describe('Results: the endgame (endgame design §6.4)', () => {
  const ended = (endgame: ReturnType<typeof testView>['endgame'], winner: 'runners' | 'chasers') =>
    testView({ phase: 'ended', roster, endgame, results: { winner, survivors: [], longestSurvivor: null, mostCatches: null, jailbreakHero: null } })

  it('names the endgame in its colour', () => {
    render(<Results code="ABC234" view={ended({ kind: 'bomba', revealedAt: 1, wanted: null, bountyCaught: false }, 'runners')} isHost={false} />)
    expect(screen.getByText('Endgame: Bomba.')).toHaveStyle({ color: 'var(--bomba)' })
  })

  it('Hang Hebat says whether the bounty was caught', () => {
    const wanted = { id: 'r1', label: '#07', name: 'Aina' }
    const { unmount } = render(<Results code="ABC234" view={ended({ kind: 'hebat', revealedAt: 1, wanted, bountyCaught: true }, 'chasers')} isHost={false} />)
    expect(screen.getByText('Hang Hebat was caught.')).toBeInTheDocument()
    unmount()
    render(<Results code="ABC234" view={ended({ kind: 'hebat', revealedAt: 1, wanted, bountyCaught: false }, 'runners')} isHost={false} />)
    expect(screen.getByText('Hang Hebat got away.')).toBeInTheDocument()
  })

  it('no line for a game with no endgame', () => {
    render(<Results code="ABC234" view={ended(null, 'runners')} isHost={false} />)
    expect(screen.queryByText(/Endgame:/)).toBeNull()
  })
})

describe('Results: bring it home', () => {
  const box = (legendary: 'dato' | 'bomoh', dropped: { lat: number; lng: number } | null, claimed: boolean) => ({ legendary, side: legendary === 'dato' ? ('dikejar' as const) : ('kejar' as const), suggested: { lat: 1, lng: 2 }, dropped, claimed })

  it('tells the organiser a dropped, unopened Tupperware is theirs to bring home', () => {
    const view = testView({ phase: 'ended', roster, results: null, tupperware: { dato: box('dato', { lat: 3.1, lng: 101.6 }, false) } })
    render(<Results code="ABC234" view={view} isHost />)
    expect(screen.getByText("Dato Seri's Tupperware wasn't opened. Bawa balik!")).toBeInTheDocument()
    // Drawn on the app's own map, framed with the start, not a link out to another app.
    expect(screen.getByTestId('box-map')).toBeInTheDocument()
    expect(maps.at(-1)?.stash).toEqual({ lat: 3.1, lng: 101.6 })
    expect(screen.queryByRole('link', { name: /pin/i })).toBeNull()
  })

  it('says nothing for a claimed or undropped box, or to anyone without the organiser view', () => {
    const view = testView({ phase: 'ended', roster, results: null, tupperware: { dato: box('dato', { lat: 3, lng: 101 }, true), bomoh: box('bomoh', null, false) } })
    render(<Results code="ABC234" view={view} isHost />)
    expect(screen.queryByText(/Bawa balik/)).toBeNull()
    expect(screen.queryByTestId('box-map')).toBeNull()
    cleanup()
    render(<Results code="ABC234" view={testView({ phase: 'ended', roster, results: null })} isHost={false} />)
    expect(screen.queryByText(/Bawa balik/)).toBeNull()
  })
})

describe('Results, jom mamak', () => {
  const mamak = { closesAt: 9e12, options: [], myVote: null, voted: 0, voters: 3, counts: null, locked: null, coming: 3, declined: 0, iDeclined: false }
  const over = (o: object = {}) => testView({ phase: 'ended', roster, results: null, mamak, ...o })

  it('a runner lands on the share card with jom mamak above the share bar', () => {
    render(<Results code="ABC234" view={over()} isHost={false} />)
    const foot = screen.getByTestId('inline-card').querySelector('.share-card-foot')!
    expect(foot.firstElementChild!.textContent).toContain('jom mamak!')
  })

  it('✕ scrolls to the results', () => {
    const scroll = vi.fn()
    Element.prototype.scrollIntoView = scroll
    render(<Results code="ABC234" view={over()} isHost={false} />)
    fireEvent.click(screen.getByRole('button', { name: 'Close' }))
    expect(scroll).toHaveBeenCalled()
  })

  it('a marshal or the organiser sees results with jom mamak above Play again', () => {
    render(<Results code="ABC234" view={over()} isHost />)
    expect(screen.queryByTestId('inline-card')).toBeNull()
    const jom = screen.getByRole('button', { name: 'jom mamak!' })
    expect(jom.compareDocumentPosition(screen.getByRole('link', { name: 'Play again' })) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
  })

  it('with the card not ready, the jom button sits in the results', () => {
    card.ready = false
    render(<Results code="ABC234" view={over()} isHost={false} />)
    expect(screen.getByRole('button', { name: 'jom mamak!' })).toBeInTheDocument()
  })

  it('no jom button when view.mamak is null', () => {
    render(<Results code="ABC234" view={over({ mamak: null })} isHost={false} />)
    expect(screen.queryByRole('button', { name: 'jom mamak!' })).toBeNull()
  })

  it('asks for mamakOptions once on mount', () => {
    render(<Results code="ABC234" view={over()} isHost={false} />)
    expect(api.call.mock.calls.filter((c) => c[0] === 'mamakOptions')).toEqual([['mamakOptions', { code: 'ABC234', token: 't' }]])
  })

  it('tapping jom mamak! opens the ballot', () => {
    render(<Results code="ABC234" view={over()} isHost={false} />)
    fireEvent.click(screen.getByRole('button', { name: 'jom mamak!' }))
    expect(screen.getByText('mamak mana?')).toBeInTheDocument()
  })
})


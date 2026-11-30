import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import type { View } from '../../shared/views.js'
import { testView } from '../screens/testView'
import HebatChosen, { chosenKey } from './HebatChosen'

afterEach(cleanup)
beforeEach(() => localStorage.clear())

const hebat = (wantedId: string, over: Partial<NonNullable<View['endgame']>> = {}) =>
  testView({ endgame: { kind: 'hebat', revealedAt: 0, wanted: { id: wantedId, label: '#07', name: 'Aina' }, bountyCaught: false, ...over } })

describe('HebatChosen', () => {
  it("shows the chosen runner their own wanted poster with the keris and the stamp, and Got it closes it for good", () => {
    const view = hebat(testView().me.id)
    const { unmount } = render(<HebatChosen code="ABC234" view={view} />)
    expect(screen.getByRole('alertdialog', { name: "You're Hang Hebat" })).toBeInTheDocument()
    expect(screen.getByText('#07')).toBeInTheDocument()
    expect(screen.getByText('Aina')).toBeInTheDocument()
    expect(screen.getByRole('img', { name: 'Keris' })).toBeInTheDocument()
    expect(screen.getByText('hang hebat!')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Got it' }))
    expect(screen.queryByRole('alertdialog')).toBeNull()
    expect(localStorage.getItem(chosenKey('ABC234', view.me.id))).toBe('1')
    unmount()
    render(<HebatChosen code="ABC234" view={view} />)
    expect(screen.queryByRole('alertdialog')).toBeNull()
  })

  it('shows nothing to anyone else, for another endgame, or once the bounty is caught', () => {
    render(<HebatChosen code="ABC234" view={hebat('someone-else')} />)
    render(<HebatChosen code="ABC234" view={hebat(testView().me.id, { bountyCaught: true })} />)
    render(<HebatChosen code="ABC234" view={testView({ endgame: { kind: 'bomba', revealedAt: 0, wanted: null, bountyCaught: false } })} />)
    expect(screen.queryByRole('alertdialog')).toBeNull()
  })

  it('a runner who takes over as Hang Hebat later still gets it, even after seeing the first pick', () => {
    localStorage.setItem(chosenKey('ABC234', 'r-first'), '1')
    render(<HebatChosen code="ABC234" view={hebat(testView().me.id)} />)
    expect(screen.getByRole('alertdialog')).toBeInTheDocument()
  })
})

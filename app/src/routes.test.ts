import { describe, expect, it } from 'vitest'
import { routeFor } from './routes'

describe('routeFor', () => {
  it('maps the game pages with their codes', () => {
    expect(routeFor('/')).toEqual({ route: 'home' })
    expect(routeFor('/host/new')).toEqual({ route: 'host-new' })
    expect(routeFor('/host/kit')).toEqual({ route: 'host-kit' })
    expect(routeFor('/host/ABC234')).toEqual({ route: 'host-lobby', code: 'ABC234' })
    expect(routeFor('/host/ABC234/walk')).toEqual({ route: 'host-walk', code: 'ABC234' })
    expect(routeFor('/g/abc234')).toEqual({ route: 'game', code: 'ABC234' })
    expect(routeFor('/join/ABC234/')).toEqual({ route: 'join', code: 'ABC234' })
    expect(routeFor('/print/tags')).toEqual({ route: 'print-tags' })
    // The colour cards are retired: their print page is gone.
    expect(routeFor('/print/card')).toEqual({ route: 'not-found' })
    expect(routeFor('/print/slips')).toEqual({ route: 'print-slips' })
    expect(routeFor('/what')).toEqual({ route: 'what' })
  })

  it('returns not-found for unknown paths', () => {
    expect(routeFor('/nope')).toEqual({ route: 'not-found' })
    expect(routeFor('/g/')).toEqual({ route: 'not-found' })
    // The October ping-spike pages are gone.
    expect(routeFor('/spike')).toEqual({ route: 'not-found' })
    expect(routeFor('/spike/admin')).toEqual({ route: 'not-found' })
  })

  it('maps an organiser invite link, keeping the token case-sensitive', () => {
    expect(routeFor('/organiser/AbC-123_xyz')).toEqual({ route: 'organiser-redeem', token: 'AbC-123_xyz' })
  })

  it('maps a marshal invite link, uppercasing the code but not the token', () => {
    expect(routeFor('/m/abc234/XyZ-9_tok')).toEqual({ route: 'marshal-redeem', code: 'ABC234', token: 'XyZ-9_tok' })
  })

  it('maps a new-phone link, uppercasing the code but not the token', () => {
    expect(routeFor('/p/abc234/XyZ-9_tok')).toEqual({ route: 'phone-move', code: 'ABC234', token: 'XyZ-9_tok' })
  })
})

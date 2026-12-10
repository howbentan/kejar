import { cleanup, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { testView } from '../screens/testView'
import type { FeedItem } from '../../shared/views.js'
import Moments, { momentsIn } from './MomentPop'

afterEach(cleanup)
beforeEach(() => sessionStorage.clear())

const NOW = Date.parse('2026-11-24T10:00:00Z')
const item = (kind: string, extra: Partial<FeedItem> = {}): FeedItem => ({
  at: new Date(NOW - 1000).toISOString(),
  text: '',
  means: null,
  act: false,
  label: null,
  kind,
  ...extra,
})

describe('one-off moments (design 2026-11-24 §4)', () => {
  it('pops someone else’s catch with who it was, but not my own', () => {
    expect(momentsIn(testView({ now: NOW, feed: [item('caught', { who: '#07 Aina' })] })).map((c) => c.m.kind)).toEqual(['caught'])
    expect(momentsIn(testView({ now: NOW, feed: [item('caught', { mine: true })] }))).toEqual([])
    render(<Moments view={testView({ now: NOW, feed: [item('caught', { who: '#07 Aina' })] })} />)
    expect(screen.getByRole('status')).toHaveTextContent('#07 Aina dah kena kejar')
  })

  it('cracks Penjara open for a jailbreak', () => {
    render(<Moments view={testView({ now: NOW, feed: [item('jailbreak')] })} />)
    expect(screen.getByRole('status')).toHaveTextContent('krak!')
  })

  it('calls 5 minit lagi', () => {
    render(<Moments view={testView({ now: NOW, feed: [item('five-left')] })} />)
    expect(screen.getByRole('status')).toHaveTextContent('5 minit lagi!')
  })

  it('blows the final whistle when the game ends', () => {
    render(<Moments view={testView({ now: NOW, phase: 'ended', endsAt: NOW - 1000, feed: [] })} />)
    expect(screen.getByRole('status')).toHaveTextContent('final whistle, bossku')
  })

  it('blows the whistle the moment the last Dikejar goes out, before the 60 s hold, and not again at the end', () => {
    const fw = Date.parse(item('final-whistle').at)
    const held = testView({ now: NOW, feed: [item('final-whistle')], finalWhistleAt: fw })
    expect(momentsIn(held).map((c) => c.m.kind)).toEqual(['whistle'])
    const ended = testView({ now: NOW + 61_000, phase: 'ended', endsAt: NOW + 59_000, feed: [item('final-whistle')], finalWhistleAt: fw })
    expect(momentsIn(ended).filter((c) => c.m.kind === 'whistle')).toHaveLength(1)
    expect(momentsIn(ended)[0].at).toBe(item('final-whistle').at)
  })

  it('after a hold, the end blows nothing new, even once the hold line has scrolled out of the feed', () => {
    const ended = testView({ now: NOW + 61_000, phase: 'ended', endsAt: NOW + 59_000, feed: [], finalWhistleAt: NOW - 1000 })
    // The hold's whistle already played; nothing new at the end.
    expect(momentsIn(ended).filter((c) => c.m.kind === 'whistle')).toHaveLength(0)
  })

  it('a hold called off (a marshal undid the catch) blows no hold whistle, and the real end still blows', () => {
    const calledOff = testView({ now: NOW, feed: [item('final-whistle')], finalWhistleAt: null })
    expect(momentsIn(calledOff).filter((c) => c.m.kind === 'whistle')).toHaveLength(0)
    const ended = testView({ now: NOW + 1000, phase: 'ended', endsAt: NOW + 500, feed: [item('final-whistle')], finalWhistleAt: null })
    const whistles = momentsIn(ended).filter((c) => c.m.kind === 'whistle')
    expect(whistles).toHaveLength(1)
    expect(whistles[0].at).toBe(new Date(NOW + 500).toISOString())
  })

  it('pops a ping for Kejar, and for a Dikejar only when the ping showed them', () => {
    const at = NOW - 500
    const runner = testView({ now: NOW, phase: 'chasing', lastRevealAt: at })
    const free = { ...runner.me, role: 'runner' as const, jailed: false }
    expect(momentsIn({ ...runner, me: free, pingShowedMe: true }).map((c) => [c.m.kind, c.m.side])).toEqual([['ping', 'runner']])
    expect(momentsIn({ ...runner, me: { ...runner.me, role: 'chaser' } }).map((c) => [c.m.kind, c.m.side])).toEqual([['ping', 'chaser']])
    // Hidden from it (Ponteng, house arrest, jailed, no check-in): no "kena ping!".
    expect(momentsIn({ ...runner, me: free, pingShowedMe: false })).toEqual([])
    render(<Moments view={{ ...runner, me: free, pingShowedMe: true }} />)
    expect(screen.getByRole('status')).toHaveTextContent('kena ping!')
  })

  it("Pontianak's ping is her jumpscare over the whole screen, in place of kena ping, for that Dikejar only", () => {
    const at = NOW - 500
    const runner = testView({ now: NOW, phase: 'chasing', lastRevealAt: at })
    const free = { ...runner.me, role: 'runner' as const, jailed: false }
    expect(momentsIn({ ...runner, me: free, pingShowedMe: true, pingByPontianak: true }).map((c) => c.m.kind)).toEqual(['pontianak'])
    render(<Moments view={{ ...runner, me: free, pingShowedMe: true, pingByPontianak: true }} />)
    const scare = screen.getByRole('alert')
    expect(scare).toHaveClass('pt-scare')
    expect(scare).toHaveTextContent('pontianak sees you.')
    expect(scare).toHaveTextContent('kejar got your exact spot. lari!')
    expect(screen.getByRole('img', { name: 'Pontianak' })).toBeInTheDocument()
    expect(scare.querySelectorAll('.pt-splat')).toHaveLength(6)
    expect(screen.queryByText('kena ping!')).toBeNull()
  })

  it('plays each only once, and never an old one', () => {
    const v = testView({ now: NOW, feed: [item('jailbreak')] })
    const { unmount } = render(<Moments view={v} />)
    unmount()
    render(<Moments view={v} />)
    expect(screen.queryByRole('status')).toBeNull()
    cleanup()
    render(<Moments view={testView({ now: NOW, feed: [item('jailbreak', { at: new Date(NOW - 3_600_000).toISOString() })] })} />)
    expect(screen.queryByRole('status')).toBeNull()
  })
})

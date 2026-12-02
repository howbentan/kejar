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
    const held = testView({ now: NOW, feed: [item('final-whistle')] })
    expect(momentsIn(held).map((c) => c.m.kind)).toEqual(['whistle'])
    const ended = testView({ now: NOW + 61_000, phase: 'ended', endsAt: NOW + 59_000, feed: [item('final-whistle')] })
    expect(momentsIn(ended).filter((c) => c.m.kind === 'whistle')).toHaveLength(1)
    expect(momentsIn(ended)[0].at).toBe(item('final-whistle').at)
  })

  it('pops a ping for a free Dikejar and for Kejar, never for a jailed Dikejar', () => {
    const at = NOW - 500
    const runner = testView({ now: NOW, phase: 'chasing', lastRevealAt: at })
    expect(momentsIn({ ...runner, me: { ...runner.me, role: 'runner', jailed: false } }).map((c) => [c.m.kind, c.m.side])).toEqual([['ping', 'runner']])
    expect(momentsIn({ ...runner, me: { ...runner.me, role: 'chaser' } }).map((c) => [c.m.kind, c.m.side])).toEqual([['ping', 'chaser']])
    expect(momentsIn({ ...runner, me: { ...runner.me, role: 'runner', jailed: true } })).toEqual([])
    render(<Moments view={{ ...runner, me: { ...runner.me, role: 'runner', jailed: false } }} />)
    expect(screen.getByRole('status')).toHaveTextContent('kena ping!')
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

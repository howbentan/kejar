import { describe, expect, it } from 'vitest'
import type { ShareCardData } from '../../../shared/shareCard.js'
import { cardLayout, TIER_COLOUR } from './layout'

const MIN = 60_000
const base: ShareCardData = {
  side: 'runner',
  tag: '#07',
  name: 'Aina',
  park: 'Test park',
  lengthMs: 45 * MIN,
  winner: 'runners',
  endgame: null,
  caughtAtMs: null,
  freed: 0,
  checkins: { made: 9, due: 9 },
  catches: 0,
  walkedM: 0,
  route: [],
  powers: [],
  arena: { boundary: [], jail: { lat: 3, lng: 101 } },
  badge: null,
  cards: 0,
  outAtMs: null,
}
const runner = (over: Partial<ShareCardData> = {}) => cardLayout({ ...base, ...over })
const chaser = (over: Partial<ShareCardData> = {}) => cardLayout({ ...base, side: 'chaser', tag: null, name: 'Ben', checkins: null, ...over })

describe('cardLayout', () => {
  it('a Dikejar never caught survived, on a volt panel, with a dotted route', () => {
    const l = runner()
    expect(l).toMatchObject({ big: 'survived', line: '45:00 · never caught', route: { style: 'dots' } })
    expect(l.panel.fill).toBe('#C6FF3D')
  })

  it('a Dikejar caught says when, then what they freed and their check-ins', () => {
    expect(runner({ caughtAtMs: 1_880_000, freed: 2, checkins: { made: 7, due: 9 } })).toMatchObject({ big: 'caught at 31:20', line: 'freed 2 · 7/9 check-ins' })
    expect(runner({ caughtAtMs: 1_880_000, checkins: { made: 7, due: 9 } }).line).toBe('7/9 check-ins')
  })

  it('a Kejar shows catches and km on a white panel, with a solid route', () => {
    const l = chaser({ catches: 4, walkedM: 3240 })
    expect(l).toMatchObject({ big: 'caught 4', line: '3.2 km', route: { style: 'solid' } })
    expect(l.panel.fill).toBe('#F5F5F3')
    expect(chaser({ catches: 1 }).big).toBe('caught 1')
    expect(chaser({ catches: 0 }).big).toBe('no catches')
    expect(chaser({ walkedM: 800 }).line).toBe('0.8 km')
  })

  it('the caption names the side, the tag when there is one, and the name', () => {
    expect(runner().caption).toBe('dikejar #07 · aina')
    expect(runner({ tag: null }).caption).toBe('dikejar · aina')
    expect(chaser().caption).toBe('kejar · ben')
  })

  it('the endgame line names the endgame and the winner, or just the winner', () => {
    expect(runner({ endgame: 'banjir' }).endgame).toEqual({ kind: 'banjir', text: 'endgame: banjir kilat · dikejar win' })
    expect(chaser({ winner: 'chasers' }).endgame).toEqual({ kind: null, text: 'kejar win' })
  })

  it('every power-up is a chip in its rarity colour; only those with a spot are stickers', () => {
    const l = runner({
      powers: [
        { kind: 'shield', tier: 'common', at: { lat: 3, lng: 101 } },
        { kind: 'toyol', tier: 'epic', at: null },
        { kind: 'bomoh', tier: 'legendary', at: { lat: 3.1, lng: 101 } },
      ],
    })
    // Each power-up used shows as its logo (no name), with its rarity's colour under it.
    expect(l.chips).toEqual([
      { kind: 'shield', colour: TIER_COLOUR.common },
      { kind: 'toyol', colour: TIER_COLOUR.epic },
      { kind: 'bomoh', colour: TIER_COLOUR.legendary },
    ])
    expect(l.stickers.map((s) => s.kind)).toEqual(['shield', 'bomoh'])
    expect(TIER_COLOUR).toEqual({ common: '#F5F5F3', rare: '#3D9BFF', epic: '#B47CFF', legendary: '#FFD60A' })
  })

  it('always carries the handle', () => expect(runner().handle).toBe('@play.kejar'))
})

describe('review fixes', () => {
  it('no "0/0 check-ins" for a Dikejar caught before the first ping', () => {
    expect(runner({ caughtAtMs: 2 * MIN, checkins: { made: 0, due: 0 } }).line).toBe('')
  })
  it("thins a Dikejar's dots to at most 40, keeping the first and last", () => {
    const points = Array.from({ length: 300 }, (_, i) => ({ lat: i, lng: i }))
    const l = runner({ route: points })
    expect(l.route.points.length).toBeLessThanOrEqual(40)
    expect(l.route.points[0]).toEqual(points[0])
    expect(l.route.points.at(-1)).toEqual(points[299])
    expect(chaser({ route: points }).route.points).toHaveLength(300)
  })
})

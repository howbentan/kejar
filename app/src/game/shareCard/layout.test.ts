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
  it('who you played as: the side, the tag and the name, lowercase', () => {
    expect(runner().who).toEqual({ side: 'runner', tag: '#07', name: 'aina' })
    expect(chaser().who).toEqual({ side: 'chaser', tag: null, name: 'ben' })
  })

  it('a Dikejar never caught: survived, check-ins, cards; a dotted route', () => {
    const l = runner({ cards: 3, checkins: { made: 6, due: 6 }, lengthMs: 15 * MIN })
    expect(l.score).toEqual({ hero: ['15:00', 'survived'], tags: [['6/6', 'check-ins'], ['3', 'cards']] })
    expect(l.route.style).toBe('dots')
  })

  it('a Dikejar caught: caught at, freed, check-ins', () => {
    expect(runner({ caughtAtMs: 6 * MIN + 36_000, freed: 2, checkins: { made: 3, due: 3 } }).score).toEqual({
      hero: ['6:36', 'caught at'],
      tags: [['2', 'freed'], ['3/3', 'check-ins']],
    })
  })

  it('a disqualified Dikejar: out at, freed, check-ins', () => {
    expect(runner({ outAtMs: 9 * MIN + 12_000, checkins: { made: 4, due: 4 } }).score.hero).toEqual(['9:12', 'out at'])
  })

  it('a Kejar: catches, km walked, cards; a solid route', () => {
    const l = chaser({ catches: 4, walkedM: 3240, cards: 4 })
    expect(l.score).toEqual({ hero: ['4', 'catches'], tags: [['3.2 km', 'walked'], ['4', 'cards']] })
    expect(l.route.style).toBe('solid')
  })

  it('the badge gets its title, or there is none', () => {
    expect(runner({ badge: { id: 'kawkaw', detail: 'settled with dato seri' } }).badge).toEqual({ id: 'kawkaw', title: 'power kaw kaw', detail: 'settled with dato seri' })
    expect(chaser({ badge: { id: 'hihihi', detail: 'found pontianak' } }).badge?.title).toBe('hihihi')
    expect(runner().badge).toBeNull()
  })

  it('every badge has its exact title', () => {
    const titles: Record<string, string> = {
      hebat: 'hang hebat', kawkaw: 'power kaw kaw', untouchable: 'tak kena langsung', adnan: 'general adnan', hero: 'hero penjara',
      lokap: 'lepas lokap', paus: 'paus juta ringgit', skill: 'skill issue', bounty: 'pemburu hebat', raja: 'raja kejar',
      hihihi: 'hihihi', makaku: 'mak aku hijau', opener: 'tangkap pertama', shade: 'shade sedih',
    }
    for (const [id, title] of Object.entries(titles)) expect(runner({ badge: { id: id as never, detail: 'x' } }).badge?.title).toBe(title)
  })

  it('the footer: the park, and the handle as @play. then kejar', () => {
    expect(runner().footer).toEqual({ park: 'test park', handle: { lead: '@play.', brand: 'kejar' } })
  })

  it('every word on the card is lowercase', () => {
    const l = runner({ name: 'AINA', badge: { id: 'hebat', detail: 'wanted, never caught' }, endgame: 'banjir' })
    const words = JSON.stringify([l.who, l.badge, l.score, l.footer, l.endgame.text])
    expect(words).toBe(words.toLowerCase())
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

})

describe('review fixes', () => {
  it("thins a Dikejar's dots to at most 40, keeping the first and last", () => {
    const points = Array.from({ length: 300 }, (_, i) => ({ lat: i, lng: i }))
    const l = runner({ route: points })
    expect(l.route.points.length).toBeLessThanOrEqual(40)
    expect(l.route.points[0]).toEqual(points[0])
    expect(l.route.points.at(-1)).toEqual(points[299])
    expect(chaser({ route: points }).route.points).toHaveLength(300)
  })
})

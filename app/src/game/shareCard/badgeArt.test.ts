import { describe, expect, it } from 'vitest'
import type { BadgeId } from '../../../shared/shareCard.js'
import { badgeSvg } from './badgeArt'

const ALL: BadgeId[] = ['hebat', 'kawkaw', 'untouchable', 'adnan', 'hero', 'lokap', 'paus', 'skill', 'bounty', 'raja', 'hihihi', 'makaku', 'opener', 'shade']

describe('badge doodles (share card v2)', () => {
  it('every badge is a standalone svg at the size asked for', () => {
    for (const id of ALL) {
      const svg = badgeSvg(id, 396)
      expect(svg.startsWith('<svg')).toBe(true)
      expect(svg).toContain('xmlns="http://www.w3.org/2000/svg"')
      expect(svg).toContain('width="396"')
    }
  })

  it('each carries its own drawing', () => {
    expect(badgeSvg('kawkaw', 100)).toContain('sd-note') // the Settle doodle's RM100 note
    expect(badgeSvg('paus', 100)).toContain('#F5A524') // orange packet
    expect(badgeSvg('paus', 100)).toContain('#7A45E0') // purple rings
    expect(badgeSvg('hihihi', 100)).toContain('#2B2033') // the pontianak's hair
    expect(badgeSvg('makaku', 100)).toContain('#7BCB4F')
    expect(badgeSvg('bounty', 100).match(/clip-path=/g)?.length).toBe(2) // the poster torn in two
  })

  it('no two badges share a drawing', () => {
    const bodies = ALL.map((id) => badgeSvg(id, 100).replace(/id="[^"]*"|url\(#[^)]*\)/g, ''))
    expect(new Set(bodies).size).toBe(ALL.length)
  })
})

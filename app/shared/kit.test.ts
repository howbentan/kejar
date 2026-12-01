import { describe, expect, it } from 'vitest'
import { game } from './fixtures.js'
import { crewFor, isTicked, packItems, placeItems, SECRET_PACK_IDS, SECRET_PLACE_IDS } from './kit.js'
import { suggestedSpots } from './tupperware.js'
import { DEFAULT_SETTINGS, type Game } from './types.js'

const withArena = (over: Partial<Game> = {}) =>
  game({
    arena: {
      ...game().arena,
      stations: Array.from({ length: 8 }, (_, i) => ({ lat: 3.001 + i / 1000, lng: 101.001 })),
    },
    ...over,
  })
const full = (over: Partial<Game> = {}) => withArena({ settings: { ...DEFAULT_SETTINGS, mode: 'full' }, ...over })
const label = (items: { id: string; label: string }[], id: string) => items.find((i) => i.id === id)?.label

describe('packItems', () => {
  it('always packs armbands #01–#40, whatever the band', () => {
    for (const playersBand of [20, 30, 40] as const) {
      const items = packItems(withArena({ settings: { ...DEFAULT_SETTINGS, playersBand } }))
      expect(label(items, 'armbands')).toBe('Armbands #01–#40')
    }
  })

  it('the band changes only the lime vests count (a fifth of the band, rounded up)', () => {
    const vests = (playersBand: 20 | 30 | 40) =>
      label(packItems(withArena({ settings: { ...DEFAULT_SETTINGS, playersBand } })), 'vests-kejar')
    expect(vests(20)).toBe('4 lime vests')
    expect(vests(30)).toBe('6 lime vests')
    expect(vests(40)).toBe('8 lime vests')
  })

  it('lists the other items in the mockup order and wording', () => {
    const items = packItems(withArena())
    expect(items.map((i) => [i.id, i.label, i.group])).toEqual([
      ['armbands', 'Armbands #01–#40', 'pack'],
      ['vests-kejar', '4 lime vests', 'pack'],
      ['vests-marshal', '2 marshal vests', 'pack'],
      ['stations', 'Station cards 1–8', 'pack'],
      ['penjara', 'Penjara card', 'pack'],
      ['tape', 'Tape, zip bags, power bank', 'pack'],
      ['walk', 'Walk the park', 'day'],
      ['brief-helper', 'Brief your helper', 'day'],
      ['brief-players', 'Brief the players', 'day'],
    ])
    expect(items.find((i) => i.id === 'brief-helper')?.note).toBe('Penjara, dares, SOS')
  })

  it('leaves out the station cards when the park has no stations', () => {
    expect(packItems(game()).map((i) => i.id)).not.toContain('stations')
  })

  const sides = (dikejar: 'off' | 'stash', kejar: 'off' | 'stash') =>
    full({ settings: { ...DEFAULT_SETTINGS, mode: 'full', legendaries: { dato: dikejar, ring: 'off', bomoh: kejar, hijau: 'off' } } })

  it('Core lists no Tupperware', () => {
    expect(packItems(withArena()).map((i) => i.id)).not.toContain('tupperware')
    expect(packItems(withArena()).map((i) => i.id)).not.toContain('bring-home')
  })

  it('Full packs the Tupperwares and slips in one line after Penjara, and the bring-home reminder last', () => {
    const items = packItems(sides('stash', 'stash'))
    expect(items.find((i) => i.id === 'tupperware')).toMatchObject({ label: '2 red Tupperwares, 1 Dikejar slip, 1 Kejar slip', group: 'pack' })
    expect(items.map((i) => i.id).indexOf('tupperware')).toBe(items.map((i) => i.id).indexOf('penjara') + 1)
    expect(items.at(-1)).toEqual({ id: 'bring-home', group: 'day', label: 'Bawa balik Tupperware Mak!' })
    expect(items.map((i) => i.id)).not.toContain('dato-card')
  })

  it('with one side on, the line names just that side', () => {
    expect(label(packItems(sides('stash', 'off')), 'tupperware')).toBe('1 red Tupperware, 1 Dikejar slip')
    expect(label(packItems(sides('off', 'stash')), 'tupperware')).toBe('1 red Tupperware, 1 Kejar slip')
  })

  it('with both sides off there is nothing to pack', () => {
    const ids = packItems(sides('off', 'off')).map((i) => i.id)
    expect(ids).not.toContain('tupperware')
    expect(ids).not.toContain('bring-home')
  })

  it('an older game with no band or legendaries reads the defaults', () => {
    const { playersBand: _b, legendaries: _l, ...old } = DEFAULT_SETTINGS
    const g = withArena({ settings: old as Game['settings'] })
    expect(label(packItems(g), 'vests-kejar')).toBe('4 lime vests')
  })
})

describe('crewFor', () => {
  it('is 2, 3 and 4', () => {
    expect([20, 30, 40].map((b) => crewFor(b as 20 | 30 | 40))).toEqual([2, 3, 4])
  })
})

describe('isTicked', () => {
  it('is true only while the stored label still matches', () => {
    const g20 = withArena({ kit: { ticks: { 'vests-kejar': '4 lime vests' }, placed: {} } })
    const item = packItems(g20).find((i) => i.id === 'vests-kejar')!
    expect(isTicked(g20, item)).toBe(true)
    const g30 = { ...g20, settings: { ...g20.settings, playersBand: 30 as const } }
    const item30 = packItems(g30).find((i) => i.id === 'vests-kejar')!
    expect(item30.label).toBe('6 lime vests')
    expect(isTicked(g30, item30)).toBe(false)
  })

  it('a game with no kit has nothing ticked', () => {
    const g = withArena()
    expect(packItems(g).some((i) => isTicked(g, i))).toBe(false)
  })

  it('Walk the park ticks itself once every non-secret place is placed', () => {
    const ids = [...Array.from({ length: 8 }, (_, i) => `station-${i + 1}`), 'penjara']
    const placed = Object.fromEntries(ids.map((id) => [id, true]))
    const g = withArena({ kit: { ticks: {}, placed } })
    expect(isTicked(g, packItems(g).find((i) => i.id === 'walk')!)).toBe(true)
    const short = withArena({ kit: { ticks: {}, placed: { ...placed, 'station-3': false } } })
    expect(isTicked(short, packItems(short).find((i) => i.id === 'walk')!)).toBe(false)
  })

  it('the secret place does not hold up the auto-tick', () => {
    const ids = [...Array.from({ length: 8 }, (_, i) => `station-${i + 1}`), 'penjara']
    const g = full({ kit: { ticks: {}, placed: Object.fromEntries(ids.map((id) => [id, true])) } })
    expect(isTicked(g, packItems(g).find((i) => i.id === 'walk')!)).toBe(true)
  })
})

describe('placeItems', () => {
  const sides = (dikejar: 'off' | 'stash', kejar: 'off' | 'stash', over: Partial<Game> = {}) =>
    full({ settings: { ...DEFAULT_SETTINGS, mode: 'full', legendaries: { dato: dikejar, ring: 'off', bomoh: kejar, hijau: 'off' } }, ...over })
  const dropped = { lat: 3.002, lng: 101.003, claimedBy: null, claimedAt: null }

  it('lists stations 1 to 8, then Penjara, at their arena spots', () => {
    const g = withArena()
    const places = placeItems(g, false)
    expect(places.map((p) => p.id)).toEqual([...Array.from({ length: 8 }, (_, i) => `station-${i + 1}`), 'penjara'])
    expect(places.at(-1)).toMatchObject({ lat: g.arena.jail.lat, lng: g.arena.jail.lng })
    expect(places[0]).toMatchObject({ lat: g.arena.stations![0].lat, lng: g.arena.stations![0].lng })
  })

  it('the organiser gets a red Tupperware step after Penjara for each legendary on; a marshal gets none', () => {
    const g = sides('stash', 'stash')
    const places = placeItems(g, true)
    expect(places.slice(-2).map((p) => [p.id, p.label, p.tone])).toEqual([
      ['tupper-dato', 'Dato Seri Tupperware', 'red'],
      ['tupper-bomoh', 'Pontianak Tupperware', 'red'],
    ])
    expect(placeItems(g, false).map((p) => p.id).filter((id) => id.startsWith('tupper-'))).toEqual([])
  })

  it('both legendaries of a side on: two boxes for that side, on different suggested spots, and the pack line counts them', () => {
    const g = full({ settings: { ...DEFAULT_SETTINGS, mode: 'full', legendaries: { dato: 'stash', ring: 'stash', bomoh: 'off', hijau: 'stash' } } })
    const boxes = placeItems(g, true).filter((p) => p.id.startsWith('tupper-'))
    expect(boxes.map((p) => p.id)).toEqual(['tupper-dato', 'tupper-ring', 'tupper-hijau'])
    expect(packItems(g).find((i) => i.id === 'tupperware')!.label).toBe('3 red Tupperwares, 2 Dikejar slips, 1 Kejar slip')
  })

  it('a step sits at the suggested spot until the box is dropped, then where it was dropped', () => {
    const g = sides('stash', 'off')
    const suggested = suggestedSpots(g.arena, g.id).dato
    expect(placeItems(g, true).at(-1)).toMatchObject({ id: 'tupper-dato', lat: suggested.lat, lng: suggested.lng })
    expect(placeItems(sides('stash', 'off', { dato_stash: dropped }), true).at(-1)).toMatchObject({ lat: 3.002, lng: 101.003 })
  })

  it('no step in Core, for a side that is off, or once its box is claimed', () => {
    expect(placeItems(withArena(), true).map((p) => p.id)).not.toContain('tupper-dato')
    expect(placeItems(sides('off', 'stash'), true).map((p) => p.id)).toEqual(expect.not.arrayContaining(['tupper-dato']))
    expect(placeItems(sides('off', 'stash'), true).map((p) => p.id)).toContain('tupper-bomoh')
    const claimed = sides('stash', 'stash', { dato_stash: { ...dropped, claimedBy: 'p1', claimedAt: 'x' } })
    const ids = placeItems(claimed, true).map((p) => p.id)
    expect(ids).not.toContain('tupper-dato')
    expect(ids).toContain('tupper-bomoh')
  })

  it('every Tupperware place id (and the older per-side ones) is organiser-only', () => {
    expect(SECRET_PLACE_IDS).toEqual(['tupper-dato', 'tupper-ring', 'tupper-bomoh', 'tupper-hijau', 'tupper-dikejar', 'tupper-kejar'])
    expect(SECRET_PACK_IDS).toContain('tupperware')
  })
})

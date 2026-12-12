import { describe, expect, it } from 'vitest'
import { parkCentre, pickMamaks, travelMinutes, wazeUrl } from './mamak.js'

describe('travelMinutes', () => {
  it('walks at 80 m a minute and drives at 25 km/h on distance × 1.3, rounded up', () => {
    expect(travelMinutes(400)).toEqual({ walkMin: 7, driveMin: 2 }) // 520 m: 6.5 → 7, 1.25 → 2
    expect(travelMinutes(10)).toEqual({ walkMin: 1, driveMin: 1 })
  })
})

describe('pickMamaks', () => {
  const c = { lat: 3.1305, lng: 101.671 }
  const near = (dLat: number) => ({ lat: c.lat + dLat, lng: c.lng })

  it('keeps food places that look like a mamak and drops the rest', () => {
    const out = pickMamaks(
      [
        { id: 'n1', name: 'Restoran Pelita', at: near(0.004), amenity: 'restaurant' },
        { id: 'n2', name: 'Kuil Sri', at: near(0.001), amenity: 'place_of_worship', cuisine: 'indian' },
        { id: 'n3', name: 'Kedai Ali', at: near(0.001), amenity: 'restaurant' },
        { id: 'n4', name: 'Banana Leaf', at: near(0.002), amenity: 'restaurant', cuisine: 'indian' },
      ],
      c,
    )
    expect(out.map((o) => o.id)).toEqual(['n1', 'n4'])
  })

  it('ranks a known name first, then 24/7, then nearest, and keeps three', () => {
    const out = pickMamaks(
      [
        { id: 'a', name: 'Curry House', at: near(0.001), amenity: 'restaurant', cuisine: 'indian' },
        { id: 'b', name: 'Roti Corner', at: near(0.003), amenity: 'cafe', openingHours: '24/7' },
        { id: 'c', name: 'Nasi Kandar Kayu', at: near(0.009), amenity: 'restaurant' },
        { id: 'd', name: 'Tiffin Room', at: near(0.002), amenity: 'restaurant', cuisine: 'indian' },
      ],
      c,
    )
    expect(out.map((o) => o.id)).toEqual(['c', 'b', 'a'])
    expect(out[1].allDay).toBe(true)
    expect(out[2]).toMatchObject({ walkMin: 2, driveMin: 1 })
  })

  it('drops places beyond 1500 m', () => {
    expect(pickMamaks([{ id: 'far', name: 'Mamak Jauh', at: near(0.02), amenity: 'restaurant' }], c)).toEqual([])
  })
})

it('wazeUrl navigates to the point', () => {
  expect(wazeUrl({ lat: 3.13, lng: 101.67 })).toBe('https://waze.com/ul?ll=3.13,101.67&navigate=yes')
})

it('parkCentre is the mean of the boundary points', () => {
  expect(parkCentre([{ lat: 0, lng: 0 }, { lat: 2, lng: 4 }])).toEqual({ lat: 1, lng: 2 })
})

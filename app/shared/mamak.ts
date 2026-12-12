import { distanceM } from './geo.js'
import type { LatLng } from './types.js'

/** Jom mamak (design 2026-12-12): after the whistle, the group votes on a mamak near the park. */

/** One of the mamaks on the ballot. `allDay` is OpenStreetMap's `opening_hours=24/7` ("24 jam"). */
export interface MamakOption {
  id: string
  name: string
  at: LatLng
  distM: number
  walkMin: number
  driveMin: number
  allDay: boolean
}

/** Where the organiser locked the group: an option, or a pin they dropped (`allDay: false`). */
export interface MamakPlace {
  name: string
  at: LatLng
  distM: number
  allDay: boolean
}

/** A food place from OpenStreetMap, before filtering. */
export interface MamakCandidate {
  id: string
  name: string
  at: LatLng
  cuisine?: string
  amenity?: string
  openingHours?: string
}

export const MAMAK_RADIUS_M = 1500
export const MAMAK_MAX = 3
export const MAMAK_PIN_MAX_M = 5000
export const MAMAK_NAME_MAX = 40
export const MAMAK_WINDOW_MS = 60 * 60_000

const WALK_M_PER_MIN = 80
const DRIVE_M_PER_MIN = 25_000 / 60
/** Straight-line distance to the road distance, roughly. */
const DETOUR = 1.3

const FOOD = new Set(['restaurant', 'fast_food', 'cafe', 'food_court'])
const CUISINES = ['indian', 'malaysian', 'mamak']
const MAMAK_WORDS = /\b(mamak|nasi kandar|roti|bistro|maju|pelita|kayu|syed)\b/i
const KNOWN_NAMES = /\b(pelita|kayu|syed|maju|nasi kandar|mamak)\b/i

/** The middle of the play area: the mean of its outline's points. */
export function parkCentre(boundary: LatLng[]): LatLng {
  const n = boundary.length || 1
  return {
    lat: boundary.reduce((s, p) => s + p.lat, 0) / n,
    lng: boundary.reduce((s, p) => s + p.lng, 0) / n,
  }
}

/** Rough walking and driving minutes for a straight-line distance (no routing service). */
export function travelMinutes(distM: number): { walkMin: number; driveMin: number } {
  const road = distM * DETOUR
  return {
    walkMin: Math.max(1, Math.ceil(road / WALK_M_PER_MIN)),
    driveMin: Math.max(1, Math.ceil(road / DRIVE_M_PER_MIN)),
  }
}

function looksLikeMamak(c: MamakCandidate): boolean {
  if (!c.amenity || !FOOD.has(c.amenity)) return false
  const cuisines = (c.cuisine ?? '').toLowerCase().split(';').map((s) => s.trim())
  return cuisines.some((x) => CUISINES.some((k) => x.includes(k))) || MAMAK_WORDS.test(c.name)
}

/** The ballot: mamak-like food places within 1500 m, known names first, then 24/7, then nearest; at most three. */
export function pickMamaks(places: MamakCandidate[], centre: LatLng): MamakOption[] {
  return places
    .filter(looksLikeMamak)
    .map((c) => {
      const distM = Math.round(distanceM(centre, c.at))
      return { known: KNOWN_NAMES.test(c.name), option: { id: c.id, name: c.name, at: c.at, distM, ...travelMinutes(distM), allDay: c.openingHours?.trim() === '24/7' } }
    })
    .filter((x) => x.option.distM <= MAMAK_RADIUS_M)
    .sort((a, b) => Number(b.known) - Number(a.known) || Number(b.option.allDay) - Number(a.option.allDay) || a.option.distM - b.option.distM)
    .slice(0, MAMAK_MAX)
    .map((x) => x.option)
}

/** Opens Waze navigating to the point (the app on a phone that has it, else Waze on the web). */
export function wazeUrl(at: LatLng): string {
  return `https://waze.com/ul?ll=${at.lat},${at.lng}&navigate=yes`
}

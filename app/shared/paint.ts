/**
 * Paint your mum green (Mak Kau Hijau, design 2026-12-11): how much of the mak cik a Dikejar has painted. Her shape
 * is a coarse grid of cells (x, y in 0..1); a finger stroke paints the cells near its path, and only cells inside her
 * shape count. Reaching SAFE_COVERAGE counts as the old green tap.
 */
export const SAFE_COVERAGE = 0.75

export type PaintGrid = { size: number; inside: Uint8Array; painted: Uint8Array }

export function makeGrid(size: number, inside: (x: number, y: number) => boolean): PaintGrid {
  const g: PaintGrid = { size, inside: new Uint8Array(size * size), painted: new Uint8Array(size * size) }
  for (let j = 0; j < size; j++) for (let i = 0; i < size; i++) g.inside[j * size + i] = inside((i + 0.5) / size, (j + 0.5) / size) ? 1 : 0
  return g
}

/** Distance from p to the segment a–b. */
function toSegment(p: { x: number; y: number }, a: { x: number; y: number }, b: { x: number; y: number }) {
  const dx = b.x - a.x
  const dy = b.y - a.y
  const len2 = dx * dx + dy * dy
  const t = len2 === 0 ? 0 : Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / len2))
  return Math.hypot(p.x - (a.x + t * dx), p.y - (a.y + t * dy))
}

/** Paints every inside cell whose centre is within `radius` of the stroke a→b (all in 0..1 units). */
export function paintSegment(g: PaintGrid, a: { x: number; y: number }, b: { x: number; y: number }, radius: number): void {
  const n = g.size
  for (let j = 0; j < n; j++) {
    for (let i = 0; i < n; i++) {
      const k = j * n + i
      if (!g.inside[k] || g.painted[k]) continue
      if (toSegment({ x: (i + 0.5) / n, y: (j + 0.5) / n }, a, b) <= radius) g.painted[k] = 1
    }
  }
}

/** The painted share of her inside cells, 0..1. */
export function coverage(g: PaintGrid): number {
  let inside = 0
  let painted = 0
  for (let k = 0; k < g.inside.length; k++) {
    if (!g.inside[k]) continue
    inside++
    if (g.painted[k]) painted++
  }
  return inside === 0 ? 0 : painted / inside
}

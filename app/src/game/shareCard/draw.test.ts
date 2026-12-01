import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { ShareCardData } from '../../../shared/shareCard.js'

// Every picture "loads" at once as a small stand-in image.
vi.mock('./stickerImage', () => ({
  svgMarkup: () => '<svg/>',
  loadSvgImage: async () => ({ width: 100, height: 100, tag: 'svg' }),
  loadImage: async (src: string) => ({ width: 900, height: 543, src }),
}))

import { drawCard } from './draw'
import { cardLayout } from './layout'
import type { CardBase } from './base'

type Call = { op: string; args: unknown[]; fill: unknown }

/** A 2D context that records what is drawn (text and images) with the fill colour at the time. */
function recorder() {
  const calls: Call[] = []
  const state: Record<string, unknown> = { fillStyle: '#000', strokeStyle: '#000', font: '', globalAlpha: 1 }
  const ctx: Record<string, unknown> = new Proxy(state, {
    get(t, k: string) {
      if (k in t) return t[k]
      if (k === 'measureText') return (s: string) => ({ width: s.length * 20 })
      if (k === 'createLinearGradient' || k === 'createRadialGradient') return () => ({ addColorStop() {} })
      if (k === 'createPattern') return () => null
      if (k === 'getImageData') return () => ({ data: new Uint8ClampedArray(4) })
      return (...args: unknown[]) => void calls.push({ op: k, args, fill: t.fillStyle })
    },
    set(t, k: string, v) {
      t[k] = v
      return true
    },
  }) as Record<string, unknown>
  return { ctx, calls }
}

const data: ShareCardData = {
  side: 'runner',
  tag: '#07',
  name: 'Aina',
  park: 'Taman Tasik',
  lengthMs: 15 * 60_000,
  winner: 'runners',
  endgame: null,
  caughtAtMs: null,
  freed: 0,
  checkins: { made: 6, due: 6 },
  catches: 0,
  walkedM: 0,
  route: [],
  powers: [],
  arena: { boundary: [], jail: { lat: 3, lng: 101 } },
  badge: { id: 'hebat', detail: 'wanted, never caught' },
  cards: 3,
  outAtMs: null,
}
const base: CardBase = { image: null, project: () => ({ x: 540, y: 1100 }) }

let rec: ReturnType<typeof recorder>
beforeEach(() => {
  rec = recorder()
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation(() => rec.ctx as never)
  Object.defineProperty(document, 'fonts', { configurable: true, value: { load: async () => [] } })
})
afterEach(() => vi.restoreAllMocks())

const texts = () => rec.calls.filter((c) => c.op === 'fillText').map((c) => ({ text: String(c.args[0]), fill: c.fill }))
const draw = (d: Partial<ShareCardData> = {}, footer = false) =>
  drawCard(document.createElement('canvas'), cardLayout({ ...data, ...d }), base, data.arena, { footer })

describe('painting share card v2', () => {
  it('no footer on the screen copy; the saved copy has @play. in white and kejar in volt', async () => {
    await draw({}, false)
    expect(texts().some((t) => t.text.includes('@play.'))).toBe(false)
    rec.calls.length = 0
    await draw({}, true)
    expect(texts()).toContainEqual({ text: '@play.', fill: '#F5F5F3' })
    expect(texts()).toContainEqual({ text: 'kejar', fill: '#C6FF3D' })
    expect(texts().some((t) => t.text === 'taman tasik')).toBe(true)
  })

  it('who you played as, and the badge with its title, when there is one', async () => {
    await draw()
    expect(texts().map((t) => t.text)).toEqual(expect.arrayContaining(['you played as', 'aina', '#07', 'hang hebat', 'wanted, never caught']))
    const withBadge = rec.calls.filter((c) => c.op === 'drawImage').length
    rec.calls.length = 0
    await draw({ badge: null })
    expect(texts().some((t) => t.text === 'hang hebat')).toBe(false)
    expect(rec.calls.filter((c) => c.op === 'drawImage').length).toBe(withBadge - 1)
  })

  it('the score: the big number and its label, then the two tags', async () => {
    await draw()
    expect(texts().map((t) => t.text)).toEqual(expect.arrayContaining(['15:00', 'survived', '6/6', 'check-ins', '3', 'cards']))
  })

  it("Dikejar's burst number is black on volt; Kejar's is volt on black", async () => {
    await draw()
    expect(texts().find((t) => t.text === '15:00')?.fill).toBe('#0A0A0B')
    rec.calls.length = 0
    await draw({ side: 'chaser', tag: null, name: 'Ben', checkins: null, catches: 4, walkedM: 3200, badge: null })
    expect(texts().find((t) => t.text === '4')?.fill).toBe('#C6FF3D')
    expect(texts().find((t) => t.text === 'ben')?.fill).toBe('#0A0A0B')
  })
})

describe('share card v2 layout fixes', () => {
  /** Where the score's burst is centred (its translate call), or undefined. */
  const burstAt = () => rec.calls.find((c) => c.op === 'translate' && c.args[0] === 261)?.args[1] as number

  it('the score starts at about the same height with or without a badge, so the park is never buried', async () => {
    for (const side of ['runner', 'chaser'] as const) {
      const who = side === 'runner' ? {} : { side, tag: null, name: 'Ben', checkins: null }
      rec.calls.length = 0
      await draw({ ...who })
      const withBadge = burstAt()
      rec.calls.length = 0
      await draw({ ...who, badge: null })
      expect(Math.abs(burstAt() - withBadge)).toBeLessThanOrEqual(30)
    }
  })

  it("a long name is squeezed to stop before the badge's label", async () => {
    await draw({ name: 'Muhammad Hafiz bin Abdullah' })
    const name = rec.calls.find((c) => c.op === 'fillText' && c.args[0] === 'muhammad hafiz bin abdullah')!
    expect(typeof name.args[3]).toBe('number')
    expect((name.args[1] as number) + (name.args[3] as number)).toBeLessThanOrEqual(560)
  })

  it('the badge is drawn whole, not cut off at the top of the card', async () => {
    await draw()
    const centre = rec.calls.filter((c) => c.op === 'translate').find((c) => (c.args[1] as number) < 300 && (c.args[0] as number) > 700)!
    expect((centre.args[1] as number) - 396 / 2).toBeGreaterThanOrEqual(-12)
  })
})

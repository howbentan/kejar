import { createElement } from 'react'
import type { LatLng } from '../../../shared/types.js'
import EndgameLogo from '../EndgameLogo'
import Sticker from '../Sticker'
import { badgeSvg } from './badgeArt'
import { fallbackBuildings, type CardArena, type CardBase, type CardBuilding } from './base'
import { CARD_H, CARD_W, TIER_COLOUR, type CardLayout } from './layout'
import { loadImage, loadSvgImage, svgMarkup } from './stickerImage'

/**
 * Paints share card v2 (design 2026-12-01; mockup app/mockups/share-card-v2/) on a 1080 x 1920 canvas: the park,
 * the route and the power-ups standing up on it; the "you played as" panel with the badge on its corner; the score
 * under it; the power-up logos and the endgame line; and, only on the saved or shared copy, the footer. Every word in
 * Kejar Hand. Dikejar is volt ink on black, Kejar black ink on volt. Sizes are the mockup's 360 x 640 card times 3.
 */
const BLACK = '#0A0A0B'
const WHITE = '#F5F5F3'
const VOLT = '#C6FF3D'
const TAPE = '#FFD60A'
const FONT = '"Kejar Hand", Geist, sans-serif'
const font = (px: number) => `${px}px ${FONT}`
const rad = (deg: number) => (deg * Math.PI) / 180
/** A power-up logo's size in the bottom row, and the gap between them. */
const CHIP = 150
const CHIP_GAP = 18
/** The badge's logo on the panel corner. */
const BADGE = 396
const LETTERS = ['k', 'e', 'a', 'r'] as const
/** The j's box inside the 900 x 543 wordmark frame, and its strokes (the same as `RoleReveal.tsx`). */
const J = { left: 190 / 900, top: 12 / 543, w: 326 / 900, h: 519 / 543 }
const J_PATHS = ['M157 156 Q169 200 167 260 L168 338', 'M168 338 Q164 400 144 428 Q122 458 88 460 L22 460', 'M168 338 Q236 326 272 380 Q300 424 302 498']

type Img = CanvasImageSource & { width: number; height: number }

/** The two sides' colours: Dikejar volt on black, Kejar black on volt. */
function palette(side: 'runner' | 'chaser') {
  return side === 'runner'
    ? { panel: BLACK, ink: VOLT, text: WHITE, border: VOLT, shadow: BLACK, dots: 'rgba(245,245,243,.12)', burst: VOLT, burstInk: BLACK, burstRim: BLACK, burstShadow: BLACK, tag: BLACK, tagInk: WHITE, tagBorder: VOLT, tagShadow: VOLT, pill: VOLT, pillInk: BLACK }
    : { panel: VOLT, ink: BLACK, text: BLACK, border: BLACK, shadow: VOLT, dots: 'rgba(10,10,11,.18)', burst: BLACK, burstInk: VOLT, burstRim: VOLT, burstShadow: VOLT, tag: VOLT, tagInk: BLACK, tagBorder: BLACK, tagShadow: BLACK, pill: BLACK, pillInk: VOLT }
}

export async function drawCard(canvas: HTMLCanvasElement, layout: CardLayout, base: CardBase, arena: CardArena, opts: { footer: boolean }): Promise<void> {
  canvas.width = CARD_W
  canvas.height = CARD_H
  const ctx = canvas.getContext('2d')
  if (!ctx) throw new Error('This phone cannot draw the card')
  await document.fonts.load(font(64))
  const assets = await loadAssets(layout)

  ctx.fillStyle = BLACK
  ctx.fillRect(0, 0, CARD_W, CARD_H)
  if (base.image) ctx.drawImage(base.image, 0, 0, CARD_W, CARD_H)
  else drawBoard(ctx, base, arena)
  drawJail(ctx, base, arena.jail)
  drawRoute(ctx, base, layout.route)
  layout.stickers.forEach((s, i) => {
    const img = assets.stickers[i]
    if (img) drawStandee(ctx, base.project(s.at), img, TIER_COLOUR[s.tier])
  })
  // The top fades to black behind the panel and score, so the park never fights them.
  const fade = ctx.createLinearGradient(0, 0, 0, 900)
  fade.addColorStop(0.55, 'rgba(10,10,11,1)')
  fade.addColorStop(1, 'rgba(10,10,11,0)')
  ctx.fillStyle = fade
  ctx.fillRect(0, 0, CARD_W, 900)
  const panelBottom = drawWho(ctx, layout, assets.letters, assets.badge)
  drawScore(ctx, layout, panelBottom + 54)
  drawBottom(ctx, layout, assets.chipLogos, assets.endgameLogo, opts.footer)
}

/** The card's pictures; one that fails to load is left off the card instead of failing it. */
export async function loadAssets(layout: Pick<CardLayout, 'stickers' | 'chips' | 'endgame' | 'badge'>) {
  const soft = <T,>(p: Promise<T>) => p.catch(() => null)
  const logoOf = (kind: CardLayout['chips'][number]['kind'], size: number, tilt: number) => soft(loadSvgImage(svgMarkup(createElement(Sticker, { kind, size, tilt }))))
  const [stickers, chipLogos, endgameLogo, badge, letters] = await Promise.all([
    Promise.all(layout.stickers.map((s) => logoOf(s.kind, 132, -6))),
    Promise.all(layout.chips.map((c, i) => logoOf(c.kind, CHIP, i % 2 ? 5 : -5))),
    layout.endgame.kind ? soft(loadSvgImage(svgMarkup(createElement(EndgameLogo, { kind: layout.endgame.kind, size: 102, tilt: -6 })))) : Promise.resolve(null),
    layout.badge ? soft(loadSvgImage(badgeSvg(layout.badge.id, BADGE))) : Promise.resolve(null),
    Promise.all(LETTERS.map((l) => soft(loadImage(`/home/letter-${l}.png`)))),
  ])
  return { stickers, chipLogos, endgameLogo, badge, letters }
}

/** The hand-drawn park: dark ground, the play area dashed in volt, lakes in blue. */
function drawBoard(ctx: CanvasRenderingContext2D, base: CardBase, arena: CardArena) {
  ctx.fillStyle = '#141416'
  ctx.fillRect(0, 0, CARD_W, CARD_H)
  const path = (ring: LatLng[]) => {
    ctx.beginPath()
    ring.forEach((p, i) => {
      const q = base.project(p)
      if (i) ctx.lineTo(q.x, q.y)
      else ctx.moveTo(q.x, q.y)
    })
    ctx.closePath()
  }
  path(arena.boundary)
  ctx.fillStyle = '#1d2a1a'
  ctx.fill()
  ctx.setLineDash([21, 15])
  ctx.lineWidth = 7.5
  ctx.strokeStyle = VOLT
  ctx.stroke()
  ctx.setLineDash([])
  for (const hole of arena.holes ?? []) {
    path(hole)
    ctx.fillStyle = '#2c6fd6'
    ctx.fill()
    ctx.lineWidth = 4.5
    ctx.strokeStyle = '#9CC8FF'
    ctx.stroke()
  }
  drawBuildings(ctx, base, fallbackBuildings(arena))
}

/** A comic wall for the hand-drawn blocks: grey concrete, dark windows, now and then a lit one. */
function wallPattern(ctx: CanvasRenderingContext2D): CanvasPattern | string {
  const c = document.createElement('canvas')
  c.width = c.height = 36
  const t = c.getContext('2d')
  if (!t) return '#3A3A40'
  t.fillStyle = '#3E3E45'
  t.fillRect(0, 0, 36, 36)
  t.fillStyle = '#16161A'
  for (const x of [5, 21]) for (const y of [6, 22]) t.fillRect(x, y, 10, 9)
  t.fillStyle = 'rgba(198,255,61,0.6)'
  t.fillRect(21, 6, 10, 9)
  return ctx.createPattern(c, 'repeat') ?? '#3A3A40'
}

/**
 * The hand-drawn park's buildings, stood up: each footprint projected onto the tilted park, raised by its height in
 * screen pixels (from how many pixels a metre is just there), walls textured, roofs lighter, all inked in black.
 * Far blocks are drawn first so near ones cover them.
 */
function drawBuildings(ctx: CanvasRenderingContext2D, base: CardBase, blocks: CardBuilding[]) {
  const wall = wallPattern(ctx)
  const shapes = blocks.map((b) => {
    const foot = b.ring.map((p) => base.project(p))
    const a = foot[0]
    const c = foot[1]
    const mWide = Math.abs(b.ring[1].lng - b.ring[0].lng) * 111_320 * Math.cos((b.ring[0].lat * Math.PI) / 180)
    const pxPerM = Math.hypot(c.x - a.x, c.y - a.y) / Math.max(1, mWide)
    const lift = b.heightM * pxPerM * 0.85
    return { foot, roof: foot.map((p) => ({ x: p.x, y: p.y - lift })), depth: Math.max(...foot.map((p) => p.y)) }
  })
  shapes.sort((p, q) => p.depth - q.depth)
  ctx.lineJoin = 'round'
  ctx.lineWidth = 3
  ctx.strokeStyle = BLACK
  const poly = (pts: { x: number; y: number }[]) => {
    ctx.beginPath()
    pts.forEach((p, i) => (i ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y)))
    ctx.closePath()
  }
  for (const s of shapes) {
    // Walls: back ones first, so the front ones cover them.
    const sides = s.foot.map((p, i) => {
      const q = s.foot[(i + 1) % 4]
      return { quad: [p, q, s.roof[(i + 1) % 4], s.roof[i]], y: (p.y + q.y) / 2 }
    })
    sides.sort((p, q) => p.y - q.y)
    for (const side of sides) {
      poly(side.quad)
      ctx.fillStyle = wall
      ctx.fill()
      ctx.stroke()
    }
    poly(s.roof)
    ctx.fillStyle = '#6A6A74'
    ctx.fill()
    ctx.stroke()
  }
}

function drawJail(ctx: CanvasRenderingContext2D, base: CardBase, jail: LatLng) {
  const j = base.project(jail)
  ctx.beginPath()
  ctx.arc(j.x, j.y, 24, 0, Math.PI * 2)
  ctx.fillStyle = '#E5484D'
  ctx.fill()
  ctx.lineWidth = 7.5
  ctx.strokeStyle = BLACK
  ctx.stroke()
}

/** A Kejar's route as a thick volt line with a dark edge; a Dikejar's as straight volt lines between check-ins, a dot at each. */
function drawRoute(ctx: CanvasRenderingContext2D, base: CardBase, route: CardLayout['route']) {
  const pts = route.points.map(base.project)
  if (!pts.length) return
  ctx.lineCap = 'round'
  ctx.lineJoin = 'round'
  const line = () => {
    ctx.beginPath()
    pts.forEach((p, i) => (i ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y)))
  }
  const solid = route.style === 'solid'
  line()
  ctx.lineWidth = solid ? 27 : 20
  ctx.strokeStyle = BLACK
  ctx.stroke()
  line()
  ctx.lineWidth = solid ? 13.5 : 9
  ctx.strokeStyle = VOLT
  ctx.stroke()
  if (solid) return
  for (const p of pts) {
    ctx.beginPath()
    ctx.arc(p.x, p.y, 9, 0, Math.PI * 2)
    ctx.fillStyle = VOLT
    ctx.fill()
    ctx.lineWidth = 5
    ctx.strokeStyle = BLACK
    ctx.stroke()
  }
}

/** The sticker darkened, for the standee's thickness behind its face (null where the phone can't). */
function darkened(img: Img): HTMLCanvasElement | null {
  const c = document.createElement('canvas')
  c.width = img.width || 132
  c.height = img.height || 132
  const t = c.getContext('2d')
  if (!t) return null
  t.drawImage(img, 0, 0, c.width, c.height)
  t.globalCompositeOperation = 'source-atop'
  t.fillStyle = 'rgba(10,10,11,.68)'
  t.fillRect(0, 0, c.width, c.height)
  return c
}

/**
 * A power-up standing up where it was claimed, as a 3D standee: a stacked puck in its rarity colour with a soft
 * shadow, a shaded pole, and the sticker with visible thickness (its darkened edge drawn behind the face).
 */
function drawStandee(ctx: CanvasRenderingContext2D, at: { x: number; y: number }, img: Img, colour: string) {
  ctx.beginPath()
  ctx.ellipse(at.x, at.y + 6, 66, 24, 0, 0, Math.PI * 2)
  ctx.fillStyle = 'rgba(0,0,0,.5)'
  ctx.fill()
  for (let k = 0; k < 4; k++) {
    ctx.beginPath()
    ctx.ellipse(at.x, at.y - k * 4.5, 45, 16.5, 0, 0, Math.PI * 2)
    ctx.fillStyle = k === 3 ? colour : '#2a2a2e'
    ctx.fill()
    ctx.lineWidth = 4.5
    ctx.strokeStyle = BLACK
    ctx.stroke()
  }
  const pole = ctx.createLinearGradient(at.x - 7.5, 0, at.x + 7.5, 0)
  pole.addColorStop(0, '#8a8a90')
  pole.addColorStop(0.45, WHITE)
  pole.addColorStop(1, '#6a6a70')
  ctx.fillStyle = pole
  ctx.fillRect(at.x - 7.5, at.y - 108, 15, 96)
  const top = at.y - 108 - 120
  const edge = darkened(img)
  if (edge) for (let k = 6; k >= 1; k--) ctx.drawImage(edge, at.x - 66 + k * 4, top - k * 1.5, 132, 132)
  ctx.drawImage(img, at.x - 66, top, 132, 132)
}

/** Light or dark halftone dots on a 21 px grid. */
function halftone(ctx: CanvasRenderingContext2D, colour: string): CanvasPattern | null {
  const tile = document.createElement('canvas')
  tile.width = 21
  tile.height = 21
  const t = tile.getContext('2d')
  if (!t) return null
  t.fillStyle = colour
  t.beginPath()
  t.arc(3.5, 3.5, 3.6, 0, Math.PI * 2)
  t.fill()
  return ctx.createPattern(tile, 'repeat')
}

/** The wordmark (the role reveal's letters plus the hand-drawn j) in one colour, `w` wide, top-left at (x, y). */
function drawWordmark(ctx: CanvasRenderingContext2D, letters: (Img | null)[], colour: string, x: number, y: number, w: number) {
  const h = w * (543 / 900)
  const tint = document.createElement('canvas')
  tint.width = Math.round(w)
  tint.height = Math.round(h)
  const t = tint.getContext('2d')
  if (t) {
    for (const l of letters) if (l) t.drawImage(l, 0, 0, w, h)
    t.globalCompositeOperation = 'source-in'
    t.fillStyle = colour
    t.fillRect(0, 0, w, h)
    ctx.drawImage(tint, x, y, w, h)
  }
  if (typeof Path2D === 'undefined') return
  ctx.save()
  ctx.translate(x + J.left * w, y + J.top * h)
  ctx.scale((J.w * w) / 326, (J.h * h) / 519)
  ctx.strokeStyle = colour
  ctx.lineWidth = 36
  ctx.lineCap = 'round'
  ctx.lineJoin = 'round'
  ctx.beginPath()
  ctx.ellipse(190, 61, 59, 40, 0, 0, Math.PI * 2)
  ctx.stroke()
  for (const d of J_PATHS) ctx.stroke(new Path2D(d))
  ctx.restore()
}

/** "You played as": the big comic panel, with the badge stuck on its top-right corner. Returns the panel's bottom. */
function drawWho(ctx: CanvasRenderingContext2D, layout: CardLayout, letters: (Img | null)[], badge: Img | null): number {
  const c = palette(layout.who.side)
  const runner = layout.who.side === 'runner'
  const x = 42
  const y = 90
  const w = CARD_W - 42 - 72
  // A little bigger without a badge, but kept close in height, so the score below always starts at about the same place.
  const markW = layout.badge ? (runner ? 366 : 450) : runner ? 400 : 480
  const markH = markW * (543 / 900)
  const h = 36 + 48 + 18 + markH + 18 + 78 + 36
  ctx.save()
  ctx.translate(x, y)
  ctx.rotate(rad(-2))
  ctx.fillStyle = c.shadow
  ctx.fillRect(21, 21, w, h)
  ctx.fillStyle = runner ? BLACK : VOLT
  ctx.fillRect(-9, -9, w + 18, h + 18)
  ctx.fillStyle = c.panel
  ctx.fillRect(0, 0, w, h)
  const dots = halftone(ctx, c.dots)
  if (dots) {
    ctx.fillStyle = dots
    ctx.fillRect(0, 0, w, h)
  }
  ctx.lineWidth = 9
  ctx.strokeStyle = c.border
  ctx.strokeRect(0, 0, w, h)
  ctx.textBaseline = 'top'
  ctx.globalAlpha = 0.75
  ctx.fillStyle = c.text
  ctx.font = font(48)
  ctx.fillText('you played as', 42, 36)
  ctx.globalAlpha = 1
  // "di" in front of the wordmark for Dikejar, the same size as the letters.
  let mx = 42
  if (runner) {
    ctx.fillStyle = c.ink
    ctx.font = font(markH * 0.95)
    ctx.textBaseline = 'bottom'
    ctx.fillText('di', mx, 36 + 48 + 18 + markH)
    mx += ctx.measureText('di').width + 6
  }
  drawWordmark(ctx, letters, c.ink, mx, 36 + 48 + 18, markW)
  // The tag pill, then the name.
  let nx = 42
  const ny = 36 + 48 + 18 + markH + 18
  ctx.textBaseline = 'top'
  ctx.font = font(72)
  if (layout.who.tag) {
    const tw = ctx.measureText(layout.who.tag).width + 48
    ctx.save()
    ctx.translate(nx, ny)
    ctx.rotate(rad(-3))
    ctx.fillStyle = c.pill
    ctx.fillRect(0, 0, tw, 78)
    ctx.fillStyle = c.pillInk
    ctx.fillText(layout.who.tag, 24, 4)
    ctx.restore()
    nx += tw + 24
  }
  ctx.fillStyle = c.text
  // A long name is squeezed to stop before the badge's label (or the panel's edge when there's no badge).
  ctx.fillText(layout.who.name, nx, ny + 4, Math.max(120, (layout.badge ? 520 : w - 42) - nx))
  ctx.restore()

  if (layout.badge) {
    const bx = x + w + 90 - 156 * 3 + (156 * 3 - BADGE) / 2
    // Its top just inside the card, half off the panel's corner.
    const by = y - 100
    ctx.save()
    ctx.translate(bx + BADGE / 2, by + BADGE / 2)
    ctx.rotate(rad(7))
    if (badge) ctx.drawImage(badge, -BADGE / 2, -BADGE / 2, BADGE, BADGE)
    ctx.restore()
    drawTape(ctx, layout.badge, bx + BADGE / 2, by + BADGE + 6)
  }
  return y + h
}

/** The badge's label: outlined yellow, white rim, hard black shadow, turned −3°, centred under the logo. */
function drawTape(ctx: CanvasRenderingContext2D, badge: NonNullable<CardLayout['badge']>, cx: number, top: number) {
  ctx.save()
  ctx.font = font(54)
  const tw = ctx.measureText(badge.title).width
  ctx.font = font(33)
  const dw = Math.min(ctx.measureText(badge.detail).width, 480)
  const w = Math.max(tw, dw) + 72
  const h = 54 + 33 + 36
  // Kept inside the card: a long title pulls the label left rather than off the edge.
  ctx.translate(Math.min(cx, CARD_W - 30 - w / 2), top)
  ctx.rotate(rad(-3))
  ctx.fillStyle = BLACK
  ctx.fillRect(-w / 2 + 15, 15, w + 9, h + 9)
  ctx.fillStyle = WHITE
  ctx.fillRect(-w / 2 - 9, -9, w + 18, h + 18)
  ctx.fillStyle = TAPE
  ctx.fillRect(-w / 2, 0, w, h)
  ctx.lineWidth = 9
  ctx.strokeStyle = BLACK
  ctx.strokeRect(-w / 2, 0, w, h)
  ctx.fillStyle = BLACK
  ctx.textAlign = 'center'
  ctx.textBaseline = 'top'
  ctx.font = font(54)
  ctx.fillText(badge.title, 0, 12)
  ctx.font = font(33)
  ctx.fillText(badge.detail, 0, 12 + 60, 480)
  ctx.restore()
}

/** The score: the big number in a 28-point POW burst, the other two as tilted tags beside it. */
function drawScore(ctx: CanvasRenderingContext2D, layout: CardLayout, top: number) {
  const c = palette(layout.who.side)
  const bw = 450
  const bh = 372
  const [value, label] = layout.score.hero
  ctx.save()
  ctx.translate(36 + bw / 2, top + bh / 2)
  ctx.rotate(rad(-5))
  const burst = (dx: number, dy: number) => {
    ctx.beginPath()
    for (let i = 0; i < 28; i++) {
      const a = (i / 28) * Math.PI * 2
      const r = i % 2 ? 0.4 : 0.5
      const px = Math.cos(a) * r * bw + dx
      const py = Math.sin(a) * r * bh + dy
      if (i) ctx.lineTo(px, py)
      else ctx.moveTo(px, py)
    }
    ctx.closePath()
  }
  burst(12, 15)
  ctx.fillStyle = c.burstShadow
  ctx.fill()
  burst(0, 0)
  ctx.fillStyle = c.burst
  ctx.fill()
  ctx.lineWidth = 7.5
  ctx.strokeStyle = c.burstRim
  ctx.stroke()
  ctx.fillStyle = c.burstInk
  ctx.textAlign = 'center'
  ctx.textBaseline = 'alphabetic'
  ctx.font = font(value.length > 4 ? 90 : 120)
  ctx.fillText(value, 0, 24, bw * 0.7)
  ctx.font = font(45)
  ctx.fillText(label, 0, 84)
  ctx.restore()

  const tx = 36 + bw + 36
  const tw = CARD_W - 60 - tx
  layout.score.tags.forEach(([v, l], i) => {
    const ty = top + 54 + i * 156
    ctx.save()
    ctx.translate(tx, ty)
    ctx.rotate(rad(i % 2 ? -2 : 2))
    ctx.fillStyle = c.tagShadow
    ctx.fillRect(12, 12, tw, 114)
    ctx.fillStyle = c.tag
    ctx.fillRect(0, 0, tw, 114)
    const dots = halftone(ctx, c.dots)
    if (dots) {
      ctx.fillStyle = dots
      ctx.fillRect(0, 0, tw, 114)
    }
    ctx.lineWidth = 7.5
    ctx.strokeStyle = c.tagBorder
    ctx.strokeRect(0, 0, tw, 114)
    ctx.fillStyle = c.tagInk
    ctx.textBaseline = 'alphabetic'
    ctx.font = font(v.length > 4 ? 66 : 84)
    ctx.fillText(v, 30, 84)
    const vw = ctx.measureText(v).width
    ctx.font = font(42)
    ctx.fillText(l, 30 + vw + 24, 84)
    ctx.restore()
  })
}

/** The bottom: a fade to black, the endgame line, the power-up logos, and the footer on the saved copy only. */
function drawBottom(ctx: CanvasRenderingContext2D, layout: CardLayout, chipLogos: (Img | null)[], endgameLogo: Img | null, footer: boolean) {
  // Lay out the power-up logos first (rows, bottom up), so the fade starts above them. A logo that failed to load is left out.
  const perRow = Math.floor((CARD_W - 84 + CHIP_GAP) / (CHIP + CHIP_GAP))
  const shown = layout.chips.flatMap((c, i) => (chipLogos[i] ? [{ ...c, img: chipLogos[i]! }] : []))
  const rows = Array.from({ length: Math.ceil(shown.length / perRow) }, (_, r) => shown.slice(r * perRow, (r + 1) * perRow))
  const ROW_H = CHIP + 30
  const footY = CARD_H - 42 - 60
  const chipsTop = footY - 30 - rows.length * ROW_H
  const endY = chipsTop - 90
  const fadeTop = endY - 200
  const fade = ctx.createLinearGradient(0, fadeTop, 0, fadeTop + 240)
  fade.addColorStop(0, 'rgba(10,10,11,0)')
  fade.addColorStop(1, 'rgba(10,10,11,.92)')
  ctx.fillStyle = fade
  ctx.fillRect(0, fadeTop, CARD_W, CARD_H - fadeTop)

  // Endgame line.
  ctx.textAlign = 'left'
  ctx.textBaseline = 'middle'
  ctx.font = font(45)
  ctx.fillStyle = WHITE
  let x = 42
  if (endgameLogo) {
    ctx.drawImage(endgameLogo, x, endY - 51, 102, 102)
    x += 120
  }
  ctx.fillText(layout.endgame.text, x, endY + 4, CARD_W - x - 42)

  // Power-up logos, each with its rarity's colour as a bar under it.
  let y = chipsTop
  for (const row of rows) {
    let cx = 42
    for (const c of row) {
      ctx.drawImage(c.img, cx, y, CHIP, CHIP)
      roundRect(ctx, cx + CHIP * 0.2, y + CHIP + 6, CHIP * 0.6, 10, 5)
      ctx.fillStyle = c.colour
      ctx.fill()
      cx += CHIP + CHIP_GAP
    }
    y += ROW_H
  }

  if (!footer) return
  // Footer: the park on the left, the handle on the right (@play. in white, kejar in volt).
  ctx.textBaseline = 'middle'
  ctx.globalAlpha = 0.55
  ctx.font = font(36)
  ctx.fillStyle = WHITE
  ctx.fillText(layout.footer.park, 42, footY + 32, 520)
  ctx.globalAlpha = 1
  ctx.font = font(54)
  const brandW = ctx.measureText(layout.footer.handle.brand).width
  ctx.textAlign = 'right'
  ctx.fillStyle = VOLT
  ctx.fillText(layout.footer.handle.brand, CARD_W - 42, footY + 32)
  ctx.fillStyle = WHITE
  ctx.fillText(layout.footer.handle.lead, CARD_W - 42 - brandW, footY + 32)
  ctx.textAlign = 'left'
}

function roundRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  ctx.beginPath()
  ctx.moveTo(x + r, y)
  ctx.arcTo(x + w, y, x + w, y + h, r)
  ctx.arcTo(x + w, y + h, x, y + h, r)
  ctx.arcTo(x, y + h, x, y, r)
  ctx.arcTo(x, y, x + w, y, r)
  ctx.closePath()
}

import { createElement } from 'react'
import type { LatLng } from '../../../shared/types.js'
import EndgameLogo from '../EndgameLogo'
import Sticker from '../Sticker'
import type { CardArena, CardBase } from './base'
import { CARD_H, CARD_W, TIER_COLOUR, type CardLayout } from './layout'
import { loadImage, loadSvgImage, svgMarkup } from './stickerImage'

/**
 * Paints layout B, "poster" (share card design, 2026-11-30; mockup app/mockups/share-card/), on a 1080 x 1920 canvas:
 * the park full-bleed, the route, each claimed power-up standing up above its station, the caption and comic result
 * panel at the top, then the endgame line, the power-up chips, the logo and the handle. Every word in Kejar Hand.
 * Sizes are the mockup's 360 x 640 card times 3.
 */
const BLACK = '#0A0A0B'
const WHITE = '#F5F5F3'
const VOLT = '#C6FF3D'
const FONT = '"Kejar Hand", Geist, sans-serif'
const font = (px: number) => `${px}px ${FONT}`
/** A power-up logo's size in the bottom row, and the gap between them. */
const CHIP = 150
const CHIP_GAP = 18

export async function drawCard(canvas: HTMLCanvasElement, layout: CardLayout, base: CardBase, arena: CardArena): Promise<void> {
  canvas.width = CARD_W
  canvas.height = CARD_H
  const ctx = canvas.getContext('2d')
  if (!ctx) throw new Error('This phone cannot draw the card')
  await document.fonts.load(font(64))
  const { stickers, chipLogos, endgameLogo, logo } = await loadAssets(layout)

  ctx.fillStyle = BLACK
  ctx.fillRect(0, 0, CARD_W, CARD_H)
  if (base.image) ctx.drawImage(base.image, 0, 0, CARD_W, CARD_H)
  else drawBoard(ctx, base, arena)
  drawJail(ctx, base, arena.jail)
  drawRoute(ctx, base, layout.route)
  layout.stickers.forEach((s, i) => {
    const img = stickers[i]
    if (img) drawSticker(ctx, base.project(s.at), img, TIER_COLOUR[s.tier])
  })
  drawTop(ctx, layout)
  drawBottom(ctx, layout, chipLogos, endgameLogo, logo)
}

/** The card's pictures; one that fails to load is left off the card instead of failing it. */
export async function loadAssets(layout: Pick<CardLayout, 'stickers' | 'chips' | 'endgame'>) {
  const soft = <T,>(p: Promise<T>) => p.catch(() => null)
  const logoOf = (kind: CardLayout['chips'][number]['kind'], size: number, tilt: number) => soft(loadSvgImage(svgMarkup(createElement(Sticker, { kind, size, tilt }))))
  const [stickers, chipLogos, endgameLogo, logo] = await Promise.all([
    Promise.all(layout.stickers.map((s) => logoOf(s.kind, 132, -6))),
    Promise.all(layout.chips.map((c, i) => logoOf(c.kind, CHIP, i % 2 ? 5 : -5))),
    layout.endgame.kind ? soft(loadSvgImage(svgMarkup(createElement(EndgameLogo, { kind: layout.endgame.kind, size: 102, tilt: -6 })))) : Promise.resolve(null),
    soft(loadImage('/logo-volt.png')),
  ])
  return { stickers, chipLogos, endgameLogo, logo }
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

/** A Kejar's route as a solid volt line; a Dikejar's as white dots joined by a dotted line. */
function drawRoute(ctx: CanvasRenderingContext2D, base: CardBase, route: CardLayout['route']) {
  const pts = route.points.map(base.project)
  if (!pts.length) return
  ctx.lineCap = 'round'
  ctx.lineJoin = 'round'
  ctx.beginPath()
  pts.forEach((p, i) => (i ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y)))
  if (route.style === 'solid') {
    ctx.lineWidth = 12
    ctx.strokeStyle = VOLT
    ctx.stroke()
    return
  }
  ctx.setLineDash([6, 21])
  ctx.lineWidth = 7.5
  ctx.strokeStyle = WHITE
  ctx.stroke()
  ctx.setLineDash([])
  for (const p of pts) {
    ctx.beginPath()
    ctx.arc(p.x, p.y, 13, 0, Math.PI * 2)
    ctx.fillStyle = WHITE
    ctx.fill()
    ctx.lineWidth = 6
    ctx.strokeStyle = BLACK
    ctx.stroke()
  }
}

/** A power-up standing up above where it was claimed: a shadow on the ground, a stick in its rarity colour, the sticker. */
function drawSticker(ctx: CanvasRenderingContext2D, at: { x: number; y: number }, img: HTMLImageElement, colour: string) {
  ctx.beginPath()
  ctx.ellipse(at.x, at.y, 42, 16, 0, 0, Math.PI * 2)
  ctx.fillStyle = 'rgba(0,0,0,.45)'
  ctx.fill()
  ctx.fillStyle = colour
  ctx.fillRect(at.x - 3, at.y - 138, 6, 138)
  ctx.drawImage(img, at.x - 66, at.y - 138 - 120, 132, 132)
}

/** The caption tag and the comic result panel, top left, both slightly tilted. */
function drawTop(ctx: CanvasRenderingContext2D, layout: CardLayout) {
  // Caption tag: white, thick black border.
  ctx.save()
  ctx.translate(42, 60)
  ctx.rotate((-2 * Math.PI) / 180)
  ctx.font = font(39)
  const capW = ctx.measureText(layout.caption).width + 48
  ctx.fillStyle = WHITE
  ctx.fillRect(0, 0, capW, 66)
  ctx.lineWidth = 7.5
  ctx.strokeStyle = BLACK
  ctx.strokeRect(0, 0, capW, 66)
  ctx.fillStyle = BLACK
  ctx.textBaseline = 'middle'
  ctx.fillText(layout.caption, 24, 36)
  ctx.restore()

  // Result panel: the comic panel look (black border, white outline, halftone, hard shadow).
  ctx.save()
  ctx.translate(48, 170)
  ctx.rotate((-2.5 * Math.PI) / 180)
  ctx.font = font(132)
  const bigW = ctx.measureText(layout.big).width
  ctx.font = font(45)
  const lineW = layout.line ? ctx.measureText(layout.line).width : 0
  const w = Math.min(CARD_W - 120, Math.max(bigW, lineW) + 72)
  const h = layout.line ? 230 : 170
  ctx.fillStyle = BLACK
  ctx.fillRect(12, 15, w, h)
  ctx.fillStyle = WHITE
  ctx.fillRect(-7.5, -7.5, w + 15, h + 15)
  ctx.fillStyle = layout.panel.fill
  ctx.fillRect(0, 0, w, h)
  const dots = halftone(ctx)
  if (dots) {
    ctx.fillStyle = dots
    ctx.fillRect(0, 0, w, h)
  }
  ctx.lineWidth = 9
  ctx.strokeStyle = BLACK
  ctx.strokeRect(0, 0, w, h)
  ctx.fillStyle = layout.panel.ink
  ctx.textBaseline = 'alphabetic'
  ctx.font = font(132)
  ctx.fillText(layout.big, 36, 132, w - 72)
  if (layout.line) {
    ctx.font = font(45)
    ctx.fillText(layout.line, 36, 196, w - 72)
  }
  ctx.restore()
}

/** The bottom: a fade to black, the endgame line, the power-up logos, the Kejar logo and the handle. */
function drawBottom(
  ctx: CanvasRenderingContext2D,
  layout: CardLayout,
  chipLogos: (HTMLImageElement | null)[],
  endgameLogo: HTMLImageElement | null,
  logo: HTMLImageElement | null,
) {
  // Lay out the power-up logos first (rows, bottom up), so the fade starts above them. A logo that failed to load is left out.
  const perRow = Math.floor((CARD_W - 84 + CHIP_GAP) / (CHIP + CHIP_GAP))
  const shown = layout.chips.flatMap((c, i) => (chipLogos[i] ? [{ ...c, img: chipLogos[i]! }] : []))
  const rows = Array.from({ length: Math.ceil(shown.length / perRow) }, (_, r) => shown.slice(r * perRow, (r + 1) * perRow))
  const ROW_H = CHIP + 30
  const footY = CARD_H - 42 - 60
  const chipsTop = footY - 30 - rows.length * ROW_H
  const endY = chipsTop - 120
  const fadeTop = endY - 160
  const fade = ctx.createLinearGradient(0, fadeTop, 0, fadeTop + 240)
  fade.addColorStop(0, 'rgba(10,10,11,0)')
  fade.addColorStop(1, 'rgba(10,10,11,.92)')
  ctx.fillStyle = fade
  ctx.fillRect(0, fadeTop, CARD_W, CARD_H - fadeTop)

  // Endgame line.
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

  // Footer: logo left, handle right.
  if (logo) {
    const h = 60
    ctx.drawImage(logo, 42, footY, (logo.width / logo.height) * h, h)
  }
  ctx.font = font(51)
  ctx.fillStyle = WHITE
  ctx.textAlign = 'right'
  ctx.fillText(layout.handle, CARD_W - 42, footY + 32)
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

/** The comic panels' halftone: small dark dots on a 21 px grid. */
function halftone(ctx: CanvasRenderingContext2D): CanvasPattern | null {
  const tile = document.createElement('canvas')
  tile.width = 21
  tile.height = 21
  const t = tile.getContext('2d')
  if (!t) return null
  t.fillStyle = 'rgba(0,0,0,.22)'
  t.beginPath()
  t.arc(3.5, 3.5, 3.3, 0, Math.PI * 2)
  t.fill()
  return ctx.createPattern(tile, 'repeat')
}

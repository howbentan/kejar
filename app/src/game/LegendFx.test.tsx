import { cleanup, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'
import { LEGEND_FX, SketchBorder, SlotFx } from './LegendFx'
import PowerCard from './PowerCard'

afterEach(cleanup)

describe('legendary doodle effects', () => {
  it('each legendary has its own colour and three doodles of its own, Pontianak in red', () => {
    expect(LEGEND_FX.bomoh.colour).toBe('#E63946')
    expect(LEGEND_FX.dato.colour).toBe('#FFD60A')
    expect(LEGEND_FX.ring.colour).toBe('#FFA94D')
    expect(LEGEND_FX.hijau.colour).toBe('#3FA86B')
    for (const k of ['dato', 'ring', 'bomoh', 'hijau'] as const) expect(LEGEND_FX[k].doodles).toHaveLength(3)
    // No legendary shares another's doodles.
    const all = Object.values(LEGEND_FX).flatMap((f) => f.doodles)
    expect(new Set(all).size).toBe(all.length)
  })

  it('the border is three hand-drawn strokes, layered', () => {
    const { container } = render(<SketchBorder variant="card" />)
    expect(container.querySelectorAll('svg.sketch path')).toHaveLength(3)
  })

  it('a legendary card is framed by the sketch border and floats six of its own doodles', () => {
    const { container } = render(<PowerCard kind="bomoh" big />)
    const fx = screen.getByTestId('scribbles')
    expect(fx).toHaveAttribute('data-kind', 'bomoh')
    expect(fx.querySelectorAll('svg.sketch path')).toHaveLength(3)
    expect(fx.querySelectorAll('.ldd')).toHaveLength(6)
    expect((container.querySelector('.power-card') as HTMLElement).style.getPropertyValue('--leg')).toBe('#E63946')
  })

  it('a legendary slot gets the sketch border and three doodles', () => {
    const { container } = render(<SlotFx kind="ring" />)
    expect(container.querySelectorAll('svg.sketch path')).toHaveLength(3)
    expect(container.querySelectorAll('.ldd')).toHaveLength(3)
  })
})

import { cleanup, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { View } from '../../shared/views.js'
import { testView } from '../screens/testView'

const maps = vi.hoisted(() => [] as { pins?: { label?: string; lat: number; lng: number }[]; fit?: unknown }[])
vi.mock('./Map', () => ({ default: (p: { pins?: { label?: string; lat: number; lng: number }[]; fit?: unknown }) => (maps.push(p), <div data-testid="box-map" />) }))

import CollectBoxes from './CollectBoxes'

afterEach(() => {
  cleanup()
  maps.length = 0
})

const box = (legendary: string, side: 'dikejar' | 'kejar', dropped: boolean, claimed: boolean) => ({
  legendary,
  side,
  suggested: { lat: 3, lng: 101 },
  dropped: dropped ? { lat: 3.1, lng: 101.6 } : null,
  claimed,
})
const withBoxes = (tupperware: unknown) => testView({ phase: 'ended', tupperware: tupperware as View['tupperware'] })

describe('CollectBoxes: one list for the boxes after the game', () => {
  it('names each hidden box once and says what to do with it and its slip', () => {
    render(<CollectBoxes view={withBoxes({ dato: box('dato', 'dikejar', true, true), bomoh: box('bomoh', 'kejar', true, false) })} />)
    expect(screen.getByText('Collect your Tupperware')).toBeInTheDocument()
    expect(document.querySelectorAll('svg.tub')).toHaveLength(2)
    expect(screen.getByText('Dato Seri: found. Bin its slip.')).toBeInTheDocument()
    expect(screen.getByText('Pontianak: not opened. Bawa balik, keep its slip.')).toBeInTheDocument()
  })

  it('one small map pins every unopened box by name, framed with the start; found boxes get no pin', () => {
    const near = { ...box('hijau', 'kejar', true, false), dropped: { lat: 3.2, lng: 101.7 } }
    const view = withBoxes({ dato: box('dato', 'dikejar', true, true), bomoh: box('bomoh', 'kejar', true, false), hijau: near })
    render(<CollectBoxes view={view} />)
    expect(screen.getAllByTestId('box-map')).toHaveLength(1)
    expect(maps.at(-1)?.pins?.map((p) => p.label)).toEqual(['Pontianak', 'Mak Kau Hijau'])
    expect(maps.at(-1)?.fit).toEqual([{ lat: 3.1, lng: 101.6 }, { lat: 3.2, lng: 101.7 }, view.arena.start])
  })

  it('no map when every box was found', () => {
    render(<CollectBoxes view={withBoxes({ dato: box('dato', 'dikejar', true, true) })} />)
    expect(screen.queryByTestId('box-map')).toBeNull()
  })

  it('skips a box that was never hidden, and shows nothing with no boxes', () => {
    const { container, rerender } = render(<CollectBoxes view={withBoxes({ dato: box('dato', 'dikejar', false, false) })} />)
    expect(container.textContent).toBe('')
    rerender(<CollectBoxes view={withBoxes(null)} />)
    expect(container.textContent).toBe('')
  })
})

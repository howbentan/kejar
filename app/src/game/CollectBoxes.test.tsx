import { cleanup, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'
import type { View } from '../../shared/views.js'
import CollectBoxes from './CollectBoxes'

afterEach(cleanup)

const box = (side: 'dikejar' | 'kejar', dropped: boolean, claimed: boolean) => ({ side, suggested: { lat: 3, lng: 101 }, dropped: dropped ? { lat: 3, lng: 101 } : null, claimed })

describe('CollectBoxes (slips without numbers, 2026-12-11)', () => {
  it('tells the organiser per hidden box whether to bin or keep its slip', () => {
    const tupperware = { dato: { legendary: 'dato', ...box('dikejar', true, true) }, bomoh: { legendary: 'bomoh', ...box('kejar', true, false) } } as View['tupperware']
    render(<CollectBoxes tupperware={tupperware} />)
    expect(screen.getByText('Collect your Tupperware')).toBeInTheDocument()
    expect(document.querySelectorAll('svg.tub')).toHaveLength(2)
    expect(screen.getByText('Dikejar box: found. Bin its slip.')).toBeInTheDocument()
    expect(screen.getByText('Kejar box: not found. Keep its slip for next time.')).toBeInTheDocument()
  })

  it('skips a box that was never hidden, and shows nothing with no boxes', () => {
    const { container, rerender } = render(<CollectBoxes tupperware={{ dato: { legendary: 'dato', ...box('dikejar', false, false) } } as View['tupperware']} />)
    expect(container.textContent).toBe('')
    rerender(<CollectBoxes tupperware={null} />)
    expect(container.textContent).toBe('')
  })
})

import { cleanup, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'
import { LEGENDARY_NAME } from '../../shared/legendaries.js'
import { FAQ } from './faq'
import PowerCard from './PowerCard'
import { INFO, HOW } from './powerInfo'
import { BOMOH_FOUND } from './PowerUpHand'
import { ART, EXTRA_NAME } from './stickerArt'

afterEach(cleanup)

/** Every string value inside a nested object (keys are internal ids and may stay `bomoh`). */
const values = (o: unknown): string[] =>
  typeof o === 'string' ? [o] : o && typeof o === 'object' ? Object.values(o).flatMap(values) : []

describe('Bomoh becomes Pontianak (design 2026-12-01)', () => {
  it('is named Pontianak wherever players see it', () => {
    expect(EXTRA_NAME.bomoh).toBe('Pontianak')
    expect(LEGENDARY_NAME.bomoh).toBe('Pontianak')
    expect(BOMOH_FOUND).toBe('Pontianak found! Every Dikejar shows up for Kejar at the next 2 pings.')
    render(<PowerCard kind="bomoh" />)
    expect(screen.getAllByText('Pontianak').length).toBeGreaterThan(0)
  })

  it('her sticker is the pontianak: black hair and red eyes', () => {
    expect(ART.bomoh).toContain('#1E1E24')
    expect(ART.bomoh).toContain('#E63946')
  })

  it('no player-facing text still says Bomoh', () => {
    const text = [...values(INFO), ...values(HOW), ...values(FAQ), ...values(EXTRA_NAME), ...values(LEGENDARY_NAME), BOMOH_FOUND]
    expect(text.filter((t) => /bomoh/i.test(t))).toEqual([])
  })
})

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
    expect(BOMOH_FOUND).toBe('Pontianak! Every Dikejar shows for the next 2 pings.')
    render(<PowerCard kind="bomoh" />)
    expect(screen.getAllByText('Pontianak').length).toBeGreaterThan(0)
  })

  it('her sticker is the pontianak on a red blood moon: dark hair, red eyes, arms out (legendary redesign N)', () => {
    expect(ART.bomoh).toContain('#2B2033')
    expect(ART.bomoh).toMatch(/^<circle cx="50" cy="38" r="38" fill="#E63946"/)
  })

  it('no player-facing text still says Bomoh', () => {
    const text = [...values(INFO), ...values(HOW), ...values(FAQ), ...values(EXTRA_NAME), ...values(LEGENDARY_NAME), BOMOH_FOUND]
    expect(text.filter((t) => /bomoh/i.test(t))).toEqual([])
  })
})

describe('Pontianak in setup and the Grab layout (final review)', () => {
  it("her setup switch is her red, not Bomoh's cream", async () => {
    const { LEGENDARY_OWN } = await import('./PowerCard')
    expect(LEGENDARY_OWN.bomoh).toBe('#D7192D')
  })

  it("the Grab fan fits a 360 px phone and a short screen's title stays reachable", async () => {
    const fs = await import('node:fs')
    const css = fs.readFileSync('src/styles/tokens.css', 'utf8')
    expect(css).toMatch(/\.grab \{[^}]*justify-content: safe center/)
    expect(css).toMatch(/\.grab \{[^}]*overflow-x: hidden/)
    expect(css).toMatch(/@media \(max-width: 389px\) \{ \.grab-card \+ \.grab-card/)
  })
})

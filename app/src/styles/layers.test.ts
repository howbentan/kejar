import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'

const css = readFileSync(resolve(process.cwd(), 'src/styles/tokens.css'), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '')
const zOf = (selector: string) => {
  const m = css.match(new RegExp(`(^|\\n)${selector.replace('.', '\\.')} \\{[^}]*z-index: (\\d+)`))
  if (!m) throw new Error(`no z-index for ${selector}`)
  return Number(m[2])
}

describe('screen layers (tokens.css)', () => {
  it('keeps the SOS button above the pause screen, so SOS works while paused', () => {
    expect(zOf('.sos-icon')).toBeGreaterThan(zOf('.paused-over'))
  })

  // Review 2026-12-12: the game-start and chase-start pops covered SOS, so the first tap only skipped the pop.
  it.each(['.gs', '.cs'])('keeps the SOS button above the %s start pop', (pop) => {
    expect(zOf('.sos-icon')).toBeGreaterThan(zOf(pop))
  })

  // Seen in a browser playtest: the button showed over the pause screen, but the sheet it opened sat under it, so
  // "Hold to send SOS" took no taps. The sheet and its shade go over every screen a player can be stuck behind.
  it.each(['.paused-over', '.hijau-takeover', '.endgame-takeover', '.endgame-sheet', '.notif-shade', '.sos-takeover', '.rv'])(
    'opens the SOS sheet over %s',
    (cover) => {
      expect(zOf('.sos-shade')).toBeGreaterThan(zOf(cover))
      expect(zOf('.sos-sheet')).toBeGreaterThan(zOf('.sos-shade'))
    },
  )
})

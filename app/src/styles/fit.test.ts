import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'

const css = readFileSync(resolve(process.cwd(), 'src/styles/tokens.css'), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '')
/** The value of `prop` in the last rule written for exactly `selector`. */
const last = (selector: string, prop: string) => {
  const re = new RegExp(`(^|\\n)${selector.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')} \\{([^}]*)\\}`, 'g')
  let v: string | null = null
  for (const m of css.matchAll(re)) {
    const p = new RegExp(`(?:^|;|\\s)${prop}:\\s*([^;]+)`).exec(m[2])
    if (p) v = p[1].trim()
  }
  return v
}

// Seen in the 2026-12-13 playtest at phone size.
describe('text that must not collide (tokens.css)', () => {
  it("leaves room on the right of a closable warning for its ✕, so the ✕ doesn't sit on the text", () => {
    expect(parseFloat(last('.chase-warning.closable', 'padding-right') ?? '0')).toBeGreaterThanOrEqual(36)
  })

  it('spaces a wrapped comic panel title (e.g. "next ping 0:55") so its two lines do not overlap', () => {
    const font = last('.comic-title', 'font') ?? ''
    const lh = Number(/\/\s*([\d.]+)/.exec(font)?.[1] ?? last('.comic-title', 'line-height') ?? 0)
    expect(lh).toBeGreaterThanOrEqual(1.25)
  })
})

// Playtest 2026-12-13: house arrest is seen from the top now, so the intro's ring lands round, not tipped back.
describe('the Super Ring intro (tokens.css)', () => {
  it('ends on a round ring, matching the flat float', () => {
    const frames = /@keyframes ri-hole \{([^\n]*)\}/.exec(css)?.[1] ?? ''
    expect(frames).toContain('opacity')
    expect(frames).not.toContain('scaleY')
  })
})

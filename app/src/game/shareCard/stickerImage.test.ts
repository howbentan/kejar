import { createElement } from 'react'
import { describe, expect, it } from 'vitest'
import Sticker from '../Sticker'
import { svgMarkup } from './stickerImage'

describe('svgMarkup', () => {
  it('turns a sticker into standalone SVG markup an image can load, filters and all', () => {
    const s = svgMarkup(createElement(Sticker, { kind: 'shield', size: 120 }))
    expect(s.startsWith('<svg')).toBe(true)
    expect(s).toContain('xmlns="http://www.w3.org/2000/svg"')
    expect(s).toMatch(/<filter id="[^"]+"/)
  })
})

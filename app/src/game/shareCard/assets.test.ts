import { afterEach, describe, expect, it, vi } from 'vitest'
import { loadAssets } from './draw'

vi.mock('./stickerImage', () => ({
  svgMarkup: () => '<svg/>',
  loadSvgImage: vi.fn(async () => {
    throw new Error('Could not load blob:x')
  }),
  loadImage: vi.fn(async () => {
    throw new Error('no logo')
  }),
}))
afterEach(() => vi.restoreAllMocks())

describe('loadAssets', () => {
  it('a sticker, endgame logo or logo that fails to load is left out, not a failed card', async () => {
    const a = await loadAssets({ stickers: [{ kind: 'shield', tier: 'common', at: { lat: 3, lng: 101 } }], chips: [{ kind: 'toyol', colour: '#fff' }], endgame: { kind: 'banjir', text: '' }, badge: { id: 'hebat', title: 'hang hebat', detail: '' } } as never)
    expect(a).toEqual({ stickers: [null], chipLogos: [null], endgameLogo: null, badge: null, letters: [null, null, null, null] })
  })
})

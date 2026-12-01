import { cleanup, render } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'

const geo = vi.hoisted(() => ({ calls: [] as [number, number][] }))
vi.mock('./geometry', async (orig) => {
  const real = await orig<typeof import('./geometry')>()
  return {
    ...real,
    stageGeometry: (w: number, h: number) => {
      geo.calls.push([w, h])
      return real.stageGeometry(w, h)
    },
  }
})

import HomeLogo from './HomeLogo'

afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
})

it("measures the stage's own size, not the box of a tilted parent (the home page's comic panel)", () => {
  // A stage turned -2 degrees: its bounding box is bigger than the stage itself.
  vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockReturnValue({ width: 344, height: 156, top: 0, left: 0, right: 344, bottom: 156, x: 0, y: 0, toJSON: () => ({}) })
  vi.spyOn(HTMLElement.prototype, 'offsetWidth', 'get').mockReturnValue(339)
  vi.spyOn(HTMLElement.prototype, 'offsetHeight', 'get').mockReturnValue(144)
  render(<HomeLogo mode="home" inverted />)
  expect(geo.calls.at(-1)).toEqual([339, 144])
})

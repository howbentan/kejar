import type { ReactElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'

/** A React SVG (a sticker, an endgame logo) as standalone markup an <img> can load: filters, ids and all. */
export function svgMarkup(node: ReactElement): string {
  const s = renderToStaticMarkup(node)
  return s.includes('xmlns=') ? s : s.replace('<svg', '<svg xmlns="http://www.w3.org/2000/svg"')
}

/** Loads SVG markup into an image for the canvas (through a blob URL, freed once loaded). */
export function loadSvgImage(markup: string): Promise<HTMLImageElement> {
  return loadImage(URL.createObjectURL(new Blob([markup], { type: 'image/svg+xml' })), true)
}

/** Loads an image by URL; `revoke` frees a blob URL once it has loaded or failed. */
export function loadImage(src: string, revoke = false): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image()
    img.onload = () => {
      if (revoke) URL.revokeObjectURL(src)
      resolve(img)
    }
    img.onerror = () => {
      if (revoke) URL.revokeObjectURL(src)
      reject(new Error(`Could not load ${src}`))
    }
    img.src = src
  })
}

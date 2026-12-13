export type Platform = 'ios' | 'android' | 'other'

/** `touchPoints` is navigator.maxTouchPoints: iPadOS 13+ Safari says it is a Mac, and only its touch screen gives it away. */
export function platformOf(ua: string, touchPoints = 0): Platform {
  if (/iPhone|iPad|iPod/.test(ua) || (/Macintosh/.test(ua) && touchPoints > 1)) return 'ios'
  if (/Android/.test(ua)) return 'android'
  return 'other'
}

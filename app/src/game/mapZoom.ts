/** The Earth's circumference at the equator, in metres (web mercator). */
const EARTH_M = 40_075_016.686
/** MapLibre draws the world 512 px wide at zoom 0. */
const WORLD_PX = 512

/** Metres per screen pixel at a zoom and latitude, on a MapLibre map. */
export function metresPerPixel(zoom: number, lat: number): number {
  return (EARTH_M * Math.cos((lat * Math.PI) / 180)) / (WORLD_PX * 2 ** zoom)
}

/** The zoom that shows `radiusM` metres as exactly `px` pixels at that latitude. */
export function zoomForRadius(radiusM: number, lat: number, px: number): number {
  return Math.log2((EARTH_M * Math.cos((lat * Math.PI) / 180) * px) / (WORLD_PX * radiusM))
}

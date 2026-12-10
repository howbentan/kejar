import { useEffect, useRef, useState } from 'react'
import { distanceM } from '../../shared/geo.js'
import type { FloodNow } from '../../shared/flood.js'
import type { Arena, LatLng } from '../../shared/types.js'
import GameMap from './Map'
import { WaitingLine } from './Runner'

/** Within this distance the runner has reached Penjara, and the spectator view takes over (motion design §5). */
export const ARRIVED_M = 30
/** The walk map's height: the biggest thing on the Penjara screen. */
const WALK_MAP_PX = 380
/** No fix by now: point at the pin instead of waiting. */
const NO_FIX_MS = 10_000

/**
 * Walk to Penjara (motion design §5): worked out on this phone only. It watches the phone's own GPS and never
 * sends it, so a jailed runner still isn't tracked (base spec §6).
 */
export function WalkGuide({
  jail,
  arena,
  onArrived,
  onLost,
  onDistance,
  flood = null,
}: {
  jail: LatLng
  arena?: Arena
  /** Banjir Kilat's water, so the walk to a flooded Penjara shows it. */
  flood?: FloodNow | null
  onArrived: () => void
  onLost?: () => void
  /** The live distance, for a caller that wants to show it somewhere other than this component's own line (e.g. a ticket). */
  onDistance?: (m: number | null) => void
}) {
  const [here, setHere] = useState<LatLng | null>(null)
  const [lost, setLost] = useState(false)
  const arrived = useRef(false)
  // Once we've had a fix, a passing error (phones report "position unavailable" now and then) isn't "lost".
  const hadFix = useRef(false)

  useEffect(() => {
    const geo = navigator.geolocation
    if (!geo) {
      setLost(true)
      return
    }
    const give = window.setTimeout(() => !hadFix.current && setLost(true), NO_FIX_MS)
    const id = geo.watchPosition(
      (p) => {
        window.clearTimeout(give)
        hadFix.current = true
        setLost(false)
        setHere({ lat: p.coords.latitude, lng: p.coords.longitude })
      },
      () => !hadFix.current && setLost(true),
      { enableHighAccuracy: true, maximumAge: 5_000 },
    )
    return () => {
      window.clearTimeout(give)
      geo.clearWatch(id)
    }
  }, [])

  useEffect(() => {
    if (lost) onLost?.()
  }, [lost, onLost])

  const metres = here ? distanceM(here, jail) : null
  useEffect(() => {
    if (metres !== null && metres <= ARRIVED_M && !arrived.current) {
      arrived.current = true
      onArrived()
    }
  }, [metres, onArrived])
  useEffect(() => {
    onDistance?.(metres)
    // Only the value matters to the caller; a new onDistance identity each render shouldn't re-fire this.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [metres])

  const distance = metres !== null && !lost ? <p className="walk-distance">{`${Math.round(metres / 10) * 10} M · WALK, DON'T RUN`}</p> : null
  return (
    <div className="walk-guide">
      {arena && here && !lost ? (
        // The centre of the Penjara screen (owner, 2026-12-10): big, framed on you and Penjara, the path between, the distance on top.
        <div className="walk-map">
          <GameMap
            arena={arena}
            dots={[{ id: 'me', kind: 'me', lat: here.lat, lng: here.lng, at: new Date().toISOString(), revealedBy: null }]}
            route={{ from: here, to: jail }}
            fit={[here, jail]}
            height={WALK_MAP_PX}
            flood={flood}
          />
          {distance}
        </div>
      ) : (
        distance ?? (lost ? <p className="muted">Walk to the PENJARA pin on the map.</p> : <WaitingLine>Finding you</WaitingLine>)
      )}
    </div>
  )
}

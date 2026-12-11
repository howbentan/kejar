import { useCallback, useState } from 'react'
import type { LocationTrouble } from '../game/useGameState'
import { ARREST_MS, ARREST_RADIUS_M } from '../../shared/arrest.js'
import { distanceM } from '../../shared/geo.js'
import type { View } from '../../shared/views.js'
import GameMap from '../game/Map'
import { clock, useServerNow } from '../game/time'
import { Screen } from '../game/ui'
import { useWakeLock } from '../game/useWakeLock'
import { Feed, useLocationPings } from './RunnerChase'
import LocationOff from './LocationOff'
import RingPop from '../game/rescue/RingPop'
import FloatRing, { ARREST_RING_PX, fallbackProjector, insideEdge } from '../game/FloatRing'
import type { MapProjector } from '../game/Map'
import DatoSlot from '../game/DatoSlot'

/**
 * How often a phone under house arrest sends a fresh fix. The release check wants one from the last 20 s, and a still
 * phone's position watch may say nothing, so this asks every few seconds (and once straight away, which starts a
 * waiting house arrest).
 */
export const ARREST_PING_MS = 5_000

/**
 * Super Ring's house arrest (new power-ups §6.2), in place of the chase screen while `view.arrest` is set: the time
 * left in a comic panel (held still while paused), the live map in 3D, clipped to the 26 m line, inside a Super Ring
 * float that is bitten away as time runs out (design G4), how far I am from the edge, and the one rule. While it waits for a
 * fresh fix (after an auto-jail or Mak Kau Hijau) it asks them to open Kejar, with the seconds left. `released` is
 * the moment after it ends free: the Super Ring pop (bail revoked goes to the normal Penjara screen).
 */
export default function HouseArrest({ code, view, released = false, locationOff = false }: { code: string; view: View; released?: boolean; locationOff?: LocationTrouble | true }) {
  const ticking = useServerNow(view.now)
  const now = view.paused ? view.now : ticking
  const arrest = released ? null : view.arrest
  // The server only moves on when an open phone polls, and the release check needs fresh fixes: keep the screen on.
  useWakeLock(!!arrest)
  useLocationPings(code, !!arrest && !view.paused, ARREST_PING_MS, true)
  // The map hands over how it projects the ground, so the float sits on the 26 m line in 3D.
  const [project, setProject] = useState<MapProjector | null>(null)
  const onCamera = useCallback((p: MapProjector) => setProject(() => p), [])

  if (!arrest) {
    return (
      <div className="moment rescue-end rp-end" role="status" aria-label="Free! Super Ring is spent.">
        <RingPop />
      </div>
    )
  }

  if (arrest.endsAt === null) {
    // No deadline to show (shouldn't happen while waiting): leave the seconds out rather than read `0 s`.
    const left = arrest.openBy === null ? null : Math.max(0, Math.ceil((arrest.openBy - now) / 1000))
    return (
      <Screen eyebrow="HOUSE ARREST">
        <h1 className="jail-title">Open Kejar to start house arrest</h1>
        <LocationOff off={locationOff} />
        {left !== null && (
          <div className="arrest-count" style={{ fontSize: 48 }}>
            {`${left} s`}
          </div>
        )}
        <p className="muted">{`Finding you. Your ${ARREST_RADIUS_M} m circle starts where you stand.`}</p>
        <p className="muted">Keep Kejar open.</p>
        <GameMap arena={view.arena} dots={view.dots} height={220} />
        <Feed view={view} />
      </Screen>
    )
  }

  const left = Math.max(0, arrest.endsAt - now)
  const me = view.dots.find((d) => d.kind === 'me')
  const fromCentre = arrest.center && me ? distanceM(arrest.center, me) : null
  const toEdge = fromCentre === null ? null : Math.max(0, Math.round(ARREST_RADIUS_M - fromCentre))
  // The stretch of ring nearest them glows red once they're in the outer half of the circle.
  const centre = arrest.center
  const projector = centre ? (project ?? fallbackProjector(centre, RING_BOX.w, RING_BOX.h)) : null
  const nearAngle = arrest.center && me && toEdge !== null && toEdge <= ARREST_RADIUS_M / 2 ? bearing(arrest.center, me) : null
  return (
    <Screen eyebrow="HOUSE ARREST">
      <ArrestComic left={left} />
      <LocationOff off={locationOff} />
      <div className="arrest-ringmap">
        <div className="arrest-map" style={centre ? { clipPath: insideEdge(projector!, centre) } : undefined}>
          <GameMap
            arena={view.arena}
            dots={view.dots}
            height={RING_BOX.h}
            circle={centre ? { ...centre, radiusM: ARREST_RADIUS_M } : null}
            circleRadiusPx={ARREST_RING_PX}
            forceThreeD
            bare
            onCamera={onCamera}
          />
        </div>
        {centre && <FloatRing project={projector!} centre={centre} eaten={1 - left / ARREST_MS} nearBearing={nearAngle} />}
      </div>
      {toEdge !== null && <p className="arrest-edge-text">{`${toEdge} m to the edge`}</p>}
      <p className="arrest-rule">step out or lose gps = penjara</p>
      {/* Settle works from anywhere, house arrest too (design 2026-12-11): the hand isn't on this screen. */}
      <DatoSlot code={code} view={view} />
    </Screen>
  )
}

/** The house arrest map's box: wide enough for the float round the 26 m line. */
const RING_BOX = { w: 340, h: 260 }

/** Degrees clockwise from north, from `a` to `b` (flat-earth: fine inside a 26 m circle). */
function bearing(a: { lat: number; lng: number }, b: { lat: number; lng: number }) {
  const dx = (b.lng - a.lng) * Math.cos((a.lat * Math.PI) / 180)
  const dy = b.lat - a.lat
  return ((Math.atan2(dx, dy) * 180) / Math.PI + 360) % 360
}

/** The time left, in an orange comic panel with the Super Ring packet's purple bits (design 2026-12-11, G3). */
function ArrestComic({ left }: { left: number }) {
  return (
    <div className="arrest-comic">
      <span className="arrest-tag">house arrest</span>
      <div className="arrest-panel">
        <svg className="arrest-deco" viewBox="0 0 266 140" aria-hidden="true">
          <path d="M14 10 Q10 70 14 132" fill="none" stroke="#5B2EB8" strokeWidth={12} strokeLinecap="round" />
          <path d="M14 10 Q10 70 14 132" fill="none" stroke="#8457F0" strokeWidth={5} strokeLinecap="round" />
          <path d="M196 24 q6 -12 12 0 t12 0 t12 0" fill="none" stroke="#141414" strokeWidth={9} strokeLinecap="round" />
          <path d="M196 24 q6 -12 12 0 t12 0 t12 0" fill="none" stroke="#FFFFFF" strokeWidth={5} strokeLinecap="round" />
          <ellipse cx={236} cy={108} rx={12} ry={8} fill="#FFD60A" stroke="#141414" strokeWidth={3} transform="rotate(-18 236 108)" />
          <g fill="#D9790F">
            <circle cx={40} cy={112} r={2.4} />
            <circle cx={214} cy={60} r={2} />
            <circle cx={60} cy={24} r={2} />
          </g>
        </svg>
        <div className="arrest-count" role="timer">
          {clock(left)}
        </div>
      </div>
    </div>
  )
}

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

/**
 * How often a phone under house arrest sends a fresh fix. The release check wants one from the last 20 s, and a still
 * phone's position watch may say nothing, so this asks every few seconds (and once straight away, which starts a
 * waiting house arrest).
 */
export const ARREST_PING_MS = 5_000

/**
 * Super Ring's house arrest (new power-ups §6.2), in place of the chase screen while `view.arrest` is set: the 26 m
 * circle and my dot, a big countdown in a ring of the time left (held still while paused), how far I am from the edge,
 * and the one rule that sends them to Penjara (legendary redesign G). While it waits for a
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
  const toEdge = arrest.center && me ? Math.max(0, Math.round(ARREST_RADIUS_M - distanceM(arrest.center, me))) : null
  return (
    <Screen eyebrow="HOUSE ARREST">
      <div className="arrest-head">
        <svg className="arrest-ring" viewBox="0 0 120 120" data-left={(left / ARREST_MS).toFixed(3)} aria-hidden="true">
          <circle cx="60" cy="60" r="54" className="arrest-ring-track" />
          <circle cx="60" cy="60" r="54" className="arrest-ring-left" pathLength={1} strokeDasharray={`${left / ARREST_MS} 1`} transform="rotate(-90 60 60)" />
        </svg>
        <div className="arrest-count" role="timer">
          {clock(left)}
        </div>
      </div>
      <p className="arrest-line">stay inside. then you're free.</p>
      <LocationOff off={locationOff} />
      <GameMap arena={view.arena} dots={view.dots} height={250} circle={arrest.center ? { ...arrest.center, radiusM: ARREST_RADIUS_M } : null} />
      {toEdge !== null && (
        <div className="arrest-edge">
          <div className="arrest-edge-bar">
            <span style={{ width: `${(toEdge / ARREST_RADIUS_M) * 100}%` }} />
          </div>
          <span>{`${toEdge} m to the edge`}</span>
        </div>
      )}
      <p className="arrest-rule">step out or lose gps = penjara</p>
    </Screen>
  )
}

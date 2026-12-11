import type { LocationTrouble } from '../game/useGameState'
import type { View } from '../../shared/views.js'
import AlertsCard from '../game/AlertsCard'
import GameStart, { useGameStart } from '../game/GameStart'
import GameMap from '../game/Map'
import { useEffect } from 'react'
import HowToPlayLink from '../game/HowToPlayLink'
import { clock, useServerNow } from '../game/time'
import { Screen } from '../game/ui'
import { useWakeLock } from '../game/useWakeLock'
import { markHid } from '../game/ChaseStart'
import LocationOff from './LocationOff'

/**
 * The hide phase. It opens with the game-start pop (GameStart), which flies up into the countdown: a comic panel
 * with the time till Kejar are released.
 */
export default function Hide({ code, view, locationOff = false }: { code: string; view: View; locationOff?: LocationTrouble | true }) {
  const now = useServerNow(view.now)
  const msLeft = (view.endsAt ?? now) - now
  const left = clock(msLeft)
  // The last 3 seconds slam 3, 2, 1 into the panel, each with a buzz (chase start v2).
  const final = msLeft > 0 && msLeft <= 3_000 ? Math.ceil(msLeft / 1_000) : 0
  useEffect(() => {
    if (final) navigator.vibrate?.(60)
  }, [final])
  useEffect(() => markHid(code), [code])
  const chaser = view.me.role === 'chaser'
  useWakeLock(chaser && view.phase === 'hiding')
  const start = useGameStart(code)

  const countdown = (
    <div className={`gs-count${start.playing ? ' gs-count-wait' : ' gs-count-land'}`} style={{ ['--c' as string]: chaser ? '#F5F5F3' : '#C6FF3D' }}>
      <span className="comic-cap">{chaser ? 'you go in' : 'kejar come in'}</span>
      {final ? (
        <span key={final} className="gs-clock gs-final">
          {final}
        </span>
      ) : (
        <span className="gs-clock">{left}</span>
      )}
    </div>
  )
  const pop = start.playing && <GameStart side={chaser ? 'chaser' : 'runner'} onSkip={start.skip} />

  if (chaser) {
    return (
      <Screen eyebrow="Hide phase · Kejar">
        {pop}
        <div style={{ textAlign: 'center', marginTop: 40, display: 'grid', justifyItems: 'center', gap: 18 }}>
          <h1 style={{ fontSize: 30, fontWeight: 700, letterSpacing: '-0.04em' }}>Stay put. Eyes closed.</h1>
          {countdown}
          {/* Under the countdown, clear of the corner SOS button that would cover its ×. */}
          <LocationOff off={locationOff} chaser />
          <HowToPlayLink code={code} view={view} />
        </div>
      </Screen>
    )
  }

  return (
    <Screen eyebrow="Hide phase">
      {pop}
      <div style={{ display: 'grid', justifyItems: 'center', margin: '18px 0 8px' }}>{countdown}</div>
      {/* Under the countdown, clear of the corner SOS button that would cover its ×. */}
      <LocationOff off={locationOff} />
      <GameMap arena={view.arena} dots={view.dots} stations={view.stations} serverNow={view.now} height={260} />
      <AlertsCard code={code} view={view} />
      <p className="muted">Phone on silent. Pocket it once hidden.</p>
      <HowToPlayLink code={code} view={view} />
    </Screen>
  )
}

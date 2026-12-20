import { useEffect, useRef, useState, type ReactNode } from 'react'
import EndgameTakeover from '../game/EndgameTakeover'
import Moments from '../game/MomentPop'
import { loadOrganiserSession } from '../game/organiserSession'
import { shouldPlay } from '../game/moments'
import { loadSession } from '../game/session'
import SosIcon from '../game/SosIcon'
import { useGameState, type LocationMode } from '../game/useGameState'
import ChaserChase from './ChaserChase'
import { DeadEnd, LostPhoto } from '../game/brand'
import GameLoading from './GameLoading'
import { useLoaderGate } from '../game/useLoaderGate'
import Hide from './Hide'
import HouseArrest from './HouseArrest'
import { RING_POP_MS } from '../game/rescue/RingPop'
import { useReelHold } from '../game/PenjaraReel'
import Jail from './Jail'
import Lobby from './Lobby'
import LuarGarisan from './LuarGarisan'
import MarshalLive from './MarshalLive'
import Paused from './Paused'
import Removed from './Removed'
import Cancelled from './Cancelled'
import Results from './Results'
import RunnerChase from './RunnerChase'
import RescueEnd, { useRescueEnding } from '../game/rescue/RescueEnd'
import SettlePop, { useSettlePop } from '../game/rescue/SettlePop'
import RingIntro, { useRingIntro } from '../game/rescue/RingIntro'
import type { View } from '../../shared/views.js'

// A disqualified (Luar Garisan) runner deliberately keeps sending location while the app is open: it only feeds
// the marshals' safety map and SOS, and nothing about the round depends on it.
export function locationMode(view: View | null): LocationMode {
  if (!view || view.phase === 'lobby' || view.phase === 'ended' || view.me.id === 'host' || view.me.removed_at) return 'never'
  if (view.me.role === 'chaser' || view.me.role === 'marshal') return 'always'
  if (view.me.jailed) return 'never'
  // On Woki Toki (joined, not just open): the crew's dots go live for each other (Kejar still only see Dikejar at pings).
  return view.woki?.members.some((m) => m.id === view.me.id && m.joined) ? 'always' : 'when-open'
}

/**
 * How long the Penjara screen stays up after Settle frees this player, so "Free to go." (once the ticket's SETTLE stamp, design doc
 * §6) actually gets seen, instead of the next 3s poll yanking `jailed: false` straight to RunnerChase.
 */
const FREED_MOMENT_MS = 2_500

export default function GameScreen({ code }: { code: string }) {
  const firstKind = useRef<string | null>(null)
  const moved = useRef(false)
  const session = loadSession(localStorage, code)
  const signedIn = !!(session.token || loadOrganiserSession(localStorage))
  useEffect(() => {
    if (!signedIn) window.location.assign(`/join/${code}`)
  }, [signedIn, code])

  const { view: current, error, refresh, locationOff, noSignal, gone } = useGameState(code, { sendLocation: locationMode })
  // Opened with no game yet: show the loading screen, and when the game arrives let the j clear it first.
  const gate = useLoaderGate(!!current)
  const hostInLobby = current?.phase === 'lobby' && current.me.id === 'host'
  useEffect(() => {
    if (hostInLobby) window.location.assign(`/host/${code}`)
  }, [hostInLobby, code])

  // Settle freed this player -- themself by scanning, or as one of everyone in Penjara --
  // either way their own poll is what tells them. Hold the Penjara screen a beat longer so they actually see it.
  // Computed during render (React's "adjusting state when a prop changes" pattern), not in a useEffect: an
  // effect-driven update runs after commit, so there would be one real render in between with jailed: false
  // and showingFreed still false -- Jail would actually unmount for that render, losing its own state (the
  // lastReason ref in Jail.tsx that remembers whether this was a catch or an auto-jail) before the effect had
  // a chance to bring it back.
  const [showingFreed, setShowingFreed] = useState(false)
  // The Penjara reel's pull may free this runner before its scroll has stopped: keep Penjara up until the result is read.
  const reelHold = useReelHold()
  const playedFreedAt = useRef<string | null>(null)
  const freedAt = current?.me.freed_at ?? null
  if (current && freedAt && freedAt !== playedFreedAt.current) {
    playedFreedAt.current = freedAt
    if (shouldPlay('freed', freedAt, current.now, sessionStorage)) setShowingFreed(true)
  }
  useEffect(() => {
    if (!showingFreed) return
    const t = window.setTimeout(() => setShowingFreed(false), FREED_MOMENT_MS)
    return () => window.clearTimeout(t)
  }, [showingFreed])

  // Super Ring's house arrest ended free: say so for a moment before the chase screen comes back. Not when it was
  // undone (the card is back in the hand) or revoked (Penjara shows instead). Same render-time pattern as above.
  const [released, setReleased] = useState(false)
  const [hadArrest, setHadArrest] = useState(false)
  const arrested = !!current?.arrest
  if (current && hadArrest !== arrested) {
    setHadArrest(arrested)
    const ringBack = current.hand.some((u) => u.kind === 'ring')
    if (!arrested && !current.me.jailed && current.phase === 'chasing' && !ringBack) setReleased(true)
    if (arrested) setReleased(false)
  }
  useEffect(() => {
    if (!released) return
    const t = window.setTimeout(() => setReleased(false), RING_POP_MS)
    return () => window.clearTimeout(t)
  }, [released])

  // How a rescue this player was part of ended: over whichever screen comes next (a freed runner leaves Penjara).
  const rescueEnd = useRescueEnding(current)
  // Settle freed this runner (the holder too): the same pop, with Dato Seri's card.
  const settlePop = useSettlePop(current)
  const ringIntro = useRingIntro(current)

  // The server turned this phone away for good (no such game, a dead link) before any view came: stop loading.
  if (!current && gone) {
    return (
      <DeadEnd eyebrow="kejar." picture={<LostPhoto />} stamp="sesat!" title={error ?? 'No game here.'} line="Check the code, or start again from home.">
        <a className="btn" href="/">
          Home
        </a>
      </DeadEnd>
    )
  }
  if (!current || gate.show) return <GameLoading code={code} error={error} {...gate.loader} />
  if (current.cancelled) return <Cancelled code={code} organiser={current.me.id === 'host'} />
  if (current.me.removed_at) return <Removed />
  if (current.phase === 'lobby') return <Lobby code={code} view={current} refresh={refresh} />
  // The endgame's reveal goes over every chase screen, marshals' too (endgame design §6.4); never over the results.
  const takeover = current.phase === 'chasing' && current.endgame ? <EndgameTakeover code={code} view={current} /> : null
  if (current.me.role === 'marshal')
    return (
      <>
        <MarshalLive code={code} view={current} refresh={refresh} />
        {takeover}
        {noSignal && <NoSignal />}
        <Moments view={current} />
      </>
    )
  if (current.phase === 'ended')
    return (
      <>
        <Results code={code} view={current} isHost={current.me.id === 'host'} />
        <Moments view={current} />
      </>
    )

  // Runners and chasers: their screen, with the Help and SOS icon in the same corner on every one.
  let screen: ReactNode
  let kind: string
  if (current.me.role === 'runner' && current.me.disqualified_at) [kind, screen] = ['luar', <LuarGarisan view={current} />]
  else if (current.phase === 'hiding') [kind, screen] = ['hide', <Hide code={code} view={current} locationOff={locationOff} />]
  else if (current.me.role === 'runner' && (current.me.jailed || showingFreed || reelHold)) [kind, screen] = ['jail', <Jail code={code} view={current} />]
  else if (current.me.role === 'chaser') [kind, screen] = ['kejar', <ChaserChase code={code} view={current} refresh={refresh} locationOff={locationOff} />]
  else if (current.arrest || released) [kind, screen] = ['arrest', <HouseArrest code={code} view={current} released={!current.arrest} locationOff={locationOff} />]
  else [kind, screen] = ['chase', <RunnerChase code={code} view={current} locationOff={locationOff} />]
  // A new kind of screen (caught: chase to Penjara, freed: back to the chase) eases in instead of cutting; the
  // first one stays still. Only a change of kind remounts, so a poll of the same screen never replays it.
  firstKind.current ??= kind
  if (kind !== firstKind.current) moved.current = true
  return (
    <>
      <div key={kind} data-screen={kind} className={moved.current ? 'screen-enter' : undefined} style={{ display: 'contents' }}>
        {screen}
      </div>
      {noSignal && <NoSignal />}
      {/* Paused: today's pause screen over the game, shaded instead of plain black (design 2026-11-24 §4). */}
      {current.paused && (
        <div className="paused-over">
          <Paused view={current} />
        </div>
      )}
      {!current.paused && <Moments view={current} />}
      {rescueEnd.ending && <RescueEnd key={rescueEnd.ending.at} ending={rescueEnd.ending} onDone={rescueEnd.done} />}
      {settlePop.pop && <SettlePop key={settlePop.pop.at} onDone={settlePop.done} />}
      {ringIntro.show && <RingIntro onDone={ringIntro.done} />}
      {takeover}
      {/* Hang Hebat's chosen runner: their own wanted poster, over the rule card. */}
      <SosIcon code={code} view={current} />
    </>
  )
}

/** Polls have failed for a while: what's on screen may be old. Over everything but SOS, which still takes taps. */
function NoSignal() {
  return (
    <p className="no-signal" role="status" aria-label="No signal">
      No signal. What you see may be old. Still trying.
    </p>
  )
}

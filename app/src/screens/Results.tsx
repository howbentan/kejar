import { useEffect, useRef, useState, type ReactNode } from 'react'
import type { View } from '../../shared/views.js'
import { call } from '../game/api'
import { credentials } from '../game/auth'
import { ShareCardButton, ShareCardInline } from '../game/shareCard/ShareCard'
import { ENDGAME_COPY } from '../game/EndgameLogo'
import { clock } from '../game/time'
import { Screen, Wordmark } from '../game/ui'
import JomMamak from './JomMamak'
import PostGameFeedback from './PostGameFeedback'

/** The endgame the game had, in its colour (endgame design §6.4); for Hang Hebat, whether the bounty was caught. */
function EndgameLine({ view }: { view: View }) {
  const e = view.endgame
  if (!e) return null
  const copy = ENDGAME_COPY[e.kind]
  const text = e.kind === 'hebat' ? `Hang Hebat ${e.bountyCaught ? 'was caught' : 'got away'}.` : `Endgame: ${copy.name}.`
  return <p style={{ color: copy.colour, fontWeight: 700 }}>{text}</p>
}

/** "Game over", who won, and the awards card. Shared with MarshalLive, where marshals and the organiser see it post-game. */
export function ResultsSummary({ view }: { view: View }) {
  const r = view.results
  const name = (id: string) => view.roster.find((p) => p.id === id)?.name ?? 'Someone'
  const awards = r
    ? [
        r.longestSurvivor && { label: 'Longest survivor', value: `${name(r.longestSurvivor.id)} · ${clock(r.longestSurvivor.ms)}` },
        r.mostCatches && { label: 'Most catches', value: `${name(r.mostCatches.id)} · ${r.mostCatches.count}` },
        r.jailbreakHero && { label: 'Jailbreak hero', value: `${name(r.jailbreakHero.id)} · ${r.jailbreakHero.freed} freed` },
      ].filter((a): a is { label: string; value: string } => !!a)
    : []

  return (
    <>
      <p className="eyebrow cap">Game over</p>
      <h1 style={{ fontSize: 44, fontWeight: 700, letterSpacing: '-0.05em', lineHeight: 1 }}>
        {r?.winner === 'chasers' ? 'Kejar win.' : 'Dikejar escaped.'}
      </h1>
      {r && r.winner === 'runners' && (
        <p className="muted">
          {r.survivors.length} still free.
        </p>
      )}
      <EndgameLine view={view} />
      {awards.length > 0 && (
        <div className="card">
          {awards.map((a) => (
            <div key={a.label} style={{ display: 'flex', justifyContent: 'space-between', padding: '8px 0' }}>
              <span className="muted">{a.label}</span>
              <span style={{ fontWeight: 600 }}>{a.value}</span>
            </div>
          ))}
        </div>
      )}
    </>
  )
}

/** Back to the home page after the game, to join or start the next one. Everyone gets it. */
export function HomeButton({ ghost = false }: { ghost?: boolean }) {
  return (
    <a className={ghost ? 'btn btn-ghost' : 'btn'} href="/" style={{ textAlign: 'center', textDecoration: 'none' }}>
      Home
    </a>
  )
}

/** The organiser's way into the next game. */
export function PlayAgain() {
  return (
    <a className="btn" href="/host/new" style={{ textAlign: 'center', textDecoration: 'none' }}>
      Play again
    </a>
  )
}

/** The yellow "jom mamak!" button with its teh tarik (jom mamak design 2026-12-12). */
export function JomButton({ onOpen }: { onOpen: () => void }) {
  return (
    <button type="button" className="mamak-jom" onClick={onOpen}>
      <svg width="34" height="34" viewBox="0 0 44 44" aria-hidden="true">
        <path d="M10 10 L34 10 L31 40 L13 40 Z" fill="#D9A066" stroke="#0A0A0B" strokeWidth="2.6" strokeLinejoin="round" />
        <path d="M11 10 L33 10 L32.4 16 L11.6 16 Z" fill="#FFF4DC" stroke="#0A0A0B" strokeWidth="2" strokeLinejoin="round" />
        <path d="M15 6 q3 -4 0 -6 M23 6 q3 -4 0 -6" stroke="#9A9A96" strokeWidth="2" fill="none" strokeLinecap="round" />
      </svg>
      jom mamak!
    </button>
  )
}

/**
 * Jom mamak at game over, for every screen that shows it: asks the server for the mamaks once (in the background, the
 * next poll brings them), and gives the button plus the full-screen jom when it is open. Nothing while it is closed.
 */
export function useJomMamak(code: string, view: View, isHost: boolean): { button: ReactNode; screen: ReactNode } {
  const [open, setOpen] = useState(false)
  const asked = useRef(false)
  const on = view.mamak !== null
  useEffect(() => {
    if (!on || asked.current) return
    asked.current = true
    void call('mamakOptions', { code, ...credentials(code) }).catch(() => {})
  }, [on, code])
  if (!on) return { button: null, screen: null }
  return {
    button: <JomButton onOpen={() => setOpen(true)} />,
    screen: open ? <JomMamak code={code} view={view} isHost={isHost} onClose={() => setOpen(false)} /> : null,
  }
}

/**
 * Game over. A Dikejar or Kejar lands on their share card, with jom mamak and the share bar under it; ✕ (or scrolling)
 * goes down to the results. Until the card is drawn, or if it can't be, it's the results with jom above Play again.
 */
export default function Results({ code, view, isHost }: { code: string; view: View; isHost: boolean }) {
  const jom = useJomMamak(code, view, isHost)
  const canCard = !isHost && (view.me.role === 'runner' || view.me.role === 'chaser')
  const [cardReady, setCardReady] = useState<boolean | null>(null)
  const results = useRef<HTMLDivElement>(null)
  const cardShown = canCard && cardReady === true
  return (
    <>
      {canCard && <ShareCardInline code={code} onReady={setCardReady} onClose={() => results.current?.scrollIntoView({ behavior: 'smooth' })} jom={jom.button} />}
      <Screen>
        <div ref={results}>
          <Wordmark size={28} />
        </div>
        <ResultsSummary view={view} />
        {canCard && cardReady === false && <ShareCardButton code={code} view={view} />}
        <PostGameFeedback code={code} view={view} />
        {!cardShown && jom.button}
        {isHost && <PlayAgain />}
        <HomeButton ghost={isHost} />
      </Screen>
      {jom.screen}
    </>
  )
}

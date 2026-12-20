import { useCallback, useEffect, useRef, useState } from 'react'
import DrawnNumber from '../game/drawn/DrawnNumber'
import { formatLeft } from '../game/drawn/formatLeft'
import HomeLogo from '../game/homeLogo/HomeLogo'
import { startsIn, type HomeStatus } from '../game/homeStatus'
import Sticker from '../game/Sticker'
import { reconnectHref } from '../game/lastGame'
import Scanner from '../game/Scanner'
import { pickTip, TIPS } from '../game/tips'
import { ErrorText } from '../game/ui'
import HomeJoin, { joinCodeFrom } from './HomeJoin'
import ReconnectCard from './ReconnectCard'
import { BURST_MS, BURST_PHRASES } from './homeBurst'

const OPENED = 'kejar.opened'

/** Has the opening already played in this visit? Storage can be blocked; then it simply plays again. */
function openedThisVisit(): boolean {
  try {
    return sessionStorage.getItem(OPENED) === '1'
  } catch {
    return false
  }
}

/** The code inside a reconnect link (`/g/ABC234` or `/host/ABC234`). */
const codeOf = (href: string) => href.split('/').pop() ?? ''

/**
 * The home screen (design 2026-11-12, running-j revision, plus the home upgrades): the logo with its j running on
 * the spot (tap to jump, three quick taps to backflip), a tip or the countdown to your game's planned start under it,
 * and the ways out below: reconnect (a card that says where your game is at), join with a scan button beside
 * it, create. On a fresh open it plays the opening first. The buttons, the tip and the countdown sit outside
 * the logo's tap area, so a tap on them never makes the j jump.
 */
export default function Home() {
  const [joining, setJoining] = useState(false)
  // Back from the code step: home's buttons slide back in from the left (smooth motion, 2026-12-20).
  const [leftJoin, setLeftJoin] = useState(false)
  const [scanning, setScanning] = useState(false)
  const [scanError, setScanError] = useState('')
  // run-in: lime, j running in; flip: colours changing over; home: settled.
  const [stage, setStage] = useState<'run-in' | 'flip' | 'home'>(() => (openedThisVisit() ? 'home' : 'run-in'))
  const [tip, setTip] = useState(() => pickTip(Math.random))
  const [shout, setShout] = useState(0)
  // The burst shouts the next phrase each time it hovers up.
  useEffect(() => {
    const id = window.setInterval(() => setShout((i) => (i + 1) % BURST_PHRASES.length), BURST_MS)
    return () => window.clearInterval(id)
  }, [])
  const [status, setStatus] = useState<HomeStatus | null>(null)
  const [now, setNow] = useState(() => Date.now())
  const timers = useRef<number[]>([])
  // Reading localStorage itself throws when the browser blocks site data; home must still work then.
  const [reconnect] = useState(() => {
    try {
      return reconnectHref(localStorage)
    } catch {
      return null
    }
  })

  useEffect(() => {
    try {
      sessionStorage.setItem(OPENED, '1')
    } catch {
      // Blocked storage: the opening plays again next time, which is fine.
    }
    const pending = timers.current
    return () => pending.forEach((t) => window.clearTimeout(t))
  }, [])

  // The countdown to the planned start ticks once a second, and stops at zero.
  const left = status ? startsIn(status, now) : null
  useEffect(() => {
    if (left === null || left <= 0) return
    const t = window.setInterval(() => setNow(Date.now()), 1000)
    return () => window.clearInterval(t)
  }, [left === null, left !== null && left <= 0]) // eslint-disable-line react-hooks/exhaustive-deps

  const arrived = () => {
    timers.current.push(
      window.setTimeout(() => setStage('flip'), 120),
      window.setTimeout(() => setStage('home'), 380),
    )
  }

  // Kept the same between renders: the scanner restarts the camera whenever this changes, and the burst re-renders
  // home every few seconds.
  const onScan = useCallback((text: string) => {
    const code = joinCodeFrom(text)
    if (code) {
      window.location.assign(`/join/${code}`)
      return
    }
    setScanning(false)
    setScanError('That QR is not a kejar game.')
  }, [])

  const settled = stage === 'home'
  const busy = joining || scanning
  return (
    <main className={`home${stage === 'run-in' ? ' opening' : ''}${stage !== 'home' ? ' arriving' : ''}`}>
      {/* The first screen: the panel grows to fill whatever the tip and buttons leave, the showcase comes after. */}
      <div className="home-first">
      <div className="home-play">
        {/* The comic panel (home page design 2026-12-01): volt, so the logo is drawn in black on it. */}
        <div className="home-panel">
          <span className="home-cap">a chase game for the whole park</span>
          {/* Marker doodles on the poster (home panel option d): they draw themselves in once, then stay. */}
          <svg className="home-marks" data-testid="home-marks" viewBox="0 0 320 380" preserveAspectRatio="none" aria-hidden="true">
            <path className="home-draw d1" d="M286 92 C262 112 238 124 208 140" />
            <path className="home-draw d1" d="M208 140 L224 138 M208 140 L214 126" />
            <text className="home-note" x="262" y="86">run!</text>
            <path className="home-draw d2" d="M20 150 h30 M12 170 h40 M24 190 h26" />
            <path className="home-draw d3 red" d="M286 176 l5 12 l12 2 l-9 8 l3 12 l-11 -6 l-11 6 l3 -12 l-9 -8 l12 -2 z" />
          </svg>
          {/* A small j from the logo wanders round the panel, leaving a dotted trail. */}
          <svg className="home-trail" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
            <path d="M10 72 C4 50 4 30 10 22 C24 10 66 10 82 24 C90 36 90 52 84 62 C70 72 30 74 10 72" />
          </svg>
          <div className="home-wander" data-testid="home-wander" aria-hidden="true">
            <svg className="home-j" viewBox="0 0 326 519" width="26" height="41">
              <ellipse cx="190" cy="61" rx="59" ry="40" />
              <path d="M157 156 Q169 200 167 260 L168 338" />
              <path d="M168 338 Q164 400 144 428 Q122 458 88 460 L22 460" />
              <path d="M168 338 Q236 326 272 380 Q300 424 302 498" />
            </svg>
          </div>
          <HomeLogo mode={stage === 'run-in' ? 'opening' : busy ? 'loading' : 'home'} inverted onArrived={arrived} />
          <div className="home-stickers" aria-hidden={stage !== 'home' || undefined}>
            <Sticker kind="shield" size={56} tilt={-10} />
            <Sticker kind="toyol" size={56} tilt={8} />
            <Sticker kind="dato" size={56} tilt={-4} />
          </div>
          <div className="home-pow">
            <svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
              <polygon points="50,0 58,22 82,8 70,32 100,38 74,52 94,74 66,68 64,96 50,74 36,96 34,68 6,74 26,52 0,38 30,32 18,8 42,22" />
            </svg>
            <span key={shout} className={BURST_PHRASES[shout].length > 12 ? 'long' : undefined}>
              {BURST_PHRASES[shout]}
            </span>
          </div>
        </div>
        {settled && left !== null ? (
          <div className="home-under home-countdown">
            <p className="eyebrow">{`GAME ${status?.code} STARTS IN`}</p>
            {left > 0 ? <DrawnNumber text={formatLeft(left)} /> : <p className="home-soon">starting soon</p>}
          </div>
        ) : (
          settled && (
            <button type="button" className="home-under home-tip home-bubble" onClick={() => setTip((i) => (i + 1) % TIPS.length)}>
              <span className="eyebrow">TIP</span>
              <span className="home-tip-line">
                <b>{TIPS[tip].name}</b>
                {TIPS[tip].rest}
              </span>
            </button>
          )
        )}
      </div>
      {joining ? (
        <div className="step-in">
          <HomeJoin onBack={() => { setLeftJoin(true); setJoining(false) }} />
        </div>
      ) : (
        <div className={leftJoin ? 'home-actions step-back' : 'home-actions'}>
          <ErrorText>{scanError}</ErrorText>
          {reconnect && <ReconnectCard href={reconnect} code={codeOf(reconnect)} onStatus={(s) => {
                setStatus(s)
                setNow(Date.now())
              }} />}
          <div className="home-join-row">
            <button type="button" className="btn" onClick={() => setJoining(true)}>
              join
            </button>
            <button
              type="button"
              className="home-scan-btn"
              aria-label="scan qr"
              onClick={() => {
                setScanError('')
                setScanning(true)
              }}
            >
              <svg viewBox="0 0 24 24" aria-hidden="true">
                <path d="M4 8V5h3M17 5h3v3M20 16v3h-3M7 19H4v-3" />
                <rect x="8" y="8" width="8" height="8" rx="1.5" />
              </svg>
            </button>
          </div>
          <a className="btn btn-ghost" href="/host/new">
            create
          </a>
        </div>
      )}
      {!joining && (
        <a className="home-scroll" href="/what">
          what is kejar?
        </a>
      )}
      </div>
      {scanning && (
        <div className="home-scanner" role="dialog" aria-label="Scan the game's QR code">
          <Scanner onResult={onScan} onCancel={() => setScanning(false)} hint="point at the game's qr code" />
        </div>
      )}
    </main>
  )
}

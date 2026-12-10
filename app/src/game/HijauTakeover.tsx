import Marker from './Marker'
import Sticker from './Sticker'
import Stamp from './Stamp'
import * as m from 'motion/react-m'
import { useEffect, useRef, useState, type CSSProperties } from 'react'
import { LegendDoodle } from './LegendFx'
import { HIJAU_MS } from '../../shared/hijau.js'
import type { View } from '../../shared/views.js'
import { clock, useServerNow } from './time'

/** How long the safe screen stays up before the chase screen comes back. */
export const SAFE_MS = 2_000
/** A tap lost to a bad connection is sent again after this long, while the 20 s lasts. */
const RETRY_MS = 2_000
/** The ring of leaves round the splat. */
const LEAVES = 10

/** What `touchGreen` answers. */
export type TapResult = { ok: true } | { ok: false; reason: string }

/** The green splat the player taps (340×340 box, centred on 170,170). */
const SPLAT =
  'M170 52 Q191 67 196 82 Q207 76 234 71 Q245 90 240 110 Q250 115 277 121 Q277 139 261 157 Q266 172 287 187 Q278 198 254 208 Q248 228 259 247 Q247 247 220 247 Q203 265 203 283 Q195 273 170 262 Q145 273 137 283 Q137 265 120 247 Q93 247 81 247 Q92 228 86 208 Q62 198 53 187 Q74 172 79 157 Q63 139 63 121 Q90 115 100 110 Q95 90 106 71 Q133 76 144 82 Q149 67 170 52 Z'

/** Ten leaves round the splat, on from the top clockwise, falling off one by one as the 20 s runs down. */
function Leaves({ left }: { left: number }) {
  const lit = Math.round((Math.max(0, Math.min(left, HIJAU_MS)) / HIJAU_MS) * LEAVES)
  return (
    <g aria-hidden="true">
      {Array.from({ length: LEAVES }, (_, i) => {
        const a = -Math.PI / 2 + (i * 2 * Math.PI) / LEAVES
        const x = 170 + 172 * Math.cos(a)
        const y = 170 + 172 * Math.sin(a)
        const on = i < lit
        return (
          <g key={i} className={on ? 'hijau-leaf on' : 'hijau-leaf'} transform={`translate(${x.toFixed(1)} ${y.toFixed(1)}) rotate(${Math.round((a * 180) / Math.PI + 90)})`}>
            <path d="M0 14 Q-12 0 0 -16 Q12 0 0 14 Z M0 14 L0 -10" fill={on ? '#3FA86B' : 'none'} stroke={on ? '#0A0A0B' : '#2c3a30'} strokeWidth="2.6" strokeLinejoin="round" strokeLinecap="round" />
          </g>
        )
      })}
    </g>
  )
}

/**
 * Mak Kau Hijau's takeover on a runner's chase screen (new power-ups §6.3; legendary redesign L): a dark screen with the
 * shaking title, the big Mak Kau Hijau sticker standing on a wobbling green splat that is the button, ten leaves round
 * it falling off as the 20 s runs down, the time, and the one rule, with her doodles drifting at the edges. A tap
 * sends `touchGreen` once (the pill waits while it's in flight); a dropped connection is retried quietly until the
 * deadline. Success shows the safe screen with the owner's tick for a moment, then hides. Too late shows nothing new:
 * the Penjara screen follows on the next poll.
 */
export default function HijauTakeover({ view, onTap }: { view: View; onTap: () => Promise<TapResult> }) {
  const ticking = useServerNow(view.now)
  // While paused the deadline is held still: count from the server's moment, not the ticking clock.
  const now = view.paused ? view.now : ticking
  const run = view.hijau
  const [sending, setSending] = useState(false)
  // The run this phone already has an answer for, and the run it tapped successfully. Keyed on `claimedAt`, the one
  // field that never moves: a pause and resume shifts both `startsAt` and `deadline`. A later Mak Kau Hijau has its
  // own `claimedAt`, so it still shows.
  const [answeredRun, setAnsweredRun] = useState<number | null>(null)
  const [safeRun, setSafeRun] = useState<number | null>(null)
  const [safe, setSafe] = useState(false)
  const retry = useRef<number | null>(null)
  const deadline = useRef(run?.deadline ?? 0)
  deadline.current = run?.deadline ?? deadline.current
  const nowRef = useRef(now)
  nowRef.current = now
  const button = useRef<HTMLButtonElement>(null)
  const safeTitle = useRef<HTMLDivElement>(null)

  // Hidden once tapped, by the server's word or by this phone's own `ok` (a slow poll may still say not tapped).
  const showing = !!run && !run.tapped && safeRun !== run.claimedAt && now >= run.startsAt
  useEffect(() => {
    if (!showing) return
    navigator.vibrate?.([200, 80, 200, 80, 200])
    button.current?.focus()
  }, [showing])
  useEffect(() => {
    if (!safe) return
    const t = window.setTimeout(() => setSafe(false), SAFE_MS)
    return () => window.clearTimeout(t)
  }, [safe])
  useEffect(() => () => void (retry.current !== null && window.clearTimeout(retry.current)), [])

  function send() {
    const runAt = run?.claimedAt ?? null
    setSending(true)
    onTap().then(
      (r) => {
        setSending(false)
        setAnsweredRun(runAt)
        if (r.ok) {
          setSafeRun(runAt)
          setSafe(true)
        }
      },
      () => {
        // No answer: try again quietly while there's still time; the server judges the deadline.
        if (nowRef.current + RETRY_MS >= deadline.current) {
          setSending(false)
          return
        }
        retry.current = window.setTimeout(send, RETRY_MS)
      },
    )
  }

  if (safe) {
    return (
      <div className="hijau-takeover" role="alertdialog" aria-modal="true" aria-label="Mak kau hijau!">
        <p className="eyebrow">MAK KAU HIJAU · LEGENDARY</p>
        {/* The same stamp as the catch's dikejar! moment, on the good side (owner's pick). */}
        <div ref={safeTitle} className="catch-stamp hijau-stamp" role="heading" aria-level={1} aria-label="safe!">
          <Stamp text="safe!" plate />
        </div>
        <Marker marks={[{ shape: 'stars', target: safeTitle }]} colour="black" delayMs={300} />
        <p role="status" className="hijau-safe-line">
          You touched green. The Kejar can see where you tapped.
        </p>
      </div>
    )
  }
  if (!showing) return null
  const left = Math.max(0, run.deadline - now)
  return (
    <m.div
      className="hijau-takeover hijau-dark"
      role="alertdialog"
      aria-modal="true"
      aria-label="Mak kau hijau!"
      initial={{ opacity: 0, scale: 1.04 }}
      animate={{ opacity: 1, scale: 1 }}
      transition={{ duration: 0.25 }}
    >
      <div className="hijau-wash" aria-hidden="true" />
      <div className="legend-fx hijau-fx" style={{ '--leg': '#3FA86B' } as CSSProperties}>
        <LegendDoodle kind="hijau" i={0} size={34} style={{ left: '6%', top: '15%' }} delay={0} />
        <LegendDoodle kind="hijau" i={2} size={30} style={{ right: '7%', top: '16%' }} delay={-0.6} />
        <LegendDoodle kind="hijau" i={1} size={32} style={{ left: '9%', bottom: '13%' }} delay={-1.2} />
        <LegendDoodle kind="hijau" i={0} size={26} style={{ right: '11%', bottom: '14%' }} delay={-1.8} />
      </div>
      <h1 className="hijau-title">mak kau hijau!</h1>
      <button ref={button} type="button" className="hijau-tap" aria-label="Tap the green" disabled={sending || answeredRun === run.claimedAt || left === 0} onClick={send}>
        <svg className="hijau-ring" viewBox="-10 -10 360 360" aria-hidden="true">
          <Leaves left={left} />
          <g className="hijau-splat">
            <g transform="translate(170 170) scale(1.22) translate(-170 -170)">
              <path d={SPLAT} fill="#3FA86B" stroke="#0A0A0B" strokeWidth="5" strokeLinejoin="round" />
              <path d={SPLAT} fill="none" stroke="#C6FFD8" strokeWidth="2" strokeLinejoin="round" transform="translate(4 -4)" opacity=".5" />
            </g>
          </g>
        </svg>
        <span className="hijau-sticker">
          <Sticker kind="hijau" size={196} tilt={-6} />
        </span>
      </button>
      <p className="hijau-say">tap the green!</p>
      <p className="hijau-count" aria-live="off">
        {clock(left)}
      </p>
      <p className="hijau-rule">miss it = penjara</p>
    </m.div>
  )
}

import Marker from './Marker'
import Stamp from './Stamp'
import * as m from 'motion/react-m'
import { useEffect, useRef, useState, type CSSProperties } from 'react'
import { LegendDoodle } from './LegendFx'
import PaintMakCik from './PaintMakCik'
import type { View } from '../../shared/views.js'
import { clock, useServerNow } from './time'

/** How long the safe screen stays up before the chase screen comes back. */
export const SAFE_MS = 2_000
/** A tap lost to a bad connection is sent again after this long, while the 20 s lasts. */
const RETRY_MS = 2_000

/** What `touchGreen` answers. */
export type TapResult = { ok: true } | { ok: false; reason: string }

/**
 * Mak Kau Hijau's takeover on a runner's chase screen (new power-ups §6.3): paint your mum green (design 2026-12-11).
 * A dark screen with the shaking title, the white mak cik to paint, the bar with its line, the time and the one rule,
 * her doodles drifting at the edges. Painting past the line sends `touchGreen` once (painting waits while it's in
 * flight); a dropped connection is retried quietly until the deadline, and the paint stays. Success shows the safe screen with the owner's tick for a moment, then hides. Too late shows nothing new:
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
  const heading = useRef<HTMLHeadingElement>(null)
  const safeTitle = useRef<HTMLDivElement>(null)

  // Hidden once tapped, by the server's word or by this phone's own `ok` (a slow poll may still say not tapped).
  const showing = !!run && !run.tapped && safeRun !== run.claimedAt && now >= run.startsAt
  useEffect(() => {
    if (!showing) return
    navigator.vibrate?.([200, 80, 200, 80, 200])
    heading.current?.focus()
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
      <h1 ref={heading} tabIndex={-1} className="hijau-title">
        mak kau hijau!
      </h1>
      <p className="hijau-say">paint her green!</p>
      {/* Keyed on the run: a retry or a pause keeps the paint, a later Mak Kau Hijau starts her white again. */}
      <PaintMakCik key={run.claimedAt} disabled={sending || answeredRun === run.claimedAt || left === 0} onSafe={send} />
      <p className="hijau-meta">
        <span className="hijau-count" aria-live="off">
          {clock(left)}
        </span>
        <span>safe at the line</span>
      </p>
      <p className="hijau-rule">miss it = penjara</p>
    </m.div>
  )
}

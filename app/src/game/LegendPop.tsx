import * as m from 'motion/react-m'
import { useEffect, useRef, useState } from 'react'
import { ARREST_MS } from '../../shared/arrest.js'
import { penjaraLockedLine } from '../../shared/hijau.js'
import { call } from './api'
import PowerCard from './PowerCard'
import { INFO } from './powerInfo'
import { loadSession } from './session'
import { clock } from './time'
import { ErrorText } from './ui'

/** What Dato Seri's card needs to Settle (design 2026-12-11): from anywhere, while anyone is in Penjara. */
export type LegendSettle = { code: string; meId: string; inside: number; blocked?: 'pkp' | 'paused' | 'not-yet'; onFreedSelf?: () => void }

/** What the dark button says when the card can't Settle right now. */
const BLOCKED = { pkp: 'penjara closed (pkp)', paused: 'game paused', 'not-yet': 'works once the chase starts' } as const

type SettleResult = { ok: true; freedIds: string[] } | { ok: false; reason: string; lockedMs?: number }

const REFUSALS: Record<string, string> = {
  'nobody-jailed': 'Nobody in Penjara',
  'no-dato': 'You don’t have it any more',
  'already-used': 'Already used',
  'not-chasing': 'Settle works during the chase',
  'not-runner': 'Only Dikejar can settle',
  paused: 'Game is paused',
  disqualified: "You're Luar Garisan, so you can't free anyone this round.",
  'penjara-closed': 'Penjara is closed (PKP)',
}

/** The steps under a held legendary's full card (legendary redesign D and E; Settle from anywhere, 2026-12-11). */
const LEGEND_STEPS = {
  dato: ['tap settle', 'everyone in penjara walks free'],
  ring: ['get caught', 'no penjara: stay put', `${clock(ARREST_MS)} later, free`],
} as const

/**
 * A held legendary, tapped: its full card in its doodly frame, its steps, and a close ×. Dato Seri's card carries
 * Settle (dark while nobody is in Penjara); Super Ring has nothing to press.
 */
export default function LegendPop({ kind, onClose, settle }: { kind: 'dato' | 'ring'; onClose: () => void; settle?: LegendSettle }) {
  const [busy, setBusy] = useState(false)
  const [done, setDone] = useState('')
  const [error, setError] = useState('')
  // A tap whose answer never came back: the Settle may have gone through, so a card gone on the next tap means it did.
  const lostReply = useRef(false)
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose()
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [onClose])

  async function settleNow() {
    if (!settle) return
    setBusy(true)
    setError('')
    try {
      const r = await call<SettleResult>('settle', { code: settle.code, token: loadSession(localStorage, settle.code).token })
      if (r.ok) {
        navigator.vibrate?.([60, 40, 300])
        setDone(`Settled! ${r.freedIds.length} Dikejar freed.`)
        if (r.freedIds.includes(settle.meId)) settle.onFreedSelf?.()
      } else if (lostReply.current && (r.reason === 'no-dato' || r.reason === 'already-used')) setDone('Settled! Everyone in Penjara walks free.')
      else if (r.reason === 'penjara-locked') setError(penjaraLockedLine(r.lockedMs ?? 0))
      else setError(REFUSALS[r.reason] ?? 'Nobody freed')
    } catch (e) {
      lostReply.current = true
      setError(e instanceof Error ? e.message : String(e))
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className={`card-pop legend-pop leg-${kind}`} role="dialog" aria-modal="true" aria-label={INFO[kind].name} onClick={onClose}>
      <button type="button" className="legend-pop-x" aria-label="Close" onClick={onClose}>
        ×
      </button>
      <m.div
        className="card-pop-body legend-pop-body"
        initial={{ scale: 0.6, y: 40, opacity: 0, rotate: -6 }}
        animate={{ scale: 1, y: 0, opacity: 1, rotate: 0 }}
        transition={{ type: 'spring', stiffness: 420, damping: 22 }}
        onClick={(e) => e.stopPropagation()}
      >
        <PowerCard kind={kind} big />
        <ol className="legend-steps">
          {LEGEND_STEPS[kind].map((step, i) => (
            <li key={step}>
              <b>{i + 1}</b>
              <span>{step}</span>
            </li>
          ))}
        </ol>
        {kind === 'dato' && settle && !done && (
          <button type="button" className="btn btn-legendary" disabled={busy || !!settle.blocked || settle.inside === 0} onClick={() => void settleNow()}>
            {settle.blocked ? BLOCKED[settle.blocked] : settle.inside === 0 ? 'nobody in penjara' : 'settle now'}
          </button>
        )}
        {done && (
          <p role="status" className="legend-pop-note">
            {done}
          </p>
        )}
        <ErrorText>{error}</ErrorText>
      </m.div>
    </div>
  )
}

import { useReducedMotion } from 'motion/react'
import { useEffect, useState } from 'react'
import { penjaraLockedLine } from '../../shared/hijau.js'
import { JAIL_QR } from '../../shared/ids.js'
import type { View } from '../../shared/views.js'
import { call } from './api'
import SettleDoodle from './doodles/SettleDoodle'
import { currentCoords } from './here'
import Scanner from './Scanner'
import { loadSession } from './session'
import { ErrorText } from './ui'
import { Busy } from './Runner'

/** Okay appears once the words have faded up (56% of the 5 s settled animation), so it can't be tapped or tabbed to while invisible. */
const OKAY_AFTER_MS = 2800

type SettleResult = { ok: true; freedIds: string[] } | { ok: false; reason: string; lockedMs?: number }

const REFUSALS: Record<string, string> = {
  'too-far-from-jail': 'Get within 30 m of Penjara',
  'not-jailed': 'Settle works from inside Penjara',
  'no-dato': 'You don’t have it any more',
  'already-used': 'Already used',
  'not-chasing': 'Settle works during the chase',
  paused: 'Game is paused',
  disqualified: "You're Luar Garisan, so you can't free anyone this round.",
  'penjara-closed': 'Penjara is closed (PKP)',
}

/** "You", "You and Hafiz", "You, Hafiz and Wei". */
function names(list: string[]): string {
  return list.length <= 1 ? (list[0] ?? '') : `${list.slice(0, -1).join(', ')} and ${list.at(-1)}`
}

/**
 * Settle, for a jailed runner holding Dato Seri (owner, 2026-12-01): it frees everyone in Penjara, the holder too.
 * Scanning the Penjara code is the confirm, and it sends the location the server checks (30 m, under 30 s old),
 * exactly like a jailbreak. `settle.options` only names the others when the result comes back.
 */
export default function SettlePanel({
  code,
  meId,
  settle,
  closed = false,
  onSettled,
}: {
  code: string
  meId: string
  settle: NonNullable<View['settle']>
  /** PKP has closed Penjara (endgame design §9.1): Settle frees nobody, so it can't be scanned. */
  closed?: boolean
  /** Fires once, when this scan frees the holder. */
  onSettled?: () => void
}) {
  // Settled: the card is spent, so nothing more to scan (and a second scan can't overwrite the result).
  const [done, setDone] = useState(false)
  // The "Duit kopi sampai." moment shows until Okay; the freed line stays after it.
  const [moment, setMoment] = useState(true)
  const reduce = !!useReducedMotion()
  const [okayWaited, setOkayWaited] = useState(false)
  useEffect(() => {
    if (!done) return
    const id = window.setTimeout(() => setOkayWaited(true), OKAY_AFTER_MS)
    return () => window.clearTimeout(id)
  }, [done])
  const okayShown = reduce || okayWaited
  const [scanning, setScanning] = useState(false)
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState('')
  const [error, setError] = useState('')


  async function onScan(text: string) {
    setScanning(false)
    setMessage('')
    setError('')
    if (text.trim() !== JAIL_QR) return setError("That's not the Penjara code")
    setBusy(true)
    try {
      const here = await currentCoords()
      // The server needs a fresh location at Penjara; without one the settle can only fail.
      if (typeof here.lat !== 'number' || typeof here.lng !== 'number') return setError('Turn on location, then scan the Penjara code again')
      const r = await call<SettleResult>('settle', { code, token: loadSession(localStorage, code).token, qr: JAIL_QR, ...here })
      if (r.ok) {
        navigator.vibrate?.([60, 40, 300])
        // "You" is the holder's own id only; others by name, and anyone not in the list as "N more".
        const self = r.freedIds.includes(meId) ? ['You'] : []
        if (self.length > 0) onSettled?.()
        const others = r.freedIds.filter((id) => id !== meId).map((id) => settle.options.find((o) => o.id === id)?.name ?? null)
        const named = others.filter((n): n is string => n !== null)
        const unknown = others.length - named.length
        const who = [...self, ...named, ...(unknown > 0 ? [`${unknown} more`] : [])]
        const verb = who.length === 1 && who[0] !== 'You' && unknown === 0 ? 'is' : 'are'
        setDone(true)
        setMessage(`Settled! ${names(who)} ${verb} free.`)
      } else if (r.reason === 'penjara-locked') setError(penjaraLockedLine(r.lockedMs ?? 0))
      else setError(REFUSALS[r.reason] ?? 'Nobody freed')
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e))
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="card settle">
      <div className="settle-art">
        <SettleDoodle size={done && moment ? 190 : 150} className={done && moment && !reduce ? 'settled-art' : reduce ? undefined : 'wobble-soft'} />
      </div>
      <p className="eyebrow settle-eyebrow">★ LEGENDARY</p>
      <h2 style={{ margin: 0, fontSize: 26, letterSpacing: '-0.04em' }}>Settle</h2>
      <p className="muted">Free everyone in Penjara. Scan the Penjara code.</p>
      {closed && !done && <p className="muted">Penjara is closed (PKP)</p>}
      {!done && (
        <button type="button" className="btn btn-legendary" disabled={busy || closed} aria-busy={busy || undefined} onClick={() => setScanning(true)}>
          <Busy busy={busy} label="Settling" colour="var(--legendary-ink)">Scan Penjara to settle</Busy>
        </button>
      )}
      {done && moment && <p className="settled-title settled-fade">Duit kopi sampai.</p>}
      {message && <p role="status" className={done && moment ? 'settled-fade' : undefined}>{message}</p>}
      {done && moment && okayShown && (
        <button type="button" className="btn btn-legendary settled-btn" onClick={() => setMoment(false)}>
          Okay
        </button>
      )}
      <ErrorText>{error}</ErrorText>
      {scanning && (
        <div className="scan-overlay">
          <Scanner onResult={(t) => void onScan(t)} onCancel={() => setScanning(false)} hint="Point at the Penjara card" />
        </div>
      )}
    </div>
  )
}

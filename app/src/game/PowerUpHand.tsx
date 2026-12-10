import * as m from 'motion/react-m'
import { slotCapacity } from '../../shared/powerups.js'
import { ARREST_MS } from '../../shared/arrest.js'
import { FAQ, type FaqKind } from './faq'
import { useEffect, useRef, useState, type CSSProperties } from 'react'
import type { ClaimJudgement } from '../../shared/powerups.js'
import type { PowerUp, PowerUpKind } from '../../shared/types.js'
import type { View } from '../../shared/views.js'
import { call } from './api'
import { loadSession } from './session'
import { clock, useServerNow } from './time'
import { HOW, INFO } from './powerInfo'
import PowerCard from './PowerCard'
import FreezePicker from './FreezePicker'
import GrabChooser from './GrabChooser'
import Sticker from './Sticker'
import { LEGEND_FX, SlotFx } from './LegendFx'
import { ErrorText } from './ui'
import { BusyLabel } from './Runner'

/**
 * What a successful claim can hand back: a deck card, Dato Seri, or Bomoh. Bomoh is never a `PowerUpKind` (he works on
 * claim and never sits in a hand), so every place that names a claimed kind has to handle him on purpose.
 */
export type ClaimedKind = PowerUpKind | 'bomoh' | 'hijau'
export type ClaimResult = ({ ok: true; kind: ClaimedKind; double?: boolean } | { ok: true; deal: { id: string; backs: ('common' | 'rare' | 'epic')[] }; kind?: undefined; double?: undefined } | Exclude<ClaimJudgement, { ok: true }>)
type UseResult =
  | { ok: true; kind: PowerUpKind; offer?: PowerUpKind[]; name?: string; wasted?: true }
  | { ok: false; reason: string; readyInMs?: number; frozenForMs?: number }

const CLAIM_REJECTIONS: Record<string, string> = {
  'too-far': 'Get within 30 m of the station.',
  // Banjir Kilat: a station under water is closed.
  flooded: 'That station is under water.',
  'already-claimed': "You've used this station this game. Try another one.",
  'unknown-station': "That's not a station code",
  'not-chasing': 'Stations open when the chase starts',
  'cannot-claim': "You can't claim power-ups right now",
  // The hidden stash with a full slot (rules doc §9); a station's hand-full names the card instead.
  'hand-full': 'Use or lose your power-up first',
  paused: 'Game is paused',
  disqualified: "You're Luar Garisan, so no power-ups this round.",
}

const USE_REJECTIONS: Record<string, string> = {
  'too-late': 'Too late for Mat Rempit.',
  'already-used': 'Already used',
  'not-chasing': 'Power-ups work during the chase',
  'cannot-use': "You can't use power-ups in Penjara",
  'not-yours': "That isn't yours",
  'no-offer': 'Open Abang Grab first to see the cards',
  'bad-choice': 'Pick one of the three cards',
  'no-target': "That Kejar can't be frozen right now.",
  'effect-running': 'Wait for your last one to finish first.',
  'no-location': "Can't find you yet. Try again in a moment.",
  paused: 'Game is paused',
  disqualified: "You're Luar Garisan, so no power-ups this round.",
}

/** A chaser claiming Bomoh: what it does, since there's no card or reveal for it. */
export const BOMOH_FOUND = 'Pontianak! Every Dikejar shows for the next 2 pings.'

/** A runner claiming Super Ring: what it does, since it sits unused in the slot until it steps in. */
export const RING_FOUND = "Super Ring! Your next Penjara is house arrest."

/** A chaser claiming Mak Kau Hijau: the runners are told separately. */
export const HIJAU_FOUND = 'Mak kau hijau! Dikejar have 20 s.'

/** A card that arrived doubled (a Nasi Lemak KFC combo) says so; Bomoh never does. */
const claimedLine = (kind: ClaimedKind, double?: boolean) =>
  kind === 'bomoh' ? BOMOH_FOUND : kind === 'hijau' ? HIJAU_FOUND : kind === 'ring' ? RING_FOUND : double ? `Combo! ${INFO[kind].name} x2.` : `Got ${INFO[kind].name} ✓`

const frozenLine = (ms: number | undefined) => `Brain freeze! Wait ${clock(ms ?? 0)}.`

/**
 * Plain words for a scan of the hidden stash card. It's a secret (rules doc §9b): no refusal says what the card
 * is, or calls it a station, so anyone who isn't meant to have it learns nothing. Both legendaries' cards come here, by
 * the server's answer: an old purple card carries a ★ QR, so the client can't tell the two apart. A runner whose stash
 * scan is refused as cannot-claim is holding the chasers' purple card (a runner on the chase screen is never jailed).
 */
export function stashMessage(r: ClaimResult | { ok: false; reason: 'no-stash' | 'paused' }, side?: 'runner' | 'chaser'): string {
  if (r.ok) return 'deal' in r ? 'Pick a card' : claimedLine(r.kind!)
  const reason: string = r.reason
  if (reason === 'cannot-claim' && side === 'runner') return 'Not for your side.'
  if (reason === 'too-far') return 'Get closer.'
  if (reason === 'hand-full') return 'Use or lose your power-up first'
  if (reason === 'paused') return CLAIM_REJECTIONS.paused
  if (reason === 'frozen') return frozenLine((r as { frozenForMs?: number }).frozenForMs)
  return 'Nothing here.'
}

/** What a slip scan answers: the box's legendary on a right slip, or why not. */
export type SlipClaimResult = { ok: true; kind: ClaimedKind; slip: true } | { ok: false; reason: string; frozenForMs?: number }

/** Plain words for a Tupperware slip scan. A wrong slip is the player's one try; nothing here says where the box is. */
export function slipMessage(r: SlipClaimResult): string {
  if (r.ok) return stashMessage(r)
  if (r.reason === 'wrong') return 'Bukan ini. That was your try.'
  if (r.reason === 'no-try') return "You've used your try this game."
  if (r.reason === 'not-yours') return 'Not your Tupperware.'
  if (r.reason === 'taken') return 'Dah kena ambil.'
  if (r.reason === 'too-far') return 'Get closer.'
  if (r.reason === 'no-box') return 'Nothing here.'
  return stashMessage(r as ClaimResult)
}

/** Plain words for a claim; refusals name the station when the scan said which one (motion design §7). */
export function claimMessage(r: ClaimResult, station?: number | null): string {
  // A station scan deals five cards: the pick screen says the rest.
  if (r.ok && 'deal' in r) return 'Pick a card'
  if (r.ok) return claimedLine(r.kind!, r.double)
  if (r.reason === 'frozen') return frozenLine(r.frozenForMs)
  if (station) {
    if (r.reason === 'too-far') return `Get within 30 m of Station ${station}.`
    if (r.reason === 'already-claimed') return `You've used Station ${station} this game. Try another one.`
    if (r.reason === 'locked') return `Station ${station} is cooling down. Ready in ${clock(r.lockedForMs ?? 0)}.`
  }
  if (r.reason === 'locked') return `This station is cooling down. Ready in ${clock(r.lockedForMs ?? 0)}.`
  if (r.reason === 'hand-full' && r.busyKind) {
    const name = INFO[r.busyKind].name
    return r.busyRunning ? `Your ${name} is still working. Come back when it's done.` : `Slot full. Use your ${name} first.`
  }
  return CLAIM_REJECTIONS[r.reason] ?? 'Nothing claimed'
}

/** The one power-up slot in the dock (Plan B). Stations are scanned with the dock's Scan button. */
export default function PowerUpHand({ code, view }: { code: string; view: View }) {
  const [confirm, setConfirm] = useState<PowerUp | null>(null)
  const [message, setMessage] = useState('')
  const [error, setError] = useState('')
  const [grab, setGrab] = useState<{ powerupId: string; offer: PowerUpKind[] } | null>(null)
  const [freeze, setFreeze] = useState<PowerUp | null>(null)
  // The card being used, while its call is on the way: its Use button runs the small j.
  const [using, setUsing] = useState<PowerUp | null>(null)
  const token = () => loadSession(localStorage, code).token
  const now = useServerNow(view.now)

  // Back with an Abang Grab whose offer is still open (closed app, reload): reopen its chooser once.
  const reopened = useRef<string | null>(null)
  const openOffer = view.hand.find((u) => u.kind === 'grab' && u.offer && u.offer.length > 0)
  useEffect(() => {
    if (!openOffer || reopened.current === openOffer.id) return
    reopened.current = openOffer.id
    setGrab({ powerupId: openOffer.id, offer: openOffer.offer! })
  }, [openOffer])

  // Tapping a card pops it up in the middle of the screen with what it does. Cheese Ais's button opens the picker,
  // which is its confirm (Cancel keeps the card).
  function open(u: PowerUp) {
    setMessage('')
    setError('')
    setConfirm(u)
  }
  function pickFreeze(u: PowerUp) {
    setConfirm(null)
    setError('')
    if (!view.freezeTargets || view.freezeTargets.length === 0) return setMessage('No Kejar to freeze right now.')
    setMessage('')
    setFreeze(u)
  }

  async function use(u: PowerUp, targetId?: string) {
    setConfirm(null)
    setFreeze(null)
    setError('')
    setMessage('')
    setUsing(u)
    try {
      const r = await call<UseResult>('usePowerup', { code, token: token(), powerupId: u.id, ...(targetId ? { targetId } : {}) })
      if (r.ok && r.kind === 'grab' && r.offer) {
        reopened.current = u.id
        return setGrab({ powerupId: u.id, offer: r.offer })
      }
      setMessage(
        r.ok
          ? r.kind === 'cheese' && r.name
            ? `Cheese Ais! ${r.name} is frozen for 3 minutes.`
            : r.wasted
              ? "Combo already ready. This one's spent."
              : INFO[r.kind].used
          : r.reason === 'frozen'
            ? frozenLine(r.frozenForMs)
            : r.reason === 'taken'
            ? `Your ${INFO[u.kind].name} was taken.`
          : r.reason === 'flare-cooldown'
            ? `Mat Rempit is ready again in ${clock(r.readyInMs ?? 0)}.`
            : r.reason === 'flare-pending'
              ? `Mat Rempit already coming. Ready in ${clock(r.readyInMs ?? 0)}.`
            : r.reason === 'nothing-to-steal'
              ? `Nothing to steal. You keep your ${INFO[u.kind].name}.`
              : (USE_REJECTIONS[r.reason] ?? 'Not used'),
      )
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e))
    } finally {
      setUsing(null)
    }
  }

  // The tail chip: a used Nasi Lemak KFC waiting for the next card beats the deck count.
  const deck = view.comboReady ? (
    <small className="slot-deck">COMBO READY</small>
  ) : (
    view.deckLeft !== null && <small className="slot-deck">{`DECK · ${view.deckLeft} LEFT`}</small>
  )
  const frozenFor = view.frozenUntil !== null ? view.frozenUntil - now : 0
  const frozen = frozenFor > 0
  const capacity = slotCapacity(view.settings.mode)
  const renderHeld = (u: PowerUp) => {
          const cooling = u.kind === 'flare' && view.flareReadyAt !== null
          const doubled = view.hand.some((x) => x.twin_of === u.id)
          // Dato Seri is only ever used through Settle, at Penjara: no Use here (jail design §4b).
          if (u.kind === 'dato') {
            return (
              <m.button
                key={u.id}
                type="button"
                className={capacity === 2 ? 'slot legendary span2' : 'slot legendary'}
                initial={{ y: -16, opacity: 0 }}
                animate={{ y: 0, opacity: 1 }}
                transition={{ type: 'spring', stiffness: 500, damping: 18 }}
                style={{ '--leg': LEGEND_FX.dato.colour } as CSSProperties}
                onClick={() => open(u)}
              >
                <SlotFx kind="dato" />
                <Sticker kind="dato" size={40} tilt={-4} />
                <span>
                  <b>{INFO.dato.name}</b>
                  <span>{INFO.dato.used}</span>
                </span>
                <small className="slot-deck">★ LEGENDARY</small>
              </m.button>
            )
          }
          // Super Ring switches on at claim and waits for the next time they'd go to Penjara: nothing to use.
          if (u.kind === 'ring') {
            return (
              <m.button
                key={u.id}
                type="button"
                className="slot legendary ring"
                initial={{ y: -16, opacity: 0 }}
                animate={{ y: 0, opacity: 1 }}
                transition={{ type: 'spring', stiffness: 500, damping: 18 }}
                style={{ '--leg': LEGEND_FX.ring.colour } as CSSProperties}
                onClick={() => open(u)}
              >
                <SlotFx kind="ring" />
                <Sticker kind="ring" size={40} tilt={-4} />
                <span>
                  <b>{INFO.ring.name}</b>
                  <span>{INFO.ring.used}</span>
                </span>
                <small className="slot-deck">ON · WAITING</small>
              </m.button>
            )
          }
          return (
            <m.button
              key={u.id}
              type="button"
              className={frozen ? 'slot frozen' : 'slot'}
              disabled={cooling || frozen || !!using}
              initial={{ y: -16, opacity: 0 }}
              animate={{ y: 0, opacity: 1 }}
              transition={{ type: 'spring', stiffness: 500, damping: 18 }}
              onClick={() => open(u)}
            >
              <Sticker kind={u.kind} size={40} tilt={-4} />
              <span>
                <b>{INFO[u.kind].name}</b>
                <span className={frozen || cooling ? 'slot-status' : 'slot-effect'}>
                  {frozen ? `FROZEN · ${clock(frozenFor)}` : cooling ? `COOLDOWN · ${clock(view.flareReadyAt! - now)}` : INFO[u.kind].effect}
                </span>
              </span>
              {frozen && <Frost />}
              {doubled && <small className="slot-x2">×2</small>}
              {/* While cooling down or frozen, the name and countdown need the room more than the deck count. */}
              {!cooling && !frozen && <small className="slot-deck">{view.comboReady ? 'COMBO READY' : 'READY'}</small>}
            </m.button>
          )
  }
  // A doubled card (Nasi Lemak KFC) is two unused rows, one with `twin_of` pointing at the other: show it once.
  const shown = view.hand.filter((u) => !(u.twin_of && view.hand.some((x) => x.id === u.twin_of)))

  return (
    <div className="slot-wrap">
      {(using || message || error) && (
        <div className="dock-pop">
          {using ? (
            <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
              <span style={{ flex: 1 }}>{`Use ${INFO[using.kind].name}?`}</span>
              <button type="button" className="btn" style={{ padding: '10px 16px' }} disabled aria-busy="true">
                <BusyLabel label={`Using ${INFO[using.kind].name}`} height={20} />
              </button>
            </div>
          ) : (
            <button type="button" className="dock-pop-text" onClick={() => (setMessage(''), setError(''))}>
              {message && <span role="status">{message}</span>}
              <ErrorText>{error}</ErrorText>
            </button>
          )}
        </div>
      )}
      {(() => {
        // Full has two slots (room for combos), Core one. Held cards first, then effects still running, then what's
        // free. Dato Seri takes both; Super Ring and a doubled card take one.
        const heldEls = shown.map((u) => renderHeld(u))
        const used = shown.reduce((n, u) => n + (u.kind === 'dato' ? capacity : 1), 0)
        const runningKinds = capacity === 2 ? view.activePowerUps.filter((k) => k !== 'ring') : view.activePowerUp && !shown.length ? [view.activePowerUp] : []
        const liveEls = runningKinds.slice(0, Math.max(0, capacity - used)).map((k, n) => (
          <div key={`live-${k}-${n}`} className="slot live">
            <Sticker kind={k} size={40} tilt={-4} />
            <span>
              <b>{INFO[k].name}</b>
              <span>
                {k === 'shield' && view.activeEndsAt !== null
                  ? capacity === 2 ? `${clock(view.activeEndsAt - now)} LEFT` : `ACTIVE · ${clock(view.activeEndsAt - now)} LEFT`
                  : capacity === 2 ? 'ACTIVE' : 'ACTIVE · UNTIL THE NEXT PING'}
              </span>
            </span>
            {capacity === 1 && deck}
          </div>
        ))
        const free = Math.max(0, capacity - used - liveEls.length)
        const emptyEls = Array.from({ length: free }, (_, n) => (
          <div key={`empty-${n}`} className={frozen ? 'slot empty frozen' : 'slot empty'}>
            {frozen && <Frost />}
            <span>{frozen ? `FROZEN · ${clock(frozenFor)}` : capacity === 2 ? 'Free slot. Scan a station.' : 'No power-up. Find a station and scan it.'}</span>
            {(capacity === 1 || n === free - 1) && deck}
          </div>
        ))
        const all = [...heldEls, ...liveEls, ...emptyEls]
        return capacity === 2 ? <div className="slot-row two">{all}</div> : all
      })()}
      {confirm && <CardPop u={confirm} onUse={() => (confirm.kind === 'cheese' ? pickFreeze(confirm) : use(confirm))} onClose={() => setConfirm(null)} />}
      {freeze && <FreezePicker targets={view.freezeTargets ?? []} onPick={(id) => use(freeze, id)} onCancel={() => setFreeze(null)} />}
      {grab && <GrabChooser code={code} powerupId={grab.powerupId} offer={grab.offer} onClose={() => setGrab(null)} />}
    </div>
  )
}

/** Cheese Ais: frost over a frozen Kejar's slot (icicles along the top, a few doodled snowflakes). */
function Frost() {
  return (
    <svg className="frost" viewBox="0 0 160 60" preserveAspectRatio="none" aria-hidden="true">
      <path className="frost-ice" d="M0 0 H160 V5 L152 13 L146 6 L139 16 L131 6 L122 12 L114 5 L104 15 L95 6 L86 11 L77 5 L67 14 L58 6 L49 12 L40 5 L31 15 L22 6 L13 12 L6 5 L0 9 Z" />
      <g className="frost-flake">
        <path d="M151 46 v9 M146.5 50.5 h9 M148 47.5 l6 6 M154 47.5 l-6 6" />
        <path d="M8 49 v7 M4.5 52.5 h7" />
        <path d="M138 54 v4 M136 56 h4" />
      </g>
    </svg>
  )
}

/**
 * A tapped power-up, popped up in the middle of the screen: the big card (its face says what it does) and how it works. Dato Seri
 * and Super Ring have nothing to use here (Settle at Penjara; Super Ring is already on), so they only close.
 */
/** The three steps under a held legendary's full card (legendary redesign, D and E). */
const LEGEND_STEPS = {
  dato: ['get caught', 'walk to penjara', 'scan the code'],
  ring: ['get caught', 'no penjara: stay put', `${clock(ARREST_MS)} later, free`],
} as const

/**
 * A held legendary, tapped: its full card in its doodly frame, three steps, and a close ×. Dato Seri's Settle button
 * sits here dark until the player is in Penjara, where Settle itself lives; Super Ring has nothing to press.
 */
function LegendPop({ kind, onClose }: { kind: 'dato' | 'ring'; onClose: () => void }) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose()
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [onClose])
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
        {kind === 'dato' && (
          <>
            <button type="button" className="btn btn-legendary" disabled>
              scan penjara to settle
            </button>
            <p className="legend-pop-note">lights up once you're in penjara</p>
          </>
        )}
      </m.div>
    </div>
  )
}

function CardPop({ u, onUse, onClose }: { u: PowerUp; onUse: () => void; onClose: () => void }) {
  if (u.kind === 'dato' || u.kind === 'ring') return <LegendPop kind={u.kind} onClose={onClose} />
  return <PlainPop u={u} onUse={onUse} onClose={onClose} />
}

function PlainPop({ u, onUse, onClose }: { u: PowerUp; onUse: () => void; onClose: () => void }) {
  const info = INFO[u.kind]
  const usable = u.kind !== 'dato' && u.kind !== 'ring'
  const faq = u.kind in FAQ ? FAQ[u.kind as FaqKind] : null
  const [asking, setAsking] = useState(false)
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose()
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [onClose])
  return (
    <div className="card-pop" role="dialog" aria-modal="true" aria-label={info.name} onClick={onClose}>
      <m.div
        className="card-pop-body"
        initial={{ scale: 0.6, y: 40, opacity: 0, rotate: -6 }}
        animate={{ scale: 1, y: 0, opacity: 1, rotate: 0 }}
        transition={{ type: 'spring', stiffness: 420, damping: 22 }}
        onClick={(e) => e.stopPropagation()}
      >
        <PowerCard kind={u.kind} big />
        <h2 className="card-pop-name">{info.name}</h2>
        <p className="card-pop-how">{HOW[u.kind]}</p>
        {faq && (
          <button type="button" className="card-pop-ask" aria-label={`Questions about ${info.name}`} aria-expanded={asking} onClick={() => setAsking(!asking)}>
            ?
          </button>
        )}
        {faq && asking && (
          <dl className="card-pop-faq">
            {faq.map((f) => (
              <div key={f.q}>
                <dt>{f.q}</dt>
                <dd>{f.a}</dd>
              </div>
            ))}
          </dl>
        )}
        <div className="card-pop-actions">
          {usable && (
            <button type="button" className="btn" onClick={onUse}>
              {u.kind === 'cheese' ? 'Pick' : 'Use'}
            </button>
          )}
          <button type="button" className="btn btn-ghost" onClick={onClose}>
            {usable ? 'Cancel' : 'Close'}
          </button>
        </div>
      </m.div>
    </div>
  )
}

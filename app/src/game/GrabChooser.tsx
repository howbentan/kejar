import * as m from 'motion/react-m'
import { useState } from 'react'
import type { PowerUpKind } from '../../shared/types.js'
import { call } from './api'
import PowerCard from './PowerCard'
import { INFO } from './powerInfo'
import { loadSession } from './session'
import { ErrorText } from './ui'
import { MiniRunner } from './Runner'

type PickResult = { ok: true; kind: PowerUpKind; powerupId: string; double?: boolean } | { ok: false; reason: string }

const PICK_REJECTIONS: Record<string, string> = {
  taken: 'Your Abang Grab was taken.',
  'bad-choice': 'Pick one of the three cards',
  'already-used': 'Already used',
  'no-offer': 'Open Abang Grab first to see the cards',
  'not-yours': "That isn't yours",
  'not-chasing': 'Power-ups work during the chase',
  'cannot-use': "You can't use power-ups in Penjara",
  paused: 'Game is paused',
  disqualified: "You're Luar Garisan, so no power-ups this round.",
}

/**
 * Abang Grab's chooser (power-ups §6.3, design 2026-12-01): the 3 offered cards, big and fanned in the middle of
 * the screen. A tap brings one to the front; Keep picks it (`grabPick` with its index), and the other two go to the
 * bottom of the deck. Closing it keeps the Grab and its offer in the slot, so the same 3 come back.
 */
export default function GrabChooser({
  code,
  powerupId,
  offer,
  onClose,
}: {
  code: string
  powerupId: string
  offer: PowerUpKind[]
  onClose: () => void
}) {
  const [busy, setBusy] = useState(false)
  // The card that was tapped, while its pick is on the way: only it runs the small j.
  const [picked, setPicked] = useState<number | null>(null)
  // The card brought to the front by a tap; Keep picks it. A tap alone never picks (big cards are tapped to read).
  const [chosen, setChosen] = useState<number | null>(null)
  const [brought, setBrought] = useState<PowerUpKind | null>(null)
  const [doubled, setDoubled] = useState(false)
  const [refusal, setRefusal] = useState('')
  const [error, setError] = useState('')

  async function pick(choice: number) {
    if (busy || brought) return
    setBusy(true)
    setPicked(choice)
    setError('')
    try {
      const r = await call<PickResult>('grabPick', { code, token: loadSession(localStorage, code).token, powerupId, choice })
      if (r.ok) {
        navigator.vibrate?.([60, 40, 160])
        setDoubled(!!r.double)
        setBrought(r.kind)
      } else setRefusal(PICK_REJECTIONS[r.reason] ?? 'Nothing brought')
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e))
    } finally {
      setBusy(false)
      setPicked(null)
    }
  }

  const title = 'What should Abang Grab bring?'
  return (
    <div className="moment grab" role="dialog" aria-modal="true" aria-label={title}>
      {brought ? (
        <>
          <m.div
            className="grab-kept"
            initial={{ scale: 0.8, opacity: 0 }}
            animate={{ scale: 1, opacity: 1 }}
            transition={{ duration: 0.35, ease: [0.34, 1.56, 0.64, 1] }}
          >
            <PowerCard kind={brought} wiggle />
          </m.div>
          <h2 className="grab-title" role="status">{`Abang Grab brought ${INFO[brought].name}!${doubled ? ' Combo x2.' : ''}`}</h2>
          <p className="muted">The other two went to the bottom of the deck.</p>
          <button type="button" className="btn" onClick={onClose}>
            Done
          </button>
        </>
      ) : refusal ? (
        <>
          <p role="status" className="moment-line">
            {refusal}
          </p>
          <button type="button" className="btn btn-ghost" onClick={onClose}>
            OK
          </button>
        </>
      ) : (
        <>
          <h2 className="grab-title">{title}</h2>
          <p className="muted">Keep one. The other two go to the bottom of the deck.</p>
          <div className="grab-cards">
            {offer.map((kind, i) => (
              <m.button
                key={i}
                type="button"
                className="grab-card"
                aria-label={`Choose ${INFO[kind].name}`}
                aria-pressed={chosen === i}
                disabled={busy}
                aria-busy={picked === i || undefined}
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                transition={{ delay: i * 0.06, duration: 0.3 }}
                onClick={() => setChosen(i)}
              >
                <PowerCard kind={kind} big />
                {picked === i && (
                  <span className="grab-busy">
                    <MiniRunner height={22} />
                  </span>
                )}
              </m.button>
            ))}
          </div>
          <ErrorText>{error}</ErrorText>
          <button type="button" className="btn grab-keep" disabled={chosen === null || busy} onClick={() => chosen !== null && void pick(chosen)}>
            Keep
          </button>
          <button type="button" className="btn btn-ghost" onClick={onClose}>
            Not now
          </button>
        </>
      )}
    </div>
  )
}

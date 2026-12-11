import { useState, type CSSProperties } from 'react'
import type { View } from '../../shared/views.js'
import LegendPop from './LegendPop'
import { LEGEND_FX, SlotFx } from './LegendFx'
import { INFO } from './powerInfo'
import Sticker from './Sticker'

/**
 * Dato Seri's slot on screens that have no hand (Penjara, house arrest; Settle from anywhere, design 2026-12-11):
 * tapping it opens the same card as in the hand, with settle now on it (dark, with the reason, while it can't Settle).
 */
export default function DatoSlot({ code, view, onSettled }: { code: string; view: View; onSettled?: () => void }) {
  const [open, setOpen] = useState(false)
  if (!view.settle) return null
  return (
    <>
      <button type="button" className="slot legendary jail-dato" style={{ '--leg': LEGEND_FX.dato.colour } as CSSProperties} onClick={() => setOpen(true)}>
        <SlotFx kind="dato" />
        <Sticker kind="dato" size={40} tilt={-4} />
        <span>
          <b>{INFO.dato.name}</b>
          <span>tap to settle</span>
        </span>
      </button>
      {open && <LegendPop kind="dato" onClose={() => setOpen(false)} settle={{ code, meId: view.me.id, inside: view.settle.inside, blocked: view.settle.blocked, onFreedSelf: onSettled }} />}
    </>
  )
}

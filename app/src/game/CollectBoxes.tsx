import { sideName } from '../../shared/tupperware.js'
import type { View } from '../../shared/views.js'
import { DoodleEdge, KitIcon, Tape } from './brand'
import { Tupper } from './SideQuest'

/**
 * After the game, organiser only: one line per Tupperware box that was hidden, saying what to do with its slip.
 * A found box's slip was scanned, so it's used up; an unfound box's slip still works next game (2026-12-11).
 * Brand pass: a doodle card with a Tupperware sticker per box, a bin or a tick.
 */
export default function CollectBoxes({ tupperware }: { tupperware: View['tupperware'] }) {
  const boxes = Object.values(tupperware ?? {}).filter((b) => b?.dropped)
  if (!boxes.length) return null
  return (
    <div className="dcard dcard-volt" style={{ display: 'grid', gap: 2 }}>
      <DoodleEdge />
      <Tape left={40} />
      <p style={{ fontSize: 24, textAlign: 'center' }}>Collect your Tupperware</p>
      {boxes.map((b) => (
        <div key={b!.legendary} className="collect-row">
          <Tupper size={52} className="tub" />
          <span style={{ flex: 1, fontSize: 19 }}>
            {b!.claimed ? `${sideName(b!.side)} box: found. Bin its slip.` : `${sideName(b!.side)} box: not found. Keep its slip for next time.`}
          </span>
          <KitIcon kind={b!.claimed ? 'bin' : 'tick'} />
        </div>
      ))}
    </div>
  )
}

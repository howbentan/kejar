import { LEGENDARY_NAME } from '../../shared/legendaries.js'
import type { View } from '../../shared/views.js'
import { DoodleEdge, KitIcon, Tape } from './brand'
import GameMap from './Map'
import { Tupper } from './SideQuest'

/**
 * After the game, organiser only: one line per Tupperware box that was hidden, by name, saying what to do with it.
 * A found box's slip was scanned, so it's used up; an unopened box is still out in the park, so it gets its pin on a
 * small map framed with the start, and its slip still works next game (2026-12-11). One list, not two (2026-12-20).
 */
export default function CollectBoxes({ view }: { view: View }) {
  const boxes = Object.values(view.tupperware ?? {}).filter((b) => b?.dropped)
  if (!boxes.length) return null
  const left = boxes.filter((b) => !b!.claimed)
  return (
    <div className="dcard dcard-volt" style={{ display: 'grid', gap: 2 }}>
      <DoodleEdge />
      <Tape left={40} />
      <p style={{ fontSize: 24, textAlign: 'center' }}>Collect your Tupperware</p>
      {boxes.map((b) => (
        <div key={b!.legendary} className="collect-row">
          <Tupper size={52} className="tub" />
          <span style={{ flex: 1, fontSize: 19 }}>
            {b!.claimed ? `${LEGENDARY_NAME[b!.legendary]}: found. Bin its slip.` : `${LEGENDARY_NAME[b!.legendary]}: not opened. Bawa balik, keep its slip.`}
          </span>
          <KitIcon kind={b!.claimed ? 'bin' : 'tick'} />
        </div>
      ))}
      {left.length > 0 && (
        // One map for every box still out there, each pin named, framed with the start for the walk back.
        <div style={{ borderRadius: 14, overflow: 'hidden', marginTop: 8 }}>
          <GameMap
            arena={view.arena}
            dots={[]}
            pins={left.map((b) => ({ id: b!.legendary, ...b!.dropped!, label: LEGENDARY_NAME[b!.legendary], side: b!.side }))}
            fit={[...left.map((b) => b!.dropped!), view.arena.start]}
            height={200}
          />
        </div>
      )}
    </div>
  )
}

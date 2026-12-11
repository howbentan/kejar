import { sideName } from '../../shared/tupperware.js'
import type { View } from '../../shared/views.js'

/**
 * After the game, organiser only: one line per Tupperware box that was hidden, saying what to do with its slip.
 * A found box's slip was scanned, so it's used up; an unfound box's slip still works next game (2026-12-11).
 */
export default function CollectBoxes({ tupperware }: { tupperware: View['tupperware'] }) {
  const boxes = Object.values(tupperware ?? {}).filter((b) => b?.dropped)
  if (!boxes.length) return null
  return (
    <div style={{ border: '1px solid var(--hair)', borderRadius: 18, padding: '14px 16px', display: 'grid', gap: 6 }}>
      <b>Collect your Tupperware</b>
      {boxes.map((b) => (
        <span key={b!.legendary}>
          {b!.claimed ? `${sideName(b!.side)} box: found. Bin its slip.` : `${sideName(b!.side)} box: not found. Keep its slip for next time.`}
        </span>
      ))}
    </div>
  )
}

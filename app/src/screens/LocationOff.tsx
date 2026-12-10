import { useState } from 'react'

/**
 * The "Location is off" card, closable for the rest of this visit. Every screen that sends this phone's location shows
 * it: hiding, the chase screens and house arrest (not Penjara, where nothing is sent).
 */
export default function LocationOff({ off, chaser = false }: { off: boolean; chaser?: boolean }) {
  const [closed, setClosed] = useState(false)
  if (!off || closed) return null
  return (
    <div role="alert" className="chase-warning closable">
      <button type="button" className="card-x" aria-label="Hide the location warning" onClick={() => setClosed(true)}>
        ×
      </button>
      <p style={{ fontWeight: 700 }}>{chaser ? "Location is off. The game can't see you." : "Location is off. You'll miss check-ins."}</p>
      <p className="muted">Turn it on in your browser settings.</p>
    </div>
  )
}

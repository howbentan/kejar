import { useState } from 'react'
import { distanceM } from '../../shared/geo.js'
import { MAMAK_NAME_MAX, MAMAK_PIN_MAX_M, parkCentre } from '../../shared/mamak.js'
import type { Arena, LatLng } from '../../shared/types.js'
import GameMap from './Map'

/** Jom mamak's "drop a pin": move the map until the red pin sits on the place, name it (optional), lock it. */
export default function PinPicker({ arena, onPick, onCancel }: { arena: Arena; onPick: (pin: LatLng, name: string) => void; onCancel: () => void }) {
  const park = parkCentre(arena.boundary)
  const [centre, setCentre] = useState<LatLng>(park)
  const [name, setName] = useState('')
  const tooFar = distanceM(park, centre) > MAMAK_PIN_MAX_M
  return (
    <div className="pin-picker">
      <GameMap arena={arena} dots={[]} height="100%" bare showJailAndStart={false} onCentre={setCentre} />
      <svg className="pin-picker-pin" width="44" height="54" viewBox="0 0 44 54" aria-hidden="true">
        <path d="M22 52 C22 52 4 32 4 20 A18 18 0 0 1 40 20 C40 32 22 52 22 52 Z" fill="#E63946" stroke="#0A0A0B" strokeWidth="3" strokeLinejoin="round" />
        <circle cx="22" cy="20" r="8" fill="#F5F5F3" stroke="#0A0A0B" strokeWidth="2.6" />
      </svg>
      <div className="pin-picker-bar">
        <label className="pin-picker-name">
          <span className="sr-only">Name</span>
          <input className="input" aria-label="Name" placeholder="mamak" maxLength={MAMAK_NAME_MAX} value={name} onChange={(e) => setName(e.target.value)} />
        </label>
        <button type="button" className="mamak-jom" disabled={tooFar} onClick={() => onPick(centre, name.trim())}>
          kunci sini!
        </button>
        <button type="button" className="btn btn-ghost" onClick={onCancel}>
          back
        </button>
      </div>
    </div>
  )
}

import { useEffect, useRef, useState } from 'react'
import type { View } from '../../shared/views.js'
import { isWanted, KerisArt } from './EndgameLogo'

/** Once closed, this phone has seen itself named Hang Hebat in this game (for this pick: a new pick shows it again). */
export const chosenKey = (code: string, wantedId: string) => `kejar:hebat-chosen:${code}:${wantedId}`

// Storage can throw (private mode, blocked site data): then it simply shows again next time.
function seen(key: string): boolean {
  try {
    return localStorage.getItem(key) !== null
  } catch {
    return false
  }
}
function markSeen(key: string) {
  try {
    localStorage.setItem(key, '1')
  } catch {
    // Nothing to keep it in: closing it still hides it for now.
  }
}

/**
 * The chosen Dikejar's own moment (design pick A, 2026-11-30): the moment Hang Hebat names them, their wanted poster
 * slaps onto the screen, the keris stabs in to pin it, and a red "hang hebat!" stamp thuds on. Only the wanted
 * runner's phone shows it, once per pick, so a runner who takes over as Hang Hebat mid-endgame gets it too. It sits
 * over the endgame's rule card, which shows once it's closed.
 */
export default function HebatChosen({ code, view }: { code: string; view: View }) {
  const wanted = isWanted(view) && view.endgame?.kind === 'hebat' && !view.endgame.bountyCaught ? view.endgame.wanted : null
  const key = wanted ? chosenKey(code, wanted.id) : null
  const [closed, setClosed] = useState<string | null>(null)
  const showing = !!key && closed !== key && !seen(key)
  const button = useRef<HTMLButtonElement>(null)
  useEffect(() => {
    if (!showing) return
    // The buzz lands with the keris (it stabs in 1.25 s in), not when the poster appears.
    const hit = window.setTimeout(() => navigator.vibrate?.([30, 20, 220]), 1250)
    const t = window.setTimeout(() => button.current?.focus(), 1500)
    return () => {
      window.clearTimeout(hit)
      window.clearTimeout(t)
    }
  }, [showing])
  if (!showing || !wanted || !key) return null
  const close = () => {
    markSeen(key)
    setClosed(key)
  }
  const tag = wanted.label === wanted.name ? null : wanted.label
  return (
    <div className="hebat-chosen" role="alertdialog" aria-modal="true" aria-label="You're Hang Hebat">
      <div className="hc-poster">
        <span className="hc-keris">
          <KerisArt size={90} />
        </span>
        <p className="hc-wanted">wanted</p>
        <p className="hc-sub">DIKEHENDAKI · HANG HEBAT</p>
        {tag && <p className="hc-tag">{tag}</p>}
        <p className="hc-name">{wanted.name}</p>
        <p className="hc-you">That&apos;s you. Stay free till the whistle.</p>
        <span className="hc-stamp" aria-hidden="true">
          hang hebat!
        </span>
      </div>
      <button ref={button} type="button" className="hc-ok" onClick={close}>
        Got it
      </button>
    </div>
  )
}

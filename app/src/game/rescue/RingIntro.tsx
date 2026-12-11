import { useCallback, useEffect, useLayoutEffect, useRef, useState, type CSSProperties } from 'react'
import { useReducedMotion } from 'motion/react'
import type { View } from '../../../shared/views.js'
import { shouldPlay } from '../moments'
import Sticker from '../Sticker'

/** How long Super Ring's intro runs before the house arrest screen under it takes over. */
export const RING_INTRO_MS = 2_500

/**
 * True once per house arrest (keyed on when Super Ring fired, also across a reload, through `shouldPlay`). Lives
 * above the screens, like the Settle pop, so the house arrest screen is already there beneath it.
 */
export function useRingIntro(view: View | null): { show: boolean; done: () => void } {
  const seen = useRef<string | null>(null)
  const [show, setShow] = useState(false)
  const at = view?.arrest?.firedAt ?? null
  useEffect(() => {
    if (!view || !at || at === seen.current) return
    seen.current = at
    if (shouldPlay('ring-intro', at, view.now, sessionStorage)) setShow(true)
  }, [view, at])
  const done = useCallback(() => setShow(false), [])
  return { show, done }
}

/**
 * Super Ring kicked in (design 2026-12-11, mockup G3): the screen dims, the packet floats up and bobs, then the view
 * zooms into its big cheese ring, the ring tips back into the 3D float (design G4) as its hole opens, and the house
 * arrest screen shows through. A tap ends it early;
 * reduced motion skips it.
 */
export default function RingIntro({ onDone }: { onDone: () => void }) {
  const reduce = !!useReducedMotion()
  // Land on the float: centre the packet and the ring on the house arrest ring as it sits on screen (design G4).
  const [at, setAt] = useState<{ x: number; y: number } | null>(null)
  useLayoutEffect(() => {
    const box = document.querySelector('.arrest-ringmap')?.getBoundingClientRect()
    if (box && box.width) setAt({ x: Math.round(box.left + box.width / 2), y: Math.round(box.top + box.height / 2 - 10) })
  }, [])
  useEffect(() => {
    if (reduce) {
      onDone()
      return
    }
    const t = window.setTimeout(onDone, RING_INTRO_MS)
    return () => window.clearTimeout(t)
    // Once per intro.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])
  if (reduce) return null
  return (
    <div
      className="ring-intro"
      role="status"
      aria-label="Super Ring! House arrest."
      onClick={onDone}
      style={at ? ({ '--ri-x': `${at.x}px`, '--ri-y': `${at.y}px` } as CSSProperties) : undefined}
    >
      <div className="ri-pk">
        <Sticker kind="ring" size={200} />
      </div>
      <svg className="ri-hole" viewBox="0 0 300 300" aria-hidden="true">
        <circle className="ri-ink" cx={150} cy={150} r={115} fill="none" stroke="#141414" strokeWidth={106} />
        <circle cx={150} cy={150} r={115} fill="none" stroke="#F5A524" strokeWidth={99} />
      </svg>
    </div>
  )
}

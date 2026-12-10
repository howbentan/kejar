import { useReducedMotion } from 'motion/react'
import { useEffect, useRef, useState } from 'react'
import { playGiggle } from './sounds'
import type { LegendaryKind } from '../../shared/types.js'
import Tupper from './doodles/Tupper'
import PowerCard from './PowerCard'
import { LegendDoodle } from './LegendFx'

/** The whole unlock, box to card (spec §5.6, "about 7 seconds"): the CSS keyframes run on this same 7 s timeline. */
export const TAKEOVER_MS = 7_000
/** The card is edge-on halfway through its turn (the flip keyframes run 47%–57% of the timeline): the buzz goes here. */
export const FLIP_AT_MS = 3_640
/** It saves itself into the slot (or starts working) this long after it opens: no Keep it button (legendary redesign). */
export const DONE_AT_MS = TAKEOVER_MS + 1_500

/** Six of the legendary's own doodles round the screen, floating in `--leg`. */
function Doodles({ kind }: { kind: LegendaryKind }) {
  const spots: [React.CSSProperties, number, number, number][] = [
    [{ left: '8%', top: '14%' }, 40, 0, 0],
    [{ right: '9%', top: '12%' }, 34, 1, -0.7],
    [{ left: '6%', top: '46%' }, 30, 2, -1.3],
    [{ right: '7%', top: '50%' }, 38, 0, -1.9],
    [{ left: '14%', bottom: '12%' }, 32, 1, -0.4],
    [{ right: '15%', bottom: '10%' }, 36, 2, -1.1],
  ]
  return (
    <div className="to-doodles legend-fx">
      {spots.map(([pos, size, i, d], n) => (
        <LegendDoodle key={n} kind={kind} i={i} size={size} style={pos} delay={d} />
      ))}
    </div>
  )
}

/**
 * The Tupperware unlock (spec §5.6), after a right slip: the red box shakes, the lid flies, and a card back in the
 * legendary's colour rises out of it, then flips to the legendary's own card, with its own doodles floating round. No
 * words and no button (legendary redesign, 2026-12-11): it saves itself into the slot, or starts working, at DONE_AT_MS.
 * A tap before the end skips to the end state; a tap at the end closes it. One long buzz at the flip (or at the skip).
 * Reduced motion: no shake or flip, the end state shows at once.
 */
export default function TupperwareTakeover({ kind, onDone }: { kind: LegendaryKind; onDone: () => void }) {
  const reduce = !!useReducedMotion()
  const [ended, setEnded] = useState(reduce)
  const buzzed = useRef(false)
  const closed = useRef(false)
  const done = useRef(onDone)
  done.current = onDone

  function close() {
    if (closed.current) return
    closed.current = true
    done.current()
  }

  function buzz() {
    if (buzzed.current) return
    buzzed.current = true
    navigator.vibrate?.([400, 80, 400])
    // Pontianak giggles as her card turns over.
    if (kind === 'bomoh') playGiggle()
  }

  function tap() {
    if (ended) return close()
    buzz()
    setEnded(true)
  }

  useEffect(() => {
    const finish = window.setTimeout(close, DONE_AT_MS)
    if (reduce) {
      buzz()
      return () => window.clearTimeout(finish)
    }
    const flip = window.setTimeout(buzz, FLIP_AT_MS)
    const end = window.setTimeout(() => setEnded(true), TAKEOVER_MS)
    return () => (window.clearTimeout(flip), window.clearTimeout(end), window.clearTimeout(finish))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  return (
    <div className={`to leg-${kind}${ended ? ' to-end' : ''}`} role="status" aria-label="Tupperware opened" onClick={tap}>
      <Doodles kind={kind} />
      <div className="to-stage">
        <div className="to-card">
          {/* Face down first: the same back as every card, in this legendary's colour. Then it flips. */}
          <div className="flip">
            <div className="flip-inner">
              <div className="face face-back">
                <PowerCard faceDown big />
              </div>
              <div className="face face-front">
                <PowerCard kind={kind} big />
              </div>
            </div>
          </div>
        </div>
        <Tupper size={200} open className="to-tub" tilt={0} />
      </div>
    </div>
  )
}

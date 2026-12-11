import { useEffect, useState } from 'react'
import { Burst } from './MomentPop'

/** How long the chase start plays, from the burst to the last nudge. */
export const CHASE_START_MS = 3600

const hidKey = (code: string) => `kejar.hid.${code}`
const playedKey = (code: string) => `kejar.chase.${code}`

/** The hide screen calls this: only a phone that saw the hide phase gets the chase start (not a late joiner). */
export function markHid(code: string): void {
  try {
    sessionStorage.setItem(hidKey(code), '1')
  } catch {
    // Storage blocked: no chase start, which is harmless.
  }
}

function shouldPlay(code: string): boolean {
  try {
    if (!sessionStorage.getItem(hidKey(code)) || sessionStorage.getItem(playedKey(code))) return false
    sessionStorage.setItem(playedKey(code), '1')
  } catch {
    return false
  }
  return !window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
}

/**
 * The chase starts (owner, 2026-12-12, "v2"): no loading bar. The side's burst pops, then opens straight onto the
 * real chase screen underneath. Kejar see it through an eye that opens; Dikejar's burst shrinks into their own dot
 * and the screen grows out of it. The top bar and the dock then slide in (`.chase-intro`), the j runs into the scan
 * button, and one nudge fades. A tap skips it.
 */
export function useChaseStart(code: string): { playing: boolean; skip: () => void } {
  const [playing, setPlaying] = useState(() => shouldPlay(code))
  useEffect(() => {
    if (!playing) return
    navigator.vibrate?.([200, 80, 120])
    const t = window.setTimeout(() => setPlaying(false), CHASE_START_MS)
    return () => window.clearTimeout(t)
  }, [playing])
  return { playing, skip: () => setPlaying(false) }
}

export default function ChaseStart({ side, onSkip }: { side: 'runner' | 'chaser'; onSkip: () => void }) {
  const runner = side === 'runner'
  const c = runner ? '#C6FF3D' : '#F5F5F3'
  return (
    <div className={`cs ${runner ? 'cs-dot' : 'cs-eye'}`} role="status" aria-label={runner ? 'The chase is on. Stay hidden.' : 'The chase is on. Find them.'} onClick={onSkip}>
      <div className="cs-hole" />
      <div className="cs-flash" style={{ background: c }} />
      <div className="mo cs-pop mo-dark">
        <Burst fill={c} />
        {runner ? <TreePeek /> : <OpenEyes />}
        <span className="mo-word">{runner ? 'diam!' : 'kejar!'}</span>
      </div>
      <JRun className="cs-run" color={c} />
      <p className="cs-hint" style={{ color: c }}>{runner ? 'stay hidden.' : 'find them.'}</p>
    </div>
  )
}

/** The home logo's j, running (same drawing and stride as the home screen). */
function JRun({ color, className }: { color: string; className?: string }) {
  return (
    <svg className={className} viewBox="-20 -20 366 559" aria-hidden="true">
      <g className="cs-j" fill="none" stroke={color} strokeWidth="36" strokeLinecap="round" strokeLinejoin="round">
        <ellipse cx="190" cy="61" rx="59" ry="40" fill={color} />
        <path d="M157 156 Q169 200 167 260 L168 338" />
        <path className="cs-jl" d="M168 338 Q164 400 144 428 Q122 458 88 460 L22 460" />
        <path className="cs-jr" d="M168 338 Q236 326 272 380 Q300 424 302 498" />
      </g>
    </svg>
  )
}

/** Two doodled eyes, wide open. */
function OpenEyes() {
  return (
    <svg className="gs-art" viewBox="0 0 100 50" aria-hidden="true">
      <g fill="none" stroke="#0A0A0B" strokeLinecap="round" strokeWidth="4.5">
        <path d="M8 28 Q24 10 40 28 Q24 44 8 28 Z" fill="#fff" />
        <path d="M60 28 Q76 10 92 28 Q76 44 60 28 Z" fill="#fff" />
        <path d="M12 16 l-3 -6 M24 12 v-7 M36 16 l3 -6 M64 16 l-3 -6 M76 12 v-7 M88 16 l3 -6" strokeWidth="3.5" />
      </g>
      <circle cx="25" cy="28" r="6.5" fill="#0A0A0B" />
      <circle cx="77" cy="28" r="6.5" fill="#0A0A0B" />
    </svg>
  )
}

/** A doodled tree with the j peeking out from behind the trunk. */
function TreePeek() {
  return (
    <svg className="gs-art cs-tree" viewBox="0 0 120 110" aria-hidden="true">
      <g className="cs-peek">
        <g transform="translate(58,30) scale(0.15)" fill="none" stroke="#0A0A0B" strokeWidth="40" strokeLinecap="round">
          <ellipse cx="190" cy="61" rx="59" ry="40" fill="#0A0A0B" />
          <path d="M157 156 Q169 200 167 260 L168 338" />
          <path d="M168 338 Q236 326 272 380 Q300 424 302 498" />
        </g>
      </g>
      <path d="M50 106 Q54 72 52 40 L64 40 Q61 72 66 106 Z" fill="#8B5A2B" stroke="#0A0A0B" strokeWidth="3.5" strokeLinejoin="round" />
      <path d="M58 6 C38 4 24 16 28 32 C14 36 18 56 36 54 C44 64 72 64 80 54 C98 56 102 36 88 32 C92 16 78 4 58 6 Z" fill="#3E9B4F" stroke="#0A0A0B" strokeWidth="3.5" strokeLinejoin="round" />
      <path d="M44 26 q6 -5 12 0 M64 34 q6 -5 12 0 M48 44 q5 -4 10 0" fill="none" stroke="#0A0A0B" strokeWidth="2.5" strokeLinecap="round" />
    </svg>
  )
}

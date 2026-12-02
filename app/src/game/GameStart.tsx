import { useEffect, useState } from 'react'
import { Burst } from './MomentPop'

/** How long the start pop plays before it lands in the countdown. */
export const START_MS = 2600

/** True the first time this phone sees this game's hide phase (a reload mid-hide doesn't replay it). */
export function firstStart(code: string, store: Storage): boolean {
  const k = `kejar.start.${code}`
  try {
    if (store.getItem(k)) return false
    store.setItem(k, '1')
  } catch {
    // Storage blocked: play it.
  }
  return true
}

/**
 * The game starts (owner, 2026-12-02): a comic burst for each side, then it shrinks up into the hide countdown,
 * which lands with a thud. Dikejar get a lime "lari!" with running legs; Kejar get a white "tutup mata!" with closed
 * eyes. A tap skips it.
 */
export function useGameStart(code: string): { playing: boolean; skip: () => void } {
  const [playing, setPlaying] = useState(() => firstStart(code, sessionStorage))
  useEffect(() => {
    if (!playing) return
    navigator.vibrate?.([80, 60, 80, 60, 200])
    const t = window.setTimeout(() => setPlaying(false), START_MS)
    return () => window.clearTimeout(t)
  }, [playing])
  return { playing, skip: () => setPlaying(false) }
}

export default function GameStart({ side, onSkip }: { side: 'runner' | 'chaser'; onSkip: () => void }) {
  const runner = side === 'runner'
  return (
    <div className="gs" role="status" aria-label={runner ? 'Game on. Hide!' : 'Game on. Close your eyes.'} onClick={onSkip}>
      <div className="mo gs-pop mo-dark" style={{ ['--ms' as string]: `${START_MS}ms` }}>
        <Burst fill={runner ? '#C6FF3D' : '#F5F5F3'} />
        {runner ? <Legs /> : <Eyes />}
        <span className="gs-mula">mula!</span>
        <span className="mo-word">{runner ? 'lari!' : 'tutup mata!'}</span>
        <span className="mo-sub mo-sub-big">{runner ? 'go hide' : 'count it down'}</span>
      </div>
    </div>
  )
}

/** Doodled running legs kicking, with speed lines. */
function Legs() {
  return (
    <svg className="gs-art" viewBox="0 0 100 80" aria-hidden="true">
      <g fill="none" stroke="#0A0A0B" strokeLinecap="round" strokeLinejoin="round">
        <g className="gs-leg-a">
          <path d="M52 10 L46 38 L30 52" strokeWidth="7" />
          <path d="M30 52 L20 50" strokeWidth="8" />
        </g>
        <g className="gs-leg-b">
          <path d="M52 10 L58 40 L74 56" strokeWidth="7" />
          <path d="M74 56 L84 54" strokeWidth="8" />
        </g>
        <path d="M6 22 H22 M2 34 H18 M8 46 H20" strokeWidth="3.5" className="gs-speed" />
      </g>
    </svg>
  )
}

/** Two doodled closed eyes, lashes down, with a little "zz". */
function Eyes() {
  return (
    <svg className="gs-art" viewBox="0 0 100 60" aria-hidden="true">
      <g fill="none" stroke="#0A0A0B" strokeLinecap="round" strokeWidth="5">
        <path d="M10 30 Q24 44 38 30" />
        <path d="M62 30 Q76 44 90 30" />
        <path d="M14 38 l-3 6 M24 41 v7 M34 38 l3 6 M66 38 l-3 6 M76 41 v7 M86 38 l3 6" strokeWidth="3.5" />
      </g>
      <text x="88" y="14" fontFamily="Kejar Hand, cursive" fontSize="14" fill="#0A0A0B" className="gs-zz">
        zz
      </text>
    </svg>
  )
}

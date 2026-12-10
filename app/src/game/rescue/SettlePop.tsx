import { useCallback, useEffect, useRef, useState } from 'react'
import type { View } from '../../../shared/views.js'
import { shouldPlay } from '../moments'
import JailbreakPop from './JailbreakPop'

/** Settle's feed line (views.ts, 'settled'): the same words on every side. */
const SETTLED = /^Something legendary freed (\d+) Dikejar!$/
/** Event and freed times are both the server's, written in the same action; a little slack covers the gap. */
const SLACK_MS = 2_000
const SHOW_MS = 4_500

export type SettleFreed = { at: string; freed: number }

/** Was this player freed at `freedAt` by Settle? Yes when Settle's line is in the feed at that moment. */
export function settleFreedFrom(view: View, freedAt: string): SettleFreed | null {
  const t = Date.parse(freedAt)
  for (const f of view.feed) {
    const m = SETTLED.exec(f.text)
    if (m && Math.abs(Date.parse(f.at) - t) <= SLACK_MS) return { at: freedAt, freed: Number(m[1]) }
  }
  return null
}

/**
 * Watches for Settle freeing this runner (the holder too) and hands it back once (also across a reload, through
 * `shouldPlay`). Lives above the screens, like the rescue ending: a freed runner goes from Penjara to the chase under it.
 */
export function useSettlePop(view: View | null): { pop: SettleFreed | null; done: () => void } {
  const seen = useRef<string | null>(null)
  const [pop, setPop] = useState<SettleFreed | null>(null)
  useEffect(() => {
    const at = view?.me.role === 'runner' && !view.me.jailed ? view.me.freed_at : null
    if (!view || !at || at === seen.current) return
    seen.current = at
    const found = settleFreedFrom(view, at)
    if (found && shouldPlay('settle-pop', at, view.now, sessionStorage)) setPop(found)
  }, [view])
  const done = useCallback(() => setPop(null), [])
  return { pop, done }
}

/** Settle freed this runner: the pop with Dato Seri's card, then their head start. A tap ends it early. */
export default function SettlePop({ onDone }: { onDone: () => void }) {
  useEffect(() => {
    const t = window.setTimeout(onDone, SHOW_MS)
    return () => window.clearTimeout(t)
    // Once per pop.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])
  return (
    <div className="moment rescue-end" role="status" onClick={onDone}>
      <JailbreakPop kind="settle" word="settled!" />
      <p className="rescue-big">Duit kopi sampai.</p>
      <p className="rescue-line">Run. 10 s head start: nobody can catch you yet.</p>
    </div>
  )
}

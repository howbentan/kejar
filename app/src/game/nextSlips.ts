import { useEffect, useState } from 'react'
import { call } from './api'

export type NextSlips = Record<'dikejar' | 'kejar', number[]>

/**
 * This game's slips for each side: the unused ones (not used or bound to a game), lowest number first, so a side's
 * first box takes the first and its second box the next. It's guidance (any unused
 * slip still works), so the organiser knows which printed number goes in which box. Organiser only; null until known.
 */
export function useNextSlips(organiserToken: string | null): NextSlips | null {
  const [next, setNext] = useState<NextSlips | null>(null)
  useEffect(() => {
    if (!organiserToken) return
    let live = true
    call<{ side: 'dikejar' | 'kejar'; number: number; state: string }[]>('listSlips', { organiserToken }).then(
      (slips) => {
        if (!live || !Array.isArray(slips)) return
        const unused = (side: 'dikejar' | 'kejar') =>
          slips
            .filter((s) => s.side === side && s.state === 'unused')
            .map((s) => s.number)
            .sort((a, b) => a - b)
        setNext({ dikejar: unused('dikejar'), kejar: unused('kejar') })
      },
      () => undefined,
    )
    return () => {
      live = false
    }
  }, [organiserToken])
  return next
}

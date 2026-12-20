import { useEffect, useRef } from 'react'

/**
 * A count that rolls its new value in when it changes: up from below when it grows, down from above when it shrinks
 * (smooth motion, 2026-12-20). Still on first draw. Plain CSS, so reduced motion only needs the one media rule.
 */
export default function RollingNumber({ value }: { value: number }) {
  const shown = useRef(value)
  const roll = useRef<string | undefined>(undefined)
  // Worked out from the last value that landed, so a second render of the same change agrees with the first.
  const cls = value === shown.current ? roll.current : value < shown.current ? 'roll-in down' : 'roll-in'
  useEffect(() => {
    if (value === shown.current) return
    roll.current = value < shown.current ? 'roll-in down' : 'roll-in'
    shown.current = value
  }, [value])
  return (
    <span className="roll">
      <span key={value} className={cls}>
        {value}
      </span>
    </span>
  )
}

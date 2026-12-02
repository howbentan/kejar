import { useEffect, useState } from 'react'
import type { Checkin } from '../../shared/views.js'
import { clock } from './time'
import ComicPanel from './ComicPanel'
import { ClockIcon, StrikesIcon, TickIcon } from './panelIcons'

/** How long Checked in stays before it fades. */
export const CHECKED_IN_SHOW_MS = 5_000

/**
 * The runner's check-in, a comic panel over the top of the map (motion design §7, check-in states).
 * `early` stays a chip in the status row, unless the check-in push is what opened the page.
 */
export default function CheckinBanner({ checkin, now, openedByPush }: { checkin: Checkin | null; now: number; openedByPush: boolean }) {
  const state = checkin?.state ?? null
  useEffect(() => {
    if (state === 'in') navigator.vibrate?.(80)
  }, [state])
  // A tap hides it until the next check-in (or the next state of this one); Checked in fades by itself after 5 s.
  const key = checkin ? `${checkin.state}:${checkin.revealAt}` : ''
  const [hidden, setHidden] = useState('')
  useEffect(() => {
    if (state !== 'in') return
    const t = window.setTimeout(() => setHidden(key), CHECKED_IN_SHOW_MS)
    return () => window.clearTimeout(t)
  }, [state, key])
  const hide = () => setHidden(key)

  if (!checkin || hidden === key) return null
  const toReveal = clock(Math.max(0, checkin.revealAt - now))
  // Comic panels (design 2026-11-24 §3), volt for check in, white for waiting, red for a miss. Tap to hide.
  switch (checkin.state) {
    case 'in':
      return <ComicPanel colour="#C6FF3D" ink="#0A0A0B" caption="checked in" icon={<TickIcon />} title="Done!" line="Pocket your phone" label="Checked in. Tap to hide." onClick={hide} />
    case 'open':
      return <ComicPanel colour="#C6FF3D" ink="#0A0A0B" caption={`ping in ${toReveal}`} icon={<ClockIcon />} title="Check in now!" fx="speed" label={`Check in now. Ping in ${toReveal}. Tap to hide.`} onClick={hide} alert />
    case 'early':
      if (!openedByPush) return null
      return (
        <ComicPanel
          colour="#F5F5F3"
          ink="#0A0A0B"
          caption="check-in"
          icon={<ClockIcon />}
          title={`Opens in ${clock(Math.max(0, checkin.alertAt - now))}`}
          line="Keep Kejar open"
          label="Check-in opens soon. Tap to hide."
          onClick={hide}
        />
      )
    case 'missed':
      return (
        <ComicPanel
          colour="#E5484D"
          ink="#0A0A0B"
          caption="missed 1 of 2"
          icon={<StrikesIcon />}
          title="Missed it!"
          line="Miss 2 = Penjara"
          label="Missed this check-in. Tap to hide."
          onClick={hide}
        />
      )
  }
}

import { Children, createContext, useContext, useEffect, useState, type ReactNode } from 'react'

/** How long a panel on the map stays open before it tucks into its sticker. */
export const OPEN_MS = 4000

/** Set by PanelStack: panels on the map tuck into stickers so the map stays clear (design pick B, 2026-11-30). */
const Tucks = createContext(false)

/**
 * A comic panel (design 2026-11-24 §3): thick black border, a white outline, the state's colour with halftone dots, a
 * slight tilt and a hard shadow, a tilted caption, an icon, a title in Kejar Hand and one live line. `big` is the
 * endgame's; the rest are the smaller state panels. Tappable when `onClick` is given.
 *
 * On the map (inside PanelStack) it opens for OPEN_MS when it appears or its title changes, then tucks into a
 * sticker: just its icon and a small tag (`tag`, else the caption). Tapping a sticker opens it again; tapping an open
 * one does its `onClick`, or tucks it. A warning that needs acting on (`alert`) never tucks.
 */
export default function ComicPanel(props: {
  colour: string
  ink: string
  caption: string
  icon: ReactNode
  title: string
  line?: string
  /** The sticker's tag once tucked: a short live value (a countdown). The caption when not given. */
  tag?: string
  fx?: 'speed' | 'frost' | 'drip'
  big?: boolean
  label?: string
  /** Read out at once (role alert), for a warning that needs acting on. */
  alert?: boolean
  /** The title as the screen's heading (a panel that leads a screen, like Penjara's). */
  heading?: boolean
  onClick?: () => void
}) {
  const { colour, ink, caption, icon, title, line, tag, fx, big, label, alert, heading, onClick } = props
  const canTuck = useContext(Tucks) && !alert
  const [openSince, setOpenSince] = useState(0)
  // A new state (or a new title for the same one) opens it again.
  useEffect(() => setOpenSince(Date.now()), [title])
  const [, tick] = useState(0)
  useEffect(() => {
    if (!canTuck) return
    const t = window.setTimeout(() => tick((n) => n + 1), Math.max(0, openSince + OPEN_MS - Date.now()) + 20)
    return () => window.clearTimeout(t)
  }, [canTuck, openSince])
  const tucked = canTuck && openSince > 0 && Date.now() - openSince >= OPEN_MS

  const body = tucked ? (
    <span className={`comic-frame${fx ? ` comic-${fx}` : ''}`} style={{ ['--c' as string]: colour, ['--ink' as string]: ink }}>
      <span className="comic-icon">{icon}</span>
      <span className="comic-tag">{tag ?? caption}</span>
    </span>
  ) : (
    <span className={`comic-frame${fx ? ` comic-${fx}` : ''}`} style={{ ['--c' as string]: colour, ['--ink' as string]: ink }}>
      <span className="comic-cap">{caption}</span>
      <span className="comic-icon">{icon}</span>
      {heading ? <h1 className="comic-title">{title}</h1> : <span className="comic-title">{title}</span>}
      {line && <span className="comic-line">{line}</span>}
    </span>
  )
  const cls = `comic${big ? ' comic-big' : ''}${tucked ? ' comic-tucked' : ''}`
  if (tucked) {
    return (
      <button type="button" className={cls} onClick={() => setOpenSince(Date.now())} aria-label={`${label ?? title}. Tap to open.`}>
        {body}
      </button>
    )
  }
  return onClick ? (
    <button type="button" className={cls} onClick={onClick} aria-label={label}>
      {body}
    </button>
  ) : (
    // An open panel with nothing to do: a tap just tucks it early.
    <div className={cls} role={alert ? 'alert' : 'status'} aria-label={label} onClick={canTuck ? () => setOpenSince(1) : undefined}>
      {body}
    </div>
  )
}

/** The panels stack top left, three at most; the rest are counted in a "+N more" tag. On the map they tuck away. */
export const MAX_PANELS = 3
export function PanelStack({ children }: { children: ReactNode }) {
  const all = Children.toArray(children)
  if (!all.length) return null
  return (
    <Tucks.Provider value>
      <div className="comic-stack">
        {all.slice(0, MAX_PANELS)}
        {all.length > MAX_PANELS && <span className="comic-more">{`+${all.length - MAX_PANELS} more`}</span>}
      </div>
    </Tucks.Provider>
  )
}

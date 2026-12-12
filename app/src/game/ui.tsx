import type { ReactNode } from 'react'
import { Busy } from './Runner'

/** The hand-drawn kejar logo (the j is a running figure), in volt on the dark screens. `size` is its height in px. */
export function Wordmark({ size = 64 }: { size?: number }) {
  return (
    <h1 className="wordmark" style={{ margin: 0, lineHeight: 0 }}>
      <img src="/logo-volt.png" alt="kejar." style={{ height: size * 1.25, width: 'auto', display: 'block' }} />
    </h1>
  )
}

/** The game mode next to a game code: CORE or FULL (rules doc §1). Older games without a mode are Core. */
export function ModeBadge({ mode }: { mode?: 'core' | 'full' }) {
  return (
    <span className="mode-badge">{(mode ?? 'core').toUpperCase()}</span>
  )
}

/** `centred`: the screen's content is centred, so its eyebrow is too. */
export function Screen({ eyebrow, centred = false, children }: { eyebrow?: string; centred?: boolean; children: ReactNode }) {
  return (
    <main className={centred ? 'screen screen-centred' : 'screen'}>
      {eyebrow && <ScreenHead eyebrow={eyebrow} />}
      {children}
    </main>
  )
}

/**
 * The screen's label (comic kit, 2026-12-12): the kejar. wordmark, a stamp tag with what the screen is, and the game
 * code on the right. "kejar. · join game ABC234" → kejar. [join game] ABC234; Penjara and Luar Garisan tags are red.
 */
function ScreenHead({ eyebrow }: { eyebrow: string }) {
  let label = eyebrow.replace(/^kejar\.?\s*(·\s*)?/i, '').trim()
  // Only labels that start with "kejar." carry a code (codes can be all letters, so no digit test).
  const code = label !== eyebrow.trim() ? /\s([A-Za-z0-9]{6})$/.exec(` ${label}`)?.[1] : undefined
  if (code) label = label.slice(0, -code.length).trim()
  const red = /penjara|luar garisan/i.test(label)
  return (
    <div className="screen-head">
      {/* Drawn by CSS, not text: it's decoration, so it stays out of the page's words. */}
      <span className="screen-wm" aria-hidden="true" />
      {label && <p className={red ? 'eyebrow screen-tag red' : 'eyebrow screen-tag'}>{label}</p>}
      {code && <span className="screen-code">{code}</span>}
    </div>
  )
}

export function ErrorText({ children }: { children: ReactNode }) {
  return children ? (
    <p role="alert" style={{ color: 'var(--white)', fontWeight: 600 }}>
      {children}
    </p>
  ) : null
}

export const tagText = (tag: number | null) => (tag === null ? 'No tag yet' : `#${String(tag).padStart(2, '0')}`)

/** A row of pill buttons for picking one option (accessible as a radio group). */
export function Pills<T extends string>(props: {
  label: string
  options: { value: T; text: string }[]
  value: T | null
  disabled?: boolean
  /** The option that was tapped and is waiting on the server: it shows the small running j beside its text. */
  busyValue?: T | null
  onChange: (value: T) => void
}) {
  return (
    <div className="pills" role="radiogroup" aria-label={props.label}>
      {props.options.map((o) => (
        <button
          key={o.value}
          type="button"
          role="radio"
          aria-checked={props.value === o.value}
          aria-label={`${props.label}: ${o.text}`}
          className={props.value === o.value ? 'pill pill-on' : 'pill'}
          disabled={props.disabled}
          aria-busy={props.busyValue === o.value || undefined}
          onClick={() => props.value !== o.value && props.onChange(o.value)}
        >
          <Busy busy={props.busyValue === o.value} label={o.text} colour="currentColor" height={16}>{o.text}</Busy>
        </button>
      ))}
    </div>
  )
}

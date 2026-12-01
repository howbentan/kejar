import { useEffect, useRef } from 'react'
import type { View } from '../../../shared/views.js'
import Sticker from '../Sticker'
import { useWoki } from './useWoki'

/**
 * Woki Toki's talk screen (design 2026-12-01, mockup "Woki Toki"): a tap to join, then a big hold-to-talk button,
 * chips for every free Dikejar (greyed until they join), and a comic panel naming whoever is talking.
 */
export default function WokiPanel({ code, meId, woki, paused }: { code: string; meId: string; woki: View['woki']; paused: boolean }) {
  const { state, noMic, talking, talk, join } = useWoki(code, meId, woki, paused)
  if (!woki) return null
  const names = new Map(woki.members.map((m) => [m.id, m.name]))
  const speaker = [...talking].map((id) => names.get(id)).find(Boolean)
  return (
    <section className="woki" aria-label="Woki Toki">
      {speaker && (
        <div className="woki-speaking" role="status">
          <span className="woki-cap">woki toki</span>
          <Sticker kind="woki" size={40} tilt={-6} />
          <b>{speaker}</b>
          <span className="woki-wave" aria-hidden="true">
            <i />
            <i />
            <i />
            <i />
            <i />
          </span>
        </div>
      )}
      <div className="woki-crew">
        {woki.members.map((m) => (
          <span key={m.id} className={[m.joined ? '' : 'off', talking.has(m.id) ? 'talking' : ''].filter(Boolean).join(' ')} title={m.joined ? undefined : 'not on yet'}>
            {m.id === meId ? 'you' : m.name}
          </span>
        ))}
      </div>
      {state === 'idle' && (
        <button type="button" className="btn woki-join" onClick={() => void join()}>
          Join Woki Toki
        </button>
      )}
      {state === 'rejoin' && !paused && (
        <button type="button" className="btn woki-join" onClick={() => void join()}>
          Woki Toki is back · tap to rejoin
        </button>
      )}
      {state === 'connecting' && <p className="woki-line">Connecting…</p>}
      {state === 'failed' && <p className="woki-line">Woki Toki couldn&apos;t connect on this phone</p>}
      {state === 'on' && (
        <>
          <TalkButton onTalk={talk} disabled={noMic} />
          {noMic && <p className="woki-line">No microphone. You can still listen.</p>}
        </>
      )}
    </section>
  )
}

/** Hold to talk: the pointer that pressed holds it; a lost pointer or a key release lets go. */
function TalkButton({ onTalk, disabled }: { onTalk: (down: boolean) => void; disabled: boolean }) {
  const ref = useRef<HTMLButtonElement>(null)
  const set = (el: HTMLButtonElement, down: boolean) => {
    el.classList.toggle('down', down)
    el.textContent = down ? 'talking' : 'hold to talk'
    onTalk(down)
  }
  // Leaving the app while holding lets go here too, so the button never reads "talking" with the mic off.
  useEffect(() => {
    const hidden = () => {
      if (document.hidden && ref.current?.classList.contains('down')) set(ref.current, false)
    }
    document.addEventListener('visibilitychange', hidden)
    return () => document.removeEventListener('visibilitychange', hidden)
  })
  return (
    <button
      ref={ref}
      type="button"
      className="woki-ptt"
      aria-label="Hold to talk"
      disabled={disabled}
      onPointerDown={(e) => {
        e.preventDefault()
        e.currentTarget.setPointerCapture?.(e.pointerId)
        set(e.currentTarget, true)
      }}
      onPointerUp={(e) => set(e.currentTarget, false)}
      onPointerCancel={(e) => set(e.currentTarget, false)}
      onLostPointerCapture={(e) => set(e.currentTarget, false)}
      onKeyDown={(e) => {
        if (e.key === ' ' || e.key === 'Enter') {
          e.preventDefault()
          set(e.currentTarget, true)
        }
      }}
      onKeyUp={(e) => {
        if (e.key === ' ' || e.key === 'Enter') set(e.currentTarget, false)
      }}
      onContextMenu={(e) => e.preventDefault()}
    >
      hold to talk
    </button>
  )
}

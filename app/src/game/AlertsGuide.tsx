import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import type { Card } from '../../shared/howToPlay.js'
import { Scene } from './doodles'
import { renderLine } from './HowToPlay'

/**
 * The doodled guide to turning on check-in alerts (design 2026-12-10), laid out like How to Play. It moves only when
 * tapped (right for next, left for back), never on a timer: people are copying each step on their own phone.
 */
export default function AlertsGuide({ steps, onClose }: { steps: Card[]; onClose: () => void }) {
  const [i, setI] = useState(0)
  const closeRef = useRef<HTMLButtonElement>(null)
  const last = i === steps.length - 1
  const step = steps[i]

  useEffect(() => {
    closeRef.current?.focus()
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose()
    }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [onClose])

  return createPortal(
    <div role="dialog" aria-modal="true" aria-label="How to turn on alerts" className="alerts-guide">
      <div className="alerts-guide-segments" aria-hidden="true">
        {steps.map((_, n) => (
          <i key={n} data-state={n <= i ? 'done' : 'todo'} />
        ))}
      </div>
      <div className="alerts-guide-top">
        <button ref={closeRef} type="button" aria-label="Close" className="alerts-guide-x" onClick={onClose}>
          ×
        </button>
        <p className="eyebrow">{`Step ${i + 1} of ${steps.length}`}</p>
      </div>
      <div className="alerts-guide-body">
        <div className="alerts-guide-art">
          <div className="htp-art">
            <Scene key={`${step.scene}-${i}`} id={step.scene} />
          </div>
        </div>
        <div className="alerts-guide-words">
          <h2>
            {step.headline}
            <span style={{ color: 'var(--volt)' }}>.</span>
          </h2>
          <p>{renderLine(step.line)}</p>
        </div>
        <div className="alerts-guide-taps">
          <button type="button" aria-label="Previous step" onClick={() => setI((n) => Math.max(n - 1, 0))} />
          <button type="button" aria-label="Next step" onClick={() => setI((n) => Math.min(n + 1, steps.length - 1))} />
        </div>
      </div>
      <div className="alerts-guide-foot">
        {last ? (
          <button type="button" className="btn" onClick={onClose}>
            Got it
          </button>
        ) : (
          <p className="muted">Tap for the next step</p>
        )}
      </div>
    </div>,
    document.body,
  )
}

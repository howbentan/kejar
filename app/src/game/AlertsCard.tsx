import { useEffect, useState } from 'react'
import type { View } from '../../shared/views.js'
import AlertsGuide from './AlertsGuide'
import { alertSteps } from './alertSteps'
import { call } from './api'
import { platformOf } from './device'
import { currentPushEnv, NotificationsDeniedError, pushSupport, subscribe } from './push'
import { loadSession } from './session'
import { ErrorText } from './ui'

/** This phone has seen the alerts guide once (it opens by itself only the first time). */
const GUIDE_SEEN = 'kejar.alertsGuideSeen'
/** This phone has seen the full card once: after that it shrinks to a "turn on alerts" chip (comic kit, 2026-12-12). */
const CARD_SEEN = 'kejar.alertsCardSeen'

/**
 * The "Turn on check-in alerts" prompt. Shown in the lobby, and in the game for a runner whose subscription is gone
 * (a New phone clears it, so the old phone stops buzzing).
 */
export default function AlertsCard({ code, view, onDone, onClose }: { code: string; view: View; onDone?: () => void; onClose?: () => void }) {
  const [message, setMessage] = useState('')
  const [done, setDone] = useState(false)
  const [guide, setGuide] = useState(false)
  // Read once on mount: the card stays full for the visit that first shows it.
  const [chip, setChip] = useState(() => !!localStorage.getItem(CARD_SEEN))
  // Runners need alerts for push check-ins; marshals need them for SOS and reports in any mode.
  const hidden = done || (view.settings.checkinMode !== 'push' && view.me.role !== 'marshal') || !!view.me.push
  const support = pushSupport(currentPushEnv())
  const steps = alertSteps(support, platformOf(navigator.userAgent, navigator.maxTouchPoints))
  // The doodled guide opens by itself the first time this phone sees the card with steps to follow, once.
  const showSteps = !hidden && !!steps
  useEffect(() => {
    if (!showSteps || localStorage.getItem(GUIDE_SEEN)) return
    localStorage.setItem(GUIDE_SEEN, '1')
    setGuide(true)
  }, [showSteps])
  useEffect(() => {
    if (!hidden) localStorage.setItem(CARD_SEEN, '1')
  }, [hidden])
  if (hidden) return null
  async function turnOn() {
    try {
      const subscription = await subscribe(import.meta.env.VITE_VAPID_PUBLIC_KEY)
      await call('subscribe', { code, token: loadSession(localStorage, code).token, subscription })
      setDone(true)
      onDone?.()
    } catch (e) {
      setMessage(
        e instanceof NotificationsDeniedError
          ? 'Alerts blocked. Allow them in settings, then reload.'
          : `Couldn't turn on alerts: ${e instanceof Error ? e.message : String(e)}`,
      )
    }
  }
  if (chip) {
    // The chip does what the card's button would: ask straight away, open the guide, or show the short note.
    const tap = () => (support === 'ok' ? turnOn() : steps ? setGuide(true) : setChip(false))
    return (
      <div className="alerts-chip-row">
        <button type="button" className="alerts-chip" onClick={tap}>
          Turn on alerts
        </button>
        <ErrorText>{message}</ErrorText>
        {guide && steps && <AlertsGuide steps={steps} onClose={() => setGuide(false)} />}
      </div>
    )
  }
  return (
    <div className={onClose ? 'card closable' : 'card'}>
      {onClose && (
        <button type="button" className="card-x" aria-label="Hide the alerts card" onClick={onClose}>
          ×
        </button>
      )}
      <p style={{ fontWeight: 600 }}>Turn on check-in alerts</p>
      {support === 'needs-install' && (
        <>
          {/* iPhones only send alerts to a site added to the Home Screen and opened from its icon. */}
          <p className="muted">Alerts only reach an iPhone from the Home Screen:</p>
          <ol className="muted" style={{ margin: '6px 0 0', paddingLeft: 20, lineHeight: 1.6 }}>
            <li>Tap Share</li>
            <li>Add to Home Screen</li>
            <li>Open kejar. from the icon</li>
            <li>Tap Turn on</li>
          </ol>
        </>
      )}
      {support === 'denied' && <p className="muted">Notifications are blocked. Allow them in your phone settings.</p>}
      {support === 'unsupported' && <p className="muted">No alerts on this browser. Keep the page open.</p>}
      {support === 'ok' && (
        <button className="btn" style={{ marginTop: 10 }} onClick={turnOn}>
          Turn on
        </button>
      )}
      {steps && (
        <button type="button" className="btn btn-ghost" style={{ marginTop: 10 }} onClick={() => setGuide(true)}>
          Show me how
        </button>
      )}
      <ErrorText>{message}</ErrorText>
      {guide && steps && <AlertsGuide steps={steps} onClose={() => setGuide(false)} />}
    </div>
  )
}

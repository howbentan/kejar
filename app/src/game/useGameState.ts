import { useCallback, useEffect, useRef, useState } from 'react'
import type { View } from '../../shared/views.js'
import { call } from './api'
import { credentials } from './auth'
import { rememberCoords } from './here'
import { loadSession } from './session'
import { clockOffset, type ClockSample } from './time'

export type LocationMode = 'always' | 'when-open' | 'never'
/** Why the phone has no position: the player refused it, or the phone can't find itself (no GPS signal, too slow). */
export type LocationTrouble = false | 'blocked' | 'no-signal'

const POLL_MS = 3_000
/** A poll that hasn't answered in this long is given up, so the next one can go. */
const POLL_TIMEOUT_MS = 10_000
/** Polls failing for this long means no signal: the screen says what it shows may be old. A blip says nothing. */
const NO_SIGNAL_AFTER_MS = 10_000
const ALWAYS_EVERY_MS = 5_000
const WHEN_OPEN_EVERY_MS = 15_000
/** A check-in only re-sends the last fix if it is at most this old; otherwise the phone asks for a fresh one. */
export const CHECKIN_RESEND_MAX_AGE_MS = 20_000

/** Polls the game every 3 s while the page is visible and sends this phone's location per `sendLocation`. */
export function useGameState(
  code: string,
  opts: { sendLocation: LocationMode | ((view: View | null) => LocationMode) },
) {
  const [view, setView] = useState<View | null>(null)
  const [error, setError] = useState<string | null>(null)
  // True while the phone refuses or fails to give a position: with auto-jail, that means missed check-ins.
  const [locationOff, setLocationOff] = useState<LocationTrouble>(false)
  const [noSignal, setNoSignal] = useState(false)
  // When a poll last got through (or the screen opened): no signal is judged from here.
  const lastOk = useRef(Date.now())
  const lastSent = useRef(0)
  // The latest fix, and the check-in window it was last re-sent for (one send per window, even if the phone is still).
  const lastFix = useRef<GeolocationPosition | null>(null)
  const sentForAlert = useRef<number | null>(null)
  const sentForWet = useRef<number | null>(null)
  const fetchingFresh = useRef(false)
  const modeRef = useRef<LocationMode>('never')
  const samples = useRef<ClockSample[]>([])
  // A poll still waiting for its answer: the next one is skipped, so a slow answer can't land after a newer one.
  const polling = useRef(false)
  // The server said this phone is out of the game for good (a dead token, a game gone): no more polls, since each one
  // would count against the network's wrong-guess limit.
  const stopped = useRef(false)
  // The same, for the screen: with no view yet, there is nothing left to wait for.
  const [gone, setGone] = useState(false)
  const session = loadSession(localStorage, code)
  const auth = credentials(code)

  const refresh = useCallback(async () => {
    if (document.visibilityState !== 'visible' || polling.current || stopped.current) return
    polling.current = true
    try {
      const sentAt = Date.now()
      const v = await call<View>('state', { code, ...auth }, POLL_TIMEOUT_MS)
      const receivedAt = Date.now()
      samples.current = [...samples.current, { serverNow: v.now, sentAt, receivedAt }].slice(-10)
      // Re-express "now" on this phone's clock, corrected for network delay, so every device's timers agree.
      setView({ ...v, now: receivedAt + clockOffset(samples.current) })
      setError(null)
      lastOk.current = receivedAt
      setNoSignal(false)
      // A still phone may give no new fix for a long while, so send a position once at each moment the server must judge
      // where this phone is: when a check-in window opens (60 s to check in), and when Banjir Kilat's 30 s in the water
      // runs out. The last fix if it is fresh, otherwise a new one from the phone.
      const resend = (at: number | null | undefined, sent: { current: number | null }) => {
        if (modeRef.current === 'never' || !session.token || at == null || v.now < at || sent.current === at) return
        const token = session.token
        const fix = lastFix.current
        const sendFix = (p: GeolocationPosition) => {
          sent.current = at
          lastSent.current = Date.now()
          void call('location', { code, token, lat: p.coords.latitude, lng: p.coords.longitude, accuracy_m: p.coords.accuracy }).catch(
            () => undefined,
          )
        }
        if (fix && Date.now() - fix.timestamp <= CHECKIN_RESEND_MAX_AGE_MS) {
          sendFix(fix)
        } else if (!fetchingFresh.current && 'geolocation' in navigator) {
          fetchingFresh.current = true
          navigator.geolocation.getCurrentPosition(
            (p) => {
              fetchingFresh.current = false
              lastFix.current = p
              if (sent.current !== at) sendFix(p)
            },
            () => {
              fetchingFresh.current = false
            },
            { maximumAge: 0, enableHighAccuracy: true, timeout: 15_000 },
          )
        }
      }
      resend(v.nextAlertAt, sentForAlert)
      resend(v.wetUntil, sentForWet)
    } catch (e) {
      // Limited for a moment: say nothing and let the next poll try again.
      const status = (e as { status?: number }).status
      if (status === 429) return
      if (status === 401 || status === 403 || status === 404 || status === 410) {
        stopped.current = true
        setGone(true)
      }
      setError(e instanceof Error ? e.message : String(e))
      // Status 0 (api.call's "No connection"): the request never got an answer, offline or timed out.
      if ((status === 0 || status === undefined) && Date.now() - lastOk.current > NO_SIGNAL_AFTER_MS) setNoSignal(true)
    } finally {
      polling.current = false
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [code, auth.token, auth.organiserToken])

  useEffect(() => {
    void refresh()
    const id = setInterval(() => void refresh(), POLL_MS)
    const onVisible = () => {
      // Back from the pocket: the phone wasn't polling, so the count towards "no signal" starts again.
      if (document.visibilityState === 'visible') lastOk.current = Date.now()
      void refresh()
    }
    document.addEventListener('visibilitychange', onVisible)
    return () => {
      clearInterval(id)
      document.removeEventListener('visibilitychange', onVisible)
    }
  }, [refresh])

  const mode = typeof opts.sendLocation === 'function' ? opts.sendLocation(view) : opts.sendLocation
  modeRef.current = mode

  useEffect(() => {
    if (mode === 'never' || !session.token || !('geolocation' in navigator)) return
    const minGap = mode === 'always' ? ALWAYS_EVERY_MS : WHEN_OPEN_EVERY_MS
    const send = (p: GeolocationPosition) => {
      setLocationOff(false)
      lastFix.current = p
      // The rescue heartbeat falls back on this when a fresh fix is slow.
      rememberCoords({ lat: p.coords.latitude, lng: p.coords.longitude, accuracy_m: p.coords.accuracy })
      if (document.visibilityState !== 'visible' || Date.now() - lastSent.current < minGap) return
      lastSent.current = Date.now()
      void call('location', {
        code,
        token: session.token,
        lat: p.coords.latitude,
        lng: p.coords.longitude,
        accuracy_m: p.coords.accuracy,
      }).catch(() => undefined)
    }
    // A watch the phone refused stays refused, even once location is turned back on. So when the player comes back
    // to the game (from the browser's settings, say) after a failure, ask again.
    let failed = false
    const start = () =>
      navigator.geolocation.watchPosition(
        (p) => {
          failed = false
          send(p)
        },
        (e) => {
          failed = true
          // 1 is PERMISSION_DENIED; 2 (unavailable) and 3 (timeout) mean the phone couldn't find itself.
          setLocationOff(e.code === 1 ? 'blocked' : 'no-signal')
        },
        { enableHighAccuracy: true, maximumAge: 5_000 },
      )
    let watch = start()
    const onVisible = () => {
      if (document.visibilityState !== 'visible' || !failed) return
      navigator.geolocation.clearWatch(watch)
      failed = false
      watch = start()
    }
    document.addEventListener('visibilitychange', onVisible)
    return () => {
      document.removeEventListener('visibilitychange', onVisible)
      navigator.geolocation.clearWatch(watch)
    }
  }, [code, mode, session.token])

  return { view, error, refresh, locationOff, noSignal, gone }
}

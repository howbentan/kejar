import { useCallback, useEffect, useRef, useState } from 'react'
import type { View } from '../../../shared/views.js'
import { call } from '../api'
import { loadSession } from '../session'

/**
 * Woki Toki on this phone (design 2026-12-01): one WebRTC connection to Cloudflare that sends this phone's mic and
 * receives the crew's. The mic is published once and kept muted (`enabled = false`) except while the button is held,
 * so nothing is heard when no one holds it. Joining needs a tap (iPhones only play audio after one).
 */
export type WokiState = 'idle' | 'connecting' | 'on' | 'failed' | 'rejoin'

/** How loud (0-1 RMS) incoming audio must be to count as talking. */
const TALK_LEVEL = 0.04
const ICE_WAIT_MS = 2000
/** Tries at one crewmate's join before giving up on it (a dead session would otherwise be retried every view). */
const PULL_TRIES = 3

export function useWoki(code: string, meId: string, woki: View['woki'], paused: boolean) {
  const [state, setState] = useState<WokiState>('idle')
  const [noMic, setNoMic] = useState(false)
  const [talking, setTalking] = useState<Set<string>>(new Set())
  const pc = useRef<RTCPeerConnection | null>(null)
  const mic = useRef<MediaStreamTrack | null>(null)
  /** `id:stamp` of each crewmate join already pulled, so a rejoin (new stamp) is pulled again. */
  const pulled = useRef<Set<string>>(new Set())
  const tries = useRef<Map<string, number>>(new Map())
  const pulling = useRef<Promise<void>>(Promise.resolve())
  const byMid = useRef<Map<string, string>>(new Map())
  const audio = useRef<{ el: HTMLAudioElement; read: () => number; id: string }[]>([])
  const ctx = useRef<AudioContext | null>(null)
  const token = () => loadSession(localStorage, code).token

  const hangUp = useCallback(() => {
    pc.current?.close()
    pc.current = null
    mic.current?.stop()
    mic.current = null
    for (const a of audio.current) a.el.srcObject = null
    audio.current = []
    void ctx.current?.close().catch(() => undefined)
    ctx.current = null
    pulled.current = new Set()
    tries.current = new Map()
    byMid.current = new Map()
    setTalking(new Set())
  }, [])

  // Pull each joined crewmate not heard yet, one at a time (a dead one can't block the rest): the server answers
  // with an offer for just them, the phone answers back.
  const pullNew = useCallback(
    (members: NonNullable<View['woki']>['members']) => {
      const keyOf = (m: { id: string; stamp?: number }) => `${m.id}:${m.stamp ?? 0}`
      const fresh = members.filter(
        (m) => m.joined && m.id !== meId && !pulled.current.has(keyOf(m)) && (tries.current.get(keyOf(m)) ?? 0) < PULL_TRIES,
      )
      if (!fresh.length || !pc.current) return
      for (const m of fresh) {
        const key = keyOf(m)
        pulled.current.add(key)
        pulling.current = pulling.current.then(async () => {
          const conn = pc.current
          if (!conn) return
          try {
            const r = await call<{ offer: string | null; mids: Record<string, string> }>('wokiPull', { code, token: token(), ids: [m.id] })
            for (const [id, mid] of Object.entries(r.mids)) byMid.current.set(mid, id)
            if (!r.offer) return
            await conn.setRemoteDescription({ type: 'offer', sdp: r.offer })
            const answer = await conn.createAnswer()
            await conn.setLocalDescription(answer)
            await call('wokiAnswer', { code, token: token(), answer: conn.localDescription?.sdp ?? answer.sdp })
          } catch {
            tries.current.set(key, (tries.current.get(key) ?? 0) + 1)
            pulled.current.delete(key)
          }
        })
      }
    },
    [code, meId],
  )

  const join = useCallback(async () => {
    setState('connecting')
    // Inside the tap, before anything waits: iPhones only let sound start from a gesture, so the audio context that
    // plays the crew is made and resumed here.
    try {
      ctx.current ??= new AudioContext()
      void ctx.current.resume?.().catch(() => undefined)
    } catch {
      ctx.current = null
    }
    try {
      const { iceServers } = await call<{ iceServers: RTCIceServer[] }>('wokiIce', { code, token: token() })
      const conn = new RTCPeerConnection({ iceServers, bundlePolicy: 'max-bundle' })
      pc.current = conn
      conn.ontrack = (e: RTCTrackEvent) => playIncoming(e)
      let track: MediaStreamTrack | null = null
      try {
        const stream = await navigator.mediaDevices.getUserMedia({ audio: true })
        track = stream.getAudioTracks()[0] ?? null
      } catch {
        setNoMic(true)
      }
      if (track) track.enabled = false
      mic.current = track
      const sender = conn.addTransceiver(track ?? 'audio', { direction: 'sendonly' })
      await conn.setLocalDescription(await conn.createOffer())
      await iceGathered(conn)
      const { answer } = await call<{ answer: string }>('wokiJoin', { code, token: token(), offer: conn.localDescription?.sdp ?? '', mid: sender.mid ?? '0' })
      await conn.setRemoteDescription({ type: 'answer', sdp: answer })
      setState('on')
      if (woki) pullNew(woki.members)
    } catch {
      hangUp()
      setState('failed')
    }
    // `woki` is read once at join; later members come through the effect below.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [code, hangUp, pullNew])

  function playIncoming(e: RTCTrackEvent) {
    const id = byMid.current.get(e.transceiver.mid ?? '') ?? e.transceiver.mid ?? '?'
    const stream = new MediaStream([e.track])
    // The element keeps the stream flowing (Chrome needs one); the sound itself goes through the tap-unlocked audio
    // context, so the element stays muted unless there's no context to play through.
    const el = new Audio()
    el.autoplay = true
    el.muted = !!ctx.current
    el.srcObject = stream
    try {
      void Promise.resolve(el.play?.()).catch(() => undefined)
    } catch {
      // Nothing to do: the context plays the sound.
    }
    let read = () => 0
    try {
      if (!ctx.current) throw new Error('no audio context')
      const analyser = ctx.current.createAnalyser()
      analyser.fftSize = 256
      const source = ctx.current.createMediaStreamSource(stream)
      source.connect(analyser)
      source.connect(ctx.current.destination)
      const buf = new Float32Array(analyser.fftSize)
      read = () => {
        analyser.getFloatTimeDomainData(buf)
        return Math.sqrt(buf.reduce((s, v) => s + v * v, 0) / buf.length)
      }
    } catch {
      // No Web Audio: the voice still plays; only the "who's talking" panel is lost.
    }
    audio.current.push({ el, read, id })
  }

  // Who is talking, a few times a second, from the incoming audio levels.
  useEffect(() => {
    if (state !== 'on') return
    const t = window.setInterval(() => {
      const now = new Set(audio.current.filter((a) => a.read() > TALK_LEVEL).map((a) => byMid.current.get(a.id) ?? a.id))
      setTalking((was) => (was.size === now.size && [...now].every((x) => was.has(x)) ? was : now))
    }, 150)
    return () => window.clearInterval(t)
  }, [state])

  // New crewmates in each view.
  useEffect(() => {
    if (state === 'on' && woki) pullNew(woki.members)
  }, [state, woki, pullNew])

  // A pause hangs up (rejoin after, from a tap); the channel ending, or leaving it, hangs up for good.
  useEffect(() => {
    if (!woki) {
      if (pc.current) hangUp()
      setState('idle')
      return
    }
    if (paused && pc.current) {
      hangUp()
      setState('rejoin')
    }
  }, [woki, paused, hangUp])
  useEffect(() => hangUp, [hangUp])

  const talk = useCallback((down: boolean) => {
    if (mic.current) mic.current.enabled = down
  }, [])
  // Leaving the app (a call, a switch) while holding lets go: the mic never stays on behind the player's back.
  useEffect(() => {
    const hidden = () => {
      if (document.hidden && mic.current) mic.current.enabled = false
    }
    document.addEventListener('visibilitychange', hidden)
    return () => document.removeEventListener('visibilitychange', hidden)
  }, [])

  return { state, noMic, talking, talk, join }
}

/** Waits for ICE candidates to be gathered (Cloudflare takes the whole offer at once), at most ICE_WAIT_MS. */
function iceGathered(conn: RTCPeerConnection): Promise<void> {
  if (conn.iceGatheringState === 'complete') return Promise.resolve()
  return new Promise((resolve) => {
    const done = () => {
      if (conn.iceGatheringState !== 'complete') return
      conn.removeEventListener('icegatheringstatechange', done)
      resolve()
    }
    conn.addEventListener('icegatheringstatechange', done)
    window.setTimeout(resolve, ICE_WAIT_MS)
  })
}

/**
 * Woki Toki's voice (design 2026-12-01): Cloudflare Realtime SFU sessions and tracks, and TURN servers. The app secret
 * stays here on the server; phones only ever get SDP answers/offers and short-lived TURN credentials.
 */
export interface VoiceClient {
  newSession(): Promise<string>
  publish(sessionId: string, offer: string, mid: string, trackName: string): Promise<string>
  pull(sessionId: string, tracks: { sessionId: string; trackName: string }[]): Promise<{ offer: string | null; mids: Record<string, string> }>
  renegotiate(sessionId: string, answer: string): Promise<void>
  close(sessionId: string, mids: string[]): Promise<void>
  iceServers(ttlS: number): Promise<RTCIceServer[]>
}

type FetchJson = (url: string, init: RequestInit) => Promise<unknown>
const API = 'https://rtc.live.cloudflare.com/v1'

/** The Cloudflare Realtime client: SFU calls with the app secret, TURN with the TURN key's token. */
export function cloudflareVoice(cfg: { appId: string; appSecret: string; turnKeyId: string; turnToken: string }, fetchJson: FetchJson): VoiceClient {
  const call = async <T>(path: string, method: 'POST' | 'PUT', body: unknown, token = cfg.appSecret): Promise<T> => {
    const r = (await fetchJson(`${API}${path}`, {
      method,
      headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    })) as T & { errorCode?: string; errorDescription?: string }
    if (r && typeof r === 'object' && r.errorCode) throw new Error(`Cloudflare Realtime: ${r.errorDescription ?? r.errorCode}`)
    return r
  }
  const app = `/apps/${cfg.appId}`
  return {
    async newSession() {
      return (await call<{ sessionId: string }>(`${app}/sessions/new`, 'POST', undefined)).sessionId
    },
    async publish(sessionId, offer, mid, trackName) {
      const r = await call<{ sessionDescription: { sdp: string } }>(`${app}/sessions/${sessionId}/tracks/new`, 'POST', {
        sessionDescription: { type: 'offer', sdp: offer },
        tracks: [{ location: 'local', mid, trackName }],
      })
      return r.sessionDescription.sdp
    },
    async pull(sessionId, tracks) {
      const r = await call<{ sessionDescription?: { sdp: string }; tracks?: { mid: string; trackName: string }[] }>(`${app}/sessions/${sessionId}/tracks/new`, 'POST', {
        tracks: tracks.map((t) => ({ location: 'remote', sessionId: t.sessionId, trackName: t.trackName })),
      })
      return { offer: r.sessionDescription?.sdp ?? null, mids: Object.fromEntries((r.tracks ?? []).map((t) => [t.trackName, t.mid])) }
    },
    async renegotiate(sessionId, answer) {
      await call(`${app}/sessions/${sessionId}/renegotiate`, 'PUT', { sessionDescription: { type: 'answer', sdp: answer } })
    },
    async close(sessionId, mids) {
      await call(`${app}/sessions/${sessionId}/tracks/close`, 'PUT', { tracks: mids.map((mid) => ({ mid })), force: true })
    },
    async iceServers(ttlS) {
      return (await call<{ iceServers: RTCIceServer[] }>(`/turn/keys/${cfg.turnKeyId}/credentials/generate-ice-servers`, 'POST', { ttl: ttlS }, cfg.turnToken)).iceServers
    },
  }
}

// @vitest-environment node
import { describe, expect, it } from 'vitest'
import { cloudflareVoice } from './voice.js'

const cfg = { appId: 'app1', appSecret: 'secret1', turnKeyId: 'key1', turnToken: 'turn1' }
function fake(replies: unknown[]) {
  const calls: { url: string; init: RequestInit }[] = []
  const fetchJson = async (url: string, init: RequestInit) => {
    calls.push({ url, init })
    return replies.shift()
  }
  return { calls, voice: cloudflareVoice(cfg, fetchJson) }
}
const body = (c: { init: RequestInit }) => JSON.parse(String(c.init.body ?? 'null'))
const BASE = 'https://rtc.live.cloudflare.com/v1/apps/app1'

describe('cloudflareVoice', () => {
  it('makes a session with the app secret', async () => {
    const { calls, voice } = fake([{ sessionId: 's1' }])
    expect(await voice.newSession()).toBe('s1')
    expect(calls[0].url).toBe(`${BASE}/sessions/new`)
    expect(calls[0].init.method).toBe('POST')
    expect((calls[0].init.headers as Record<string, string>).Authorization).toBe('Bearer secret1')
  })

  it("publishes the phone's mic with its offer, and returns the SFU answer", async () => {
    const { calls, voice } = fake([{ sessionDescription: { type: 'answer', sdp: 'ANSWER' }, tracks: [{ mid: '0', trackName: 'r1' }] }])
    expect(await voice.publish('s1', 'OFFER', '0', 'r1')).toBe('ANSWER')
    expect(calls[0].url).toBe(`${BASE}/sessions/s1/tracks/new`)
    expect(body(calls[0])).toEqual({ sessionDescription: { type: 'offer', sdp: 'OFFER' }, tracks: [{ location: 'local', mid: '0', trackName: 'r1' }] })
  })

  it("pulls others' tracks by their session and track name, returning the SFU offer and each track's mid", async () => {
    const { calls, voice } = fake([{ sessionDescription: { type: 'offer', sdp: 'SFU-OFFER' }, requiresImmediateRenegotiation: true, tracks: [{ mid: '3', trackName: 'r2', sessionId: 's2' }] }])
    expect(await voice.pull('s1', [{ sessionId: 's2', trackName: 'r2' }])).toEqual({ offer: 'SFU-OFFER', mids: { r2: '3' } })
    expect(body(calls[0])).toEqual({ tracks: [{ location: 'remote', sessionId: 's2', trackName: 'r2' }] })
  })

  it("sends the phone's answer to renegotiate, and closes tracks by mid", async () => {
    const { calls, voice } = fake([{}, {}])
    await voice.renegotiate('s1', 'MY-ANSWER')
    await voice.close('s1', ['3'])
    expect(calls[0].url).toBe(`${BASE}/sessions/s1/renegotiate`)
    expect(calls[0].init.method).toBe('PUT')
    expect(body(calls[0])).toEqual({ sessionDescription: { type: 'answer', sdp: 'MY-ANSWER' } })
    expect(calls[1].url).toBe(`${BASE}/sessions/s1/tracks/close`)
    expect(body(calls[1])).toEqual({ tracks: [{ mid: '3' }], force: true })
  })

  it('gets short-lived TURN servers with the TURN token', async () => {
    const servers = [{ urls: ['stun:stun.cloudflare.com:3478'] }]
    const { calls, voice } = fake([{ iceServers: servers }])
    expect(await voice.iceServers(600)).toEqual(servers)
    expect(calls[0].url).toBe('https://rtc.live.cloudflare.com/v1/turn/keys/key1/credentials/generate-ice-servers')
    expect((calls[0].init.headers as Record<string, string>).Authorization).toBe('Bearer turn1')
    expect(body(calls[0])).toEqual({ ttl: 600 })
  })

  it("throws on Cloudflare's error answer", async () => {
    const { voice } = fake([{ errorCode: 'bad', errorDescription: 'nope' }])
    await expect(voice.newSession()).rejects.toThrow(/nope/)
  })
})

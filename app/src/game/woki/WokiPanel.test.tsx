import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { View } from '../../../shared/views.js'
import WokiPanel from './WokiPanel'

const call = vi.fn()
vi.mock('../api', () => ({ call: (...a: unknown[]) => call(...a) }))

/** A pretend WebRTC connection: records what the hook asks of it. */
class FakePC {
  static last: FakePC
  transceivers: { mid: string; sender: { track: MediaStreamTrack | null } }[] = []
  localDescription: { sdp: string } | null = null
  remote: { type: string; sdp: string }[] = []
  iceGatheringState = 'complete'
  closed = false
  ontrack: ((e: unknown) => void) | null = null
  config: RTCConfiguration
  constructor(config: RTCConfiguration) {
    this.config = config
    FakePC.last = this
  }
  addTransceiver(track: MediaStreamTrack | string) {
    const t = { mid: String(this.transceivers.length), sender: { track: typeof track === 'string' ? null : track } }
    this.transceivers.push(t)
    return t
  }
  async createOffer() {
    return { type: 'offer', sdp: 'my-offer' }
  }
  async createAnswer() {
    return { type: 'answer', sdp: 'my-answer' }
  }
  async setLocalDescription(d: { sdp: string }) {
    this.localDescription = d
  }
  async setRemoteDescription(d: { type: string; sdp: string }) {
    this.remote.push(d)
  }
  addEventListener() {}
  removeEventListener() {}
  close() {
    this.closed = true
  }
}

const mic = { enabled: true, stop: vi.fn(), kind: 'audio' } as unknown as MediaStreamTrack
const woki = (members: { id: string; name: string; joined: boolean }[]): NonNullable<View['woki']> => ({
  endsAt: Date.now() + 120_000,
  members: members.map((m) => ({ ...m, tag: null })),
})
const ME = { id: 'r1', name: 'Aina', joined: false }

beforeEach(() => {
  localStorage.setItem('kejar.game.ABC234', JSON.stringify({ token: 'tok' }))
  vi.stubGlobal('RTCPeerConnection', FakePC)
  Object.defineProperty(navigator, 'mediaDevices', { configurable: true, value: { getUserMedia: vi.fn(async () => ({ getAudioTracks: () => [mic], getTracks: () => [mic] })) } })
  call.mockImplementation(async (action: string) =>
    action === 'wokiIce' ? { iceServers: [] } : action === 'wokiJoin' ? { answer: 'sfu-answer' } : action === 'wokiPull' ? { offer: 'sfu-offer', mids: { r2: '1' } } : { ok: true },
  )
  ;(mic as { enabled: boolean }).enabled = true
})
afterEach(() => {
  cleanup()
  call.mockReset()
  localStorage.clear()
  vi.unstubAllGlobals()
})

describe('WokiPanel', () => {
  it('a tap joins: TURN servers, the mic, the join with its offer and mid; the mic starts muted', async () => {
    render(<WokiPanel code="ABC234" meId="r1" woki={woki([ME])} paused={false} />)
    fireEvent.click(screen.getByRole('button', { name: 'Join Woki Toki' }))
    await waitFor(() => expect(call).toHaveBeenCalledWith('wokiJoin', { code: 'ABC234', token: 'tok', offer: 'my-offer', mid: '0' }))
    expect(call.mock.calls[0][0]).toBe('wokiIce')
    expect(navigator.mediaDevices.getUserMedia).toHaveBeenCalledWith({ audio: true })
    expect(mic.enabled).toBe(false)
    expect(FakePC.last.remote[0]).toEqual({ type: 'answer', sdp: 'sfu-answer' })
  })

  it('holding the button turns the mic on; letting go turns it off', async () => {
    render(<WokiPanel code="ABC234" meId="r1" woki={woki([ME])} paused={false} />)
    fireEvent.click(screen.getByRole('button', { name: 'Join Woki Toki' }))
    const talk = await screen.findByRole('button', { name: /hold to talk/i })
    fireEvent.pointerDown(talk)
    expect(mic.enabled).toBe(true)
    fireEvent.pointerUp(talk)
    expect(mic.enabled).toBe(false)
  })

  it("a crewmate joining in the next view is pulled: the SFU's offer answered back", async () => {
    const { rerender } = render(<WokiPanel code="ABC234" meId="r1" woki={woki([{ ...ME, joined: true }])} paused={false} />)
    fireEvent.click(screen.getByRole('button', { name: 'Join Woki Toki' }))
    await screen.findByRole('button', { name: /hold to talk/i })
    rerender(<WokiPanel code="ABC234" meId="r1" woki={woki([{ ...ME, joined: true }, { id: 'r2', name: 'Hafiz', joined: true }])} paused={false} />)
    await waitFor(() => expect(call).toHaveBeenCalledWith('wokiAnswer', { code: 'ABC234', token: 'tok', answer: 'my-answer' }))
    expect(FakePC.last.remote).toContainEqual({ type: 'offer', sdp: 'sfu-offer' })
  })

  it('no microphone: it still joins to listen, and says so', async () => {
    ;(navigator.mediaDevices.getUserMedia as ReturnType<typeof vi.fn>).mockRejectedValueOnce(new Error('denied'))
    render(<WokiPanel code="ABC234" meId="r1" woki={woki([ME])} paused={false} />)
    fireEvent.click(screen.getByRole('button', { name: 'Join Woki Toki' }))
    expect(await screen.findByText('No microphone. You can still listen.')).toBeInTheDocument()
    expect(call).toHaveBeenCalledWith('wokiJoin', expect.objectContaining({ mid: '0' }))
  })

  it("can't connect at all: a short line, and the game screen carries on", async () => {
    call.mockRejectedValueOnce(new Error('Woki Toki is off'))
    render(<WokiPanel code="ABC234" meId="r1" woki={woki([ME])} paused={false} />)
    fireEvent.click(screen.getByRole('button', { name: 'Join Woki Toki' }))
    expect(await screen.findByText("Woki Toki couldn't connect on this phone")).toBeInTheDocument()
  })

  it('a pause hangs up and offers a rejoin on resume; the channel ending hangs up and goes', async () => {
    const { rerender } = render(<WokiPanel code="ABC234" meId="r1" woki={woki([ME])} paused={false} />)
    fireEvent.click(screen.getByRole('button', { name: 'Join Woki Toki' }))
    await screen.findByRole('button', { name: /hold to talk/i })
    const pc = FakePC.last
    rerender(<WokiPanel code="ABC234" meId="r1" woki={woki([ME])} paused />)
    expect(pc.closed).toBe(true)
    rerender(<WokiPanel code="ABC234" meId="r1" woki={woki([ME])} paused={false} />)
    expect(screen.getByRole('button', { name: 'Woki Toki is back · tap to rejoin' })).toBeInTheDocument()
    rerender(<WokiPanel code="ABC234" meId="r1" woki={null} paused={false} />)
    expect(screen.queryByRole('region', { name: 'Woki Toki' })).toBeNull()
  })

  it('shows every free Dikejar, greying the ones not on yet', async () => {
    await act(async () => {
      render(<WokiPanel code="ABC234" meId="r1" woki={woki([ME, { id: 'r2', name: 'Hafiz', joined: true }, { id: 'r3', name: 'Wei', joined: false }])} paused={false} />)
    })
    expect(screen.getByText('Hafiz')).not.toHaveClass('off')
    expect(screen.getByText('Wei')).toHaveClass('off')
    expect(screen.getByText('Wei').getAttribute('title')).toBe('not on yet')
  })
})

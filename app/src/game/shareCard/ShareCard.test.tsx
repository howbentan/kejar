import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { testView } from '../../screens/testView'
import { ShareCardButton } from './ShareCard'

const call = vi.fn()
vi.mock('../api', () => ({ call: (...a: unknown[]) => call(...a) }))
vi.mock('./base', () => ({ cardBase: async () => ({ image: null, project: () => ({ x: 0, y: 0 }) }) }))
vi.mock('./draw', () => ({ drawCard: async () => {} }))

const DATA = {
  side: 'runner', tag: '#07', name: 'Aina', park: 'Test park', lengthMs: 2_700_000, winner: 'runners', endgame: null,
  caughtAtMs: null, freed: 0, checkins: { made: 9, due: 9 }, catches: 0, walkedM: 0, route: [], powers: [],
  arena: { boundary: [], jail: { lat: 3, lng: 101 } },
}
const runner = () => testView({ me: { ...testView().me, role: 'runner' } } as never)

beforeEach(() => {
  localStorage.setItem('kejar.game.ABC234', JSON.stringify({ token: 'tok-aina' }))
  call.mockResolvedValue(DATA)
  HTMLCanvasElement.prototype.toBlob = function (cb: BlobCallback) {
    cb(new Blob(['png'], { type: 'image/png' }))
  }
  URL.createObjectURL = vi.fn(() => 'blob:card')
  URL.revokeObjectURL = vi.fn()
})
afterEach(() => {
  cleanup()
  localStorage.clear()
  vi.unstubAllGlobals()
  // @ts-expect-error test cleanup
  delete navigator.canShare
  // @ts-expect-error test cleanup
  delete navigator.share
})

describe('ShareCardButton', () => {
  it('shows for a Dikejar or Kejar, never for a marshal', () => {
    const { unmount } = render(<ShareCardButton code="ABC234" view={runner()} />)
    expect(screen.getByRole('button', { name: 'Share your card' })).toBeInTheDocument()
    unmount()
    render(<ShareCardButton code="ABC234" view={testView({ me: { ...testView().me, role: 'marshal' } } as never)} />)
    expect(screen.queryByRole('button', { name: 'Share your card' })).toBeNull()
  })

  it('asks for my card with my token, then previews the picture', async () => {
    render(<ShareCardButton code="ABC234" view={runner()} />)
    fireEvent.click(screen.getByRole('button', { name: 'Share your card' }))
    expect(await screen.findByRole('dialog', { name: 'Your card' })).toBeInTheDocument()
    expect(call).toHaveBeenCalledWith('shareCard', { code: 'ABC234', token: 'tok-aina' })
    expect(await screen.findByRole('img', { name: 'Your share card' })).toHaveAttribute('src', 'blob:card')
  })

  it('shares just the PNG file through the share sheet when the phone can, and offers Save image too', async () => {
    const share = vi.fn(async () => {})
    Object.assign(navigator, { canShare: () => true, share })
    render(<ShareCardButton code="ABC234" view={runner()} />)
    fireEvent.click(screen.getByRole('button', { name: 'Share your card' }))
    fireEvent.click(await screen.findByRole('button', { name: 'Share' }))
    expect(share).toHaveBeenCalledTimes(1)
    const arg = (share.mock.calls[0] as unknown as [ShareData])[0]
    expect(arg.files![0].name).toBe('kejar-card.png')
    expect(arg.files![0].type).toBe('image/png')
    expect(arg).not.toHaveProperty('text')
    expect(screen.getByRole('button', { name: 'Save image' })).toBeInTheDocument()
  })

  it('without file sharing, only Save image, which downloads kejar-card.png', async () => {
    const clicks: string[] = []
    const realClick = HTMLAnchorElement.prototype.click
    HTMLAnchorElement.prototype.click = function () {
      clicks.push(this.download)
    }
    render(<ShareCardButton code="ABC234" view={runner()} />)
    fireEvent.click(screen.getByRole('button', { name: 'Share your card' }))
    fireEvent.click(await screen.findByRole('button', { name: 'Save image' }))
    expect(screen.queryByRole('button', { name: 'Share' })).toBeNull()
    expect(clicks).toEqual(['kejar-card.png'])
    HTMLAnchorElement.prototype.click = realClick
  })

  it('says what went wrong when the card cannot be made, with a way out', async () => {
    call.mockRejectedValue(new Error('The game has not ended'))
    render(<ShareCardButton code="ABC234" view={runner()} />)
    fireEvent.click(screen.getByRole('button', { name: 'Share your card' }))
    expect(await screen.findByText('The game has not ended')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Close' }))
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
  })
})

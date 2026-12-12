import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { testView } from '../../screens/testView'
import { ShareCardButton, ShareCardInline } from './ShareCard'

const call = vi.fn()
vi.mock('../api', () => ({ call: (...a: unknown[]) => call(...a) }))
vi.mock('./base', () => ({ cardBase: async () => ({ image: null, project: () => ({ x: 0, y: 0 }) }) }))
const drawCard = vi.fn(async (..._a: unknown[]) => {})
vi.mock('./draw', () => ({ drawCard: (...a: unknown[]) => drawCard(...a) }))

const DATA = {
  side: 'runner', tag: '#07', name: 'Aina', park: 'Test park', lengthMs: 2_700_000, winner: 'runners', endgame: null,
  caughtAtMs: null, freed: 0, checkins: { made: 9, due: 9 }, catches: 0, walkedM: 0, route: [], powers: [],
  arena: { boundary: [], jail: { lat: 3, lng: 101 } }, badge: null, cards: 0, outAtMs: null,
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

  it('the screen copy has no footer; the copy you share or save has it', async () => {
    drawCard.mockClear()
    const share = vi.fn(async () => {})
    Object.assign(navigator, { canShare: () => true, share })
    render(<ShareCardButton code="ABC234" view={runner()} />)
    fireEvent.click(screen.getByRole('button', { name: 'Share your card' }))
    fireEvent.click(await screen.findByRole('button', { name: 'Share' }))
    expect(drawCard.mock.calls.map((c) => c[4])).toEqual(expect.arrayContaining([{ footer: false }, { footer: true }]))
    expect(drawCard).toHaveBeenCalledTimes(2)
  })

  it('three buttons with icons: a red close, save, and share', async () => {
    Object.assign(navigator, { canShare: () => true, share: vi.fn(async () => {}) })
    render(<ShareCardButton code="ABC234" view={runner()} />)
    fireEvent.click(screen.getByRole('button', { name: 'Share your card' }))
    const shareBtn = await screen.findByRole('button', { name: 'Share' })
    const close = screen.getByRole('button', { name: 'Close' })
    const save = screen.getByRole('button', { name: 'Save image' })
    for (const btn of [close, save, shareBtn]) expect(btn.querySelector('svg')).not.toBeNull()
    expect(close).toHaveClass('share-close')
    expect(shareBtn).toHaveTextContent(/^share$/i)
    expect(screen.queryByText(/share to story/i)).toBeNull()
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

describe('ShareCardInline', () => {
  it('shows nothing until the card is drawn, then the card in the page with jom above the bar', async () => {
    const onReady = vi.fn()
    const onClose = vi.fn()
    render(<ShareCardInline code="ABC234" onReady={onReady} onClose={onClose} jom={<button type="button">jom mamak!</button>} />)
    expect(screen.queryByAltText('Your share card')).toBeNull()
    await waitFor(() => expect(screen.getByAltText('Your share card')).toBeInTheDocument())
    expect(onReady).toHaveBeenLastCalledWith(true)
    expect(screen.queryByRole('dialog')).toBeNull()
    const foot = document.querySelector('.share-card-foot')!
    expect(foot.firstElementChild!.textContent).toBe('jom mamak!')
    fireEvent.click(screen.getByRole('button', { name: 'Close' }))
    expect(onClose).toHaveBeenCalled()
  })

  it('reports not ready and shows nothing when the card cannot be made', async () => {
    call.mockRejectedValueOnce(new Error('no card'))
    const onReady = vi.fn()
    const { container } = render(<ShareCardInline code="ABC234" onReady={onReady} onClose={() => {}} jom={null} />)
    await waitFor(() => expect(onReady).toHaveBeenLastCalledWith(false))
    expect(container.textContent).toBe('')
  })
})


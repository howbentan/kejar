import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { testView } from './testView'

vi.mock('../game/api', () => ({ call: vi.fn(), ApiError: class extends Error {} }))
vi.mock('../game/Map', () => ({ default: () => null }))
// The camera never opens in jsdom: the stand-in types tag 1 into the number box.
vi.mock('../game/Scanner', () => ({
  default: ({ numberFallback }: { numberFallback?: { onNumber: (n: number) => void } }) => (
    <button type="button" onClick={() => numberFallback?.onNumber(1)}>
      type 1
    </button>
  ),
}))
// jsdom has no matchMedia, which the alerts card checks.
vi.mock('../game/push', () => ({
  subscribe: vi.fn(),
  pushSupport: () => 'unsupported',
  currentPushEnv: () => ({}),
  NotificationsDeniedError: class extends Error {},
}))

import Lobby from './Lobby'

afterEach(cleanup)

const stations = [
  { n: 1, lat: 3.1, lng: 101.1, lockedUntil: null },
  { n: 2, lat: 3.2, lng: 101.2, lockedUntil: null },
]

describe('Lobby setup map', () => {
  it("marshals see the setup map with numbered stations; runners don't", () => {
    const base = testView({ phase: 'lobby', stations })
    const { unmount } = render(<Lobby code="ABC234" view={{ ...base, me: { ...base.me, role: 'marshal' } }} refresh={vi.fn()} />)
    expect(screen.getByText('Setup: where things go')).toBeInTheDocument()
    expect(screen.getByText('Station 1')).toBeInTheDocument()
    expect(screen.getByText('Station 2')).toBeInTheDocument()
    expect(screen.getByText('Penjara')).toBeInTheDocument()
    expect(screen.getByText('Start')).toBeInTheDocument()
    unmount()
    render(<Lobby code="ABC234" view={base} refresh={vi.fn()} />)
    expect(screen.queryByText('Setup: where things go')).toBeNull()
  })
})

describe('Lobby: Dato Seri is the organiser alone', () => {
  it('a marshal in a Full lobby gets no hidden-card panel at all, and neither does a runner', () => {
    localStorage.setItem('kejar.game.ABC234', JSON.stringify({ token: 'm1' }))
    // A marshal's view has no stash (rules doc §9b); even one that somehow did never shows the panel.
    const stash = { lat: 3.1, lng: 101.1, claimedBy: null, claimedAt: null }
    for (const datoStash of [undefined, stash]) {
      const base = testView({ phase: 'lobby', settings: { ...testView().settings, mode: 'full' }, datoStash })
      const { unmount } = render(<Lobby code="ABC234" view={{ ...base, me: { ...base.me, role: 'marshal' } }} refresh={vi.fn()} />)
      expect(screen.queryByRole('button', { name: 'Organiser tools' })).toBeNull()
      expect(screen.queryByRole('button', { name: 'Drop the ★ card here' })).toBeNull()
      expect(document.body.textContent).not.toMatch(/dato|legendary|yellow pin|hidden card/i)
      unmount()
      render(<Lobby code="ABC234" view={base} refresh={vi.fn()} />)
      expect(screen.queryByRole('button', { name: 'Organiser tools' })).toBeNull()
      cleanup()
    }
    localStorage.clear()
  })
})

describe('Lobby mode badge', () => {
  it('shows CORE or FULL, and CORE when an older game has no mode', () => {
    const base = testView({ phase: 'lobby' })
    const { unmount } = render(<Lobby code="ABC234" view={{ ...base, settings: { ...base.settings, mode: 'full' } }} refresh={vi.fn()} />)
    expect(screen.getByText('FULL')).toBeInTheDocument()
    unmount()
    const old = { ...base.settings } as Partial<typeof base.settings>
    delete old.mode
    render(<Lobby code="ABC234" view={{ ...base, settings: old as typeof base.settings }} refresh={vi.fn()} />)
    expect(screen.getByText('CORE')).toBeInTheDocument()
  })
})

describe('Lobby: Walk the park', () => {
  it('a marshal opens the walk in place and comes back; a runner has no button', () => {
    localStorage.setItem('kejar.game.ABC234', JSON.stringify({ token: 'm1' }))
    const base = testView({ phase: 'lobby', stations })
    const kit = { items: [], places: [{ id: 'station-1', label: 'Station 1', lat: 3.1, lng: 101.1 }], placed: {} }
    const marshal = { ...base, kit, me: { ...base.me, role: 'marshal' as const } }
    const { unmount } = render(<Lobby code="ABC234" view={marshal} refresh={vi.fn()} />)
    fireEvent.click(screen.getByRole('button', { name: 'Walk the park' }))
    expect(screen.getByText('WALK THE PARK')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Back to the lobby' }))
    expect(screen.getByRole('button', { name: 'Walk the park' })).toBeInTheDocument()
    unmount()
    render(<Lobby code="ABC234" view={base} refresh={vi.fn()} />)
    expect(screen.queryByRole('button', { name: 'Walk the park' })).toBeNull()
  })
})

describe('Lobby how to play', () => {
  it('opens the story when the briefing is open, marks it opened, and I’m ready marks ready', async () => {
    localStorage.setItem('kejar.game.ABC234', JSON.stringify({ token: 'r1' }))
    const { call } = await import('../game/api')
    vi.mocked(call).mockClear()
    vi.mocked(call).mockResolvedValue({ ok: true })
    const refresh = vi.fn()
    const view = testView({ phase: 'lobby', briefing: { open: true, ready: false } })
    render(<Lobby code="ABC234" view={view} refresh={refresh} />)
    expect(screen.getByRole('heading', { name: /You.re Dikejar/ })).toBeInTheDocument()
    expect(call).toHaveBeenCalledWith('briefOpened', { code: 'ABC234', token: 'r1' })
    for (let i = 0; i < 6; i++) fireEvent.click(screen.getByRole('button', { name: 'Next card' }))
    fireEvent.click(screen.getByRole('button', { name: "I'm ready" }))
    expect(call).toHaveBeenCalledWith('briefReady', { code: 'ABC234', token: 'r1' })
    localStorage.clear()
  })

  it('shows the new side’s first headline when the side was swapped after reading', () => {
    const base = testView({ phase: 'lobby', briefing: { open: false, ready: true } })
    const { rerender } = render(<Lobby code="ABC234" view={base} refresh={vi.fn()} />)
    fireEvent.click(screen.getByRole('button', { name: 'How to play' }))
    expect(screen.getByRole('heading', { name: /You.re Dikejar/ })).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Close' }))
    rerender(<Lobby code="ABC234" view={{ ...base, me: { ...base.me, role: 'chaser' } }} refresh={vi.fn()} />)
    fireEvent.click(screen.getByRole('button', { name: 'How to play' }))
    expect(screen.getByRole('heading', { name: /You.re Kejar/ })).toBeInTheDocument()
  })
})

describe('Lobby waiting lines', () => {
  it('runs the small j beside the waiting lines, which drop their "…"', () => {
    const base = testView({ phase: 'lobby' })
    render(<Lobby code="ABC234" view={{ ...base, me: { ...base.me, role: null as unknown as typeof base.me.role } }} refresh={vi.fn()} />)
    for (const line of ['Waiting for your side', 'Waiting for the start']) {
      const text = screen.getByText(line)
      expect(text.closest('p')!.querySelector('[data-testid="mini-runner"]')).not.toBeNull()
    }
    expect(screen.queryByText(/…$/)).toBeNull()
  })
})

describe('Lobby: the role reveal', () => {
  const runner = () => testView({ me: { ...testView().me, role: 'runner' } })
  const chaser = () => testView({ me: { ...testView().me, role: 'chaser' } })
  afterEach(() => {
    localStorage.clear()
    vi.useRealTimers()
  })

  it('plays once when this phone gets its side, then the lobby carries on; not again on a reload', () => {
    vi.useFakeTimers()
    const { unmount } = render(<Lobby code="ABC234" view={runner()} refresh={() => {}} />)
    expect(screen.getByRole('status', { name: 'You are Dikejar' })).toBeInTheDocument()
    act(() => {
      vi.advanceTimersByTime(3_600)
    })
    expect(screen.queryByRole('status', { name: 'You are Dikejar' })).toBeNull()
    unmount()
    render(<Lobby code="ABC234" view={runner()} refresh={() => {}} />)
    expect(screen.queryByRole('status', { name: 'You are Dikejar' })).toBeNull()
  })

  it('plays again if a redraw changes the side', () => {
    localStorage.setItem('kejar-role-seen:ABC234', 'runner')
    render(<Lobby code="ABC234" view={chaser()} refresh={() => {}} />)
    expect(screen.getByRole('status', { name: 'You are Kejar' })).toBeInTheDocument()
  })

  it('a marshal gets no reveal', () => {
    render(<Lobby code="ABC234" view={testView({ me: { ...testView().me, role: 'marshal' } })} refresh={() => {}} />)
    expect(screen.queryByRole('status', { name: /You are/ })).toBeNull()
  })
})

describe('Lobby tag link', () => {
  it('a refused tag number goes away once the player opens the scanner to try again', async () => {
    localStorage.setItem('kejar.game.ABC234', JSON.stringify({ token: 'r1' }))
    const { call } = await import('../game/api')
    vi.mocked(call).mockReset()
    vi.mocked(call).mockRejectedValue(new Error('Tag 01 is already taken'))
    render(<Lobby code="ABC234" view={testView({ phase: 'lobby' })} refresh={vi.fn()} />)
    fireEvent.click(screen.getByRole('button', { name: 'Rescan' }))
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'type 1' }))
    })
    expect(screen.getByText('Tag 01 is already taken')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Rescan' }))
    expect(screen.queryByText('Tag 01 is already taken')).toBeNull()
    localStorage.clear()
  })
})

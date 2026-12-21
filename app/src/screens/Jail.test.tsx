import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const call = vi.hoisted(() => vi.fn())
const scanned = vi.hoisted(() => ({ text: '' }))
const reduce = vi.hoisted(() => ({ on: false }))
vi.mock('motion/react', async (orig) => ({ ...(await orig<typeof import('motion/react')>()), useReducedMotion: () => reduce.on }))
vi.mock('../game/api', () => ({ call, ApiError: class extends Error {} }))
vi.mock('../game/Map', () => ({ default: () => null }))
const here = vi.hoisted(() => ({ coords: { lat: 3, lng: 101, accuracy_m: 5 } as Record<string, number> }))
vi.mock('../game/here', () => ({ currentCoords: async () => here.coords }))
vi.mock('../game/Scanner', () => ({
  default: ({ onResult }: { onResult: (t: string) => void }) => (
    <button type="button" onClick={() => onResult(scanned.text)}>
      fake camera
    </button>
  ),
}))
vi.mock('../game/push', () => ({
  subscribe: vi.fn(),
  pushSupport: () => 'ok',
  currentPushEnv: () => ({}),
  NotificationsDeniedError: class extends Error {},
}))
import { ARRIVAL_MS } from '../game/PenjaraArrival'
import Jail from './Jail'
import { testView, viewedRescue } from './testView'

beforeEach(() => sessionStorage.clear())
afterEach(() => {
  cleanup()
  vi.useRealTimers()
})

const CAUGHT_LINES = ['Masuk penjara, bossku!', 'Lepak kat Penjara dulu, bro.', 'Habis la, boss.', 'Hailat bro.', 'Skill issue.']
/** testView's clock is at 100 000 ms; caught `ago` ms before it. */
const caught = (ago: number, over: Partial<ReturnType<typeof testView>['me']> = {}) => {
  const view = testView({ caughtBy: 'Ben', jailReason: 'caught' })
  return { ...view, me: { ...view.me, jailed: true, caught_by: 'c1', caught_at: new Date(100_000 - ago).toISOString(), ...over } }
}

describe('Settle from the Penjara screen (design 2026-12-11)', () => {
  const holder = (inside = 3) => ({ ...caught(60_000), settle: { inside } })

  it('a jailed holder gets a Dato Seri slot; nobody else does', () => {
    render(<Jail code="ABC234" view={caught(60_000)} />)
    expect(screen.queryByRole('button', { name: /tap to settle/ })).toBeNull()
    cleanup()
    render(<Jail code="ABC234" view={holder()} />)
    expect(screen.getByRole('button', { name: /tap to settle/ })).toBeInTheDocument()
  })

  it('tapping the slot opens the card; settle now settles with no scan and no location', async () => {
    call.mockResolvedValue({ ok: true, freedIds: [testView().me.id, 'r3', 'r4'] })
    render(<Jail code="ABC234" view={holder()} />)
    fireEvent.click(screen.getByRole('button', { name: /tap to settle/ }))
    await act(async () => fireEvent.click(screen.getByRole('button', { name: 'settle now' })))
    expect(call).toHaveBeenCalledWith('settle', { code: 'ABC234', token: undefined })
    expect(await screen.findByText('Settled! 3 Dikejar freed.')).toBeInTheDocument()
  })

  it('no Scan Penjara to settle any more', () => {
    render(<Jail code="ABC234" view={holder()} />)
    expect(screen.queryByRole('button', { name: 'Scan Penjara to settle' })).toBeNull()
  })
})

describe('Penjara locked after Mak Kau Hijau (owner, 2026-11-13)', () => {
  afterEach(() => vi.useRealTimers())

  it('shows Penjara locked with a mono countdown while it lasts, then goes', () => {
    vi.useFakeTimers({ now: 5_000_000 })
    // testView's clock is at 100 000 ms: 2:14 left.
    const { rerender } = render(<Jail code="ABC234" view={{ ...caught(60_000), penjaraLockedUntil: 234_000 }} />)
    const lock = screen.getByRole('status', { name: 'Penjara locked' })
    expect(lock).toHaveTextContent('Penjara locked · 2:14')
    expect(lock.querySelector('.mono')).toHaveTextContent('2:14')
    // Readable: the dark lock pill, not the lime pill-on.
    expect(lock).toHaveClass('penjara-lock')
    expect(lock).not.toHaveClass('pill-on')
    // The chained gate sits above the words, in its locked state.
    expect(lock.querySelector('svg.pgate.locked')).not.toBeNull()
    act(() => vi.advanceTimersByTime(4_000))
    expect(lock).toHaveTextContent('Penjara locked · 2:10')
    rerender(<Jail code="ABC234" view={{ ...caught(60_000), penjaraLockedUntil: null }} />)
    expect(screen.queryByRole('status', { name: 'Penjara locked' })).toBeNull()
  })

  it('holds still while paused', () => {
    vi.useFakeTimers({ now: 5_000_000 })
    render(<Jail code="ABC234" view={{ ...caught(60_000), paused: true, penjaraLockedUntil: 234_000 }} />)
    act(() => vi.advanceTimersByTime(4_000))
    expect(screen.getByRole('status', { name: 'Penjara locked' })).toHaveTextContent('2:14')
  })

  it('shows on the auto-jailed screen too', () => {
    const view = testView({ jailReason: 'hijau', penjaraLockedUntil: 160_000 })
    render(<Jail code="ABC234" view={{ ...view, me: { ...view.me, jailed: true, caught_at: new Date(40_000).toISOString() } }} />)
    expect(screen.getByRole('status', { name: 'Penjara locked' })).toHaveTextContent('Penjara locked · 1:00')
  })
})

describe('Jail', () => {
  it('a fresh catch lands the bars and the stamp, then says who got you', () => {
    vi.useFakeTimers()
    render(<Jail code="ABC234" view={caught(3_000)} />)
    expect(screen.getByText('dikejar!')).toBeInTheDocument()
    act(() => vi.advanceTimersByTime(ARRIVAL_MS))
    expect(screen.queryByText('dikejar!')).toBeNull()
    expect(screen.getByRole('heading', { name: 'Ben got you.' })).toBeInTheDocument()
    // The tag is reused: a freed Dikejar can only be caught again with it (owner, 2026-12-14). One line says both
    // things to do; the random caught line is gone (polish, 2026-12-20).
    expect(screen.getByText('Get your tag back from Ben, then walk to the Penjara.')).toBeInTheDocument()
    expect(CAUGHT_LINES.some((l) => screen.queryByText(l))).toBe(false)
  })

  it('the free-once rule is a small dot, filled once used, not a paragraph', () => {
    const { container, unmount } = render(<Jail code="ABC234" view={caught(60_000)} />)
    expect(screen.getByText('a friend can free you once')).toBeInTheDocument()
    expect(container.querySelector('.free-dot')).not.toHaveClass('used')
    expect(screen.queryByText('A friend can free you once.')).toBeNull()
    unmount()
    const again = render(<Jail code="ABC234" view={caught(60_000, { freed_once: true })} />)
    expect(again.container.querySelector('.free-dot')).toHaveClass('used')
  })

  it('the moment plays once: reopening the page goes straight to Penjara', () => {
    vi.useFakeTimers()
    const { unmount } = render(<Jail code="ABC234" view={caught(3_000)} />)
    act(() => vi.advanceTimersByTime(ARRIVAL_MS))
    unmount()
    render(<Jail code="ABC234" view={caught(3_000)} />)
    expect(screen.queryByText('dikejar!')).toBeNull()
    expect(screen.getByRole('heading', { name: 'Ben got you.' })).toBeInTheDocument()
  })

  it('an old catch shows no moment', () => {
    render(<Jail code="ABC234" view={caught(60_000)} />)
    expect(screen.queryByText('dikejar!')).toBeNull()
    expect(screen.getByText('PENJARA', { selector: 'p.eyebrow' })).toBeInTheDocument()
  })

  it('with no location, points at the pin and keeps the spectator view', () => {
    const view = caught(60_000)
    render(<Jail code="ABC234" view={{ ...view, settings: { ...view.settings, spectatorDelayMin: 3 } }} />)
    expect(screen.getByText('Walk to the PENJARA pin on the map.')).toBeInTheDocument()
    expect(screen.getByText('3 min delayed')).toBeInTheDocument()
  })

  it('auto-jailed: says why and gives a line, with no tell-a-marshal link (SOS does that)', () => {
    const view = testView({ caughtBy: null, jailReason: 'missed-checkins' })
    render(<Jail code="ABC234" view={{ ...view, me: { ...view.me, jailed: true } }} />)
    expect(screen.getByText('PENJARA · AUTO')).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'Missed two check-ins.' })).toBeInTheDocument()
    const lines = ['Your phone went ponteng, bro.', 'Signal hilang, bossku?', 'Kena check in lah, boss.', 'Phone in your pocket too deep.']
    expect(lines.some((l) => screen.queryByText(l))).toBe(true)
    expect(screen.queryByRole('button', { name: /Tell a marshal/ })).toBeNull()
  })

  it('auto-jailed: the free-once line is the same dot line as when caught', () => {
    const view = testView({ caughtBy: null, jailReason: 'missed-checkins' })
    const { container } = render(<Jail code="ABC234" view={{ ...view, me: { ...view.me, jailed: true } }} />)
    expect(container.querySelector('.free-once .free-dot')).not.toBeNull()
    expect(screen.getByText('a friend can free you once')).toBeInTheDocument()
    expect(screen.queryByText('A friend can free you once.')).toBeNull()
  })

  it('Mak Kau Hijau: says it got you, with no check-ins list', () => {
    const view = testView({ caughtBy: null, jailReason: 'hijau', jailCheckins: null })
    const { container } = render(<Jail code="ABC234" view={{ ...view, me: { ...view.me, jailed: true } }} />)
    expect(screen.getByText('PENJARA · AUTO')).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'Mak kau hijau got you.' })).toBeInTheDocument()
    expect(screen.queryByText(/Missed two/)).toBeNull()
    expect(container.querySelector('.checkin-row')).toBeNull()
    expect(screen.queryByRole('button', { name: /Tell a marshal/ })).toBeNull()
  })

  it('Banjir Kilat: says the flood got you, with its ticket line and no check-ins list', () => {
    const view = testView({ caughtBy: null, jailReason: 'banjir', jailCheckins: null })
    const { container } = render(<Jail code="ABC234" view={{ ...view, me: { ...view.me, jailed: true } }} />)
    expect(screen.getByRole('heading', { name: 'The flood got you.' })).toBeInTheDocument()
    expect(container.querySelector('.checkin-row')).toBeNull()
  })

  it('a fresh Mak Kau Hijau jailing drops the bars with its own plate', () => {
    const view = testView({ caughtBy: null, jailReason: 'hijau' })
    render(<Jail code="ABC234" view={{ ...view, me: { ...view.me, jailed: true, caught_at: new Date(97_000).toISOString() } }} />)
    expect(screen.getByText('MAK KAU HIJAU')).toBeInTheDocument()
  })

  it("Super Ring's bail revoked: its own line, not Caught", () => {
    const view = testView({ caughtBy: null, jailReason: 'bail-revoked' })
    render(<Jail code="ABC234" view={{ ...view, me: { ...view.me, jailed: true } }} />)
    expect(screen.getByRole('heading', { name: 'Bail revoked. To Penjara.' })).toBeInTheDocument()
    expect(screen.queryByRole('heading', { name: /Caught/ })).toBeNull()
  })

  it('a fresh auto-jail drops the bars with 2× MISSED', () => {
    vi.useFakeTimers()
    const view = testView({ caughtBy: null, jailReason: 'missed-checkins' })
    render(<Jail code="ABC234" view={{ ...view, me: { ...view.me, jailed: true, caught_at: new Date(97_000).toISOString() } }} />)
    expect(screen.getByText('2× MISSED')).toBeInTheDocument()
    act(() => vi.advanceTimersByTime(ARRIVAL_MS))
    expect(screen.queryByText('2× MISSED')).toBeNull()
    expect(screen.getByText('PENJARA · AUTO')).toBeInTheDocument()
  })

  it('shows the check-ins it was judged on, and the misses get crossed out', () => {
    const t = (h: number, m: number) => new Date(2026, 10, 1, h, m).getTime()
    const view = testView({
      caughtBy: null,
      jailReason: 'missed-checkins',
      jailCheckins: [
        { at: t(15, 25), ok: true },
        { at: t(15, 30), ok: false },
        { at: t(15, 35), ok: false },
      ],
    })
    const { container } = render(<Jail code="ABC234" view={{ ...view, me: { ...view.me, jailed: true } }} />)
    expect(screen.getByText('3:25 ✓')).toBeInTheDocument()
    expect(screen.getByText('3:30')).toBeInTheDocument()
    expect(screen.getByText('3:35')).toBeInTheDocument()
    expect(container.querySelector('.marker')).not.toBeNull()
  })

  it('auto-jailed after already being freed once: out for good', () => {
    const view = testView({ caughtBy: null, jailReason: 'missed-checkins' })
    render(<Jail code="ABC234" view={{ ...view, me: { ...view.me, jailed: true, freed_once: true } }} />)
    expect(screen.getByText(/That's the game for you\./)).toBeInTheDocument()
    expect(screen.getByText("You've used your one escape. Watch from here.")).toBeInTheDocument()
  })

  it('with location denied, points at the pin and still gives the spectator view', () => {
    Object.defineProperty(navigator, 'geolocation', {
      configurable: true,
      value: { watchPosition: (_ok: unknown, err: (e: unknown) => void) => (err({ code: 1 }), 1), clearWatch: () => {} },
    })
    try {
      render(<Jail code="ABC234" view={caught(60_000)} />)
      expect(screen.getByText('Walk to the PENJARA pin on the map.')).toBeInTheDocument()
      expect(screen.getByText(/min delayed/)).toBeInTheDocument()
    } finally {
      Object.defineProperty(navigator, 'geolocation', { configurable: true, value: undefined })
    }
  })

  it('the reel shows only once the runner has arrived at Penjara', () => {
    let arrive: (p: unknown) => void = () => {}
    Object.defineProperty(navigator, 'geolocation', {
      configurable: true,
      value: { watchPosition: (ok: (p: unknown) => void) => ((arrive = ok), 1), clearWatch: () => {} },
    })
    try {
      render(<Jail code="ABC234" view={{ ...caught(60_000), reel: { pulled: false, result: null } }} />)
      expect(screen.queryByText('Your pull.')).toBeNull()
      act(() => arrive({ coords: { latitude: 3.01, longitude: 101 } })) // ~1.1 km away
      expect(screen.queryByText('Your pull.')).toBeNull()
      act(() => arrive({ coords: { latitude: 3, longitude: 101 } }))
      expect(screen.getByText('Your pull.')).toBeInTheDocument()
      // Walking away hides it again (about 1.1 km), and coming back shows it, with no reload.
      act(() => arrive({ coords: { latitude: 3.01, longitude: 101 } }))
      expect(screen.queryByText('Your pull.')).toBeNull()
      act(() => arrive({ coords: { latitude: 3, longitude: 101 } }))
      expect(screen.getByText('Your pull.')).toBeInTheDocument()
    } finally {
      Object.defineProperty(navigator, 'geolocation', { configurable: true, value: undefined })
    }
  })

  it('no reel without a view of one (not jailed this stay)', () => {
    render(<Jail code="ABC234" view={caught(60_000)} />)
    expect(screen.queryByText('Your pull.')).toBeNull()
  })

  it('already broken out once: says they stay this time', () => {
    render(<Jail code="ABC234" view={caught(60_000, { freed_once: true })} />)
    expect(screen.getByText('freed once already: you stay this time')).toBeInTheDocument()
  })
})

describe('Jail: alerts after New phone', () => {
  it('a jailed runner in push mode with no subscription can turn alerts back on', () => {
    render(<Jail code="ABC234" view={caught(60_000)} />)
    expect(screen.getByRole('button', { name: /^Turn on( alerts)?$/ })).toBeInTheDocument()
  })
})

describe('a rescue at Penjara (rules §9a)', () => {
  const rescue = { by: 'r3', byName: 'Hafiz', heldMs: 13_000, holdSince: 100_000, resetAt: null }
  it('shows a jailed runner the key turning and who is breaking them out, with no button', () => {
    render(<Jail code="ABC234" view={{ ...caught(60_000), rescue }} />)
    const watch = screen.getByRole('region', { name: 'Rescue' })
    expect(watch).toHaveTextContent('Hafiz is breaking you out')
    expect(screen.getByRole('timer', { name: 'Seconds left to hold' })).toHaveTextContent('7')
    expect(screen.queryByRole('button', { name: /^HOLD/ })).toBeNull()
  })
  it('counts a live stretch once: 6 s banked and 7 s held now leaves 7 s, not 0', () => {
    render(<Jail code="ABC234" view={{ ...caught(60_000), rescue: viewedRescue(6_000, 7_000) }} />)
    expect(screen.getByRole('timer', { name: 'Seconds left to hold' })).toHaveTextContent('7')
  })
  it('says when the rescuer let go, and that they have to hold again', () => {
    render(<Jail code="ABC234" view={{ ...caught(60_000), rescue: { ...rescue, holdSince: null, resetAt: 103_000 } }} />)
    expect(screen.getByText('Hafiz let go')).toBeInTheDocument()
    expect(screen.getByText('Resets in 3. Hafiz has to hold again.')).toBeInTheDocument()
  })
  it('tells an auto-jailed runner too', () => {
    const view = testView({ jailReason: 'missed-checkins', jailCheckins: [], rescue })
    render(<Jail code="ABC234" view={{ ...view, me: { ...view.me, jailed: true, caught_at: new Date(40_000).toISOString() } }} />)
    expect(screen.getByText('Hafiz is breaking you out')).toBeInTheDocument()
  })
  it('says nothing to a runner who already used their one escape, or with no rescue going', () => {
    render(<Jail code="ABC234" view={{ ...caught(60_000, { freed_once: true }), rescue }} />)
    expect(screen.queryByText(/breaking you out/)).toBeNull()
    cleanup()
    render(<Jail code="ABC234" view={caught(60_000)} />)
    expect(screen.queryByText(/breaking you out/)).toBeNull()
  })
})

describe('Jail under PKP (endgame design §9.1)', () => {
  const pkp = { kind: 'pkp' as const, revealedAt: 90_000, wanted: null, bountyCaught: false }
  let arrive: (p: unknown) => void = () => {}
  beforeEach(() => {
    call.mockReset()
    localStorage.setItem('kejar.game.ABC234', JSON.stringify({ token: 't1' }))
    Object.defineProperty(navigator, 'geolocation', {
      configurable: true,
      value: { watchPosition: (ok: (p: unknown) => void) => ((arrive = ok), 1), clearWatch: () => {} },
    })
  })
  afterEach(() => {
    localStorage.clear()
    Object.defineProperty(navigator, 'geolocation', { configurable: true, value: undefined })
  })

  it('says Penjara is closed, and the reel is greyed out', () => {
    render(<Jail code="ABC234" view={{ ...caught(60_000), endgame: pkp, reel: { pulled: false, result: null } }} />)
    expect(screen.getByText('Penjara is closed (PKP)')).toBeInTheDocument()
    act(() => arrive({ coords: { latitude: 3, longitude: 101 } }))
    expect(screen.getByRole('button', { name: 'Pull the lever' })).toBeDisabled()
  })

  it('a pull the server turns down as penjara-closed says so', async () => {
    call.mockResolvedValue({ ok: false, reason: 'penjara-closed' })
    // Revealed after this screen's last poll: the reel is still live until the next one.
    render(<Jail code="ABC234" view={{ ...caught(60_000), reel: { pulled: false, result: null } }} />)
    act(() => arrive({ coords: { latitude: 3, longitude: 101 } }))
    await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Pull the lever' })))
    expect(await screen.findByText('Penjara is closed (PKP)')).toBeInTheDocument()
  })

  it("Settle can't be pressed while PKP has Penjara closed", () => {
    render(<Jail code="ABC234" view={{ ...caught(60_000), endgame: pkp, settle: { inside: 0, blocked: 'pkp' } }} />)
    fireEvent.click(screen.getByRole('button', { name: /tap to settle/ }))
    expect(screen.getByRole('button', { name: 'penjara closed (pkp)' })).toBeDisabled()
  })

  it('a Settle the server turns down as penjara-closed says so', async () => {
    call.mockResolvedValue({ ok: false, reason: 'penjara-closed' })
    render(<Jail code="ABC234" view={{ ...caught(60_000), settle: { inside: 2 } }} />)
    fireEvent.click(screen.getByRole('button', { name: /tap to settle/ }))
    await act(async () => fireEvent.click(screen.getByRole('button', { name: 'settle now' })))
    expect(await screen.findByText('Penjara is closed (PKP)')).toBeInTheDocument()
  })
})

// The entry ticket came out (owner, 2026-12-10): the walk map to Penjara is the screen's centre instead.
describe('Penjara without the ticket', () => {
  it.each([
    ['caught', testView({ caughtBy: 'Ben', jailReason: 'caught' })],
    ['missed check-ins', testView({ caughtBy: null, jailReason: 'missed-checkins' })],
    ['the flood', testView({ caughtBy: null, jailReason: 'banjir' })],
  ])('%s: no entry ticket', (_why, view) => {
    const { container } = render(<Jail code="ABC234" view={{ ...view, me: { ...view.me, jailed: true } }} />)
    expect(container.querySelector('.toll-ticket')).toBeNull()
    expect(screen.queryByText('ENTRY TICKET')).toBeNull()
  })

  it("freed by someone else's Settle: says so while the screen stays up", () => {
    const view = testView({ caughtBy: 'Ben', jailReason: 'caught' })
    render(<Jail code="ABC234" view={{ ...view, me: { ...view.me, jailed: false } }} />)
    expect(screen.getByText('Free to go.')).toBeInTheDocument()
  })
})

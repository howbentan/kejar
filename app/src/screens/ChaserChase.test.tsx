import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const call = vi.hoisted(() => vi.fn())
const scanned = vi.hoisted(() => ({ text: '' }))
const useWakeLock = vi.hoisted(() => vi.fn())
vi.mock('../game/api', () => ({ call, ApiError: class extends Error {} }))
const mapProps = vi.hoisted(() => ({ last: null as null | { legendaryZone?: unknown } }))
vi.mock('../game/Map', () => ({
  default: (p: { legendaryZone?: unknown }) => {
    mapProps.last = p
    return <div data-testid="map" />
  },
}))
vi.mock('../game/here', () => ({ currentCoords: async () => ({}) }))
vi.mock('../game/Scanner', () => ({
  default: ({ onResult, numberFallback }: { onResult: (t: string) => void; numberFallback?: { label: string; onNumber: (n: number) => void; buttons?: { label: string; onNumber: (n: number) => void }[] } }) => (
    <>
      <button type="button" onClick={() => onResult(scanned.text)}>
        fake camera
      </button>
      {numberFallback?.buttons?.map((b) => (
        <button key={b.label} type="button" onClick={() => b.onNumber(7)}>
          {`${numberFallback.label} · ${b.label}`}
        </button>
      ))}
      {numberFallback && !numberFallback.buttons && (
        <button type="button" onClick={() => numberFallback.onNumber(7)}>
          {numberFallback.label}
        </button>
      )}
    </>
  ),
}))
vi.mock('../game/useWakeLock', () => ({ useWakeLock }))
import ChaserChase, { catchMessage } from './ChaserChase'
import { testView } from './testView'

const chaser = () => {
  const base = testView()
  return testView({
    me: { ...base.me, id: 'c1', name: 'Ben', role: 'chaser', tag_id: null },
    nextRevealAt: 100_000 + 102_000,
    lastRevealAt: 100_000 - 198_000,
  })
}

beforeEach(() => {
  call.mockReset()
  localStorage.setItem('kejar.game.ABC234', JSON.stringify({ token: 't1' }))
})
afterEach(() => {
  cleanup()
  localStorage.clear()
})

async function scan(text: string) {
  scanned.text = text
  fireEvent.click(screen.getByRole('button', { name: 'Scan' }))
  await act(async () => fireEvent.click(screen.getByRole('button', { name: 'fake camera' })))
}

describe('ChaserChase', () => {
  it('a slip scan shows the slip answer line', async () => {
    call.mockResolvedValue({ ok: false, reason: 'taken' })
    render(<ChaserChase code="ABC234" view={chaser()} refresh={() => {}} />)
    await scan('KEJAR:SLIP:tok')
    expect(call).toHaveBeenCalledWith('claim', expect.objectContaining({ qr: 'KEJAR:SLIP:tok' }))
    expect(screen.getByText('Dah kena ambil.')).toBeInTheDocument()
  })

  it('keeps the screen awake during the chase', () => {
    render(<ChaserChase code="ABC234" view={chaser()} refresh={() => {}} />)
    expect(useWakeLock).toHaveBeenCalledWith(true)
  })

  it('is one screen: who, the ping chip, the map, Scan tag and the ticker', () => {
    render(<ChaserChase code="ABC234" view={chaser()} refresh={() => {}} />)
    expect(screen.queryByText('KEJAR · BEN')).toBeNull()
    expect(screen.getByText('Next ping 1:42')).toBeInTheDocument()
    expect(screen.getByText('last 3:18 ago')).toBeInTheDocument()
    expect(screen.getByTestId('map')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /feed/i })).toBeInTheDocument()
  })

  it('Scan tag with a tag catches, with the stamp', async () => {
    call.mockResolvedValue({ ok: true, flagged: false, runnerId: 'r1', label: '#07 Aina' })
    render(<ChaserChase code="ABC234" view={chaser()} refresh={() => {}} />)
    await scan('KEJAR:TAG:07')
    expect(call).toHaveBeenCalledWith('catch', { code: 'ABC234', token: 't1', tagQr: 'KEJAR:TAG:07' })
    expect(screen.getByText('Caught #07 ✓ Hand the tag back.')).toBeInTheDocument()
    expect(screen.getByText('dikejar!')).toBeInTheDocument()
    expect(screen.getByText('#07 Aina → Penjara')).toBeInTheDocument()
  })

  it('with no camera, typing the tag number catches the same as a scan', async () => {
    call.mockResolvedValue({ ok: true, flagged: false, runnerId: 'r1', label: '#07 Aina' })
    render(<ChaserChase code="ABC234" view={chaser()} refresh={() => {}} />)
    fireEvent.click(screen.getByRole('button', { name: 'Scan' }))
    await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Or type the number · Tag' })))
    expect(call).toHaveBeenCalledWith('catch', { code: 'ABC234', token: 't1', tagQr: 'KEJAR:TAG:07' })
  })

  it('with no camera, a typed number can be a station instead: the Kejar says which', async () => {
    call.mockResolvedValue({ ok: false, reason: 'too-far' })
    render(<ChaserChase code="ABC234" view={chaser()} refresh={() => {}} />)
    fireEvent.click(screen.getByRole('button', { name: 'Scan' }))
    await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Or type the number · Station' })))
    expect(call).toHaveBeenCalledWith('claim', expect.objectContaining({ qr: 'KEJAR:STATION:7' }))
  })

  it('a refused catch is a plain message, with no stamp', async () => {
    call.mockResolvedValue({ ok: false, reason: 'too-far' })
    render(<ChaserChase code="ABC234" view={chaser()} refresh={() => {}} />)
    await scan('KEJAR:TAG:07')
    expect(screen.getByText('Too far. Get within 50 m.')).toBeInTheDocument()
    expect(screen.queryByText('dikejar!')).toBeNull()
  })

  it('a refused scan pops a funny picture with the reason, and scan again reopens the scanner (scan oops)', async () => {
    call.mockResolvedValue({ ok: false, reason: 'too-far' })
    const { container } = render(<ChaserChase code="ABC234" view={chaser()} refresh={() => {}} />)
    await scan('KEJAR:TAG:07')
    expect(container.querySelector('.scan-oops img')).not.toBeNull()
    expect(screen.getByRole('alert')).toHaveTextContent('Too far. Get within 50 m.')
    fireEvent.click(screen.getByRole('button', { name: 'scan again' }))
    expect(container.querySelector('.scan-oops')).toBeNull()
    expect(screen.getByRole('button', { name: 'fake camera' })).toBeInTheDocument()
  })

  it('a code that is not a tag also pops the picture (scan oops)', async () => {
    const { container } = render(<ChaserChase code="ABC234" view={chaser()} refresh={() => {}} />)
    await scan('KEJAR:JAIL')
    expect(container.querySelector('.scan-oops img')).not.toBeNull()
  })

  it('a good catch pops no picture (scan oops)', async () => {
    call.mockResolvedValue({ ok: true, flagged: false, runnerId: 'r1', label: '#07 Aina' })
    const { container } = render(<ChaserChase code="ABC234" view={chaser()} refresh={() => {}} />)
    await scan('KEJAR:TAG:07')
    expect(container.querySelector('.scan-oops')).toBeNull()
  })

  it('Scan tag with a station code claims', async () => {
    call.mockResolvedValue({ ok: true, kind: 'flare' })
    render(<ChaserChase code="ABC234" view={chaser()} refresh={() => {}} />)
    await scan('KEJAR:STATION:1')
    expect(call).toHaveBeenCalledWith('claim', { code: 'ABC234', token: 't1', qr: 'KEJAR:STATION:1' })
    expect(screen.getByText('Got Mat Rempit ✓')).toBeInTheDocument()
  })

  it('shows SNAPSHOT TAKEN while snapshotted, promising nothing about how long', () => {
    const { rerender } = render(<ChaserChase code="ABC234" view={{ ...chaser(), snapshotted: true }} refresh={() => {}} />)
    const pill = screen.getByText('Snapshot taken')
    expect(pill).toHaveClass('comic-title')
    expect(document.body.textContent).not.toMatch(/until|next alert/i)
    rerender(<ChaserChase code="ABC234" view={chaser()} refresh={() => {}} />)
    expect(screen.queryByText('Snapshot taken')).toBeNull()
  })

  it('the chaser map draws no ? zone (the Tupperware side quest replaced it)', () => {
    render(<ChaserChase code="ABC234" view={chaser()} refresh={() => {}} />)
    expect(mapProps.last).not.toHaveProperty('legendaryZone')
  })

  it('Scan tag with the Penjara code says so and calls nothing', async () => {
    render(<ChaserChase code="ABC234" view={chaser()} refresh={() => {}} />)
    await scan('KEJAR:JAIL')
    expect(call).not.toHaveBeenCalled()
    expect(screen.getByText("That's not a tag or station code")).toBeInTheDocument()
  })
})

describe('catchMessage', () => {
  it('asks the chaser to turn on location when they have no fix', () => {
    expect(catchMessage('KEJAR:TAG:07', { ok: false, reason: 'no-location' })).toBe('Turn on location to catch')
  })
  it('names the tag on success', () => {
    expect(catchMessage('KEJAR:TAG:07', { ok: true, flagged: false, runnerId: 'r1' })).toBe('Caught #07 ✓ Hand the tag back.')
  })
  it('refuses an implausible catch with the exact copy', () => {
    expect(catchMessage('KEJAR:TAG:07', { ok: false, reason: 'implausible' })).toBe("Can't confirm that one. Get closer and try again.")
  })
  it('explains a shielded catch, naming the runner', () => {
    expect(catchMessage('KEJAR:TAG:07', { ok: false, reason: 'shielded', name: 'Aina' })).toBe("Durian! You can't catch Aina again. Hand the tag back.")
  })
  it('puts a name in the message as typed, even one with replacement patterns like $& in it', () => {
    expect(catchMessage('KEJAR:TAG:07', { ok: false, reason: 'durian-locked', name: 'A$&B$1' })).toBe("Durian! You can't catch A$&B$1 again this game.")
  })
  it('explains a Durian lock on a later scan', () => {
    expect(catchMessage('KEJAR:TAG:07', { ok: false, reason: 'durian-locked', name: 'Aina' })).toBe("Durian! You can't catch Aina again this game.")
  })
  it('explains the 15 s head start', () => {
    expect(catchMessage('KEJAR:TAG:07', { ok: false, reason: 'durian-head-start', name: 'Aina' })).toBe('Durian! Aina gets a 15 s head start.')
  })
  it('a runner just freed from Penjara: the head start left, in whole seconds rounded up', () => {
    expect(catchMessage('KEJAR:TAG:07', { ok: false, reason: 'head-start', leftMs: 5_200 })).toBe('Just freed: 6 s head start.')
    expect(catchMessage('KEJAR:TAG:07', { ok: false, reason: 'head-start' })).toBe('Just freed: 1 s head start.')
  })
  it('Super Ring: the catch that fires it, the lock after, and house arrest', () => {
    expect(catchMessage('KEJAR:TAG:07', { ok: false, reason: 'ring', name: 'Aina' })).toBe("Super Ring! You can't catch Aina again. Hand the tag back.")
    expect(catchMessage('KEJAR:TAG:07', { ok: false, reason: 'ring-locked', name: 'Aina' })).toBe("Super Ring! You can't catch Aina again this game.")
    expect(catchMessage('KEJAR:TAG:07', { ok: false, reason: 'arrest', name: 'Aina' })).toBe("House arrest. Can't catch them right now.")
  })
})

describe('ChaserChase Luar Garisan', () => {
  it('a disqualified chaser sees a banner', () => {
    const v = chaser()
    render(<ChaserChase code="ABC234" view={{ ...v, me: { ...v.me, disqualified_at: '2026-10-25T09:10:00.000Z' } }} refresh={() => {}} />)
    expect(screen.getByRole('alert')).toHaveTextContent("Luar Garisan: your catches don't count this round, boss.")
  })

  it('a warned chaser sees the warning banner', () => {
    render(<ChaserChase code="ABC234" view={{ ...chaser(), outWarned: true }} refresh={() => {}} />)
    expect(screen.getByRole('alert', { name: 'Outside the play area' })).toHaveTextContent('Balik!30 s to get back in')
  })

  it('a free chaser sees no banner', () => {
    render(<ChaserChase code="ABC234" view={chaser()} refresh={() => {}} />)
    expect(screen.queryByRole('alert')).toBeNull()
  })

  it.each([
    ['disqualified', "You're Luar Garisan lah, so that catch doesn't count."],
    ['already-out', 'Aiyo, that runner is already out of this round.'],
  ])('a catch refused with %s says so', async (reason, line) => {
    call.mockResolvedValue({ ok: false, reason })
    render(<ChaserChase code="ABC234" view={chaser()} refresh={() => {}} />)
    await scan('KEJAR:TAG:07')
    expect(screen.getByText(line)).toBeInTheDocument()
  })

  it('a claim refused with disqualified says no power-ups', async () => {
    call.mockResolvedValue({ ok: false, reason: 'disqualified' })
    render(<ChaserChase code="ABC234" view={chaser()} refresh={() => {}} />)
    await scan('KEJAR:STATION:1')
    expect(screen.getByText("You're Luar Garisan, so no power-ups this round.")).toBeInTheDocument()
  })
})

describe('ChaserChase: a rescue at Penjara (rules §9a)', () => {
  const rescueLine = { at: new Date(99_000).toISOString(), text: 'Rescue starting at Penjara!', means: 'Go! Catch them before 20 s.', act: true, label: 'RESCUE' }
  afterEach(() => vi.restoreAllMocks())
  it('shows both chaser lines in the feed under the bell', () => {
    render(<ChaserChase code="ABC234" view={{ ...chaser(), feed: [rescueLine], rescue: { by: 'r3', byName: 'Wei', heldMs: 13_000, holdSince: 100_000, resetAt: null } }} refresh={() => {}} />)
    fireEvent.click(screen.getByRole('button', { name: /^Feed:/ }))
    const sheet = screen.getByRole('dialog', { name: 'Feed' })
    expect(sheet).toHaveTextContent('Rescue starting at Penjara!')
    expect(sheet).toHaveTextContent('Go! Catch them before 20 s.')
  })
  it('buzzes once when a rescue starts, and not again for the same one', () => {
    const vibrate = vi.fn()
    Object.defineProperty(navigator, 'vibrate', { value: vibrate, configurable: true })
    const { rerender } = render(<ChaserChase code="ABC234" view={chaser()} refresh={() => {}} />)
    expect(vibrate).not.toHaveBeenCalled()
    const live = { ...chaser(), feed: [rescueLine], rescue: { by: 'r3', byName: 'Wei', heldMs: 13_000, holdSince: 100_000, resetAt: null } }
    rerender(<ChaserChase code="ABC234" view={live} refresh={() => {}} />)
    rerender(<ChaserChase code="ABC234" view={{ ...live, now: 101_000 }} refresh={() => {}} />)
    // The ticker adds its own short buzz for a line that needs you; the rescue's own pattern comes once.
    expect(vibrate.mock.calls.filter((c) => JSON.stringify(c[0]) === '[200,100,200]')).toHaveLength(1)
  })
})

describe('ChaserChase: 5 minutes left (rules §2.7)', () => {
  it('turns the clock lime once the warning has fired, and not before', () => {
    const { rerender } = render(<ChaserChase code="ABC234" view={chaser()} refresh={() => {}} />)
    expect(document.querySelector('.chase-clock .mono')).not.toHaveClass('clock-lime')
    rerender(<ChaserChase code="ABC234" view={{ ...chaser(), fiveLeft: true }} refresh={() => {}} />)
    expect(document.querySelector('.chase-clock .mono')).toHaveClass('clock-lime')
  })
})

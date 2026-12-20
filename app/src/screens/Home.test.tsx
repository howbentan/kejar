import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { testView } from './testView'

const api = vi.hoisted(() => {
  class ApiError extends Error {
    status: number
    constructor(status: number, message: string) {
      super(message)
      this.status = status
    }
  }
  return { call: vi.fn(), ApiError }
})
vi.mock('../game/api', () => api)
// The camera scanner, replaced by a button that "scans" whatever the test sets.
const scan = vi.hoisted(() => ({ text: '', handlers: new Set<unknown>() }))
vi.mock('../game/Scanner', () => ({
  default: ({ onResult, onCancel }: { onResult: (t: string) => void; onCancel: () => void }) => {
    // The real scanner restarts the camera whenever onResult changes, so the test notes every one it is given.
    scan.handlers.add(onResult)
    return (
    <div>
      <button onClick={() => onResult(scan.text)}>fake scan</button>
      <button onClick={onCancel}>cancel</button>
    </div>
    )
  },
}))
import { saveLastGame } from '../game/lastGame'
import { saveOrganiserSession } from '../game/organiserSession'
import { saveSession } from '../game/session'
import Home from './Home'
import { BURST_MS, BURST_PHRASES } from './homeBurst'
import { joinCodeFrom } from './HomeJoin'

const assign = vi.fn()

beforeEach(() => {
  api.call.mockReset()
  api.call.mockRejectedValue(new api.ApiError(500, 'offline'))
  assign.mockClear()
  localStorage.clear()
  sessionStorage.clear()
  vi.stubGlobal('location', { ...window.location, assign })
})
afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
})

describe('Home', () => {
  it('shows the logo, join game, create game and a link to what is kejar, and no old tagline', () => {
    render(<Home />)
    expect(screen.getByTestId('hl')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'join' })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'create' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'if dk how to play click here :)' })).toBeNull()
    expect(screen.getByRole('link', { name: 'what is kejar?' })).toHaveAttribute('href', '/what')
    expect(screen.queryByText(/refereed/i)).toBeNull()
  })

  it('still shows the buttons when the browser blocks storage', () => {
    const real = Object.getOwnPropertyDescriptor(window, 'localStorage')!
    Object.defineProperty(window, 'localStorage', {
      configurable: true,
      get() {
        throw new DOMException('blocked', 'SecurityError')
      },
    })
    try {
      render(<Home />)
      expect(screen.getByRole('button', { name: 'join' })).toBeInTheDocument()
      expect(screen.queryByRole('link', { name: /reconnect/ })).toBeNull()
    } finally {
      Object.defineProperty(window, 'localStorage', real)
    }
  })

  it('a fresh open plays the opening: lime with the logo in black, then home', () => {
    render(<Home />)
    // Without a measured screen (jsdom) the j arrives at once, so the opening hands over straight away.
    expect(sessionStorage.getItem('kejar.opened')).toBe('1')
    expect(screen.getByRole('button', { name: 'join' })).toBeInTheDocument()
  })

  it('once opened this visit, home starts straight away with the j running', () => {
    sessionStorage.setItem('kejar.opened', '1')
    render(<Home />)
    expect(screen.getByRole('main')).not.toHaveClass('opening')
    // The logo sits on the volt comic panel now, so it's drawn in black (inverted) all the time.
    expect(screen.getByTestId('hl')).toHaveClass('inverted')
    expect(screen.getByTestId('hl')).toHaveClass('tappable')
  })

  it('the first screen is a volt comic panel: the tagline, three stickers and a kena kejar! burst', () => {
    sessionStorage.setItem('kejar.opened', '1')
    render(<Home />)
    expect(screen.getByText('a chase game for the whole park')).toBeInTheDocument()
    const panel = screen.getByTestId('hl').closest('.home-panel') as HTMLElement
    for (const name of ['Durian', 'Toyol', 'Dato Seri']) expect(panel.querySelector(`[aria-label="${name}"]`)).not.toBeNull()
    expect(screen.getByText('kena kejar!')).toBeInTheDocument()
    expect(screen.getByTestId('hl').closest('.home-panel')).not.toBeNull()
    expect(screen.getByRole('link', { name: 'what is kejar?' })).toBeInTheDocument()
  })

  it('has no reconnect without a last game', () => {
    render(<Home />)
    expect(screen.queryByRole('link', { name: /reconnect/ })).toBeNull()
  })

  it('reconnect goes to the game for a recent player game', () => {
    saveSession(localStorage, 'ABC234', { token: 't' })
    render(<Home />)
    expect(screen.getByRole('link', { name: /reconnect/ })).toHaveAttribute('href', '/g/ABC234')
  })

  it('reconnect goes to the lobby for a recent organiser game', () => {
    saveOrganiserSession(localStorage, { organiserToken: 'o', name: 'Owner' })
    saveLastGame(localStorage, 'ABC234', 'organiser')
    render(<Home />)
    expect(screen.getByRole('link', { name: /reconnect/ })).toHaveAttribute('href', '/host/ABC234')
  })

  it('create game links to /host/new', () => {
    render(<Home />)
    expect(screen.getByRole('link', { name: 'create' })).toHaveAttribute('href', '/host/new')
  })

  it('the buttons sit outside the logo, so a tap on them never makes the j jump', () => {
    render(<Home />)
    const toy = screen.getByTestId('hl')
    expect(toy).not.toContainElement(screen.getByRole('button', { name: 'join' }))
    expect(toy).not.toContainElement(screen.getByRole('link', { name: 'create' }))
    expect(toy).not.toContainElement(screen.getByRole('link', { name: 'create' }))
  })

  it('the panel, tip and buttons fill the first screen together, with the showcase after them', () => {
    render(<Home />)
    const first = document.querySelector('.home-first') as HTMLElement
    expect(first).not.toBeNull()
    expect(first.querySelector('.home-panel')).not.toBeNull()
    expect(first.querySelector('.home-actions')).not.toBeNull()
    const fs = require('node:fs') as typeof import('node:fs')
    expect(fs.readFileSync('src/styles/tokens.css', 'utf8')).toMatch(/\.home-first \{[^}]*min-height: calc\(100dvh/)
  })

  it('the showcase lives on its own page now, not under the buttons', () => {
    render(<Home />)
    expect(screen.queryByText('this is your game')).toBeNull()
  })

  it('the panel has marker doodles and a small j wandering round it, and the tip sits under the burst', () => {
    sessionStorage.setItem('kejar.opened', '1')
    render(<Home />)
    const panel = screen.getByTestId('hl').closest('.home-panel') as HTMLElement
    expect(panel.querySelector('[data-testid="home-marks"]')).not.toBeNull()
    expect(panel.querySelector('[data-testid="home-wander"] .home-j')).not.toBeNull()
    expect(screen.getByText('run!')).toBeInTheDocument()
    const fs = require('node:fs') as typeof import('node:fs')
    const css = fs.readFileSync('src/styles/tokens.css', 'utf8')
    // The bubble sits centred under the burst; and nothing moves with reduced motion on.
    expect(css).toMatch(/\.home-play > \.home-bubble \{[^}]*left: 50%[^}]*translateX\(-50%\)/)
    expect(css).toContain('.home-wander, .home-j, .home-stickers > *, .home-pow { animation: none; }')
  })

  it('the tip bubble sits over the burst, covering its bottom spikes', () => {
    const fs = require('node:fs') as typeof import('node:fs')
    const css = fs.readFileSync('src/styles/tokens.css', 'utf8')
    expect(css).not.toContain('.home-tail')
    expect(css).toMatch(/\.home-play > \.home-panel \{ bottom: 98px; \}/)
  })

  it('the burst hovers and shouts a different phrase every few seconds', () => {
    vi.useFakeTimers()
    try {
      sessionStorage.setItem('kejar.opened', '1')
      render(<Home />)
      const pow = document.querySelector('.home-pow span') as HTMLElement
      expect(pow).toHaveTextContent('kena kejar!')
      const seen = new Set<string>()
      for (let i = 0; i < BURST_PHRASES.length; i++) {
        act(() => vi.advanceTimersByTime(BURST_MS))
        seen.add((document.querySelector('.home-pow span') as HTMLElement).textContent!)
      }
      for (const p of ['kejar or kasi dikejar', 'not a scram dupe', 'totally vibe-coded :)']) expect(seen).toContain(p)
    } finally {
      vi.useRealTimers()
    }
    const fs = require('node:fs') as typeof import('node:fs')
    expect(fs.readFileSync('src/styles/tokens.css', 'utf8')).toMatch(/@keyframes home-hover \{[^}]*translate/)
  })

  it('the kena kejar! burst is drawn bigger', () => {
    const fs = require('node:fs') as typeof import('node:fs')
    const width = Number(/\.home-pow \{[^}]*width: (\d+)px/.exec(fs.readFileSync('src/styles/tokens.css', 'utf8'))![1])
    expect(width).toBeGreaterThanOrEqual(160)
  })

  it('join game opens the join step and back returns', () => {
    render(<Home />)
    fireEvent.click(screen.getByRole('button', { name: 'join' }))
    expect(screen.getByRole('heading', { name: 'code?' })).toBeInTheDocument()
    expect(screen.queryByRole('link', { name: 'create' })).toBeNull()
    // Scanning lives on home's green camera button only; the join step is just the code box.
    expect(screen.queryByRole('button', { name: 'scan qr' })).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'back' }))
    expect(screen.getByRole('button', { name: 'join' })).toBeInTheDocument()
  })

  it('the code step slides in, and back slides home back in from the other side; the first home draw stays still', () => {
    const { container } = render(<Home />)
    expect(container.querySelector('.step-in, .step-back')).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'join' }))
    expect(screen.getByLabelText(/game code/i).closest('.step-in')).not.toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'back' }))
    expect(screen.getByRole('button', { name: 'join' }).closest('.step-back')).not.toBeNull()
  })

  const openJoin = () => {
    render(<Home />)
    fireEvent.click(screen.getByRole('button', { name: 'join' }))
  }

  it('joins when Enter is pressed in the code box', () => {
    openJoin()
    const box = screen.getByLabelText(/game code/i)
    fireEvent.change(box, { target: { value: 'abc234' } })
    fireEvent.submit(box)
    expect(assign).toHaveBeenCalledWith('/join/ABC234')
  })

  it('does nothing on Enter until the code is 6 characters', () => {
    openJoin()
    const box = screen.getByLabelText(/game code/i)
    fireEvent.change(box, { target: { value: 'abc' } })
    fireEvent.submit(box)
    expect(assign).not.toHaveBeenCalled()
    expect(screen.getByRole('button', { name: 'join' })).toBeDisabled()
  })

  it.each([' ABC234 ', 'abc 234', 'ABC-234', 'https://x.app/join/abc234'])('a pasted %j still joins as ABC234', (pasted) => {
    openJoin()
    const box = screen.getByLabelText(/game code/i)
    fireEvent.change(box, { target: { value: pasted } })
    fireEvent.click(screen.getByRole('button', { name: 'join' }))
    expect(assign).toHaveBeenCalledWith('/join/ABC234')
  })

  it('the box has no 6-character cap: a phone cuts a pasted " ABC234" to " ABC23" before any trimming', () => {
    openJoin()
    expect(screen.getByLabelText(/game code/i)).not.toHaveAttribute('maxlength')
  })

  it('still joins from the join button', () => {
    openJoin()
    fireEvent.change(screen.getByLabelText(/game code/i), { target: { value: 'ABC234' } })
    fireEvent.click(screen.getByRole('button', { name: 'join' }))
    expect(assign).toHaveBeenCalledWith('/join/ABC234')
  })

  it('joinCodeFrom accepts a join link or a bare code and rejects others', () => {
    expect(joinCodeFrom('https://x.app/join/abc234')).toBe('ABC234')
    expect(joinCodeFrom('abc234')).toBe('ABC234')
    expect(joinCodeFrom('https://x.app/g/ABC234')).toBeNull()
    expect(joinCodeFrom('hello')).toBeNull()
  })
})

describe('home upgrades', () => {
  const opened = () => sessionStorage.setItem('kejar.opened', '1')

  it('the camera button opens the scanner and a good scan joins', () => {
    opened()
    render(<Home />)
    fireEvent.click(screen.getByRole('button', { name: 'scan qr' }))
    scan.text = 'https://x.app/join/abc234'
    fireEvent.click(screen.getByRole('button', { name: 'fake scan' }))
    expect(assign).toHaveBeenCalledWith('/join/ABC234')
  })

  it('the burst changing its phrase does not restart the camera', () => {
    vi.useFakeTimers()
    try {
      sessionStorage.setItem('kejar.opened', '1')
      render(<Home />)
      fireEvent.click(screen.getByRole('button', { name: 'scan qr' }))
      scan.handlers.clear()
      for (let i = 0; i < 3; i++) act(() => vi.advanceTimersByTime(BURST_MS))
      expect(scan.handlers.size).toBeLessThanOrEqual(1)
    } finally {
      vi.useRealTimers()
    }
  })

  it('a bad scan says so and closes the scanner', () => {
    opened()
    render(<Home />)
    fireEvent.click(screen.getByRole('button', { name: 'scan qr' }))
    scan.text = 'hello'
    fireEvent.click(screen.getByRole('button', { name: 'fake scan' }))
    expect(screen.getByText('That QR is not a kejar game.')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'fake scan' })).toBeNull()
  })

  it('a tip shows under the logo and tapping it shows another, without making the j jump', () => {
    opened()
    const vibrate = vi.fn()
    vi.stubGlobal('navigator', { ...navigator, vibrate })
    vi.spyOn(Math, 'random').mockReturnValue(0)
    render(<Home />)
    const tip = screen.getByRole('button', { name: /^TIP/ })
    expect(tip).toHaveClass('home-bubble')
    const first = tip.textContent
    fireEvent.pointerDown(tip)
    fireEvent.click(tip)
    expect(screen.getByRole('button', { name: /^TIP/ }).textContent).not.toBe(first)
    expect(vibrate).not.toHaveBeenCalled()
    vi.restoreAllMocks()
  })

  it('with a lobby game that has a start time, the countdown shows instead of the tip', async () => {
    opened()
    saveSession(localStorage, 'ABC234', { token: 't' })
    const now = Date.now()
    api.call.mockResolvedValue(testView({ phase: 'lobby', now, settings: { ...testView().settings, startsAt: new Date(now + 270_000).toISOString() } }))
    render(<Home />)
    await act(async () => {})
    expect(screen.getByText('GAME ABC234 STARTS IN')).toBeInTheDocument()
    expect(screen.getByRole('img', { name: '4:30' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /^TIP/ })).toBeNull()
  })

  it('at the start time it reads starting soon', async () => {
    opened()
    saveSession(localStorage, 'ABC234', { token: 't' })
    const now = Date.now()
    api.call.mockResolvedValue(testView({ phase: 'lobby', now, settings: { ...testView().settings, startsAt: new Date(now).toISOString() } }))
    render(<Home />)
    await act(async () => {})
    expect(screen.getByText('starting soon')).toBeInTheDocument()
  })
})


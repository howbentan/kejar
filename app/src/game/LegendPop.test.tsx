import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { penjaraLockedLine } from '../../shared/hijau.js'

const call = vi.fn()
vi.mock('./api', () => ({ call: (...a: unknown[]) => call(...a), ApiError: class extends Error {} }))
vi.mock('./session', () => ({ loadSession: () => ({ token: 'tok' }) }))

import LegendPop from './LegendPop'

const settle = (over: object = {}) => ({ code: 'ABC234', meId: 'me', inside: 2, ...over })

describe('LegendPop: Dato Seri settles from anywhere (design 2026-12-11)', () => {
  beforeEach(() => call.mockReset())
  afterEach(cleanup)

  it('settle now is enabled when someone is inside', () => {
    render(<LegendPop kind="dato" onClose={() => {}} settle={settle()} />)
    expect(screen.getByRole('button', { name: 'settle now' })).toBeEnabled()
  })

  it('settle now is dark with nobody inside', () => {
    render(<LegendPop kind="dato" onClose={() => {}} settle={settle({ inside: 0 })} />)
    expect(screen.getByRole('button', { name: 'nobody in penjara' })).toBeDisabled()
  })

  it('says why settle is dark: PKP, paused, or before the chase (fix 2026-12-11)', () => {
    const { rerender } = render(<LegendPop kind="dato" onClose={() => {}} settle={settle({ inside: 0, blocked: 'pkp' })} />)
    expect(screen.getByRole('button', { name: 'penjara closed (pkp)' })).toBeDisabled()
    rerender(<LegendPop kind="dato" onClose={() => {}} settle={settle({ inside: 0, blocked: 'paused' })} />)
    expect(screen.getByRole('button', { name: 'game paused' })).toBeDisabled()
    rerender(<LegendPop kind="dato" onClose={() => {}} settle={settle({ inside: 0, blocked: 'not-yet' })} />)
    expect(screen.getByRole('button', { name: 'works once the chase starts' })).toBeDisabled()
  })

  it('a lost reply, then a second tap that finds the card gone, says it settled (fix 2026-12-11)', async () => {
    call.mockRejectedValueOnce(new Error('No signal')).mockResolvedValueOnce({ ok: false, reason: 'no-dato' })
    render(<LegendPop kind="dato" onClose={() => {}} settle={settle()} />)
    fireEvent.click(screen.getByRole('button', { name: 'settle now' }))
    await screen.findByText('No signal')
    fireEvent.click(screen.getByRole('button', { name: 'settle now' }))
    await screen.findByText('Settled! Everyone in Penjara walks free.')
    expect(screen.queryByText('You don’t have it any more')).toBeNull()
  })

  it('without a lost reply first, a gone card still says so', async () => {
    call.mockResolvedValue({ ok: false, reason: 'no-dato' })
    render(<LegendPop kind="dato" onClose={() => {}} settle={settle()} />)
    fireEvent.click(screen.getByRole('button', { name: 'settle now' }))
    await screen.findByText('You don’t have it any more')
  })

  it('tapping settle now calls settle with no qr or location', async () => {
    call.mockResolvedValue({ ok: true, freedIds: ['a', 'b'] })
    render(<LegendPop kind="dato" onClose={() => {}} settle={settle()} />)
    fireEvent.click(screen.getByRole('button', { name: 'settle now' }))
    await screen.findByText('Settled! 2 Dikejar freed.')
    expect(call).toHaveBeenCalledWith('settle', { code: 'ABC234', token: 'tok' })
  })

  it('a jailed holder fires onFreedSelf', async () => {
    call.mockResolvedValue({ ok: true, freedIds: ['me', 'b'] })
    const onFreedSelf = vi.fn()
    render(<LegendPop kind="dato" onClose={() => {}} settle={settle({ onFreedSelf })} />)
    fireEvent.click(screen.getByRole('button', { name: 'settle now' }))
    await vi.waitFor(() => expect(onFreedSelf).toHaveBeenCalledTimes(1))
  })

  it.each([
    [{ ok: false, reason: 'nobody-jailed' }, 'Nobody in Penjara'],
    [{ ok: false, reason: 'penjara-locked', lockedMs: 90_000 }, penjaraLockedLine(90_000)],
    [{ ok: false, reason: 'penjara-closed' }, 'Penjara is closed (PKP)'],
    [{ ok: false, reason: 'paused' }, 'Game is paused'],
  ])('refusals read in words: %o', async (res, words) => {
    call.mockResolvedValue(res)
    render(<LegendPop kind="dato" onClose={() => {}} settle={settle()} />)
    fireEvent.click(screen.getByRole('button', { name: 'settle now' }))
    expect(await screen.findByText(words)).toBeInTheDocument()
  })

  it('shows the two new steps', () => {
    render(<LegendPop kind="dato" onClose={() => {}} settle={settle()} />)
    expect(screen.getByText('tap settle')).toBeInTheDocument()
    expect(screen.getByText('everyone in penjara walks free')).toBeInTheDocument()
  })

  it('super ring has no button but close', () => {
    render(<LegendPop kind="ring" onClose={() => {}} />)
    expect(screen.getAllByRole('button').map((b) => b.getAttribute('aria-label') ?? b.textContent)).toEqual(['Close'])
  })
})

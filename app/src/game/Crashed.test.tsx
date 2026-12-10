import { fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { CrashGuard } from './Crashed'

function Boom(): never {
  throw new Error('render failed')
}

describe('CrashGuard', () => {
  afterEach(() => vi.restoreAllMocks())

  it('shows its children when nothing breaks', () => {
    render(
      <CrashGuard>
        <p>the game</p>
      </CrashGuard>,
    )
    expect(screen.getByText('the game')).toBeInTheDocument()
  })

  // Before: any render error left the phone on a blank black screen with no way back but closing the tab.
  it('a screen that breaks shows a way back, not a blank page', () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    const reload = vi.fn()
    render(
      <CrashGuard reload={reload}>
        <Boom />
      </CrashGuard>,
    )
    expect(screen.getByRole('heading', { name: 'This screen broke' })).toBeInTheDocument()
    expect(screen.getByText(/You're still in the game/)).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Reload' }))
    expect(reload).toHaveBeenCalledOnce()
  })
})

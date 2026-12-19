import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'

vi.mock('qr-scanner', () => ({
  default: class {
    start = () => Promise.reject(new Error('no camera'))
    stop() {}
    destroy() {}
  },
}))

import Scanner from './Scanner'

afterEach(cleanup)

describe('Scanner number fallback', () => {
  it("the keyboard's Go key uses a typed number when there is one meaning", () => {
    const onNumber = vi.fn()
    render(<Scanner onResult={vi.fn()} onCancel={vi.fn()} numberFallback={{ label: 'Or type the tag number', onNumber }} />)
    const box = screen.getByPlaceholderText('Or type the tag number')
    fireEvent.change(box, { target: { value: '4' } })
    fireEvent.keyDown(box, { key: 'Enter' })
    expect(onNumber).toHaveBeenCalledWith(4)
  })

  it('the Go key does nothing when the number could mean a tag or a station', () => {
    const tag = vi.fn()
    const station = vi.fn()
    render(
      <Scanner
        onResult={vi.fn()}
        onCancel={vi.fn()}
        numberFallback={{ label: 'Or type the number', onNumber: tag, buttons: [{ label: 'Tag', onNumber: tag }, { label: 'Station', onNumber: station }] }}
      />,
    )
    const box = screen.getByPlaceholderText('Or type the number')
    fireEvent.change(box, { target: { value: '4' } })
    fireEvent.keyDown(box, { key: 'Enter' })
    expect(tag).not.toHaveBeenCalled()
    expect(station).not.toHaveBeenCalled()
  })
})

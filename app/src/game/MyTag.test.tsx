import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'

const encoded: string[] = []
vi.mock('./qr', () => ({ qrDataUrl: async (t: string) => (encoded.push(t), `data:${t}`) }))

import MyTag from './MyTag'

afterEach(cleanup)

// The phone tag (owner, 2026-12-14): a backup for a Dikejar with no printed tag. Its QR is the printed tag's own
// code, so the Kejar's normal scan catches with it.
describe('MyTag', () => {
  it('shows nothing until the tag is linked', () => {
    const { container } = render(<MyTag tagId={null} />)
    expect(container).toBeEmptyDOMElement()
  })

  it('a my tag chip opens the full-screen tag with the printed QR code and number', async () => {
    render(<MyTag tagId={7} />)
    expect(screen.queryByRole('dialog')).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'my tag' }))
    const dialog = screen.getByRole('dialog', { name: 'My tag #07' })
    expect(dialog).toHaveTextContent('#07')
    // Just the tag (owner, 2026-12-14): no stamp, no captions.
    expect(dialog).not.toHaveTextContent('kena!')
    expect(dialog).not.toHaveTextContent('show the kejar.')
    await waitFor(() => expect(screen.getByAltText('Tag #07 QR code')).toHaveAttribute('src', 'data:KEJAR:TAG:07'))
    expect(encoded).toContain('KEJAR:TAG:07')
  })

  it('close takes it away again', () => {
    render(<MyTag tagId={7} />)
    fireEvent.click(screen.getByRole('button', { name: 'my tag' }))
    fireEvent.click(screen.getByRole('button', { name: 'close' }))
    expect(screen.queryByRole('dialog')).toBeNull()
  })
})

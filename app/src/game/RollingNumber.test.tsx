import { cleanup, render } from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'
import RollingNumber from './RollingNumber'

afterEach(cleanup)

describe('RollingNumber', () => {
  it('shows the number still on first draw, and rolls the new one in when it changes', () => {
    const { container, rerender } = render(<RollingNumber value={3} />)
    expect(container.textContent).toBe('3')
    expect(container.querySelector('.roll-in')).toBeNull()
    rerender(<RollingNumber value={4} />)
    expect(container.textContent).toBe('4')
    expect(container.querySelector('.roll-in')).not.toBeNull()
  })

  it('a count going down rolls the other way', () => {
    const { container, rerender } = render(<RollingNumber value={4} />)
    rerender(<RollingNumber value={3} />)
    expect(container.querySelector('.roll-in.down')).not.toBeNull()
  })
})

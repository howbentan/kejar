import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { Feed } from './RunnerChase'
import type { View } from '../../shared/views'

describe('the Penjara and marshal feed', () => {
  it('is headed by a comic caption tab, like every other label (playtest 2026-12-14)', () => {
    const view = { feed: [{ at: '2026-12-14T10:00:00Z', text: 'Ben caught #01.', means: null, act: false, label: null, kind: 'caught', who: null, mine: false }] } as unknown as View
    render(<Feed view={view} />)
    expect(screen.getByText('Feed').className).toContain('cap')
  })
})

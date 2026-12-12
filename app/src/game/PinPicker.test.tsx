import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'

const map = vi.hoisted(() => ({ onCentre: null as null | ((c: { lat: number; lng: number }) => void) }))
vi.mock('./Map', () => ({
  default: (p: { onCentre?: (c: { lat: number; lng: number }) => void }) => {
    map.onCentre = p.onCentre ?? null
    return <div data-testid="pin-map" />
  },
}))

import PinPicker from './PinPicker'

afterEach(cleanup)

const arena = {
  id: 'a',
  name: 'Taman',
  boundary: [
    { lat: 3.0, lng: 101.0 },
    { lat: 3.0, lng: 101.01 },
    { lat: 3.01, lng: 101.01 },
    { lat: 3.01, lng: 101.0 },
  ],
  jail: { lat: 3.005, lng: 101.005 },
  start: { lat: 3.005, lng: 101.005 },
}

describe('PinPicker', () => {
  it('kunci sini! sends the map centre and the trimmed name', () => {
    const onPick = vi.fn()
    render(<PinPicker arena={arena} onPick={onPick} onCancel={() => {}} />)
    act(() => map.onCentre!({ lat: 3.02, lng: 101.0 }))
    fireEvent.change(screen.getByLabelText('Name'), { target: { value: '  Kedai Pak Abu  ' } })
    fireEvent.click(screen.getByRole('button', { name: 'kunci sini!' }))
    expect(onPick).toHaveBeenCalledWith({ lat: 3.02, lng: 101.0 }, 'Kedai Pak Abu')
  })

  it('is disabled beyond 5000 m of the park', () => {
    render(<PinPicker arena={arena} onPick={() => {}} onCancel={() => {}} />)
    act(() => map.onCentre!({ lat: 3.06, lng: 101.0 }))
    expect((screen.getByRole('button', { name: 'kunci sini!' }) as HTMLButtonElement).disabled).toBe(true)
  })
})

import { afterEach, expect, it, vi } from 'vitest'
import { call } from './api'

afterEach(() => vi.unstubAllGlobals())

it('gives up on a request after a time limit, so a weak signal cannot leave it hanging', async () => {
  const fetch = vi.fn(async () => new Response('{}'))
  vi.stubGlobal('fetch', fetch)
  await call('state', { code: 'ABC234' })
  const init = (fetch.mock.calls[0] as unknown[])[1] as RequestInit
  expect(init.signal).toBeInstanceOf(AbortSignal)
})

it('says the connection is gone when the time limit runs out', async () => {
  vi.stubGlobal('fetch', vi.fn(async () => Promise.reject(new DOMException('timed out', 'TimeoutError'))))
  await expect(call('state', {})).rejects.toMatchObject({ status: 0 })
})

it('still works on a phone without AbortSignal.timeout', async () => {
  const real = AbortSignal.timeout
  Object.defineProperty(AbortSignal, 'timeout', { configurable: true, value: undefined })
  try {
    vi.stubGlobal('fetch', vi.fn(async () => new Response('{"ok":true}')))
    await expect(call('state', {})).resolves.toEqual({ ok: true })
  } finally {
    Object.defineProperty(AbortSignal, 'timeout', { configurable: true, value: real })
  }
})

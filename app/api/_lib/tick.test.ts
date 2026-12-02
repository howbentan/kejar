// @vitest-environment node
// Lives in _lib so Vercel doesn't turn the test into a function of its own.
import type { VercelRequest, VercelResponse } from '@vercel/node'
import { afterEach, describe, expect, it, vi } from 'vitest'
import handler, { authorised } from '../tick.js'

function fakeRes() {
  const out: { status?: number; json?: unknown } = {}
  const res = {
    status(code: number) {
      out.status = code
      return res
    },
    json(body: unknown) {
      out.json = body
      return res
    },
  }
  return { res: res as unknown as VercelResponse, out }
}
const req = (method: string, authorization?: string) => ({ method, headers: authorization ? { authorization } : {} }) as unknown as VercelRequest

afterEach(() => vi.unstubAllEnvs())

describe('api/tick', () => {
  it('only accepts the exact bearer secret', () => {
    expect(authorised('Bearer s3cret', 's3cret')).toBe(true)
    expect(authorised('Bearer s3cre', 's3cret')).toBe(false)
    expect(authorised('s3cret', 's3cret')).toBe(false)
    expect(authorised(undefined, 's3cret')).toBe(false)
  })

  it('refuses everyone while TICK_SECRET is not set', async () => {
    vi.stubEnv('TICK_SECRET', '')
    const { res, out } = fakeRes()
    await handler(req('POST', 'Bearer anything'), res)
    expect(out.status).toBe(503)
  })

  it('refuses a wrong or missing secret, and anything but POST', async () => {
    vi.stubEnv('TICK_SECRET', 's3cret')
    for (const [r, status] of [
      [req('POST', 'Bearer wrong'), 401],
      [req('POST'), 401],
      [req('GET', 'Bearer s3cret'), 405],
    ] as const) {
      const { res, out } = fakeRes()
      await handler(r, res)
      expect(out.status).toBe(status)
    }
  })
})

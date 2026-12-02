import { createHash, timingSafeEqual } from 'node:crypto'
import type { VercelRequest, VercelResponse } from '@vercel/node'
import { tick } from './_lib/actions.js'
import { serverCtx } from './_lib/server.js'

/** True when `given` is `Bearer <secret>`, compared in constant time (hashed first, so lengths never leak). */
export function authorised(given: string | undefined, secret: string): boolean {
  const h = (s: string) => createHash('sha256').update(s).digest()
  return timingSafeEqual(h(given ?? ''), h(`Bearer ${secret}`))
}

/**
 * POST /api/tick — the game's own clock (owner, 2026-12-02). Supabase's pg_cron calls it every 10 s while a game is in
 * play (migration 0030), so a game moves on with every phone asleep. Only a caller with TICK_SECRET may run it; with
 * no secret set it refuses everyone, so it can never be opened up by accident.
 */
export default async function handler(req: VercelRequest, res: VercelResponse) {
  if (req.method !== 'POST') return res.status(405).json({ error: 'POST only' })
  const secret = process.env.TICK_SECRET
  if (!secret) return res.status(503).json({ error: 'Tick not set up' })
  const auth = req.headers.authorization
  if (!authorised(Array.isArray(auth) ? auth[0] : auth, secret)) return res.status(401).json({ error: 'Unauthorised' })
  try {
    return res.status(200).json(await tick(serverCtx(Date.now(), 'api/tick')))
  } catch (e) {
    console.error('[api/tick]', e)
    return res.status(500).json({ error: 'Tick failed' })
  }
}

import { FAIL_LIMIT_PER_MIN, limitKeys, LIMIT_WINDOW_MS } from './limits.js'
import { ActionError, actions, type ActionName, type Ctx } from './actions.js'

export interface HandleDeps {
  ctx: Omit<Ctx, 'now'> & { now: number }
  ip: string | null
}

export interface HandleResult {
  status: number
  json: unknown
}

const TOO_MANY: HandleResult = { status: 429, json: { error: 'Too many taps. Wait a moment.' } }

/**
 * IPs past their wrong guesses, until when (this server instance only). Checked before any action runs, so a stream of
 * made-up tokens stops costing a database read each once the limit is hit.
 */
const held = new Map<string, number>()

/** Runs one POST /api/game body (a string or an already-parsed value) and says what to answer. */
export async function handle(raw: unknown, deps: HandleDeps): Promise<HandleResult> {
  let name = ''
  try {
    const body: unknown = typeof raw === 'string' ? JSON.parse(raw || '{}') : (raw === undefined ? {} : raw)
    if (typeof body !== 'object' || body === null || Array.isArray(body)) {
      return { status: 400, json: { error: 'Bad request' } }
    }
    const fields = body as Record<string, unknown>
    if (typeof fields.action !== 'string' || !Object.hasOwn(actions, fields.action)) {
      return { status: 400, json: { error: 'Unknown action' } }
    }
    name = fields.action
    if (deps.ip && held.has(deps.ip)) {
      if (held.get(deps.ip)! > deps.ctx.now) return TOO_MANY
      held.delete(deps.ip) // its minute is up: forget it, so the list doesn't grow
    }
    try {
      for (const { key, limit } of limitKeys(name, fields, deps.ip)) {
        if (!(await deps.ctx.store.hitRateLimit(key, LIMIT_WINDOW_MS, limit))) return TOO_MANY
      }
    } catch (e) {
      console.error('[api/game]', name, 'rate limit check failed, running the action anyway', e)
    }
    const result = await actions[name as ActionName](deps.ctx, fields)
    return { status: 200, json: result }
  } catch (e) {
    if (e instanceof ActionError) {
      // 410 too: a made-up token at a cancelled or cleared game is a guess like any other (run 2, lead 8).
      if ([401, 403, 404, 410].includes(e.status)) {
        try {
          if (!(await deps.ctx.store.hitRateLimit(`fail:${deps.ip ?? 'unknown'}`, LIMIT_WINDOW_MS, FAIL_LIMIT_PER_MIN))) {
            if (deps.ip) held.set(deps.ip, deps.ctx.now + LIMIT_WINDOW_MS)
            return TOO_MANY
          }
        } catch (err) {
          console.error('[api/game]', name, 'failed-guess check failed, answering as normal', err)
        }
      }
      return { status: e.status, json: { error: e.message } }
    }
    if (e instanceof SyntaxError && !name) return { status: 400, json: { error: 'Bad request' } }
    console.error('[api/game]', name, e)
    return { status: 500, json: { error: 'Something went wrong. Try again.' } }
  }
}

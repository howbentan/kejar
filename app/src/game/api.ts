export class ApiError extends Error {
  status: number
  constructor(status: number, message: string) {
    super(message)
    this.status = status
  }
}

/** Longer than the server's slowest action (a park lookup waits up to 60 s), so only a stuck request is cut off. */
const REQUEST_TIMEOUT_MS = 75_000

/** POST /api/game { action, ...body }. Throws ApiError with the server's message on failure. */
export async function call<T>(action: string, body: object, timeoutMs = REQUEST_TIMEOUT_MS): Promise<T> {
  let res: Response
  try {
    res = await fetch('/api/game', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action, ...body }),
      // A weak signal can leave a request hanging for minutes; give up and let the caller try again.
      // Older phones (iOS before 16) have no AbortSignal.timeout: they just wait, as before.
      signal: typeof AbortSignal.timeout === 'function' ? AbortSignal.timeout(timeoutMs) : undefined,
    })
  } catch {
    throw new ApiError(0, 'No connection. Check your signal.')
  }
  const data = (await res.json().catch(() => ({}))) as { error?: string }
  if (!res.ok) throw new ApiError(res.status, data.error ?? `Request failed (${res.status})`)
  return data as T
}

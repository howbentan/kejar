// Serves our Malaysia + Singapore map file from R2 to the Kejar app: byte ranges (PMTiles reads small pieces), cached
// at Cloudflare's edge, and only for Kejar's own pages. Deploy: see README.md.

const ALLOWED = [/^https:\/\/kejar-eosin\.vercel\.app$/, /^https:\/\/kejar-[a-z0-9-]+\.vercel\.app$/, /^http:\/\/localhost(:\d+)?$/]

const corsFor = (origin) =>
  origin && ALLOWED.some((r) => r.test(origin))
    ? {
        'Access-Control-Allow-Origin': origin,
        'Access-Control-Allow-Methods': 'GET, HEAD, OPTIONS',
        'Access-Control-Allow-Headers': 'Range, If-Match',
        'Access-Control-Expose-Headers': 'ETag, Content-Range, Content-Length',
        'Access-Control-Max-Age': '86400',
        Vary: 'Origin',
      }
    : null

/** The biggest single read PMTiles needs (its header and root directory are 16 KB; leaf directories and tiles less). */
export const MAX_RANGE_BYTES = 1024 * 1024

/**
 * A Range header the map reads with: one closed `bytes=start-end`, end after start, at most MAX_RANGE_BYTES. Anything
 * else (no range: the whole 1 GB file; open-ended; backwards; huge) is refused, so the edge cache only ever holds real
 * reads and nobody can make us stream the whole file or fill the cache with made-up ranges.
 */
export function parseRange(header) {
  const m = /^bytes=(\d+)-(\d+)$/.exec(header ?? '')
  if (!m) return null
  const offset = Number(m[1])
  const end = Number(m[2])
  const length = end - offset + 1
  if (!Number.isSafeInteger(offset) || !Number.isSafeInteger(end) || length < 1 || length > MAX_RANGE_BYTES) return null
  return { offset, length, key: `${offset}-${end}` }
}

export default {
  async fetch(req, env, ctx) {
    const cors = corsFor(req.headers.get('Origin'))
    if (!cors) return new Response('Not allowed', { status: 403 })
    if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors })
    if (req.method !== 'GET' && req.method !== 'HEAD') return new Response('Method not allowed', { status: 405, headers: cors })

    const key = new URL(req.url).pathname.slice(1)
    if (!/^[a-z0-9-]+\.pmtiles$/.test(key)) return new Response('Not found', { status: 404, headers: cors })

    // Only real map reads: one closed byte range of a sane size (see parseRange).
    const range = parseRange(req.headers.get('Range'))
    if (!range) return new Response('Range required', { status: 416, headers: cors })
    // Edge cache keyed on the file and the checked range (the Range header isn't part of a cache key by itself).
    const cacheKey = new Request(`https://map-cache/${key}?r=${range.key}`)
    const cache = caches.default
    let res = await cache.match(cacheKey)
    if (!res) {
      const obj = await env.MAP.get(key, { range: { offset: range.offset, length: range.length } })
      if (!obj) return new Response('Not found', { status: 404, headers: cors })
      const headers = new Headers({ 'Content-Type': 'application/vnd.pmtiles', ETag: obj.httpEtag, 'Cache-Control': 'public, max-age=86400' })
      const end = obj.range.offset + obj.range.length - 1
      headers.set('Content-Range', `bytes ${obj.range.offset}-${end}/${obj.size}`)
      res = new Response(obj.body, { status: 206, headers })
      // The Cache API won't store 206s, so store it as a 200 and restore the status on the way out.
      ctx.waitUntil(cache.put(cacheKey, new Response(res.clone().body, { status: 200, headers })))
    } else {
      res = new Response(res.body, { status: 206, headers: res.headers })
    }
    const out = new Response(req.method === 'HEAD' ? null : res.body, res)
    for (const [k, v] of Object.entries(cors)) out.headers.set(k, v)
    return out
  },
}

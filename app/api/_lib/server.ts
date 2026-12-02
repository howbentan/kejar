import { createClient } from '@supabase/supabase-js'
import type { PushSubscription } from 'web-push'
import webpush from 'web-push'
import type { Ctx } from './actions.js'
import { OSM_TIMEOUT_MS } from './osm.js'
import { cryptoRng } from './secrets.js'
import { SupabaseStore } from './supabaseStore.js'
import { cloudflareVoice } from './voice.js'

export function serverDb() {
  const url = process.env.SUPABASE_URL ?? process.env.VITE_SUPABASE_URL
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY
  if (!url || !key) throw new Error('SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY must be set')
  return createClient(url, key, { auth: { persistSession: false } })
}

export function configuredWebPush() {
  const { VAPID_SUBJECT, VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY } = process.env
  if (!VAPID_SUBJECT || !VAPID_PUBLIC_KEY || !VAPID_PRIVATE_KEY) {
    throw new Error('VAPID_SUBJECT, VAPID_PUBLIC_KEY and VAPID_PRIVATE_KEY must be set')
  }
  webpush.setVapidDetails(VAPID_SUBJECT, VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY)
  return webpush
}

const VOICE_TIMEOUT_MS = 5000

/** Woki Toki's voice, when all four Cloudflare settings are present; otherwise none (and Woki Toki isn't dealt). */
function voiceFromEnv() {
  const { CF_REALTIME_APP_ID: appId, CF_REALTIME_APP_SECRET: appSecret, CF_TURN_KEY_ID: turnKeyId, CF_TURN_KEY_TOKEN: turnToken } = process.env
  if (!appId || !appSecret || !turnKeyId || !turnToken) return undefined
  return cloudflareVoice({ appId, appSecret, turnKeyId, turnToken }, async (url, init) => {
    const r = await fetch(url, { ...init, signal: AbortSignal.timeout(VOICE_TIMEOUT_MS) })
    return r.json()
  })
}

/**
 * What every server entry point runs actions with: the live database, web push, OpenStreetMap lookups and voice, all
 * on one clock (`now`), so game rules and stored timestamps agree. Throws if a Supabase setting is missing.
 */
export function serverCtx(now: number, label: string): Ctx {
  return {
    store: new SupabaseStore(serverDb(), () => now),
    now,
    rng: cryptoRng,
    push: async (sub, payload) => {
      let wp
      try {
        wp = configuredWebPush()
      } catch (e) {
        console.error(`[${label}] web-push not configured`, e)
        throw e
      }
      await wp.sendNotification(sub as PushSubscription, payload, { TTL: 60, urgency: 'high' })
    },
    // OpenStreetMap lookups for park setup; a slow public service mustn't hang the request.
    fetchJson: async (url, init) => {
      const r = await fetch(url, { ...init, signal: AbortSignal.timeout(OSM_TIMEOUT_MS) })
      if (!r.ok) throw new Error(`${new URL(url).host} answered ${r.status}`)
      return r.json()
    },
    voice: voiceFromEnv(),
  }
}

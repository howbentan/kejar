import { useEffect } from 'react'
import { playGiggle } from './sounds'
import Sticker from './Sticker'

/** How long Pontianak's jumpscare holds the screen. */
export const SCARE_MS = 4_000

/** Six red ink splats, drops and drips, burst round her as she lunges (fixed art, 330×330). */
const SPLASH =
  '<g fill="#E63946" stroke="#0A0A0B" stroke-width="3" stroke-linejoin="round"><path class="pt-splat" style="animation-delay:0.00s" d="M56 54 Q67 67 54 77 Q58 99 37 89 Q21 100 15 76 Q-2 63 6 51 Q-4 33 15 36 Q22 23 39 38 Q62 37 56 54 Z"/><path class="pt-splat" style="animation-delay:0.03s" d="M322 45 Q328 58 316 62 Q315 74 299 73 Q282 89 279 67 Q261 58 274 45 Q268 28 286 30 Q294 19 310 30 Q332 27 322 45 Z"/><path class="pt-splat" style="animation-delay:0.06s" d="M3 229 Q11 240 1 246 Q1 259 -13 258 Q-26 271 -32 254 Q-50 250 -34 234 Q-32 218 -21 217 Q-16 204 -8 215 Q6 212 3 229 Z"/><path class="pt-splat" style="animation-delay:0.09s" d="M371 212 Q377 232 362 236 Q359 252 341 249 Q321 266 324 242 Q314 232 318 217 Q305 200 327 200 Q337 187 356 195 Q384 186 371 212 Z"/><path class="pt-splat" style="animation-delay:0.12s" d="M72 327 Q79 338 67 343 Q63 354 54 349 Q44 354 38 344 Q22 341 33 332 Q29 321 45 321 Q54 312 63 317 Q78 310 72 327 Z"/><path class="pt-splat" style="animation-delay:0.15s" d="M300 329 Q304 343 295 350 Q296 368 283 357 Q272 364 269 349 Q257 346 264 331 Q259 314 274 318 Q284 311 292 316 Q307 310 300 329 Z"/><circle class="pt-drop" cx="84" cy="14" r="7"/><circle class="pt-drop" cx="250" cy="8" r="6"/><circle class="pt-drop" cx="-30" cy="170" r="8"/><circle class="pt-drop" cx="360" cy="150" r="7"/><circle class="pt-drop" cx="130" cy="356" r="7"/><circle class="pt-drop" cx="214" cy="360" r="6"/><circle class="pt-drop" cx="350" cy="300" r="6"/><circle class="pt-drop" cx="-26" cy="300" r="7"/><circle class="pt-drop" cx="70" cy="104" r="5"/><circle class="pt-drop" cx="268" cy="104" r="4"/><path class="pt-drip" d="M26 80 Q25 126 30 132 Q35 126 34 80 Z" style="animation-delay:0s"/><path class="pt-drip" d="M340 244 Q339 296 344 302 Q349 296 348 244 Z" style="animation-delay:0.2s"/><path class="pt-drip" d="M296 68 Q295 106 300 112 Q305 106 304 68 Z" style="animation-delay:0.35s"/><path class="pt-drip" d="M-18 252 Q-19 286 -14 292 Q-9 286 -10 252 Z" style="animation-delay:0.1s"/></g>'

/**
 * Pontianak's jumpscare on a Dikejar's phone (legendary redesign M), at a ping where she put them on the Kejar's map at
 * their true spot: the screen cuts to black with a red flash, she lunges at the glass with glowing eyes and red ink
 * splats while the phone shakes and her hair drops in, "hihihi…", then the line, then it fades back to the chase.
 */
export default function PontianakScare() {
  // She giggles as she lunges.
  useEffect(() => {
    const t = window.setTimeout(() => playGiggle(), 600)
    return () => window.clearTimeout(t)
  }, [])
  return (
    <div className="pt-scare" role="alert" aria-label="Pontianak sees you">
      <div className="pt-dark" />
      <div className="pt-flash" />
      <svg className="pt-hair" viewBox="0 0 430 420" preserveAspectRatio="none" aria-hidden="true">
        <g fill="none" stroke="#141418" strokeWidth="22" strokeLinecap="round">
          <path d="M20 0 q30 160 -6 420" />
          <path d="M80 0 q-20 180 20 400" />
          <path d="M350 0 q30 170 -10 410" />
          <path d="M410 0 q-26 160 10 420" />
        </g>
        <g fill="none" stroke="#2a2a30" strokeWidth="6" strokeLinecap="round">
          <path d="M40 0 q24 170 -10 400" />
          <path d="M390 0 q-20 170 8 410" />
        </g>
      </svg>
      <div className="pt-her">
        <svg className="pt-splash" viewBox="0 0 330 330" aria-hidden="true" dangerouslySetInnerHTML={{ __html: SPLASH }} />
        <Sticker kind="bomoh" size={330} />
        <svg className="pt-eyes" viewBox="0 0 100 100" aria-hidden="true">
          <circle cx="44" cy="41" r="5" fill="#FF2A3A" opacity=".55" />
          <circle cx="56" cy="41" r="5" fill="#FF2A3A" opacity=".55" />
        </svg>
      </div>
      <p className="pt-hihi pt-hihi-1" aria-hidden="true">hihihi…</p>
      <p className="pt-hihi pt-hihi-2" aria-hidden="true">hihi…</p>
      <div className="pt-say">
        <p className="pt-say-big">pontianak sees you.</p>
        <p className="pt-say-small">kejar got your exact spot. lari!</p>
      </div>
    </div>
  )
}

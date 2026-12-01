import type { ReactNode } from 'react'
import { RARITY } from '../../shared/deck.js'
import type { EndgameKind, PowerUpKind } from '../../shared/types.js'
import EndgameLogo, { ENDGAME_COPY } from '../game/EndgameLogo'
import { INFO } from '../game/powerInfo'
import Sticker from '../game/Sticker'
import { EXTRA_NAME, type StickerKind } from '../game/stickerArt'

/**
 * The home page's showcase (home page design 2026-12-01), under join and create: a sample park ("this is your game"),
 * how Kejar plays with a way into the full guide, every power-up, the endgames, and a last create button. All static.
 */
const RARITY_COLOUR = { common: '#F5F5F3', rare: '#3D9BFF', epic: '#B47CFF', legendary: '#FFD60A' } as const
const POWERS: StickerKind[] = ['shield', 'cloak', 'focus', 'toll', 'grab', 'toyol', 'along', 'woki', 'dato', 'ring', 'bomoh', 'hijau']
const ENDGAMES: EndgameKind[] = ['bomba', 'hebat', 'pkp', 'banjir']
const LEGENDARY = new Set<StickerKind>(['dato', 'ring', 'bomoh', 'hijau'])
const nameOf = (k: StickerKind) => (k === 'bomoh' || k === 'hijau' ? EXTRA_NAME[k] : INFO[k as PowerUpKind].name).toLowerCase()
const colourOf = (k: StickerKind) => (LEGENDARY.has(k) ? RARITY_COLOUR.legendary : RARITY_COLOUR[(RARITY as Record<string, keyof typeof RARITY_COLOUR>)[k] ?? 'common'])

/** A comic panel: thick border, white rim, halftone, a hard shadow, slightly turned. */
function Panel({ tone, tilt, children }: { tone: 'volt' | 'dark' | 'paper'; tilt: number; children: ReactNode }) {
  return (
    <div className={`hs-panel ${tone}`} style={{ rotate: `${tilt}deg` }}>
      {children}
    </div>
  )
}

/** A sample park tilted back in 3D, with power-ups standing on it, drawn flat over the board as the share card does. */
function SamplePark() {
  const pins: { kind: StickerKind; x: number; y: number }[] = [
    { kind: 'shield', x: 44, y: 46 },
    { kind: 'toyol', x: 196, y: 6 },
    { kind: 'dato', x: 150, y: 120 },
  ]
  return (
    <div className="hs-park" data-testid="home-park">
      <div className="hs-board" aria-hidden="true">
        <svg viewBox="0 0 300 300" width="300" height="300">
          <rect width="300" height="300" fill="#121214" />
          <path d="M0 50 H300 M0 250 H300 M50 0 V300 M250 0 V300" stroke="#26262A" strokeWidth="9" />
          <ellipse cx="150" cy="150" rx="135" ry="120" fill="#17221a" stroke="#C6FF3D" strokeWidth="3" strokeDasharray="8 7" />
          <ellipse cx="190" cy="170" rx="34" ry="20" fill="#1c2a3a" />
          {[[60, 200], [90, 160], [120, 130], [150, 110], [190, 130]].map(([x, y]) => (
            <circle key={x} cx={x} cy={y} r="4" fill="#C6FF3D" />
          ))}
          <circle cx="150" cy="160" r="8" fill="#E63946" stroke="#141414" strokeWidth="2" />
        </svg>
      </div>
      {pins.map((p) => (
        <div key={p.kind} className="hs-standee" style={{ left: p.x, top: p.y }}>
          <Sticker kind={p.kind} size={64} tilt={-6} />
          <span className="hs-pole" />
          <span className="hs-puck" />
        </div>
      ))}
    </div>
  )
}

/** The volt key, for breaking out of Penjara. */
const Key = () => (
  <svg viewBox="0 0 100 100" width="70" height="70" aria-hidden="true">
    <g transform="rotate(-35 50 50)">
      <circle cx="34" cy="50" r="16" fill="#C6FF3D" stroke="#141414" strokeWidth="3" />
      <circle cx="34" cy="50" r="6" fill="#141414" />
      <path d="M50 50 L86 50" stroke="#141414" strokeWidth="11" strokeLinecap="round" />
      <path d="M50 50 L86 50" stroke="#C6FF3D" strokeWidth="6" strokeLinecap="round" />
      <path d="M74 50 L74 62 M84 50 L84 60" stroke="#141414" strokeWidth="7" strokeLinecap="round" />
    </g>
  </svg>
)

export default function HomeShowcase({ onGuide }: { onGuide: (side: 'runner' | 'chaser') => void }) {
  return (
    <section className="hs" aria-label="what is kejar">
      <h2 className="hs-head">this is your game</h2>
      <p className="hs-note">your park, your route, and every power-up you grabbed, standing where you found it.</p>
      <SamplePark />
      <div className="hs-score">
        <span className="hs-burst">15:00 survived</span>
        <span className="hs-tag">6/6 check-ins</span>
      </div>

      <h2 className="hs-head">how kejar plays</h2>
      <div className="hs-steps">
        <Panel tone="volt" tilt={-2}>
          <b>1 · dikejar hide</b>
          <span>5 minutes to vanish into the park. your phone pings where you are every few minutes.</span>
          <div className="hs-art">
            <Sticker kind="cloak" size={70} tilt={-8} />
          </div>
        </Panel>
        <Panel tone="dark" tilt={1.5}>
          <b>2 · kejar chase</b>
          <span>rip the tag off a dikejar's arm, scan it, and they're off to penjara.</span>
          <div className="hs-art">
            <Sticker kind="focus" size={70} tilt={6} />
          </div>
        </Panel>
        <Panel tone="paper" tilt={-1}>
          <b>3 · break out of penjara</b>
          <span>a free dikejar holds the key for 20 seconds and everyone walks.</span>
          <div className="hs-art">
            <Key />
          </div>
        </Panel>
      </div>
      <div className="hs-guide">
        <span>full guide:</span>
        <button type="button" className="hs-link" aria-label="full guide: dikejar" onClick={() => onGuide('runner')}>
          dikejar
        </button>
        <button type="button" className="hs-link" aria-label="full guide: kejar" onClick={() => onGuide('chaser')}>
          kejar
        </button>
      </div>

      <h2 className="hs-head">power-ups from the stations</h2>
      <div className="hs-powers">
        {POWERS.map((k, i) => (
          <div key={k} className="hs-power">
            <Sticker kind={k} size={62} tilt={i % 2 ? 6 : -6} />
            <span>{nameOf(k)}</span>
            <i style={{ background: colourOf(k) }} />
          </div>
        ))}
      </div>
      <p className="hs-note">four legendaries hide in mak's red tupperware.</p>

      <h2 className="hs-head">10 minutes left: the endgame</h2>
      <div className="hs-ends">
        {ENDGAMES.map((k, i) => (
          <div key={k} className="hs-end">
            <EndgameLogo kind={k} size={70} tilt={i % 2 ? 5 : -5} />
            <span>{ENDGAME_COPY[k].name.toLowerCase()}</span>
          </div>
        ))}
      </div>

      <div className="hs-cta">
        <h2 className="hs-head">got a park and 10 friends?</h2>
        <a className="btn" href="/host/new">
          create a game
        </a>
        <span className="hs-handle">
          @play.<b>kejar</b>
        </span>
      </div>
    </section>
  )
}

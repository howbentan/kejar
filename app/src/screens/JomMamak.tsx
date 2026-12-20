import { useEffect, useState } from 'react'
import { parkCentre, wazeUrl, type MamakOption, type MamakPlace } from '../../shared/mamak.js'
import type { LatLng } from '../../shared/types.js'
import type { MamakState, View } from '../../shared/views.js'
import { call } from '../game/api'
import { credentials } from '../game/auth'
import PinPicker from '../game/PinPicker'

/** Jom mamak (design 2026-12-12): the ballot (players), the count (organiser), and the locked card with Waze. */

/** The park and the mamak as a little doodle tile: green park blob, dotted lime path, red pin in the rough direction. */
export function MiniMap({ from, to }: { from: LatLng; to: LatLng }) {
  const bearing = Math.atan2(to.lng - from.lng, to.lat - from.lat)
  const px = Math.round(33 + Math.sin(bearing) * 22)
  const py = Math.round(30 - Math.cos(bearing) * 18)
  return (
    <svg className="mamak-mini" viewBox="0 0 66 56" aria-hidden="true">
      <rect width="66" height="56" fill="#1A1D18" />
      <path d="M-4 38 Q30 30 70 36" stroke="#2E332B" strokeWidth="4" fill="none" />
      <ellipse cx="33" cy="30" rx="12" ry="8" fill="#1F3A1C" stroke="#2F5A2A" strokeWidth="1.5" />
      <path d={`M33 30 L${px} ${py + 6}`} stroke="#C6FF3D" strokeWidth="2.4" strokeDasharray="1 5" strokeLinecap="round" fill="none" />
      <circle cx="33" cy="30" r="3.6" fill="#C6FF3D" stroke="#0A0A0B" strokeWidth="1.6" />
      <g transform={`translate(${px - 7},${py - 10}) scale(.34)`}>
        <Pin />
      </g>
    </svg>
  )
}

function Pin() {
  return (
    <>
      <path d="M22 52 C22 52 4 32 4 20 A18 18 0 0 1 40 20 C40 32 22 52 22 52 Z" fill="#E63946" stroke="#0A0A0B" strokeWidth="3" strokeLinejoin="round" />
      <circle cx="22" cy="20" r="8" fill="#F5F5F3" stroke="#0A0A0B" strokeWidth="2.6" />
    </>
  )
}

/** The black X, drawn stroke by stroke then popped (the CSS does the motion). */
function Cross() {
  return (
    <svg className="mamak-x" viewBox="0 0 62 62" fill="none" strokeLinecap="round" aria-hidden="true">
      <path className="a" d="M11 13 Q22 22 31 32 Q40 42 51 50" stroke="#0A0A0B" strokeWidth="7" />
      <path className="b" d="M50 11 Q41 23 31 31 Q20 41 12 52" stroke="#0A0A0B" strokeWidth="7" />
      <g className="sp" stroke="#0A0A0B" strokeWidth="2.5">
        <path d="M4 6 L1 2" />
        <path d="M58 6 L61 2" />
        <path d="M58 57 L61 61" />
      </g>
    </svg>
  )
}

function InkedFinger() {
  return (
    <svg width="34" height="44" viewBox="0 0 44 56" aria-hidden="true">
      <path d="M17 30 L17 8 Q17 3 21.5 3 Q26 3 26 8 L26 26 L30 26 Q34 26 34 30 L34 26 Q34 22 37.5 22 Q41 22 41 26 L41 40 Q41 53 28 53 L20 53 Q8 53 6 41 L5 34 Q4 29 9 29 Q13 29 14 34 L17 37 Z" fill="#F5F5F3" stroke="#0A0A0B" strokeWidth="3" strokeLinejoin="round" />
      <path d="M17.6 12 L17.6 8 Q17.6 3.8 21.5 3.8 Q25.4 3.8 25.4 8 L25.4 12 Q21.5 14 17.6 12 Z" fill="#6D28D9" />
    </svg>
  )
}

function Tally({ n }: { n: number }) {
  const groups = Array.from({ length: Math.ceil(n / 5) }, (_, g) => Math.min(5, n - g * 5))
  const w = Math.max(30, groups.length * 30 + 4)
  return (
    <svg width={w} height="30" viewBox={`0 0 ${w} 30`} fill="none" stroke="#0A0A0B" strokeWidth="3" strokeLinecap="round" aria-hidden="true">
      {groups.map((k, g) => {
        const x = 4 + g * 30
        return (
          <g key={g}>
            {Array.from({ length: Math.min(k, 4) }, (_, j) => (
              <path key={j} d={`M${x + j * 6} 4 L${x + j * 6} 26`} />
            ))}
            {k === 5 && <path d={`M${x - 3} 22 L${x + 21} 8`} />}
          </g>
        )
      })}
    </svg>
  )
}

const FACE_COLOURS = ['#C6FF3D', '#F5F5F3', '#FFD60A', '#C6FF3D', '#F5F5F3', '#FF8FA3']
function Heads({ n, label }: { n: number; label: string }) {
  return (
    <div className="mamak-heads">
      {FACE_COLOURS.slice(0, Math.min(n, 6)).map((c, k) => (
        <svg key={k} width="30" height="30" viewBox="0 0 30 30" aria-hidden="true">
          <circle cx="15" cy="15" r="12.5" fill={c} stroke="#0A0A0B" strokeWidth="2.6" />
          <circle cx="11" cy="13" r="1.8" fill="#0A0A0B" />
          <circle cx="19" cy="13" r="1.8" fill="#0A0A0B" />
          <path d="M10 18 Q15 22 20 18" stroke="#0A0A0B" strokeWidth="2" fill="none" strokeLinecap="round" />
        </svg>
      ))}
      <span>{label}</span>
    </div>
  )
}

function Row({ n, option, centre, right, win, onClick }: { n: number; option: MamakOption; centre: LatLng; right: React.ReactNode; win?: boolean; onClick?: () => void }) {
  return (
    <div className={win ? 'mamak-row win' : 'mamak-row'} onClick={onClick}>
      <span className="mamak-no">{n}</span>
      <div>
        <div className="mamak-nm">{option.name}</div>
        <div className="mamak-eta">
          <i>🚶 {option.walkMin} min</i>
          <i className="d">🚗 {option.driveMin} min</i>
        </div>
        {option.allDay && <div className="mamak-hrs">24 jam</div>}
      </div>
      <MiniMap from={centre} to={option.at} />
      {right}
    </div>
  )
}

const leaderOf = (counts: number[]) => counts.reduce((best, c, k) => (c > counts[best] ? k : best), 0)
const send = (action: string, code: string, extra: object = {}) => call(action, { code, ...credentials(code), ...extra })

function Ballot({ code, m, centre }: { code: string; m: MamakState; centre: LatLng }) {
  const [picked, setPicked] = useState<number | null>(null)
  const mine = picked ?? m.myVote
  // Your own first tap counts at once; the server's count takes over once it has your vote (polish, 2026-12-20).
  const voted = m.voted + (m.myVote === null && picked !== null ? 1 : 0)
  const vote = (k: number) => {
    setPicked(k)
    send('mamakVote', code, { option: k }).catch(() => setPicked(null))
  }
  return (
    <>
      <div className="mamak-paper">
        {m.options!.map((o, k) => (
          <Row
            key={o.id}
            n={k + 1}
            option={o}
            centre={centre}
            right={
              <button type="button" className="mamak-box" aria-label={`Vote for ${o.name}`} aria-pressed={mine === k} onClick={() => vote(k)}>
                {mine === k && <Cross key={`x${k}`} />}
              </button>
            }
          />
        ))}
      </div>
      {mine !== null && (
        <div className="mamak-ink">
          <InkedFinger />
          <span>{`dah undi. ${voted} of ${m.voters} voted`}</span>
        </div>
      )}
    </>
  )
}

function Count({ code, m, centre, onPin, onLocked, onFail }: { code: string; m: MamakState; centre: LatLng; onPin: () => void; onLocked: () => void; onFail: (e: unknown) => void }) {
  const counts = m.counts ?? m.options!.map(() => 0)
  const [chosen, setChosen] = useState<number | null>(null)
  const pick = chosen ?? leaderOf(counts)
  const target = m.options![pick]
  return (
    <>
      <div className="mamak-paper">
        <div className="mamak-ttl">
          <b>keputusan</b>
          <small>{`${m.voted} of ${m.voters} voted`}</small>
        </div>
        {m.options!.map((o, k) => (
          <Row
            key={o.id}
            n={k + 1}
            option={o}
            centre={centre}
            win={k === pick}
            onClick={() => setChosen(k)}
            right={
              <span className="mamak-tally">
                <Tally n={counts[k]} />
                <small>{`${counts[k]} undi`}</small>
              </span>
            }
          />
        ))}
      </div>
      {target && (
        <button type="button" className="mamak-jom" onClick={() => void send('mamakLock', code, { option: pick }).then(onLocked, onFail)}>
          {`kunci ${target.name.toLowerCase()}!`}
        </button>
      )}
      <DropPin onPin={onPin} />
    </>
  )
}

function DropPin({ onPin }: { onPin: () => void }) {
  return (
    <p className="mamak-pinline">
      none right?{' '}
      <button type="button" className="doodle-link" onClick={onPin}>
        drop a pin
      </button>
    </p>
  )
}

function Locked({ code, place, m, isHost, onChange }: { code: string; place: MamakPlace; m: MamakState; isHost: boolean; onChange: () => void }) {
  const goodbye = async () => {
    if (!isHost) await send('mamakDecline', code).catch(() => {})
    window.location.assign('/')
  }
  const dist = place.distM >= 1000 ? `${(place.distM / 1000).toFixed(1)} km` : `${place.distM} m`
  return (
    <>
      <h1 className="mamak-h1">jom!</h1>
      <div className="mamak-big">
        <svg className="mamak-route" viewBox="0 0 340 200" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
          <rect width="340" height="200" fill="#1A1D18" />
          <path d="M-10 140 Q90 110 170 130 T350 100" stroke="#3A3F36" strokeWidth="14" fill="none" />
          <path d="M120 -10 Q130 80 110 230" stroke="#3A3F36" strokeWidth="10" fill="none" />
          <ellipse cx="60" cy="176" rx="70" ry="40" fill="#1F3A1C" stroke="#2F5A2A" strokeWidth="2" />
          <path d="M60 172 C 110 156, 150 136, 210 110" stroke="#C6FF3D" strokeWidth="4" strokeDasharray="2 9" strokeLinecap="round" fill="none" />
          <circle cx="60" cy="172" r="7" fill="#C6FF3D" stroke="#0A0A0B" strokeWidth="2.5" />
          <g transform="translate(188,58)">
            <Pin />
          </g>
        </svg>
        <span className="mamak-stamp">kunci!</span>
        <div className="mamak-info">
          <div className="mamak-bignm">{place.name}</div>
          <div className="mamak-meta">{`${dist} from the park${place.allDay ? ' · 24 jam' : ''}`}</div>
        </div>
      </div>
      <Heads n={m.coming} label={`${m.coming} datang · ${m.declined} tak`} />
      <a className="mamak-waze" href={wazeUrl(place.at)} target="_blank" rel="noopener noreferrer" aria-label="bawa aku ke sana">
        <svg width="40" height="50" viewBox="0 0 44 54" aria-hidden="true">
          <Pin />
        </svg>
        <span>bawa aku ke sana</span>
      </a>
      <button type="button" className="btn btn-ghost" onClick={() => void goodbye()}>
        i'm good
      </button>
      {isHost && (
        <button type="button" className="doodle-link mamak-change" onClick={onChange}>
          change
        </button>
      )}
    </>
  )
}

export default function JomMamak({ code, view, isHost, onClose }: { code: string; view: View; isHost: boolean; onClose: () => void }) {
  const m = view.mamak
  const [pinning, setPinning] = useState(false)
  const onPin = () => setPinning(true)
  const waiting = !!m && m.options === null
  useEffect(() => {
    if (!waiting) return
    // Ask now, then again every 20 s until the options arrive (Overpass can be down or slow at the whistle).
    const ask = () => void send('mamakOptions', code).catch(() => {})
    ask()
    const t = window.setInterval(ask, 20_000)
    return () => window.clearInterval(t)
  }, [waiting, code])
  const [changing, setChanging] = useState(false)
  // A lock the server refused (the hour is up, no signal) says why, instead of doing nothing.
  const [lockErr, setLockErr] = useState<string | null>(null)
  const onFail = (e: unknown) => setLockErr(e instanceof Error ? e.message : 'Could not lock. Try again.')
  if (!m) return null
  const centre = parkCentre(view.arena.boundary)
  if (pinning)
    return (
      <PinPicker
        arena={view.arena}
        onCancel={() => setPinning(false)}
        onPick={(pin, name) => {
          setPinning(false)
          setChanging(false)
          setLockErr(null)
          void send('mamakLock', code, { pin, name }).catch(onFail)
        }}
      />
    )
  return (
    <div className="mamak-screen">
      <button type="button" className="mamak-back" aria-label="Back" onClick={onClose}>
        ✕
      </button>
      {m.locked && !changing ? (
        <Locked code={code} place={m.locked} m={m} isHost={isHost} onChange={() => setChanging(true)} />
      ) : (
        <>
          <h1 className="mamak-h1">{isHost ? 'kira undi' : 'mamak mana?'}</h1>
          {m.options === null ? (
            <>
              <p className="mamak-wait">finding mamaks…</p>
              {isHost && <DropPin onPin={onPin} />}
            </>
          ) : m.options.length === 0 ? (
            <>
              <p className="mamak-wait">no mamak nearby</p>
              {isHost && <DropPin onPin={onPin} />}
            </>
          ) : isHost ? (
            <Count code={code} m={m} centre={centre} onPin={onPin} onLocked={() => setChanging(false)} onFail={onFail} />
          ) : (
            <Ballot code={code} m={m} centre={centre} />
          )}
          {lockErr && (
            <p className="mamak-err" role="alert">
              {lockErr}
            </p>
          )}
        </>
      )}
    </div>
  )
}

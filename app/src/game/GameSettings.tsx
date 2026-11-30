import { useEffect, useState } from 'react'
import { LEGENDARY_KINDS, LEGENDARY_NAME } from '../../shared/legendaries.js'
import type { LegendaryKind, Settings } from '../../shared/types.js'
import EndgameLogo, { ENDGAME_COPY } from './EndgameLogo'
import { LEGENDARY_OWN } from './PowerCard'
import Sticker from './Sticker'
import { Pills } from './ui'

const LENGTHS: { value: Settings['lengthMin']; text: string; sub: string }[] = [
  { value: 30, text: 'Quick', sub: '30 MIN' },
  { value: 45, text: 'Standard', sub: '45 MIN' },
  { value: 60, text: 'Long', sub: '60 MIN' },
]
const BANDS: { value: Settings['playersBand']; text: string }[] = [
  { value: 20, text: 'Up to 20' },
  { value: 30, text: '21–30' },
  { value: 40, text: '31–40' },
]
const OFF_ON = [
  { value: 'off' as const, text: 'Off' },
  { value: 'on' as const, text: 'On' },
]

/**
 * A minutes field. It keeps what's typed as text, so clearing it to type a new number never leaves a stuck 0 in front
 * ("01"); a number in range goes out as it's typed, and leaving the field puts back the last good value.
 */
export function NumberField(props: { label: string; value: number; min: number; max: number; onChange: (n: number) => void }) {
  const [text, setText] = useState(String(props.value))
  useEffect(() => setText((t) => (Number(t) === props.value && t !== '' ? t : String(props.value))), [props.value])
  return (
    <label style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12 }}>
      <span>{props.label}</span>
      <input
        className="input mono"
        style={{ width: 90 }}
        type="text"
        inputMode="numeric"
        pattern="[0-9]*"
        aria-label={props.label}
        value={text}
        onChange={(e) => {
          const t = e.target.value.replace(/\D/g, '').replace(/^0+(?=\d)/, '')
          setText(t)
          const n = Number(t)
          if (t !== '' && n >= props.min && n <= props.max) props.onChange(n)
        }}
        onBlur={() => setText(String(props.value))}
      />
    </label>
  )
}

/** The setup's pill-shaped choice bar (a radio group). `on` is the picked option's fill. */
export function Seg<T extends string | number>(props: {
  label: string
  value: T | null
  options: { value: T; text: string; sub?: string; disabled?: boolean }[]
  onChange: (v: T) => void
  on?: { background: string; color: string }
}) {
  const on = props.on ?? { background: 'var(--white)', color: 'var(--black)' }
  return (
    <div role="radiogroup" aria-label={props.label} style={{ display: 'flex', gap: 3, padding: 3, borderRadius: 999, border: '1px solid #333' }}>
      {props.options.map((o) => {
        const picked = props.value === o.value
        return (
          <button
            key={o.value}
            type="button"
            role="radio"
            aria-checked={picked}
            aria-label={`${props.label}: ${o.text}`}
            disabled={o.disabled}
            onClick={() => !picked && props.onChange(o.value)}
            style={{
              flex: 1,
              border: 0,
              borderRadius: 999,
              padding: '8px 4px',
              font: '700 13px var(--font)',
              cursor: o.disabled ? 'default' : 'pointer',
              opacity: o.disabled ? 0.35 : 1,
              background: picked ? on.background : 'transparent',
              color: picked ? on.color : 'var(--white)',
            }}
          >
            {o.text}
            {o.sub && <small style={{ display: 'block', font: '500 9px var(--mono)', letterSpacing: '0.06em', opacity: 0.6 }}>{o.sub}</small>}
          </button>
        )
      })}
    </div>
  )
}

const label = (text: string) => (
  <p className="eyebrow" style={{ marginBottom: -8 }}>
    {text}
  </p>
)

/** A switch row: a sticker or logo, a name in its colour, and an Off / On choice. */
function SwitchRow(props: { id: string; art: React.ReactNode; name: string; colour: string; side?: string; value: 'on' | 'off'; on: { background: string; color: string }; onChange: (v: 'on' | 'off') => void }) {
  return (
    <div data-switch={props.id} style={{ borderRadius: 14, padding: '8px 11px', border: '1.5px solid rgba(245,245,243,.18)', display: 'flex', alignItems: 'center', gap: 10 }}>
      {props.art}
      <div style={{ flex: 1, minWidth: 0 }}>
        <b style={{ fontSize: 15, color: props.colour }}>{props.name}</b>
        {props.side && <small style={{ display: 'block', font: '600 10px var(--mono)', letterSpacing: '0.1em', color: 'var(--dim)' }}>{props.side}</small>}
      </div>
      <div style={{ width: 132, flex: 'none' }}>
        {/* Its colour marks On only: a picked Off stays plain, so a coloured pill always means it's in the game. */}
        <Seg<'off' | 'on'> label={props.name} value={props.value} options={OFF_ON} onChange={props.onChange} on={props.value === 'on' ? props.on : undefined} />
      </div>
    </div>
  )
}

const SIDE_OF: Record<LegendaryKind, string> = { dato: 'DIKEJAR', ring: 'DIKEJAR', bomoh: 'KEJAR', hijau: 'KEJAR' }

type Switches = NonNullable<Settings['endgames']>
const NO_ENDGAMES: Switches = { bomba: 'off', hebat: 'off', pkp: 'off', banjir: 'off' }

/**
 * Everything about how a game plays, after the park and the mode: length (and its details), expected players, the
 * legendaries (Full), the check-in switch (Full) and the endgames. The new-game wizard and the lobby both use it.
 */
export default function GameSettings({ settings, onChange }: { settings: Settings; onChange: (patch: Partial<Settings>) => void }) {
  const [showFields, setShowFields] = useState(false)
  const set = onChange
  const endgames: Switches = settings.endgames ?? NO_ENDGAMES
  const full = settings.mode === 'full'
  return (
    <>
      <Seg<number>
        label="Length"
        value={LENGTHS.some((l) => l.value === settings.lengthMin) ? settings.lengthMin : null}
        options={LENGTHS}
        onChange={(v) => set({ lengthMin: v as Settings['lengthMin'] })}
      />
      <p className="muted" style={{ marginTop: -6 }}>
        {`Hide ${settings.hideMin} min · ping every ${settings.pingMin} min · Penjara view ${settings.spectatorDelayMin} min behind.`}{' '}
        <button
          type="button"
          className="muted"
          style={{ background: 'none', border: 0, font: 'inherit', textDecoration: 'underline', cursor: 'pointer' }}
          aria-expanded={showFields}
          onClick={() => setShowFields(!showFields)}
        >
          Change
        </button>
      </p>
      {showFields && (
        <div className="card" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          <NumberField label="Game length (min)" value={settings.lengthMin} min={15} max={90} onChange={(n) => set({ lengthMin: n })} />
          <NumberField label="Hide time (min)" value={settings.hideMin} min={1} max={15} onChange={(n) => set({ hideMin: n })} />
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <span>Ping every</span>
            <Pills<'2' | '3' | '5'>
              label="Ping every"
              value={String(settings.pingMin) as '2' | '3' | '5'}
              options={[
                { value: '2', text: '2 min' },
                { value: '3', text: '3 min' },
                { value: '5', text: '5 min' },
              ]}
              onChange={(v) => set({ pingMin: Number(v) as Settings['pingMin'] })}
            />
          </div>
          <NumberField label="Spectator delay (min)" value={settings.spectatorDelayMin} min={0} max={5} onChange={(n) => set({ spectatorDelayMin: n })} />
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <span>Check-ins</span>
            <Pills<Settings['checkinMode']>
              label="Check-ins"
              value={settings.checkinMode}
              options={[
                { value: 'push', text: 'Push alerts' },
                { value: 'schedule', text: 'Fixed schedule' },
              ]}
              onChange={(v) => set({ checkinMode: v })}
            />
          </div>
        </div>
      )}

      {label('EXPECTED PLAYERS')}
      <Seg<number> label="Expected players" value={settings.playersBand} options={BANDS} onChange={(v) => set({ playersBand: v as Settings['playersBand'] })} />

      {full && (
        <>
          {label('LEGENDARY CARDS · SECRET FROM PLAYERS')}
          {LEGENDARY_KINDS.map((kind) => (
            <SwitchRow
              key={kind}
              id={kind}
              art={<Sticker kind={kind} size={36} tilt={-4} />}
              name={LEGENDARY_NAME[kind].toUpperCase()}
              colour="var(--legendary-2)"
              side={SIDE_OF[kind]}
              value={settings.legendaries[kind] === 'stash' ? 'on' : 'off'}
              on={{ background: LEGENDARY_OWN[kind], color: 'var(--black)' }}
              onChange={(v) => set({ legendaries: { ...settings.legendaries, [kind]: v === 'on' ? 'stash' : 'off' } })}
            />
          ))}
          <p className="muted" style={{ fontSize: 12 }}>
            Each one that&apos;s on gets its own Tupperware to hide. Players never see which are in the game.
          </p>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
            <span>Dikejar can see Kejar at check-in</span>
            <Pills<'off' | 'on'>
              label="Dikejar can see Kejar at check-in"
              value={settings.chaserSnapshot ? 'on' : 'off'}
              options={OFF_ON}
              onChange={(v) => set({ chaserSnapshot: v === 'on' })}
            />
          </div>
        </>
      )}

      {label('ENDGAME · SECRET FROM PLAYERS')}
      {/* Core only ever rolls Bomba, so only its switch shows there (endgame design §6.1). */}
      {(full ? (['bomba', 'hebat', 'pkp', 'banjir'] as const) : (['bomba'] as const)).map((kind) => {
        const copy = ENDGAME_COPY[kind]
        return (
          <SwitchRow
            key={kind}
            id={kind}
            art={<EndgameLogo kind={kind} size={36} tilt={-4} />}
            name={copy.name}
            colour={copy.colour}
            value={endgames[kind]}
            on={{ background: copy.colour, color: copy.ink }}
            onChange={(v) => set({ endgames: { ...endgames, [kind]: v } })}
          />
        )
      })}
      <p className="muted" style={{ fontSize: 12 }}>
        {full
          ? "The app secretly picks one that's on. Even you find out when it happens."
          : endgames.bomba === 'on'
            ? 'At 10 minutes left, Bomba speeds up the pings. Players find out when it happens.'
            : "Bomba's off, so there's no endgame this game. It plays out as usual."}
      </p>
    </>
  )
}

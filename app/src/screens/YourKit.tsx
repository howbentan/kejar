import { DeadEnd, DoodleEdge, InviteKey, KitIcon, Tape } from '../game/brand'
import { useEffect, useState } from 'react'
import { Tupper } from '../game/SideQuest'
import { call } from '../game/api'
import { loadOrganiserSession } from '../game/organiserSession'
import { type Slip, unusedCounts } from '../game/slips'
import { ErrorText, Screen } from '../game/ui'
import { FullLoader } from '../game/Runner'
import { useLoaderGate } from '../game/useLoaderGate'

const openSheet = () => window.open('/print/tags', '_blank')
const openSlips = () => window.open('/print/slips', '_blank')
/** At this many unused slips or fewer on a side, the organiser is nudged to print more. */
const LOW_SLIPS = 2

/** The every-game kit, each with its doodle icon (brand pass, 2026-12-11). */
const KIT = [
  { label: 'Armbands #01–#40', note: 'one per player', icon: 'band' },
  { label: 'Station cards 1–8', note: 'taped at each spot', icon: 'station' },
  { label: 'Penjara card', note: 'one, at the jail', icon: 'penjara' },
] as const

/** Print once: the kit that never changes between games, and the Tupperware slips each game uses up. */
export default function YourKit() {
  const organiser = loadOrganiserSession(localStorage)
  const organiserToken = organiser?.organiserToken
  const [slips, setSlips] = useState<Slip[] | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  async function load() {
    setSlips(await call<Slip[]>('listSlips', { organiserToken }))
  }

  useEffect(() => {
    if (organiserToken) load().catch((e) => setError(e instanceof Error ? e.message : String(e)))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [organiserToken])
  const gate = useLoaderGate(slips !== null || !!error, !!error)

  if (!organiser) {
    return (
      <DeadEnd eyebrow="kejar. · organiser" picture={<InviteKey />} title="Invite only." line="Ask an organiser for an invite link. It unlocks making games on this phone.">
        <a className="btn" href="/">
          Join a game
        </a>
      </DeadEnd>
    )
  }

  // Nothing to show until the slips arrive: the full-size loader, then its exit (a load error shows at once).
  if (gate.show) return <FullLoader caption="TUNGGU JAP, PACKING YOUR KIT" {...gate.loader} />

  async function makeSheet() {
    setBusy(true)
    setError('')
    try {
      await call('makeSlipSheet', { organiserToken })
      await load()
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e))
    } finally {
      setBusy(false)
    }
  }

  const counts = unusedCounts(slips ?? [])
  const low = slips !== null && (counts.dikejar <= LOW_SLIPS || counts.kejar <= LOW_SLIPS)

  return (
    <Screen eyebrow="ORGANISER · YOUR KIT">
      <h1 style={{ fontSize: 32, fontWeight: 700, letterSpacing: '-0.04em' }}>Print once.</h1>
      <p className="muted">Laminate it and reuse it every game.</p>

      <p className="eyebrow">EVERY GAME</p>
      <div style={{ display: 'grid', gap: 16 }}>
        {KIT.map(({ label, note, icon }, i) => (
          <div key={label} data-testid="kit-row" className="dcard">
            <DoodleEdge />
            {i === 0 && <Tape left={220} />}
            <div className="kit-row-d">
              <KitIcon kind={icon} />
              <div>
                <div className="kit-name">{label}</div>
                <div className="kit-note">{note}</div>
              </div>
              <button type="button" className="kit-print" aria-label="PRINT" onClick={openSheet}>
                print
              </button>
            </div>
          </div>
        ))}
      </div>

      <p className="eyebrow">TUPPERWARE SLIPS</p>
      <ErrorText>{error}</ErrorText>
      {slips && (
        <div className="dcard dcard-volt">
          <DoodleEdge />
          <div className="kit-row-d" style={{ flexWrap: 'wrap' }}>
            <Tupper size={48} className="tub" />
            <div>
              <div className="kit-name">{`Dikejar: ${counts.dikejar} unused · Kejar: ${counts.kejar} unused`}</div>
              {low && <div className="kit-note">Print a new slip sheet</div>}
            </div>
            <div style={{ display: 'flex', gap: 8, marginLeft: 'auto' }}>
              <button type="button" className="kit-print" onClick={openSlips}>
                Print slips
              </button>
              <button type="button" className="kit-print" style={{ background: 'transparent', color: 'var(--white)', border: '2px solid var(--white)', boxShadow: 'none' }} disabled={busy} onClick={() => void makeSheet()}>
                Make a new sheet
              </button>
            </div>
          </div>
        </div>
      )}
      <a className="muted" href="/host/new" style={{ textDecoration: 'underline' }}>
        Back to new game
      </a>
    </Screen>
  )
}

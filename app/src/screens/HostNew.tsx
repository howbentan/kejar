import { DeadEnd, DoodleEdge, InviteKey, KitIcon, Tape } from '../game/brand'
import { useEffect, useRef, useState, type ReactNode } from 'react'
import type { ArenaDraft } from '../../shared/arenaDraft.js'
import { MAX_STATIONS } from '../../shared/ids.js'
import { DEFAULT_SETTINGS, type Arena, type LatLng, type PowerUpKind, type Settings } from '../../shared/types.js'
import { call } from '../game/api'
import { loadOrganiserSession } from '../game/organiserSession'
import PlaceMap from '../game/PlaceMap'
import SetupSteps from '../game/SetupSteps'
import GameSettings from '../game/GameSettings'
import Sticker from '../game/Sticker'
import type { StickerKind } from '../game/stickerArt'
import { ErrorText, Pills, Screen } from '../game/ui'
import { platformOf } from '../game/device'
import ArenaSetup, { type SavedArenaForEdit } from './ArenaSetup'
import { Busy, FullLoader } from '../game/Runner'
import { useLoaderGate } from '../game/useLoaderGate'

/** A saved park as listArenas returns it. */
interface SavedPark {
  id: string
  name: string
  areaHa: number
  waterChecked: boolean
  arena: Arena
  draft: ArenaDraft
  problems: string[]
}

const stationCount = (n: number) => `${n} station${n === 1 ? '' : 's'}`
const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b)

const CORE_STICKERS: PowerUpKind[] = ['shield', 'cloak', 'flare', 'focus']
// All four legendaries end Full's row (each side gets one of its two); this row is organiser-only, so naming them is fine.
const FULL_STICKERS: StickerKind[] = ['decoy', 'shield', 'cloak', 'toyol', 'grab', 'flare', 'focus', 'along', 'cheese', 'combo', 'toll', 'dato', 'ring', 'bomoh', 'hijau']

export default function HostNew() {
  // All the wizard's state lives here, so going Back loses nothing.
  const [step, setStep] = useState<1 | 2 | 3>(1)
  const ownPop = useRef(false)
  // Each step is a page in the browser's history, so the phone's back gesture steps back one step instead of leaving.
  useEffect(() => {
    window.history.replaceState({ ...(window.history.state ?? {}), newGameStep: 1 }, '')
    const onPop = (e: PopStateEvent) => {
      // The pop our own Back button caused: the step already changed when it was tapped.
      if (ownPop.current) {
        ownPop.current = false
        return
      }
      const s = (e.state as { newGameStep?: number } | null)?.newGameStep
      if (s === 1 || s === 2 || s === 3) {
        setError('')
        setStep(s)
      }
    }
    window.addEventListener('popstate', onPop)
    return () => window.removeEventListener('popstate', onPop)
  }, [])
  const [parks, setParks] = useState<SavedPark[] | null>(null)
  const [chosenId, setChosenId] = useState<string | null>(null)
  const [oneOff, setOneOff] = useState<ArenaDraft | null>(null)
  const [setup, setSetup] = useState<'new' | SavedArenaForEdit | null>(null)
  const [deleting, setDeleting] = useState<SavedPark | null>(null)
  // This game's own spots, starting from the saved park's; never written back to it.
  const [mode, setMode] = useState<'stations' | 'jail' | 'start'>('stations')
  const [jail, setJail] = useState<LatLng | null>(null)
  const [start, setStart] = useState<LatLng | null>(null)
  const [stations, setStations] = useState<LatLng[]>([])
  // Laptops guess their location from Wi-Fi; phones have GPS.
  const onLaptop = platformOf(navigator.userAgent, navigator.maxTouchPoints) === 'other'
  const [settings, setSettings] = useState<Settings>(DEFAULT_SETTINGS)
  const [busy, setBusy] = useState(false)
  // Which button is waiting, so only Create game shows the running j while the game is made.
  const [creatingGame, setCreatingGame] = useState(false)
  const [error, setError] = useState('')
  const [showInvite, setShowInvite] = useState(false)
  const [peerName, setPeerName] = useState('')
  const [peerInviteUrl, setPeerInviteUrl] = useState('')
  const [peerBusy, setPeerBusy] = useState(false)
  // Set the moment Create game is pressed, so a quick double tap can't make two games.
  const creating = useRef(false)
  const set = (patch: Partial<Settings>) => setSettings((s) => ({ ...s, ...patch }))
  const organiser = loadOrganiserSession(localStorage)
  const organiserToken = organiser?.organiserToken
  const chosen = parks?.find((p) => p.id === chosenId) ?? null
  const parkName = chosen?.name ?? oneOff?.name ?? ''

  async function loadParks(): Promise<SavedPark[]> {
    const { arenas } = await call<{ arenas: SavedPark[] }>('listArenas', { organiserToken })
    setParks(arenas)
    return arenas
  }

  useEffect(() => {
    if (organiserToken) loadParks().catch((e) => setError(e instanceof Error ? e.message : String(e)))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [organiserToken])

  function choose(p: SavedPark) {
    setChosenId(p.id)
    setOneOff(null)
    setJail(p.arena.jail)
    setStart(p.arena.start)
    setStations(p.arena.stations ?? [])
    setMode('stations')
  }

  async function act(fn: () => Promise<void>) {
    setBusy(true)
    setError('')
    try {
      await fn()
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e))
    } finally {
      setBusy(false)
    }
  }

  const retry = (p: SavedPark) =>
    act(async () => {
      await call('recheckWater', { organiserToken, arenaId: p.id })
      await loadParks()
    })

  const remove = (p: SavedPark) =>
    act(async () => {
      setDeleting(null)
      await call('deleteArena', { organiserToken, arenaId: p.id })
      if (chosenId === p.id) setChosenId(null)
      await loadParks()
    })

  async function setupDone(r: { arenaId?: string; draft: ArenaDraft }) {
    setSetup(null)
    if (!r.arenaId) {
      setOneOff(r.draft)
      setChosenId(null)
      return
    }
    await act(async () => {
      const fresh = await loadParks()
      const saved = fresh.find((p) => p.id === r.arenaId)
      if (saved) choose(saved)
    })
  }

  function tap(p: LatLng) {
    if (mode === 'jail') setJail(p)
    else if (mode === 'start') setStart(p)
    else if (stations.length < MAX_STATIONS) setStations([...stations, p])
  }

  async function create() {
    if (creating.current) return
    creating.current = true
    setBusy(true)
    setCreatingGame(true)
    setError('')
    try {
      if (!chosen && !oneOff) throw new Error('Pick a park first.')
      // Only what was moved for this game; the server fills in the rest from the saved park.
      const overrides: Record<string, unknown> = {}
      if (chosen) {
        if (!same(jail, chosen.arena.jail)) overrides.jail = jail
        if (!same(start, chosen.arena.start)) overrides.start = start
        if (!same(stations, chosen.arena.stations ?? [])) overrides.stations = stations
      }
      const { code } = await call<{ code: string }>('create', {
        settings,
        organiserToken,
        ...(chosen ? { savedArenaId: chosen.id, overrides } : { draft: oneOff }),
      })
      // The phone's back gesture from step 4 must never land on a fresh step 1 and make a second game. Each forward step
      // left a history entry, so step back over them first, then replace the first one: back from step 4 then leaves.
      const crew = `/host/${code}?setup=crew`
      const depth = Math.max(0, ((window.history.state as { newGameStep?: number } | null)?.newGameStep ?? 1) - 1)
      if (depth > 0) {
        ownPop.current = true
        window.addEventListener('popstate', () => window.location.replace(crew), { once: true })
        window.history.go(-depth)
      } else window.location.replace(crew)
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e))
      setBusy(false)
      setCreatingGame(false)
      creating.current = false
    }
  }

  async function invitePeer() {
    setPeerBusy(true)
    setError('')
    try {
      const { inviteToken } = await call<{ inviteToken: string }>('createOrganiserInvite', {
        organiserToken: organiser!.organiserToken,
        name: peerName.trim(),
      })
      setPeerInviteUrl(`${window.location.origin}/organiser/${inviteToken}`)
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e))
    } finally {
      setPeerBusy(false)
    }
  }

  const parksGate = useLoaderGate(!(step === 1 && !setup && parks === null && organiserToken && !error), !!error)

  if (!organiser) {
    return (
      <DeadEnd eyebrow="kejar. · organiser" picture={<InviteKey />} title="Invite only." line="Ask an organiser for an invite link. It unlocks making games on this phone.">
        <a className="btn" href="/">
          Join a game
        </a>
      </DeadEnd>
    )
  }

  const goTo = (s: 1 | 2 | 3) => {
    setError('')
    // Back walks the history the forward steps made, so the gesture and the button always agree. The step changes at
    // once; the pop that follows sets the same step again.
    if (s < step && (window.history.state as { newGameStep?: number } | null)?.newGameStep === step) {
      ownPop.current = true
      window.history.back()
    }
    if (s > step) window.history.pushState({ newGameStep: s }, '')
    setStep(s)
  }
  const buttons = (primary: ReactNode, hasBack: boolean) => (
    <div className="btn-pair" style={{ marginTop: 8 }}>
      {hasBack && (
        <button type="button" className="btn btn-ghost" onClick={() => goTo((step - 1) as 1 | 2)}>
          Back
        </button>
      )}
      {primary}
    </div>
  )
  const nextButton = (disabled = false) => (
    <button type="button" className="btn" disabled={disabled} onClick={() => goTo((step + 1) as 2 | 3)}>
      Next
    </button>
  )
  const headingStyle = { fontSize: 32, fontWeight: 800, letterSpacing: '-0.05em', lineHeight: 1.05 } as const
  const volt = (s: string) => (
    <>
      {s}
      <span style={{ color: 'var(--volt)' }}>?</span>
    </>
  )

  // Nothing to show on step 1 until the saved parks arrive: the full-size loader, then its exit (errors show at once).
  if (parksGate.show) return <FullLoader caption="JAP, LOADING YOUR PARKS" {...parksGate.loader} />

  return (
    <Screen>
      <p className="eyebrow">{`NEW GAME · STEP ${step} OF 5`}</p>
      <SetupSteps step={step} />

      {step === 1 && (
        <>
          <div className="dart-bob" style={{ alignSelf: 'center' }}>
            <KitIcon kind="pin" />
          </div>
          <h1 style={{ ...headingStyle, textAlign: 'center' }}>{volt('Where are you')}</h1>

          {onLaptop && (
            <div className="card">
              <p style={{ fontWeight: 600 }}>Tip: create the game on your phone</p>
              <p className="muted" style={{ marginTop: 4 }}>
                Laptop maps can start in the wrong place. Phones use GPS.
              </p>
            </div>
          )}

          {setup ? (
            <div className="card" style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              <ArenaSetup initial={setup === 'new' ? undefined : setup} onDone={(r) => void setupDone(r)} />
              <button type="button" className="btn btn-ghost" onClick={() => setSetup(null)}>
                Cancel
              </button>
            </div>
          ) : (
            <>
              {parks?.length === 0 && <p className="muted">No saved parks yet.</p>}
              {parks?.map((p) => (
                <div key={p.id} className={p.id === chosenId ? 'dcard dcard-volt park park-on' : 'dcard park'} style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                  <DoodleEdge />
                  {p.id === chosenId && <Tape />}
                  <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                    <KitIcon kind="tree" />
                    <p style={{ fontSize: 22 }}>{`${p.name} · ${stationCount(p.arena.stations?.length ?? 0)}`}</p>
                  </div>
                  {!p.waterChecked && (
                    <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
                      <span className="muted">Lakes not checked</span>
                      <button type="button" className="pill" disabled={busy} onClick={() => void retry(p)}>
                        Retry
                      </button>
                    </div>
                  )}
                  {p.problems.map((problem) => (
                    <p key={problem} role="alert">
                      {problem}
                    </p>
                  ))}
                  <div style={{ display: 'flex', gap: 6 }}>
                    <button type="button" className={p.id === chosenId ? 'pill pill-on' : 'pill'} aria-label={`Use ${p.name}`} onClick={() => choose(p)}>
                      {p.id === chosenId ? 'Chosen' : 'Use'}
                    </button>
                    <button type="button" className="pill" aria-label={`Edit ${p.name}`} onClick={() => setSetup({ id: p.id, draft: p.draft })}>
                      Edit
                    </button>
                    <button type="button" className="pill" aria-label={`Delete ${p.name}`} onClick={() => setDeleting(p)}>
                      Delete
                    </button>
                  </div>
                </div>
              ))}
              {deleting && (
                <div className="card" style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                  <p style={{ fontWeight: 700 }}>{`Delete ${deleting.name}? Games already made keep their map.`}</p>
                  <div className="btn-pair">
                    <button type="button" className="btn" disabled={busy} onClick={() => void remove(deleting)}>
                      Yes, delete
                    </button>
                    <button type="button" className="btn btn-ghost" onClick={() => setDeleting(null)}>
                      Cancel
                    </button>
                  </div>
                </div>
              )}
              <button type="button" className="btn btn-ghost" onClick={() => setSetup('new')}>
                New play area
              </button>
              {oneOff && <p className="muted">{`This game only: ${oneOff.name}`}</p>}
              {chosen && (
                <>
                  {!chosen.waterChecked && <p role="status">Lakes not checked. Look at the map first.</p>}
                  <p className="muted">Move things for this game only:</p>
                  <Pills<'stations' | 'jail' | 'start'>
                    label="Place"
                    value={mode}
                    options={[
                      { value: 'stations', text: 'Stations' },
                      { value: 'jail', text: 'Penjara' },
                      { value: 'start', text: 'Start' },
                    ]}
                    onChange={setMode}
                  />
                  <PlaceMap
                    boundary={chosen.arena.boundary}
                    holes={chosen.arena.holes ?? []}
                    outline={null}
                    circle={null}
                    mode={mode}
                    stations={stations}
                    jail={jail}
                    start={start}
                    toilets={chosen.arena.toilets ?? []}
                    onTap={tap}
                    onStationRemove={(k) => setStations(stations.filter((_, i) => i !== k))}
                  />
                  <p className="muted">{`Stations: ${stations.length}`}</p>
                </>
              )}
              <ErrorText>{error}</ErrorText>
              {buttons(nextButton(!chosen && !oneOff), false)}
            </>
          )}

          <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 10 }}>
            <button
              type="button"
              className="muted"
              style={{ background: 'none', border: 0, font: 'inherit', fontSize: 12, textDecoration: 'underline', cursor: 'pointer' }}
              aria-expanded={showInvite}
              onClick={() => setShowInvite(!showInvite)}
            >
              Invite another organiser
            </button>
            {showInvite && (
              <div className="card" style={{ display: 'flex', flexDirection: 'column', gap: 8, alignSelf: 'stretch' }}>
                <label className="eyebrow" htmlFor="peerName">
                  New organiser&apos;s name
                </label>
                <input id="peerName" className="input" maxLength={40} value={peerName} onChange={(e) => setPeerName(e.target.value)} />
                <button className="btn btn-ghost" disabled={!peerName.trim() || peerBusy} onClick={invitePeer}>
                  Send invite
                </button>
                {peerInviteUrl && (
                  <p className="muted" style={{ wordBreak: 'break-all' }}>
                    {peerInviteUrl}
                  </p>
                )}
              </div>
            )}
            <a className="muted" href="/host/kit" style={{ textDecoration: 'underline', fontSize: 12 }}>
              Your kit
            </a>
          </div>
        </>
      )}

      {step === 2 && (
        <>
          <h1 style={headingStyle}>{volt('Which game')}</h1>
          <p className="muted" style={{ marginTop: -8 }}>
            {parkName}
          </p>
          <div role="radiogroup" aria-label="Game" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            {(
              [
                { value: 'core', title: 'Core', tag: 'BEST FOR FIRST-TIMERS', text: 'The chase, check-ins, Penjara and 4 easy power-ups.', stickers: CORE_STICKERS },
                { value: 'full', title: 'Full', tag: 'FOR REGULARS', text: 'Core, plus 7 more power-ups and secret legendaries.', stickers: FULL_STICKERS },
              ] as const
            ).map((m) => {
              const picked = settings.mode === m.value
              return (
                <button
                  key={m.value}
                  type="button"
                  role="radio"
                  aria-checked={picked}
                  aria-label={`Game: ${m.title}`}
                  // The check-in switch is Full only (rules §3): back to Core turns it off.
                  onClick={() => set(m.value === 'core' ? { mode: 'core', chaserSnapshot: false } : { mode: 'full' })}
                  style={{
                    textAlign: 'left',
                    color: 'var(--white)',
                    font: 'inherit',
                    cursor: 'pointer',
                    borderRadius: 18,
                    padding: 12,
                    border: `1.5px solid ${picked ? 'var(--volt)' : '#333'}`,
                    background: picked ? 'rgba(198,255,61,.06)' : 'transparent',
                  }}
                >
                  <span style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                    <b style={{ fontSize: 19, letterSpacing: '-0.03em' }}>{m.title}</b>
                    <span style={{ font: '500 9px var(--mono)', letterSpacing: '0.14em', color: 'var(--volt)' }}>{m.tag}</span>
                  </span>
                  <span style={{ display: 'block', fontSize: 13, opacity: 0.78, margin: '5px 0 7px', lineHeight: 1.35 }}>{m.text}</span>
                  <span style={{ display: 'flex', flexWrap: 'wrap' }}>
                    {m.stickers.map((k) => (
                      <Sticker key={k} kind={k} size={34} />
                    ))}
                  </span>
                </button>
              )
            })}
          </div>
          <ErrorText>{error}</ErrorText>
          {buttons(nextButton(), true)}
        </>
      )}

      {step === 3 && (
        <>
          <h1 style={headingStyle}>{volt('How long')}</h1>
          <GameSettings settings={settings} onChange={set} />

          <ErrorText>{error}</ErrorText>
          {buttons(
            <button type="button" className="btn" disabled={busy} aria-busy={creatingGame || undefined} onClick={create}>
              <Busy busy={creatingGame} label="Creating game">Create game</Busy>
            </button>,
            true,
          )}
        </>
      )}
    </Screen>
  )
}

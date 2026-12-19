import { useCallback, useState } from 'react'
import { tagIdFromQr } from '../../shared/ids.js'
import type { View } from '../../shared/views.js'
import AlertsCard from '../game/AlertsCard'
import HowToPlay from '../game/HowToPlay'
import RoleReveal from '../game/RoleReveal'
import { call } from '../game/api'
import { loadSession } from '../game/session'
import Scanner from '../game/Scanner'
import SetupMap from '../game/SetupMap'
import WalkPark from './WalkPark'
import { ErrorText, ModeBadge, Screen, tagText } from '../game/ui'
import { WaitingLine } from '../game/Runner'

const ROLE_COPY = {
  runner: 'You’re Dikejar. Hide when it starts.',
  chaser: 'You’re Kejar. Wait while Dikejar hide.',
  marshal: 'You’re a marshal. Keep everyone safe.',
}

export default function Lobby({ code, view, refresh }: { code: string; view: View; refresh: () => void }) {
  const [scanning, setScanning] = useState(false)
  const [error, setError] = useState('')
  const [walking, setWalking] = useState(false)
  const [story, setStory] = useState<boolean | null>(null) // null: follow the organiser's briefing; true/false: the player chose
  const role = view.me.role

  const link = useCallback(
    async (tagId: number | null) => {
      setScanning(false)
      if (tagId === null) return setError('That’s not a Kejar tag')
      try {
        await call('linkTag', { code, token: loadSession(localStorage, code).token, tagId })
        setError('')
        refresh()
      } catch (e) {
        setError(e instanceof Error ? e.message : String(e))
      }
    },
    [code, refresh],
  )
  const onScan = useCallback((text: string) => void link(tagIdFromQr(text)), [link])

  const token = loadSession(localStorage, code).token
  const side = role === 'runner' || role === 'chaser' ? role : null
  const briefing = view.briefing && 'open' in view.briefing ? view.briefing : null
  const showStory = side !== null && (story ?? briefing?.open === true)
  // The role reveal plays once per side on this phone (again if a redraw changes it), over whatever is below.
  const seenKey = `kejar-role-seen:${code}`
  const [seen, setSeen] = useState<string | null>(() => {
    try {
      return localStorage.getItem(seenKey)
    } catch {
      return null
    }
  })
  const revealDone = useCallback(() => {
    if (!side) return
    try {
      localStorage.setItem(seenKey, side)
    } catch {
      // Storage blocked: it just plays again next time.
    }
    setSeen(side)
  }, [seenKey, side])
  const reveal = side && seen !== side ? <RoleReveal key={side} side={side} onDone={revealDone} /> : null
  const tell = (action: 'briefOpened' | 'briefReady') => {
    if (!token) return
    void call(action, { code, token }).then(refresh, () => {})
  }
  if (walking && role === 'marshal' && token) {
    return <WalkPark code={code} view={view} credentials={{ token }} refresh={refresh} onBack={() => setWalking(false)} />
  }

  if (showStory && side) {
    return (
      <>
      {reveal}
      <HowToPlay
        side={side}
        mode={view.settings.mode}
        snapshot={view.settings.chaserSnapshot === true}
        onClose={() => setStory(false)}
        onOpened={() => tell('briefOpened')}
        onReady={() => tell('briefReady')}
      />
      </>
    )
  }

  return (
    <Screen eyebrow={`kejar. · game ${code}`}>
      {reveal}
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12 }}>
        <h1 style={{ fontSize: 30, fontWeight: 700, letterSpacing: '-0.04em' }}>Hi {view.me.name}</h1>
        <ModeBadge mode={view.settings.mode} />
      </div>
      {role ? <p className="muted">{ROLE_COPY[role]}</p> : <WaitingLine>Waiting for your side</WaitingLine>}
      {/* Marshals are the helper: the hidden card is the organiser's alone (rules doc §9b), so no panel here. */}
      {role === 'marshal' && <SetupMap view={view} />}
      {role === 'marshal' && token && (
        <button type="button" className="btn btn-ghost" onClick={() => setWalking(true)}>
          Walk the park
        </button>
      )}

      {role === 'runner' && (
        <div className="card">
          <p className="eyebrow">Your tag</p>
          <p className="mono" style={{ fontSize: 28, fontWeight: 600 }}>
            {tagText(view.me.tag_id)}
          </p>
          {!scanning && (
            <button
              className="btn"
              style={{ marginTop: 10 }}
              onClick={() => {
                setError('')
                setScanning(true)
              }}
            >
              {view.me.tag_id === null ? 'Scan tag' : 'Rescan'}
            </button>
          )}
        </div>
      )}
      {scanning && (
        <Scanner
          onResult={onScan}
          onCancel={() => setScanning(false)}
          numberFallback={{ label: 'Or type the tag number', onNumber: (n) => void link(n) }}
        />
      )}
      {side && (
        <button type="button" className="doodle-link" style={{ alignSelf: 'center' }} onClick={() => setStory(true)}>
          How to play
        </button>
      )}
      <ErrorText>{error}</ErrorText>
      <AlertsCard code={code} view={view} onDone={refresh} />
      <WaitingLine>Waiting for the start</WaitingLine>
    </Screen>
  )
}

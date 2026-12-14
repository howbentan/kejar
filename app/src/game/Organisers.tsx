import { useEffect, useState } from 'react'
import { call } from './api'
import { ErrorText } from './ui'

interface Organiser {
  id: string
  name: string
  you: boolean
}

/**
 * The organisers panel on Create a game (2026-12-14): everyone in the organisation, a fresh sign-in link or a red
 * remove for each other organiser (remove asks first), and the box to invite a new one.
 */
export default function Organisers({ organiserToken }: { organiserToken: string }) {
  const [list, setList] = useState<Organiser[] | null>(null)
  const [asking, setAsking] = useState<Organiser | null>(null)
  const [busy, setBusy] = useState(false)
  const [name, setName] = useState('')
  const [link, setLink] = useState('')
  const [error, setError] = useState('')

  const fail = (e: unknown) => setError(e instanceof Error ? e.message : String(e))

  useEffect(() => {
    call<{ organisers: Organiser[] }>('listOrganisers', { organiserToken })
      .then((r) => setList(r.organisers))
      .catch(fail)
  }, [organiserToken])

  async function invite(body: object) {
    setBusy(true)
    setError('')
    try {
      const { inviteToken } = await call<{ inviteToken: string }>('createOrganiserInvite', { organiserToken, ...body })
      setLink(`${window.location.origin}/organiser/${inviteToken}`)
    } catch (e) {
      fail(e)
    } finally {
      setBusy(false)
    }
  }

  async function remove(o: Organiser) {
    setBusy(true)
    setError('')
    try {
      await call('removeOrganiser', { organiserToken, organiserId: o.id })
      setList((l) => l?.filter((x) => x.id !== o.id) ?? null)
      setAsking(null)
    } catch (e) {
      fail(e)
    } finally {
      setBusy(false)
    }
  }

  return (
    <div style={{ display: 'grid', gap: 22, alignSelf: 'stretch', marginTop: 10 }}>
      <div className="card" style={{ display: 'grid', gap: 10 }}>
        <span className="eyebrow">organisers</span>
        {list?.map((o) => (
          <div key={o.id} className="org-row">
            <span className="org-name">{o.name}</span>
            {o.you ? (
              <span className="org-you">you</span>
            ) : (
              <>
                <button type="button" className="btn btn-ghost btn-mini" disabled={busy} aria-label={`New link for ${o.name}`} onClick={() => invite({ organiserId: o.id, name: o.name })}>
                  new link
                </button>
                <button type="button" className="btn btn-danger btn-mini" disabled={busy} aria-label={`Remove ${o.name}`} onClick={() => setAsking(o)}>
                  remove
                </button>
              </>
            )}
          </div>
        ))}
      </div>
      <div className="card" style={{ display: 'grid', gap: 10 }}>
        <label className="eyebrow" htmlFor="peerName">
          New organiser&apos;s name
        </label>
        <input id="peerName" className="input" maxLength={40} value={name} onChange={(e) => setName(e.target.value)} />
        <button className="btn btn-ghost" disabled={!name.trim() || busy} onClick={() => invite({ name: name.trim() })}>
          Send invite
        </button>
      </div>
      {link && (
        <p className="muted" style={{ wordBreak: 'break-all', margin: 0 }}>
          {link}
        </p>
      )}
      <ErrorText>{error}</ErrorText>
      {asking && (
        <div className="org-dim">
          <div className="card org-confirm" role="dialog" aria-label={`Remove ${asking.name}?`}>
            <span className="eyebrow cap-red">buang?</span>
            <p className="org-ask">{`Remove ${asking.name}?`}</p>
            <p className="muted" style={{ margin: 0 }}>{`${asking.name}'s games pass to you.`}</p>
            <div style={{ display: 'flex', gap: 12, justifyContent: 'center' }}>
              <button type="button" className="btn btn-ghost btn-mini" disabled={busy} onClick={() => setAsking(null)}>
                Keep
              </button>
              <button type="button" className="btn btn-danger btn-mini" disabled={busy} aria-busy={busy || undefined} onClick={() => remove(asking)}>
                Remove
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}

import { useEffect, useRef, useState } from 'react'
import type { ShareCardData } from '../../../shared/shareCard.js'
import type { View } from '../../../shared/views.js'
import { call } from '../api'
import { loadSession } from '../session'
import { cardBase } from './base'
import { drawCard } from './draw'
import { CARD_H, CARD_W, cardLayout } from './layout'

const FILE = 'kejar-card.png'

/**
 * "Share your card" on the results screen (share card design, 2026-11-30): a Dikejar or Kejar makes their own card,
 * sees it, and shares it through the phone's share sheet (Instagram is one tap) or saves it. Marshals get nothing.
 */
export function ShareCardButton({ code, view }: { code: string; view: View }) {
  const [open, setOpen] = useState(false)
  if (view.me.role !== 'runner' && view.me.role !== 'chaser') return null
  return (
    <>
      <button type="button" className="btn" onClick={() => setOpen(true)}>
        Share your card
      </button>
      {open && <Preview code={code} onClose={() => setOpen(false)} />}
    </>
  )
}

function Preview({ code, onClose }: { code: string; onClose: () => void }) {
  const [file, setFile] = useState<File | null>(null)
  const [url, setUrl] = useState<string | null>(null)
  const [error, setError] = useState('')
  const started = useRef(false)

  useEffect(() => {
    if (started.current) return
    started.current = true
    void (async () => {
      try {
        const data = await call<ShareCardData>('shareCard', { code, token: loadSession(localStorage, code).token })
        const layout = cardLayout(data)
        const points = [...layout.route.points, ...layout.stickers.map((s) => s.at), data.arena.jail]
        const base = await cardBase(data.arena, points, CARD_W, CARD_H)
        const canvas = document.createElement('canvas')
        await drawCard(canvas, layout, base, data.arena, { footer: true })
        const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/png'))
        if (!blob) throw new Error('This phone could not save the card')
        // Ready before Share is tapped: iPhone drops a share that waits on anything after the tap.
        setFile(new File([blob], FILE, { type: 'image/png' }))
        setUrl(URL.createObjectURL(blob))
      } catch (e) {
        setError(e instanceof Error ? e.message : String(e))
      }
    })()
  }, [code])
  useEffect(() => () => void (url && URL.revokeObjectURL(url)), [url])

  const canShare = !!file && typeof navigator.canShare === 'function' && navigator.canShare({ files: [file] })
  const share = () => {
    if (file) navigator.share({ files: [file] }).catch(() => {})
  }
  const save = () => {
    if (!url) return
    const a = document.createElement('a')
    a.href = url
    a.download = FILE
    a.click()
  }

  return (
    <div className="share-card-sheet" role="dialog" aria-modal="true" aria-label="Your card">
      {error ? (
        <p className="share-card-error">{error}</p>
      ) : url ? (
        <img className="share-card-img" src={url} alt="Your share card" />
      ) : (
        <p className="share-card-wait">Drawing your card…</p>
      )}
      <div className="share-card-actions">
        {canShare && (
          <button type="button" className="btn" onClick={share}>
            Share
          </button>
        )}
        {url && (
          <button type="button" className={canShare ? 'btn btn-ghost' : 'btn'} onClick={save}>
            Save image
          </button>
        )}
        <button type="button" className="btn btn-ghost" onClick={onClose}>
          Close
        </button>
      </div>
    </div>
  )
}

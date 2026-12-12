import { useEffect, useRef, useState, type ReactNode } from 'react'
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

/** The share screen's icons, drawn in the doodle line weight. */
const ICON = {
  close: <path d="M6 6 L18 18 M18 6 L6 18" />,
  save: (
    <>
      <path d="M12 4 L12 15 M7 10 L12 15 L17 10" />
      <path d="M5 19 L19 19" />
    </>
  ),
  share: (
    <>
      <rect x="4" y="4" width="16" height="16" rx="5" />
      <circle cx="12" cy="12" r="3.6" />
      <circle cx="16.6" cy="7.4" r="0.6" />
    </>
  ),
}
const Icon = ({ kind }: { kind: keyof typeof ICON }) => (
  <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    {ICON[kind]}
  </svg>
)

/** Draws the card to a PNG blob; `footer` adds the park and handle row (only on the copy that leaves the phone). */
async function drawPng(...[layout, base, arena, footer]: [ReturnType<typeof cardLayout>, Awaited<ReturnType<typeof cardBase>>, ShareCardData['arena'], boolean]): Promise<Blob> {
  const canvas = document.createElement('canvas')
  await drawCard(canvas, layout, base, arena, { footer })
  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/png'))
  if (!blob) throw new Error('This phone could not save the card')
  return blob
}

/**
 * The share screen (share card v2): the card fills the screen, with close, save and share floating over its last row.
 * The screen copy leaves the footer off; the copy that is shared or saved has it. Both are drawn up front, since
 * an iPhone drops a share that waits on anything after the tap.
 */
function Preview({ code, onClose }: { code: string; onClose: () => void }) {
  const card = useCard(code)
  return (
    <div className="share-card-sheet" role="dialog" aria-modal="true" aria-label="Your card">
      {card.error ? (
        <p className="share-card-error">{card.error}</p>
      ) : card.url ? (
        <img className="share-card-img" src={card.url} alt="Your share card" />
      ) : (
        <p className="share-card-wait">Drawing your card…</p>
      )}
      <ShareBar card={card} onClose={onClose} />
    </div>
  )
}

/**
 * Game over, card first (jom mamak design 2026-12-12): the card sits in the page, with `jom` and the share bar fixed
 * under it. Nothing shows until the card is drawn; `onReady` says whether it was (false when it couldn't be made).
 */
export function ShareCardInline({ code, onReady, onClose, jom }: { code: string; onReady: (ready: boolean) => void; onClose: () => void; jom: ReactNode }) {
  const card = useCard(code)
  const ready = !!card.url && !card.error
  const latestReady = useRef(onReady)
  latestReady.current = onReady
  useEffect(() => {
    if (card.error) latestReady.current(false)
    else if (card.url) latestReady.current(true)
  }, [card.error, card.url])
  if (!ready) return null
  return (
    <div className="share-card-inline">
      <img className="share-card-img" src={card.url!} alt="Your share card" />
      <div className="share-card-foot">
        {jom}
        <ShareBar card={card} onClose={onClose} />
      </div>
    </div>
  )
}

type Card = ReturnType<typeof useCard>

function ShareBar({ card, onClose }: { card: Card; onClose: () => void }) {
  const { file, saveUrl } = card
  const canShare = !!file && typeof navigator.canShare === 'function' && navigator.canShare({ files: [file] })
  const share = () => {
    if (file) navigator.share({ files: [file] }).catch(() => {})
  }
  const save = () => {
    if (!saveUrl) return
    const a = document.createElement('a')
    a.href = saveUrl
    a.download = FILE
    a.click()
  }
  return (
    <div className="share-card-bar">
      <button type="button" className="share-btn share-close" aria-label="Close" onClick={onClose}>
        <Icon kind="close" />
      </button>
      {saveUrl && (
        <button type="button" className="share-btn" aria-label="Save image" onClick={save}>
          <Icon kind="save" />
          <span>save</span>
        </button>
      )}
      {canShare && (
        <button type="button" className="share-btn share-primary" aria-label="Share" onClick={share}>
          <Icon kind="share" />
          <span>share</span>
        </button>
      )}
    </div>
  )
}

/** Draws my card once: the screen copy (`url`), and the copy to share or save (`file`, `saveUrl`). */
function useCard(code: string) {
  const [file, setFile] = useState<File | null>(null)
  const [url, setUrl] = useState<string | null>(null)
  const [saveUrl, setSaveUrl] = useState<string | null>(null)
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
        const screenPng = await drawPng(layout, base, data.arena, false)
        const sharePng = await drawPng(layout, base, data.arena, true)
        setFile(new File([sharePng], FILE, { type: 'image/png' }))
        setSaveUrl(URL.createObjectURL(sharePng))
        setUrl(URL.createObjectURL(screenPng))
      } catch (e) {
        setError(e instanceof Error ? e.message : String(e))
      }
    })()
  }, [code])
  useEffect(() => () => void (url && URL.revokeObjectURL(url)), [url])
  useEffect(() => () => void (saveUrl && URL.revokeObjectURL(saveUrl)), [saveUrl])

  return { file, url, saveUrl, error }
}

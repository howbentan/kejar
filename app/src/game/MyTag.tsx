import { useEffect, useState } from 'react'
import { tagQr } from '../../shared/ids.js'
import { qrDataUrl } from './qr'
import Stamp from './Stamp'

/**
 * The phone tag (owner, 2026-12-14): a backup for a Dikejar with no printed tag. A small "my tag" chip above the dock
 * opens the tag full screen: the printed tag's own QR (`KEJAR:TAG:<n>`) and number, so the Kejar's normal scan catches
 * with it and the server's checks don't change. Printed tags stay the main way.
 */
export default function MyTag({ tagId }: { tagId: number | null }) {
  const [open, setOpen] = useState(false)
  const [qr, setQr] = useState('')
  useEffect(() => {
    if (!open || tagId === null) return
    let live = true
    void qrDataUrl(tagQr(tagId)).then((u) => live && setQr(u), () => live && setQr(''))
    return () => {
      live = false
    }
  }, [open, tagId])

  if (tagId === null) return null
  const number = `#${String(tagId).padStart(2, '0')}`
  if (!open) {
    return (
      <button type="button" className="my-tag-chip" onClick={() => setOpen(true)}>
        <span className="my-tag-icon" aria-hidden="true" />
        my tag
      </button>
    )
  }
  return (
    <div className="my-tag" role="dialog" aria-modal="true" aria-label={`My tag ${number}`}>
      <Stamp text="kena!" colour="#E63946" />
      <div className="my-tag-card">
        {qr && <img src={qr} alt={`Tag ${number} QR code`} />}
        <p className="my-tag-number">{number}</p>
      </div>
      <p className="my-tag-title">show the kejar.</p>
      <p className="my-tag-sub">screen at full brightness.</p>
      <button type="button" className="btn btn-ghost" onClick={() => setOpen(false)}>
        close
      </button>
    </div>
  )
}

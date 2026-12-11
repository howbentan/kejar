import oops1 from '../assets/oops/oops-1.webp'
import oops2 from '../assets/oops/oops-2.webp'
import oops3 from '../assets/oops/oops-3.webp'
import oops4 from '../assets/oops/oops-4.webp'
import oops5 from '../assets/oops/oops-5.webp'
import oops6 from '../assets/oops/oops-6.webp'
import oops7 from '../assets/oops/oops-7.webp'

/** The meme pictures a bad scan can pop (personal details are blurred into the files themselves). */
export const OOPS_PICS: readonly string[] = [oops1, oops2, oops3, oops4, oops5, oops6, oops7]
export const OOPS_STAMPS: readonly string[] = ['salah!', 'eh?', 'aiyo!', 'tak boleh!', 'hah?']

export type Oops = { pic: string; stamp: string }

/** A random picture and stamp, never the same picture as last time. */
export function pickOops(prev: string | null, rand: () => number = Math.random): Oops {
  const pics = OOPS_PICS.filter((p) => p !== prev)
  const at = (n: number) => Math.min(n - 1, Math.floor(rand() * n))
  return { pic: pics[at(pics.length)], stamp: OOPS_STAMPS[at(OOPS_STAMPS.length)] }
}

/**
 * Any scan that goes wrong (scan oops, 2026-12-11): a meme picture pops in as a taped polaroid, a stamp lands under
 * it, then the real reason and Scan again. A tap anywhere else closes it. It sits under the SOS button.
 */
export default function ScanOops({ oops, message, onAgain, onClose }: { oops: Oops; message: string; onAgain: () => void; onClose: () => void }) {
  return (
    <div className="scan-oops" onClick={onClose}>
      <div className="oops-pol">
        <span className="oops-tape" />
        <img src={oops.pic} alt="" />
      </div>
      <span className="oops-stamp">{oops.stamp}</span>
      <p className="oops-msg" role="alert">
        {message}
      </p>
      <button
        type="button"
        className="oops-again"
        onClick={(e) => {
          e.stopPropagation()
          onAgain()
        }}
      >
        scan again
      </button>
    </div>
  )
}

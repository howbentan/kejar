import { DeadEnd, Spark, WalkOff } from '../game/brand'

/** A marshal took this player out (brand pass, 2026-12-11: a figure walking out a door, a red keluar! stamp). */
export default function Removed() {
  return (
    <DeadEnd
      eyebrow="kejar."
      picture={<><WalkOff /><Spark x="12%" y={150} colour="var(--danger)" /></>}
      stamp="keluar!"
      stampColour="var(--danger)"
      title="A marshal took you out."
      line="Leave the play area. A mistake? Find a marshal."
    >
      <a className="btn" href="/">
        Home
      </a>
    </DeadEnd>
  )
}

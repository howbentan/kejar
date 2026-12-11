import { DeadEnd, Spark, TornTicket } from '../game/brand'

/**
 * The organiser called the game off (cancel design, 2026-11-16): everyone lands here, with no results. Brand pass
 * (2026-12-11): a torn kejar ticket and a batal! stamp.
 */
export default function Cancelled({ code, organiser = false }: { code: string; organiser?: boolean }) {
  return (
    <DeadEnd
      eyebrow={`kejar. · game ${code.toUpperCase()}`}
      picture={<><TornTicket /><Spark x="80%" y={130} /></>}
      stamp="batal!"
      stampColour="var(--white)"
      title="Game cancelled"
      line={organiser ? 'You cancelled it. No results this time.' : 'No results this time.'}
    >
      <a className="btn" href="/">
        Home
      </a>
    </DeadEnd>
  )
}

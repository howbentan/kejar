import { OverTheLine } from '../game/brand'
import Stamp from '../game/Stamp'
import type { View } from '../../shared/views.js'
import GameMap from '../game/Map'
import { Screen } from '../game/ui'
import { Feed } from './RunnerChase'

/**
 * Disqualified for leaving the play area twice (Luar Garisan). Not Penjara: no ticket, no walk, no Settle and
 * nothing to scan. They just watch the round on the delayed spectator map and read the feed.
 */
export default function LuarGarisan({ view }: { view: View }) {
  return (
    <Screen eyebrow="LUAR GARISAN">
      <h1 className="jail-title">
        Luar Garisan<span style={{ color: 'var(--volt)' }}>.</span>
      </h1>
      <div style={{ display: 'grid', justifyItems: 'center', gap: 4 }}>
        <OverTheLine />
        <Stamp text="luar garisan!" small colour="var(--danger)" />
      </div>
      <p className="muted">Alamak, you left the area. No win this round, but watch on.</p>
      <GameMap arena={view.arena} dots={view.dots} height={240} />
      <p className="eyebrow" style={{ textAlign: 'center' }}>
        {`Spectator view · ${view.settings.spectatorDelayMin} min delayed`}
      </p>
      <Feed view={view} />
    </Screen>
  )
}

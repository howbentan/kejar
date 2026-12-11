import { routeFor } from './routes'
import { CrashGuard } from './game/Crashed'
import { MotionRoot } from './game/motion'
import { DeadEnd, LostPhoto } from './game/brand'
import GameScreen from './screens/GameScreen'
import Home from './screens/Home'
import HostLobby from './screens/HostLobby'
import HostNew from './screens/HostNew'
import Join from './screens/Join'
import MarshalRedeem from './screens/MarshalRedeem'
import OrganiserRedeem from './screens/OrganiserRedeem'
import PhoneMove from './screens/PhoneMove'
import YourKit from './screens/YourKit'
import { HostWalk } from './screens/WalkPark'
import PrintSlips from './screens/PrintSlips'
import PrintTags from './screens/PrintTags'
import WhatIsKejar from './screens/WhatIsKejar'

export default function App() {
  return (
    <MotionRoot>
      <CrashGuard>
        <Routed />
      </CrashGuard>
    </MotionRoot>
  )
}

function Routed() {
  const { route, code, token } = routeFor(window.location.pathname)
  switch (route) {
    case 'home':
      return <Home />
    case 'host-new':
      return <HostNew />
    case 'host-kit':
      return <YourKit />
    case 'what':
      return <WhatIsKejar />
    case 'host-lobby':
      return <HostLobby code={code!} />
    case 'host-walk':
      return <HostWalk code={code!} />
    case 'join':
      return <Join code={code!} />
    case 'game':
      return <GameScreen code={code!} />
    case 'print-tags':
      return <PrintTags />
    case 'print-slips':
      return <PrintSlips />
    case 'organiser-redeem':
      return <OrganiserRedeem token={token!} />
    case 'marshal-redeem':
      return <MarshalRedeem code={code!} token={token!} />
    case 'phone-move':
      return <PhoneMove code={code!} token={token!} />
    default:
      return (
        <DeadEnd eyebrow="kejar." picture={<LostPhoto />} stamp="sesat!" title="This page got lost." line="Check the link, or start again from home.">
          <a className="btn" href="/">
            Home
          </a>
        </DeadEnd>
      )
  }
}

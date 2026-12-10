import { Component, type ReactNode } from 'react'
import { Screen } from './ui'

type Props = { children: ReactNode; reload?: () => void }

/**
 * Catches a screen that throws while rendering. Without it React unmounts everything and the phone is left on a
 * blank page; with it the player sees what happened and one tap brings the game back (their session is in
 * localStorage, so a reload puts them straight back where they were).
 */
export class CrashGuard extends Component<Props, { broke: boolean }> {
  state = { broke: false }

  static getDerivedStateFromError() {
    return { broke: true }
  }

  componentDidCatch(error: unknown) {
    console.error('[screen]', error)
  }

  render() {
    if (!this.state.broke) return this.props.children
    const reload = this.props.reload ?? (() => window.location.reload())
    return (
      <Screen centred>
        <h1>This screen broke</h1>
        <p>You're still in the game. Reload to get back to it.</p>
        <button type="button" className="btn" onClick={reload}>
          Reload
        </button>
      </Screen>
    )
  }
}

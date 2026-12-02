import { Component } from 'react'
import type { ReactNode } from 'react'

import { Button, Card } from './ui'

interface ErrorBoundaryProps {
  children: ReactNode
}

interface ErrorBoundaryState {
  failed: boolean
}

export class ErrorBoundary extends Component<
  ErrorBoundaryProps,
  ErrorBoundaryState
> {
  state: ErrorBoundaryState = { failed: false }

  static getDerivedStateFromError(): ErrorBoundaryState {
    return { failed: true }
  }

  componentDidCatch(): void {
    // Never serialize wallet state or error details into logs. The fallback
    // offers a reload without exposing secrets to a console capture.
  }

  render(): ReactNode {
    if (!this.state.failed) {
      return this.props.children
    }

    return (
      <main className="mx-auto grid min-h-screen max-w-xl place-items-center px-4 py-10">
        <Card>
          <h1 className="text-2xl font-semibold">The wallet stopped unexpectedly</h1>
          <p className="mt-3 text-sm text-muted">
            Reload the page to try again. Your encrypted vault remains in this
            browser and is not affected by a display failure.
          </p>
          <div className="mt-5 flex flex-wrap gap-3">
            <Button type="button" onClick={() => window.location.reload()}>
              Reload wallet
            </Button>
            <Button
              type="button"
              variant="secondary"
              onClick={() => this.setState({ failed: false })}
            >
              Try again
            </Button>
          </div>
        </Card>
      </main>
    )
  }
}

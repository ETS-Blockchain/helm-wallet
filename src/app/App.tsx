import { AppShell } from './AppShell'
import { ErrorBoundary } from './ErrorBoundary'
import { AppProviders } from './providers'

export default function App() {
  return (
    <ErrorBoundary>
      <AppProviders>
        <AppShell />
      </AppProviders>
    </ErrorBoundary>
  )
}

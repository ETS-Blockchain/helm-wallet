import { useEffect, useRef } from 'react'

import { HomeView } from '../features/home/HomeView'
import { AccountsView } from '../features/accounts/AccountsView'
import { ActivityView } from '../features/activity/ActivityView'
import { ReceiveView } from '../features/receive/ReceiveView'
import { SendView } from '../features/send/SendView'
import { SettingsView } from '../features/settings/SettingsView'
import { VaultGate } from '../features/vault/VaultGate'
import { useApp } from './appContext'
import type { AppContextValue } from './appContext'
import { cx } from './cx'
import { VIEWS, viewMeta } from './router'
import type { ViewId } from './router'
import { useHashRoute } from './useHashRoute'
import { Badge, Button, Card, InlineNotice } from './ui'

function PrimaryNav({ view }: { view: ViewId }) {
  return (
    <nav aria-label="Primary" className="min-w-0">
      <ul className="flex gap-1 overflow-x-auto pb-1 lg:flex-col lg:overflow-visible">
        {VIEWS.map((item) => (
          <li key={item.id}>
            <a
              href={item.path}
              aria-current={item.id === view ? 'page' : undefined}
              className={cx(
                'flex min-h-11 items-center rounded-xl px-3 py-2 text-sm font-medium whitespace-nowrap transition-colors',
                item.id === view
                  ? 'bg-accent-soft text-accent'
                  : 'text-muted hover:bg-surface-muted hover:text-ink',
              )}
            >
              {item.label}
            </a>
          </li>
        ))}
      </ul>
    </nav>
  )
}

function ViewContent({ view }: { view: ViewId }) {
  switch (view) {
    case 'send':
      return <SendView />
    case 'receive':
      return <ReceiveView />
    case 'activity':
      return <ActivityView />
    case 'accounts':
      return <AccountsView />
    case 'settings':
      return <SettingsView />
    case 'home':
    default:
      return <HomeView />
  }
}

const NEXT_THEME = {
  system: 'light',
  light: 'dark',
  dark: 'system',
} as const

const THEME_LABEL = {
  system: 'System',
  light: 'Light',
  dark: 'Dark',
} as const

function LoadingScreen() {
  return (
    <main className="grid min-h-screen place-items-center px-4">
      <p role="status" className="text-sm text-muted">
        Opening encrypted wallet storage…
      </p>
    </main>
  )
}

function StartupFailure({ message }: { message: string }) {
  return (
    <main className="grid min-h-screen place-items-center px-4 py-10">
      <Card className="max-w-xl">
        <h1 className="text-2xl font-semibold">The wallet could not start</h1>
        <p className="mt-3 text-sm text-muted">{message}</p>
        <Button className="mt-5" onClick={() => window.location.reload()}>
          Reload wallet
        </Button>
      </Card>
    </main>
  )
}

export function Shell({ app }: { app: AppContextValue }) {
  const { view } = useHashRoute()
  const meta = viewMeta(view)
  const headingRef = useRef<HTMLHeadingElement>(null)
  const lastView = useRef<ViewId>(view)

  const hasVault = app.vaultStatus?.exists ?? false
  const locked = app.vaultStatus?.locked ?? true
  const unlocked = hasVault && !locked

  useEffect(() => {
    if (lastView.current === view) {
      return
    }
    lastView.current = view
    headingRef.current?.focus()
    if (typeof document !== 'undefined') {
      document.documentElement.scrollTop = 0
      document.body.scrollTop = 0
    }
  }, [meta.title, view])

  if (app.status === 'loading') {
    return <LoadingScreen />
  }

  if (app.status === 'error') {
    return (
      <StartupFailure
        message={
          app.startupError ??
          'The wallet storage could not be opened in this browser.'
        }
      />
    )
  }

  return (
    <div className="flex min-h-screen flex-col bg-canvas text-ink">
      <a className="skip-link" href="#main-content">
        Skip to content
      </a>

      <header className="border-b border-line bg-surface">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center gap-3 px-4 py-3 sm:px-6">
          <a
            href="#/"
            className="flex min-h-11 items-center gap-2 rounded-xl px-1 text-lg font-semibold tracking-tight"
          >
            <span
              aria-hidden="true"
              className="grid size-8 place-items-center rounded-lg bg-accent text-sm font-bold text-accent-ink"
            >
              H
            </span>
            <span>
              Helm <span className="text-muted">Wallet</span>
            </span>
          </a>

          <div className="ml-auto flex flex-wrap items-center gap-2">
            <Badge tone={app.online ? 'success' : 'warning'}>
              {app.online ? 'Online' : 'Offline'}
            </Badge>
            {unlocked ? (
              <Badge tone="accent">Unlocked</Badge>
            ) : (
              <Badge tone="neutral">Locked</Badge>
            )}
            <Button
              variant="ghost"
              size="sm"
              aria-label={`Current theme: ${THEME_LABEL[app.theme]}. Switch theme.`}
              onClick={() => app.setTheme(NEXT_THEME[app.theme])}
            >
              Theme: {THEME_LABEL[app.theme]}
            </Button>
            {unlocked ? (
              <Button
                variant="secondary"
                size="sm"
                onClick={() => app.services?.vault.lock()}
              >
                Lock
              </Button>
            ) : null}
          </div>
        </div>
      </header>

      {app.runtimeConfigError !== null && unlocked ? (
        <div className="mx-auto w-full max-w-6xl px-4 pt-4 sm:px-6">
          <InlineNotice tone="warning">
            The dedicated-node runtime configuration could not be loaded. Custom
            node profiles can still be used. {app.runtimeConfigError}
          </InlineNotice>
        </div>
      ) : null}

      {!unlocked ? (
        <main
          id="main-content"
          tabIndex={-1}
          className="mx-auto w-full max-w-6xl flex-1 px-4 py-8 sm:px-6"
        >
          <VaultGate hasVault={hasVault} lockReason={app.lockReason} />
        </main>
      ) : (
        <div className="mx-auto grid w-full max-w-6xl flex-1 gap-6 px-4 py-6 sm:px-6 lg:grid-cols-[210px_minmax(0,1fr)] lg:py-8">
          <PrimaryNav view={view} />
          <main id="main-content" tabIndex={-1} className="min-w-0">
            <div className="mb-5">
              <p className="text-xs font-semibold uppercase tracking-[0.14em] text-muted">
                Helm Wallet
              </p>
              <h1
                ref={headingRef}
                tabIndex={-1}
                className="mt-1 text-2xl font-semibold outline-none sm:text-3xl"
              >
                {meta.title}
              </h1>
              <p className="mt-1 text-sm text-muted">{meta.description}</p>
            </div>
            <ViewContent view={view} />
          </main>
        </div>
      )}

      <footer className="border-t border-line bg-surface">
        <div className="mx-auto max-w-6xl px-4 py-6 text-xs text-muted sm:px-6">
          Non-custodial browser wallet. Activity is local to this browser
          profile. No telemetry, analytics, or third-party assets.
        </div>
      </footer>

      <div role="status" aria-live="polite" className="sr-only">
        {meta.title} view
      </div>
    </div>
  )
}

export function AppShell() {
  return <Shell app={useApp()} />
}

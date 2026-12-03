import { useEffect, useRef } from 'react'

import { HomeView } from '../features/home/HomeView'
import { AccountsView } from '../features/accounts/AccountsView'
import { ActivityView } from '../features/activity/ActivityView'
import { ReceiveView } from '../features/receive/ReceiveView'
import { SendView } from '../features/send/SendView'
import { SettingsView } from '../features/settings/SettingsView'
import { VaultGate } from '../features/vault/VaultGate'
import { AddressMark } from './AddressMark'
import { useApp } from './appContext'
import type { AppContextValue } from './appContext'
import { cx } from './cx'
import { HelmMark, Icon } from './icons'
import type { IconName } from './icons'
import { VIEWS, viewMeta } from './router'
import type { ViewId } from './router'
import { useHashRoute } from './useHashRoute'
import { Badge, Button, Card, InlineNotice } from './ui'

const NAV_ICON: Record<ViewId, IconName> = {
  home: 'home',
  send: 'send',
  receive: 'arrow-down-left',
  activity: 'activity',
  accounts: 'wallet',
  settings: 'settings',
}

function shortAddress(address: string): string {
  return address.length > 16
    ? `${address.slice(0, 6)}…${address.slice(-6)}`
    : address
}

function PrimaryNav({ app, view }: { app: AppContextValue; view: ViewId }) {
  const account = app.selectedAccount
  return (
    <nav aria-label="Primary" className="min-w-0">
      <ul className="grid grid-cols-3 gap-1 lg:grid-cols-1">
        {VIEWS.map((item) => {
          const active = item.id === view
          return (
            <li key={item.id}>
              <a
                href={item.path}
                aria-current={active ? 'page' : undefined}
                aria-label={item.label}
                className={cx(
                  'flex min-h-11 items-center justify-center gap-2 rounded-[10px] px-2 py-2 text-[13px] font-medium whitespace-nowrap transition-colors sm:text-sm lg:justify-start lg:gap-2.5 lg:px-3',
                  active
                    ? 'bg-accent-soft text-accent'
                    : 'text-muted hover:bg-surface-muted hover:text-ink',
                )}
              >
                <Icon
                  name={NAV_ICON[item.id]}
                  size={17}
                  className={active ? 'opacity-100' : 'opacity-75'}
                />
                <span className={item.id === 'activity' ? 'sm:hidden' : 'hidden'}>
                  {item.id === 'activity' ? 'Sent' : null}
                </span>
                <span className={item.id === 'activity' ? 'hidden sm:inline' : ''}>
                  {item.label}
                </span>
                {active ? (
                  <span
                    aria-hidden="true"
                    className="ml-auto hidden size-1.5 rounded-full bg-accent lg:block"
                  />
                ) : null}
              </a>
            </li>
          )
        })}
      </ul>

      <div className="mt-6 hidden rounded-[12px] border border-line bg-surface p-3 shadow-panel lg:block">
        <div className="flex items-center justify-between gap-2">
          <span className="text-[11px] font-semibold tracking-[0.12em] text-muted uppercase">
            Vault
          </span>
          <Badge tone={app.vaultStatus?.locked ? 'neutral' : 'accent'} dot>
            {app.vaultStatus?.locked ? 'Locked' : 'Unlocked'}
          </Badge>
        </div>

        {account === null ? (
          <>
            <p className="mt-3 text-sm font-medium">No account selected</p>
            <p className="mt-1 text-xs text-muted">
              Create or choose an account to begin.
            </p>
          </>
        ) : (
          <div className="mt-3 flex items-center gap-2.5">
            <AddressMark address={account.address} size={32} />
            <div className="min-w-0">
              <p className="text-xs font-medium text-ink">Selected account</p>
              <p className="truncate font-mono text-[10px] text-muted">
                {shortAddress(account.address)}
              </p>
            </div>
          </div>
        )}

        <p className="mt-3 text-[11px] leading-relaxed text-muted">
          Encrypted locally. The vault locks after 15 minutes.
        </p>
      </div>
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

const THEME_ICON: Record<AppContextValue['theme'], IconName> = {
  system: 'monitor',
  light: 'sun',
  dark: 'moon',
}

function connectivityLabel(online: boolean): string {
  return online ? 'Network hint: online' : 'Network hint: offline'
}

function connectivityHint(online: boolean): string {
  return online
    ? 'The browser reports a network connection. This is only a hint and does not prove Internet access or that the selected Helm node is reachable.'
    : 'The browser reports no network connection. This is only a hint and does not prove that the selected Helm node is unreachable.'
}

function LoadingScreen() {
  return (
    <main className="app-atmosphere grid min-h-screen place-items-center px-4">
      <div className="flex flex-col items-center gap-4">
        <span className="grid size-12 place-items-center rounded-[14px] border border-line bg-surface text-accent shadow-panel">
          <HelmMark size={26} />
        </span>
        <p role="status" className="text-sm text-muted">
          Opening encrypted wallet storage…
        </p>
      </div>
    </main>
  )
}

function StartupFailure({ message }: { message: string }) {
  return (
    <main className="app-atmosphere grid min-h-screen place-items-center px-4 py-10">
      <Card className="w-full max-w-xl" padding="lg">
        <span className="grid size-10 place-items-center rounded-[12px] border border-danger/30 bg-danger-soft text-danger">
          <Icon name="alert" size={20} />
        </span>
        <h1 className="mt-4 text-2xl font-semibold tracking-[-0.02em]">
          The wallet could not start
        </h1>
        <p className="mt-2 text-sm text-muted">{message}</p>
        <Button className="mt-5" onClick={() => window.location.reload()}>
          <Icon name="refresh" size={16} />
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
    <div className="app-atmosphere flex min-h-screen flex-col bg-canvas text-ink">
      <a className="skip-link" href="#main-content">
        Skip to content
      </a>

      <header className="sticky top-0 z-30 border-b border-line bg-surface">
        <div className="mx-auto flex max-w-[120rem] flex-wrap items-center gap-3 px-4 py-2.5 sm:px-6 lg:px-8">
          <a
            href="#/"
            className="flex min-h-11 items-center gap-2.5 rounded-[10px] pr-1 text-[17px] font-semibold tracking-[-0.02em]"
          >
            <span className="grid size-8 place-items-center rounded-[9px] bg-accent text-accent-ink shadow-[inset_0_1px_0_rgb(255_255_255/0.18)]">
              <HelmMark size={18} />
            </span>
            <span>
              Helm&nbsp;<span className="font-medium text-muted">Wallet</span>
            </span>
          </a>

          <div className="ml-auto flex flex-wrap items-center gap-2">
            <div className="flex items-center gap-2">
              <Badge
                tone={app.online ? 'success' : 'warning'}
                dot
                title={connectivityHint(app.online)}
                role="status"
                description={connectivityHint(app.online)}
              >
                <span className="sm:hidden">
                  {app.online ? 'Online hint' : 'Offline hint'}
                </span>
                <span className="hidden sm:inline">
                  {connectivityLabel(app.online)}
                </span>
              </Badge>
              <Badge
                tone={unlocked ? 'accent' : 'neutral'}
                dot
                className="hidden sm:inline-flex"
              >
                {!hasVault ? 'No vault' : locked ? 'Locked' : 'Unlocked'}
              </Badge>
            </div>

            <span aria-hidden="true" className="hidden h-5 w-px bg-line sm:block" />

            <Button
              variant="ghost"
              size="sm"
              aria-label={`Current theme: ${THEME_LABEL[app.theme]}. Switch theme.`}
              onClick={() => app.setTheme(NEXT_THEME[app.theme])}
            >
              <Icon name={THEME_ICON[app.theme]} size={16} />
              <span className="hidden sm:inline">{THEME_LABEL[app.theme]}</span>
            </Button>
            {unlocked ? (
              <Button
                variant="secondary"
                size="sm"
                onClick={() => app.services?.vault.lock()}
              >
                <Icon name="lock" size={15} />
                Lock
              </Button>
            ) : null}
          </div>
        </div>
      </header>

      {app.runtimeConfigError !== null && unlocked ? (
        <div className="mx-auto w-full max-w-[120rem] px-4 pt-4 sm:px-6 lg:px-8">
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
          className="mx-auto w-full max-w-6xl flex-1 px-4 py-10 sm:px-6 lg:py-14"
        >
          <VaultGate hasVault={hasVault} lockReason={app.lockReason} />
        </main>
      ) : (
        <div className="mx-auto grid w-full max-w-[120rem] grid-cols-[minmax(0,1fr)] flex-1 gap-6 px-4 py-6 sm:px-6 lg:grid-cols-[260px_minmax(0,1fr)] lg:gap-10 lg:px-8 lg:py-9">
          <aside className="min-w-0 lg:sticky lg:top-[80px] lg:self-start">
            <PrimaryNav app={app} view={view} />
          </aside>

          <main id="main-content" tabIndex={-1} className="min-w-0">
            <div className="mb-6 flex flex-wrap items-end justify-between gap-3 border-b border-line pb-5">
              <div>
                <h1
                  ref={headingRef}
                  tabIndex={-1}
                  className="text-[26px] font-semibold leading-tight tracking-[-0.025em] outline-none sm:text-[32px]"
                >
                  {meta.title}
                </h1>
                <p className="mt-1.5 max-w-2xl text-sm text-muted">
                  {meta.description}
                </p>
              </div>
            </div>
            <div key={view} className="view-in">
              <ViewContent view={view} />
            </div>
          </main>
        </div>
      )}

      <footer className="border-t border-line bg-surface">
        <div className="mx-auto max-w-[120rem] px-4 py-4 text-xs text-muted sm:px-6 lg:px-8">
          Non-custodial. Activity stays in this browser profile. No telemetry,
          analytics, or third-party assets.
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

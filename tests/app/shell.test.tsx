import { cleanup, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'

import type { AppContextValue } from '../../src/app/appContext'
import { AppContextHarness } from '../../src/app/appContext'
import { Shell } from '../../src/app/AppShell'
import { makeAppContext } from './appFixture'

beforeEach(() => {
  window.location.hash = '#/'
})

function renderShell(app: AppContextValue) {
  return render(
    <AppContextHarness value={app}>
      <Shell app={app} />
    </AppContextHarness>,
  )
}

afterEach(() => {
  cleanup()
})

describe('application shell', () => {
  it('shows a loading state while storage opens', () => {
    const { app } = makeAppContext({ status: 'loading' })
    renderShell(app)
    expect(screen.getByRole('status')).toHaveTextContent(
      'Opening encrypted wallet storage',
    )
  })

  it('shows a startup failure without leaking details', () => {
    const { app } = makeAppContext({
      status: 'error',
      startupError: 'IndexedDB is unavailable.',
    })
    renderShell(app)
    expect(
      screen.getByRole('heading', { name: 'The wallet could not start' }),
    ).toBeInTheDocument()
    expect(screen.getByText('IndexedDB is unavailable.')).toBeInTheDocument()
    expect(screen.queryByText(/secret/i)).not.toBeInTheDocument()
  })

  it('offers a skip link and a main landmark when no vault exists', () => {
    const { app } = makeAppContext({
      vaultStatus: { exists: false, locked: true, accountCount: 0 },
    })
    renderShell(app)

    expect(
      screen.getByRole('heading', { name: 'Set up Helm Wallet' }),
    ).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Skip to content' })).toHaveAttribute(
      'href',
      '#main-content',
    )
    expect(document.getElementById('main-content')).not.toBeNull()
  })

  it('explains why a locked wallet is locked', () => {
    const { app } = makeAppContext({
      vaultStatus: { exists: true, locked: true, accountCount: 1 },
      lockReason: 'timeout',
    })
    renderShell(app)

    expect(
      screen.getByRole('heading', { name: 'Unlock your wallet' }),
    ).toBeInTheDocument()
    expect(
      screen.getByText(/locked after fifteen minutes/i),
    ).toBeInTheDocument()
  })

  it('navigates by hash, marks the active tab, and exposes lock and settings', async () => {
    const user = userEvent.setup()
    window.location.hash = '#/send'
    const { app, lock } = makeAppContext()
    renderShell(app)

    expect(screen.getAllByRole('link', { name: 'Send' })[0]).toHaveAttribute(
      'aria-current',
      'page',
    )
    expect(
      screen.getByRole('heading', { level: 1, name: 'Send' }),
    ).toBeInTheDocument()
    expect(
      screen.getAllByRole('link', { name: 'Settings' })[0],
    ).toHaveAttribute('href', '#/settings')

    await user.click(screen.getByRole('button', { name: /Lock/ }))
    expect(lock).toHaveBeenCalledTimes(1)
  })

  it('names the activity tab Activity without changing its hash route', () => {
    window.location.hash = '#/activity'
    const { app } = makeAppContext()
    renderShell(app)

    expect(screen.getAllByRole('link', { name: 'Activity' })[0]).toHaveAttribute(
      'href',
      '#/activity',
    )
    expect(
      screen.getByRole('heading', { level: 1, name: 'Activity' }),
    ).toBeInTheDocument()
    expect(
      screen.queryByRole('link', { name: 'Sent payments' }),
    ).not.toBeInTheDocument()
  })

  it('keeps node tabs out of wallet mode and adds them in Advanced mode', () => {
    const { app } = makeAppContext({ advancedMode: false })
    const first = renderShell(app)
    expect(screen.queryAllByRole('link', { name: 'Node' }).length).toBe(0)
    first.unmount()

    renderShell(makeAppContext({ advancedMode: true }).app)
    expect(screen.getAllByRole('link', { name: 'Node' })[0]).toHaveAttribute(
      'href',
      '#/node',
    )
  })

  it('shows a readable connection status without a second retry control', async () => {
    const user = userEvent.setup()
    const { app } = makeAppContext({ nodeConnection: 'unreachable' })
    renderShell(app)

    const status = screen.getByRole('button', {
      name: /Connection: Can't reach the wallet service/i,
    })
    expect(status).toHaveTextContent('Offline')
    expect(screen.queryByText(/Network hint/i)).not.toBeInTheDocument()

    await user.click(status)
    expect(
      screen.getByText(/Can't reach the wallet service right now/i),
    ).toBeInTheDocument()
    expect(
      screen.queryByRole('button', { name: 'Retry' }),
    ).not.toBeInTheDocument()
    expect(screen.queryByText(/node settings/i)).not.toBeInTheDocument()
  })

  it('moves focus to the new view heading after hash navigation', async () => {
    const user = userEvent.setup()
    const { app } = makeAppContext()
    renderShell(app)

    await user.click(screen.getAllByRole('link', { name: 'Send' })[0]!)
    await waitFor(() => expect(window.location.hash).toBe('#/send'))
    await waitFor(() =>
      expect(
        screen.getByRole('heading', { level: 1, name: 'Send' }),
      ).toHaveFocus(),
    )
  })

  it('keeps runtime configuration detail out of Wallet mode', () => {
    const { app } = makeAppContext({ runtimeConfigError: 'config unavailable' })
    const first = renderShell(app)
    expect(screen.queryByText(/config unavailable/)).not.toBeInTheDocument()
    first.unmount()

    renderShell(
      makeAppContext({
        runtimeConfigError: 'config unavailable',
        advancedMode: true,
      }).app,
    )
    expect(screen.getByText(/config unavailable/)).toBeInTheDocument()
  })
})

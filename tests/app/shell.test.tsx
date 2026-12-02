import { cleanup, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'

import type { AppContextValue } from '../../src/app/appContext'
import { AppContext } from '../../src/app/appContext'
import { Shell } from '../../src/app/AppShell'
import { makeAppContext } from './appFixture'

beforeEach(() => {
  window.location.hash = '#/'
})

function renderShell(app: AppContextValue) {
  return render(
    <AppContext.Provider value={app}>
      <Shell app={app} />
    </AppContext.Provider>,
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

  it('navigates by hash, marks the active view, and exposes lock/theme controls', async () => {
    const user = userEvent.setup()
    window.location.hash = '#/send'
    const { app, lock } = makeAppContext()
    renderShell(app)

    expect(screen.getByRole('link', { name: 'Send' })).toHaveAttribute(
      'aria-current',
      'page',
    )
    expect(
      screen.getByRole('heading', { level: 1, name: 'Send units' }),
    ).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: /Switch theme/ }))
    expect(app.setTheme).toHaveBeenCalledWith('light')

    await user.click(screen.getByRole('button', { name: 'Lock' }))
    expect(lock).toHaveBeenCalledTimes(1)
  })

  it('shows an offline state and banner without hiding local views', () => {
    const { app } = makeAppContext({ online: false })
    renderShell(app)

    expect(screen.getByText('Offline')).toBeInTheDocument()
    expect(screen.getByText(/This browser is offline/)).toBeInTheDocument()
  })

  it('warns about runtime configuration failure without blocking custom nodes', () => {
    const { app } = makeAppContext({ runtimeConfigError: 'config unavailable' })
    renderShell(app)

    expect(
      screen.getByText(/Custom node profiles can still be used/),
    ).toBeInTheDocument()
    expect(screen.getByText(/config unavailable/)).toBeInTheDocument()
  })

  it('moves focus to the new view heading after hash navigation', async () => {
    const user = userEvent.setup()
    const { app } = makeAppContext()
    renderShell(app)

    await user.click(screen.getByRole('link', { name: 'Send' }))
    await waitFor(() => expect(window.location.hash).toBe('#/send'))
    await waitFor(() =>
      expect(
        screen.getByRole('heading', { level: 1, name: 'Send units' }),
      ).toHaveFocus(),
    )
  })
})

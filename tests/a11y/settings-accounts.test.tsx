import { cleanup, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'

import { AppContext } from '../../src/app/appContext'
import { InlineNotice } from '../../src/app/ui'
import { AccountsView } from '../../src/features/accounts/AccountsView'
import { SettingsView } from '../../src/features/settings/SettingsView'
import { DeleteVaultDialog } from '../../src/features/vault/dialogs'
import { makeAppContext } from '../app/appFixture'
import {
  appWithVault,
  makeVaultMock,
  renderWithApp,
} from '../vault/component-fixtures'

const ACCOUNT = {
  id: 'account-a',
  name: 'Primary',
  publicKeyHex: 'aa'.repeat(32),
  address: '11'.repeat(32),
  createdAt: '2026-01-01T00:00:00.000Z',
}
const SECRET = '33'.repeat(32)

afterEach(() => {
  cleanup()
})

function renderAccounts(vault = makeVaultMock()) {
  const { app } = appWithVault(vault, {
    accounts: [ACCOUNT],
    selectedAccountId: ACCOUNT.id,
    selectedAccount: ACCOUNT,
  })
  renderWithApp(<AccountsView />, app)
  return { app, vault }
}

describe('accounts and settings accessibility', () => {
  it('keeps account selection and rename reachable without disclosure noise', () => {
    renderAccounts()

    expect(
      screen.getByRole('radio', { name: /Primary/ }),
    ).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Rename' })).toBeInTheDocument()
    expect(
      screen.getByRole('button', { name: 'Account management for Primary' }),
    ).toHaveAttribute('aria-expanded', 'false')
  })

  it('returns focus to the account management trigger after closing the key dialog', async () => {
    const user = userEvent.setup()
    renderAccounts(
      makeVaultMock({ revealSecret: vi.fn(async () => SECRET) }),
    )

    const trigger = screen.getByRole('button', { name: 'Account management for Primary' })
    await user.click(trigger)
    await user.click(screen.getByRole('button', { name: 'Show private key' }))

    const dialog = screen.getByRole('dialog', { name: 'Show private key' })
    expect(within(dialog).getByLabelText('Vault password')).toHaveFocus()
    expect(screen.queryByTestId('revealed-secret')).not.toBeInTheDocument()

    await user.keyboard('{Escape}')
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    await waitFor(() => expect(trigger).toHaveFocus())
  })

  it('returns focus to the management trigger when removal is cancelled', async () => {
    const user = userEvent.setup()
    renderAccounts()

    const trigger = screen.getByRole('button', { name: 'Account management for Primary' })
    await user.click(trigger)
    await user.click(screen.getByRole('button', { name: 'Remove account' }))
    await user.click(screen.getByRole('button', { name: 'Cancel' }))

    await waitFor(() => expect(trigger).toHaveFocus())
  })

  it('keeps destructive dialog focus inside and away from the destructive action', async () => {
    const user = userEvent.setup()
    const { app } = makeAppContext()
    render(
      <AppContext.Provider value={app}>
        <DeleteVaultDialog open onClose={vi.fn()} />
      </AppContext.Provider>,
    )

    const password = screen.getByLabelText('Vault password')
    const destructive = screen.getByRole('button', { name: 'Delete vault' })
    expect(password).toHaveFocus()
    expect(destructive).not.toHaveFocus()
    expect(destructive).toBeDisabled()

    await user.tab()
    while (
      document.activeElement !== screen.getByRole('button', { name: 'Cancel' })
    ) {
      await user.tab()
    }
    await user.tab()
    expect(screen.getByRole('dialog')).toContainElement(
      document.activeElement as HTMLElement,
    )
  })

  it('uses a single live announcement pattern for notices', () => {
    render(
      <div>
        <InlineNotice tone="info">Informational copy.</InlineNotice>
        <InlineNotice tone="warning">Backup reminder copy.</InlineNotice>
        <InlineNotice tone="danger">An action failed.</InlineNotice>
      </div>,
    )

    expect(screen.queryAllByRole('status')).toHaveLength(0)
    expect(screen.getByRole('alert')).toHaveTextContent('An action failed.')
  })

  it('keeps settings to one polite live region', () => {
    const { app } = makeAppContext()
    const { container } = render(
      <AppContext.Provider value={app}>
        <SettingsView />
      </AppContext.Provider>,
    )
    expect(
      container.querySelectorAll('[aria-live="polite"], [role="status"]').length,
    ).toBeLessThanOrEqual(1)
  })
})

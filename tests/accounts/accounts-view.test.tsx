import { cleanup, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'

import { AccountsView } from '../../src/features/accounts/AccountsView'
import {
  appWithVault,
  makeVaultMock,
  renderWithApp,
} from '../vault/component-fixtures'

const ACCOUNT_A = {
  id: 'account-a',
  name: 'Primary',
  publicKeyHex: 'aa'.repeat(32),
  address: '11'.repeat(32),
  createdAt: '2026-01-01T00:00:00.000Z',
}
const ACCOUNT_B = {
  id: 'account-b',
  name: 'Savings',
  publicKeyHex: 'bb'.repeat(32),
  address: '22'.repeat(32),
  createdAt: '2026-01-02T00:00:00.000Z',
}
const SECRET = '33'.repeat(32)

afterEach(() => {
  cleanup()
})

describe('accounts view', () => {
  it('creates an account, stores only encrypted material, and selects it', async () => {
    const user = userEvent.setup()
    const seen: Array<Record<string, unknown>> = []
    const vault = makeVaultMock({
      addAccount: vi.fn(async (account: Record<string, unknown>) => {
        seen.push({ ...account })
        return {
          id: account.id as string,
          name: account.name as string,
          publicKeyHex: account.publicKeyHex as string,
          address: account.address as string,
          createdAt: account.createdAt as string,
        }
      }),
    })
    const { app } = appWithVault(vault, { accounts: [], selectedAccountId: null })
    renderWithApp(<AccountsView />, app)

    await user.click(screen.getByRole('button', { name: 'Create account' }))
    await user.type(screen.getByLabelText('Account name'), 'New account')
    await user.click(screen.getByRole('button', { name: 'Create new account' }))

    await waitFor(() => expect(vault.addAccount).toHaveBeenCalledTimes(1))
    expect(seen[0]?.secretKeyHex).toMatch(/^[0-9a-f]{64}$/)
    expect(seen[0]?.address).toMatch(/^[0-9a-f]{64}$/)
    expect(app.refreshAccounts).toHaveBeenCalled()
    expect(app.selectAccount).toHaveBeenCalledWith(seen[0]?.id)
  })

  it('imports a raw secret only after validation', async () => {
    const user = userEvent.setup()
    const seen: Array<Record<string, unknown>> = []
    const vault = makeVaultMock({
      addAccount: vi.fn(async (account: Record<string, unknown>) => {
        seen.push({ ...account })
        return {
          id: account.id as string,
          name: account.name as string,
          publicKeyHex: account.publicKeyHex as string,
          address: account.address as string,
          createdAt: account.createdAt as string,
        }
      }),
    })
    const { app } = appWithVault(vault, { accounts: [], selectedAccountId: null })
    renderWithApp(<AccountsView />, app)

    await user.click(screen.getByRole('button', { name: 'Import secret' }))
    await user.type(screen.getByLabelText('Account name'), 'Imported')
    await user.type(screen.getByLabelText('Raw secret key'), 'not-a-secret')
    await user.click(screen.getByRole('button', { name: 'Import account' }))
    expect(
      screen.getByText(/exactly 32 bytes of hexadecimal/i),
    ).toBeInTheDocument()
    expect(vault.addAccount).not.toHaveBeenCalled()

    await user.clear(screen.getByLabelText('Raw secret key'))
    await user.type(screen.getByLabelText('Raw secret key'), `0x${SECRET.toUpperCase()}`)
    await user.click(screen.getByRole('button', { name: 'Import account' }))

    await waitFor(() => expect(vault.addAccount).toHaveBeenCalledTimes(1))
    expect(seen[0]?.secretKeyHex).toBe(SECRET)
  })

  it('selects an account and renames it', async () => {
    const user = userEvent.setup()
    const vault = makeVaultMock()
    const { app } = appWithVault(vault, {
      accounts: [ACCOUNT_A, ACCOUNT_B],
      selectedAccountId: ACCOUNT_A.id,
      selectedAccount: ACCOUNT_A,
    })
    renderWithApp(<AccountsView />, app)

    await user.click(screen.getByRole('radio', { name: /Savings/ }))
    expect(app.selectAccount).toHaveBeenCalledWith(ACCOUNT_B.id)

    await user.click(screen.getAllByRole('button', { name: 'Rename' })[0]!)
    const input = screen.getByLabelText('New account name')
    await user.clear(input)
    await user.type(input, 'Renamed')
    await user.click(screen.getByRole('button', { name: 'Save name' }))

    await waitFor(() =>
      expect(vault.renameAccount).toHaveBeenCalledWith(ACCOUNT_A.id, 'Renamed'),
    )
    expect(app.refreshAccounts).toHaveBeenCalled()
  })

  it('deletes an account after inline confirmation', async () => {
    const user = userEvent.setup()
    const vault = makeVaultMock()
    const { app } = appWithVault(vault, {
      accounts: [ACCOUNT_A],
      selectedAccountId: ACCOUNT_A.id,
      selectedAccount: ACCOUNT_A,
    })
    renderWithApp(<AccountsView />, app)

    await user.click(screen.getByRole('button', { name: 'Delete' }))
    expect(screen.getByText(/Delete “Primary”/)).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Delete account' }))

    await waitFor(() =>
      expect(vault.deleteAccount).toHaveBeenCalledWith(ACCOUNT_A.id),
    )
    expect(app.refreshAccounts).toHaveBeenCalled()
  })

  it('reveals a secret only after the vault password and clears on close', async () => {
    const user = userEvent.setup()
    const vault = makeVaultMock({
      revealSecret: vi.fn(async () => SECRET),
    })
    const { app } = appWithVault(vault, {
      accounts: [ACCOUNT_A],
      selectedAccountId: ACCOUNT_A.id,
      selectedAccount: ACCOUNT_A,
    })
    renderWithApp(<AccountsView />, app)

    await user.click(screen.getByRole('button', { name: 'Reveal' }))
    const dialog = screen.getByRole('dialog', { name: 'Reveal raw secret' })
    await user.type(
      within(dialog).getByLabelText('Vault password'),
      'correct horse battery',
    )
    await user.click(
      within(dialog).getByRole('button', { name: 'Reveal secret' }),
    )

    await waitFor(() =>
      expect(screen.getByTestId('revealed-secret')).toHaveTextContent(SECRET),
    )
    expect(vault.revealSecret).toHaveBeenCalledWith(
      ACCOUNT_A.id,
      'correct horse battery',
    )

    await user.click(screen.getByRole('button', { name: 'Hide secret' }))
    expect(screen.queryByTestId('revealed-secret')).not.toBeInTheDocument()
  })
})

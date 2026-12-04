import { cleanup, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'

import { AccountsView } from '../../src/features/accounts/AccountsView'
import { VaultError } from '../../src/lib/vault/crypto'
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

function renderAccounts(
  overrides: Parameters<typeof appWithVault>[1] = {},
  vault = makeVaultMock(),
) {
  const { app } = appWithVault(vault, {
    accounts: [ACCOUNT_A, ACCOUNT_B],
    selectedAccountId: ACCOUNT_A.id,
    selectedAccount: ACCOUNT_A,
    ...overrides,
  })
  renderWithApp(<AccountsView />, app)
  return { app, vault }
}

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

  it('associates create errors and focuses the invalid name field', async () => {
    const user = userEvent.setup()
    const vault = makeVaultMock()
    const { app } = appWithVault(vault, { accounts: [], selectedAccountId: null })
    renderWithApp(<AccountsView />, app)

    await user.click(screen.getByRole('button', { name: 'Create account' }))
    await user.click(screen.getByRole('button', { name: 'Create new account' }))

    const name = screen.getByLabelText('Account name')
    expect(name).toHaveAttribute('aria-invalid', 'true')
    expect(name).toHaveFocus()
    expect(name.getAttribute('aria-describedby')).toContain('name-error')
    expect(screen.getByText('Enter an account name.')).toBeInTheDocument()
    expect(vault.addAccount).not.toHaveBeenCalled()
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
    const { app, vault } = renderAccounts()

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

  it('associates rename errors and focuses the invalid name field', async () => {
    const user = userEvent.setup()
    renderAccounts()

    await user.click(screen.getAllByRole('button', { name: 'Rename' })[0]!)
    const input = screen.getByLabelText('New account name')
    await user.clear(input)
    await user.click(screen.getByRole('button', { name: 'Save name' }))

    expect(input).toHaveAttribute('aria-invalid', 'true')
    expect(input).toHaveFocus()
    expect(input.getAttribute('aria-describedby')).toContain('rename-error')
    expect(screen.getByText('Enter an account name.')).toBeInTheDocument()
  })

  it('opens a keyboard-accessible account management disclosure', async () => {
    const user = userEvent.setup()
    renderAccounts()

    const trigger = screen.getByRole('button', {
      name: 'Account management for Primary',
    })
    expect(trigger).toHaveAttribute('aria-expanded', 'false')
    expect(trigger).toHaveAttribute('aria-controls')

    trigger.focus()
    await user.keyboard('{Enter}')
    expect(trigger).toHaveAttribute('aria-expanded', 'true')
    expect(trigger).toHaveFocus()
    expect(
      screen.getByRole('button', { name: 'Show private key' }),
    ).toBeVisible()
    expect(
      screen.getByRole('button', { name: 'Remove account' }),
    ).toBeVisible()

    await user.keyboard(' ')
    expect(trigger).toHaveAttribute('aria-expanded', 'false')
    expect(trigger).toHaveFocus()
    expect(screen.queryByRole('button', { name: 'Show private key' })).not.toBeInTheDocument()
  })

  it('does not expose an ambiguous Reveal control', () => {
    renderAccounts()
    expect(
      screen.queryByRole('button', { name: 'Reveal' }),
    ).not.toBeInTheDocument()
  })

  it('removes an account only after a named, backup-aware confirmation', async () => {
    const user = userEvent.setup()
    const { app, vault } = renderAccounts()

    const trigger = screen.getByRole('button', {
      name: 'Account management for Primary',
    })
    await user.click(trigger)
    await user.click(screen.getByRole('button', { name: 'Remove account' }))

    expect(screen.getByText(/Remove “Primary”/)).toBeInTheDocument()
    expect(
      screen.getByText(/backup file and its password/i),
    ).toBeInTheDocument()
    expect(screen.getByText(/unrecoverable/i)).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Cancel' }))
    await waitFor(() => expect(trigger).toHaveFocus())

    await user.click(screen.getByRole('button', { name: 'Remove account' }))
    await user.click(
      screen.getByRole('button', { name: 'Remove account permanently' }),
    )

    await waitFor(() =>
      expect(vault.deleteAccount).toHaveBeenCalledWith(ACCOUNT_A.id),
    )
    expect(app.refreshAccounts).toHaveBeenCalled()
    await waitFor(() =>
      expect(
        screen.getByRole('button', {
          name: 'Account management for Savings',
        }),
      ).toHaveFocus(),
    )
  })

  it('adds another derived address to an account', async () => {
    const user = userEvent.setup()
    const updated = {
      ...ACCOUNT_A,
      additionalAddresses: [
        {
          id: 'address-2',
          data: '01'.repeat(32),
          address: '33'.repeat(32),
          createdAt: '2026-01-03T00:00:00.000Z',
        },
      ],
    }
    const vault = makeVaultMock({
      addAccountAddress: vi.fn(async () => updated),
    })
    const { app } = renderAccounts({}, vault)

    await user.click(
      screen.getByRole('button', { name: 'Account management for Primary' }),
    )
    await user.click(screen.getByRole('button', { name: 'New address' }))

    await waitFor(() =>
      expect(vault.addAccountAddress).toHaveBeenCalledWith(ACCOUNT_A.id),
    )
    expect(app.refreshAccounts).toHaveBeenCalled()
  })

  it('shows every address that belongs to an account', () => {
    const account = {
      ...ACCOUNT_A,
      additionalAddresses: [
        {
          id: 'address-2',
          data: '01'.repeat(32),
          address: '33'.repeat(32),
          createdAt: '2026-01-03T00:00:00.000Z',
        },
      ],
    }
    renderAccounts({
      accounts: [account],
      selectedAccount: account,
    })

    expect(
      screen.getByText(new RegExp(ACCOUNT_A.address)),
    ).toBeInTheDocument()
    expect(
      screen.getByText(
        new RegExp(`${'01'.repeat(32)}${'33'.repeat(32)}`),
      ),
    ).toBeInTheDocument()
  })

  it('shows a private key only after the vault password and clears it on close', async () => {
    const user = userEvent.setup()
    const vault = makeVaultMock({
      revealSecret: vi.fn(async (_id: string, password: string) => {
        if (password !== 'correct horse battery') {
          throw new VaultError('decrypt failed', 'DECRYPT_FAILED')
        }
        return SECRET
      }),
    })
    renderAccounts({}, vault)

    const trigger = screen.getByRole('button', {
      name: 'Account management for Primary',
    })
    await user.click(trigger)
    await user.click(screen.getByRole('button', { name: 'Show private key' }))

    const dialog = screen.getByRole('dialog', { name: 'Show private key' })
    expect(screen.queryByTestId('revealed-secret')).not.toBeInTheDocument()

    await user.type(within(dialog).getByLabelText('Vault password'), 'wrong password')
    await user.click(
      within(dialog).getByRole('button', { name: 'Show private key' }),
    )
    await waitFor(() =>
      expect(within(dialog).getByText(/password is incorrect/i)).toBeInTheDocument(),
    )
    expect(screen.queryByTestId('revealed-secret')).not.toBeInTheDocument()

    await user.clear(within(dialog).getByLabelText('Vault password'))
    await user.type(
      within(dialog).getByLabelText('Vault password'),
      'correct horse battery',
    )
    await user.click(
      within(dialog).getByRole('button', { name: 'Show private key' }),
    )

    await waitFor(() =>
      expect(screen.getByTestId('revealed-secret')).toHaveTextContent(SECRET),
    )
    expect(vault.revealSecret).toHaveBeenCalledWith(
      ACCOUNT_A.id,
      'correct horse battery',
    )

    await user.click(screen.getByRole('button', { name: 'Hide private key' }))
    expect(screen.queryByTestId('revealed-secret')).not.toBeInTheDocument()
    await waitFor(() => expect(trigger).toHaveFocus())
  })
})

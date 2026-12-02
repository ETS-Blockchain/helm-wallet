import { cleanup, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'

import { CreateVaultView } from '../../src/features/vault/CreateVaultView'
import {
  appWithVault,
  makeVaultMock,
  renderWithApp,
} from './component-fixtures'

const PASSWORD = 'correct horse battery'

afterEach(() => {
  cleanup()
})

describe('create vault view', () => {
  it('creates an encrypted vault and reports only public account data', async () => {
    const user = userEvent.setup()
    const seen: Array<Record<string, unknown>> = []
    const vault = makeVaultMock({
      create: vi.fn(async ({ account }: { account: Record<string, unknown> }) => {
        seen.push({ ...account })
      }),
    })
    const { app } = appWithVault(vault)
    const onCreated = vi.fn()

    renderWithApp(<CreateVaultView onCreated={onCreated} />, app)

    await user.type(screen.getByLabelText('Vault password'), PASSWORD)
    await user.type(screen.getByLabelText('Confirm password'), PASSWORD)
    await user.click(screen.getByRole('button', { name: 'Create wallet' }))

    await waitFor(() => expect(onCreated).toHaveBeenCalledTimes(1))
    expect(vault.create).toHaveBeenCalledTimes(1)
    expect(seen).toHaveLength(1)
    expect(seen[0]?.secretKeyHex).toMatch(/^[0-9a-f]{64}$/)
    expect(seen[0]?.address).toMatch(/^[0-9a-f]{64}$/)

    const created = onCreated.mock.calls[0][0] as Record<string, unknown>
    expect(created).not.toHaveProperty('secretKeyHex')
    expect(created.address).toMatch(/^[0-9a-f]{64}$/)
    expect(app.refreshVaultStatus).toHaveBeenCalled()
    expect(app.refreshAccounts).toHaveBeenCalled()
  })

  it('rejects short and mismatched passwords before storage', async () => {
    const user = userEvent.setup()
    const vault = makeVaultMock()
    const { app } = appWithVault(vault)
    renderWithApp(<CreateVaultView onCreated={vi.fn()} />, app)

    await user.type(screen.getByLabelText('Vault password'), 'short')
    await user.type(screen.getByLabelText('Confirm password'), 'short')
    await user.click(screen.getByRole('button', { name: 'Create wallet' }))
    expect(screen.getByRole('alert')).toHaveTextContent(
      /at least 12 characters/i,
    )
    expect(vault.create).not.toHaveBeenCalled()

    await user.clear(screen.getByLabelText('Vault password'))
    await user.type(screen.getByLabelText('Vault password'), PASSWORD)
    await user.type(screen.getByLabelText('Confirm password'), `${PASSWORD}x`)
    await user.click(screen.getByRole('button', { name: 'Create wallet' }))
    expect(screen.getByText(/confirmation does not match/i)).toBeInTheDocument()
    expect(vault.create).not.toHaveBeenCalled()
  })

  it('shows a bounded storage error', async () => {
    const user = userEvent.setup()
    const vault = makeVaultMock({
      create: vi.fn(async () => {
        throw new Error('storage failed')
      }),
    })
    const { app } = appWithVault(vault)
    renderWithApp(<CreateVaultView onCreated={vi.fn()} />, app)

    await user.type(screen.getByLabelText('Vault password'), PASSWORD)
    await user.type(screen.getByLabelText('Confirm password'), PASSWORD)
    await user.click(screen.getByRole('button', { name: 'Create wallet' }))

    await waitFor(() =>
      expect(screen.getByText('storage failed')).toBeInTheDocument(),
    )
  })
})

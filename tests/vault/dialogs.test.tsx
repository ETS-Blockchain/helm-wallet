import { cleanup, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'

import {
  DeleteVaultDialog,
  ResetDialog,
} from '../../src/features/vault/dialogs'
import { VaultError } from '../../src/lib/vault/crypto'
import {
  appWithVault,
  makeVaultMock,
  renderWithApp,
} from './component-fixtures'

afterEach(() => {
  cleanup()
})

describe('delete and reset dialogs', () => {
  it('deletes only after the password and typed confirmation', async () => {
    const user = userEvent.setup()
    const vault = makeVaultMock()
    const { app } = appWithVault(vault)
    const onClose = vi.fn()

    renderWithApp(<DeleteVaultDialog open onClose={onClose} />, app)

    const deleteButton = screen.getByRole('button', { name: 'Delete vault' })
    expect(deleteButton).toBeDisabled()

    await user.type(screen.getByLabelText('Vault password'), 'correct horse battery')
    await user.type(screen.getByLabelText('Type DELETE to confirm'), 'DELETE')
    await user.click(deleteButton)

    await waitFor(() => expect(onClose).toHaveBeenCalledTimes(1))
    expect(vault.deleteVault).toHaveBeenCalledWith({
      password: 'correct horse battery',
      confirmation: 'DELETE',
    })
    expect(app.refreshVaultStatus).toHaveBeenCalled()
  })

  it('keeps the vault when the password is wrong', async () => {
    const user = userEvent.setup()
    const vault = makeVaultMock({
      deleteVault: vi.fn(async () => {
        throw new VaultError('internal detail', 'DECRYPT_FAILED')
      }),
    })
    const { app } = appWithVault(vault)
    const onClose = vi.fn()

    renderWithApp(<DeleteVaultDialog open onClose={onClose} />, app)
    await user.type(screen.getByLabelText('Vault password'), 'wrong password')
    await user.type(screen.getByLabelText('Type DELETE to confirm'), 'DELETE')
    await user.click(screen.getByRole('button', { name: 'Delete vault' }))

    await waitFor(() =>
      expect(screen.getByText(/password is incorrect/i)).toBeInTheDocument(),
    )
    expect(onClose).not.toHaveBeenCalled()
    expect(screen.queryByText(/internal detail/)).not.toBeInTheDocument()
  })

  it('resets with a typed RESET and no password', async () => {
    const user = userEvent.setup()
    const vault = makeVaultMock()
    const { app } = appWithVault(vault)
    const onClose = vi.fn()

    renderWithApp(<ResetDialog open onClose={onClose} />, app)
    await user.type(screen.getByLabelText('Type RESET to confirm'), 'RESET')
    await user.click(screen.getByRole('button', { name: 'Reset local wallet' }))

    await waitFor(() => expect(onClose).toHaveBeenCalledTimes(1))
    expect(vault.resetVault).toHaveBeenCalledWith({ confirmation: 'RESET' })
    expect(app.refreshVaultStatus).toHaveBeenCalled()
  })

  it('closes on Escape', async () => {
    const user = userEvent.setup()
    const onClose = vi.fn()
    const { app } = appWithVault(makeVaultMock())
    renderWithApp(<ResetDialog open onClose={onClose} />, app)

    await user.keyboard('{Escape}')
    expect(onClose).toHaveBeenCalledTimes(1)
  })
})

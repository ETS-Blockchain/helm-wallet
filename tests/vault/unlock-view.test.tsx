import { cleanup, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'

import { UnlockView } from '../../src/features/vault/UnlockView'
import { VaultError } from '../../src/lib/vault/crypto'
import {
  appWithVault,
  makeVaultMock,
  renderWithApp,
} from './component-fixtures'

afterEach(() => {
  cleanup()
})

describe('unlock view', () => {
  it('unlocks, refreshes state, and reports success', async () => {
    const user = userEvent.setup()
    const vault = makeVaultMock()
    const { app } = appWithVault(vault)
    const onUnlocked = vi.fn()

    renderWithApp(
      <UnlockView onUnlocked={onUnlocked} onForgotPassword={vi.fn()} />,
      app,
    )

    await user.type(screen.getByLabelText('Vault password'), 'correct horse battery')
    await user.click(screen.getByRole('button', { name: 'Unlock' }))

    await waitFor(() => expect(onUnlocked).toHaveBeenCalledTimes(1))
    expect(vault.unlock).toHaveBeenCalledWith('correct horse battery')
    expect(app.refreshVaultStatus).toHaveBeenCalled()
    expect(app.refreshAccounts).toHaveBeenCalled()
    expect(screen.getByLabelText('Vault password')).toHaveValue('')
  })

  it('shows a generic decryption error for a wrong password', async () => {
    const user = userEvent.setup()
    const vault = makeVaultMock({
      unlock: vi.fn(async () => {
        throw new VaultError('internal decrypt detail', 'DECRYPT_FAILED')
      }),
    })
    const { app } = appWithVault(vault)
    renderWithApp(
      <UnlockView onUnlocked={vi.fn()} onForgotPassword={vi.fn()} />,
      app,
    )

    await user.type(screen.getByLabelText('Vault password'), 'wrong password')
    await user.click(screen.getByRole('button', { name: 'Unlock' }))

    await waitFor(() =>
      expect(
        screen.getByText(/password is incorrect or the vault could not be decrypted/i),
      ).toBeInTheDocument(),
    )
    expect(screen.queryByText(/internal decrypt detail/)).not.toBeInTheDocument()
  })

  it('offers the reset path when the password is forgotten', async () => {
    const user = userEvent.setup()
    const onForgotPassword = vi.fn()
    const { app } = appWithVault(makeVaultMock())
    renderWithApp(
      <UnlockView onUnlocked={vi.fn()} onForgotPassword={onForgotPassword} />,
      app,
    )

    await user.click(screen.getByRole('button', { name: 'Forgot password?' }))
    expect(onForgotPassword).toHaveBeenCalledTimes(1)
  })

  it('keeps the unlock action disabled until a password is entered', () => {
    const { app } = appWithVault(makeVaultMock())
    renderWithApp(
      <UnlockView onUnlocked={vi.fn()} onForgotPassword={vi.fn()} />,
      app,
    )
    expect(screen.getByRole('button', { name: 'Unlock' })).toBeDisabled()
  })
})

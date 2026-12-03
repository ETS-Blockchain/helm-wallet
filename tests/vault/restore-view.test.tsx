import { cleanup, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'

import { RestoreView } from '../../src/features/vault/RestoreView'
import { VaultServiceError } from '../../src/lib/vault/service'
import {
  appWithVault,
  makeVaultMock,
  renderWithApp,
} from './component-fixtures'

const PASSWORD = 'correct horse battery'
const SECRET = '11'.repeat(32)
const ACCOUNT = {
  id: 'account-1',
  name: 'Restored',
  publicKeyHex: 'aa'.repeat(32),
  address: 'bb'.repeat(32),
  createdAt: '2026-01-01T00:00:00.000Z',
}

afterEach(() => {
  cleanup()
})

describe('restore vault view', () => {
  it('restores an encrypted backup and reports the account count', async () => {
    const user = userEvent.setup()
    const vault = makeVaultMock({
      restoreBackup: vi.fn(async () => [ACCOUNT]),
    })
    const { app } = appWithVault(vault)
    const onRestored = vi.fn()

    renderWithApp(
      <RestoreView mode="backup" onRestored={onRestored} />,
      app,
    )

    expect(
      screen.getByText(/requires both the file and its password/i),
    ).toBeInTheDocument()
    expect(
      screen.getByText(/cannot be recovered from the backup alone/i),
    ).toBeInTheDocument()

    const file = new File(['{"version":1}'], 'backup.helm-wallet.json', {
      type: 'application/json',
    })
    await user.upload(screen.getByLabelText('Backup file'), file)
    await user.type(screen.getByLabelText('Backup password'), PASSWORD)
    await user.click(screen.getByRole('button', { name: 'Restore wallet' }))

    await waitFor(() => expect(onRestored).toHaveBeenCalledTimes(1))
    expect(vault.restoreBackup).toHaveBeenCalledWith({
      serialized: '{"version":1}',
      password: PASSWORD,
    })
    expect(onRestored).toHaveBeenCalledWith('1 account restored.')
    expect(app.refreshVaultStatus).toHaveBeenCalled()
    expect(app.refreshAccounts).toHaveBeenCalled()
  })

  it('rejects restore into an existing vault with a clear message', async () => {
    const user = userEvent.setup()
    const vault = makeVaultMock({
      restoreBackup: vi.fn(async () => {
        throw new VaultServiceError('exists', 'VAULT_EXISTS')
      }),
    })
    const { app } = appWithVault(vault)
    renderWithApp(<RestoreView mode="backup" onRestored={vi.fn()} />, app)

    const file = new File(['{}'], 'backup.helm-wallet.json')
    await user.upload(screen.getByLabelText('Backup file'), file)
    await user.type(screen.getByLabelText('Backup password'), PASSWORD)
    await user.click(screen.getByRole('button', { name: 'Restore wallet' }))

    await waitFor(() =>
      expect(
        screen.getByText(/wallet already exists/i),
      ).toBeInTheDocument(),
    )
  })

  it('restores a raw secret into a new encrypted vault', async () => {
    const user = userEvent.setup()
    const vault = makeVaultMock()
    const { app } = appWithVault(vault)
    const onRestored = vi.fn()

    renderWithApp(
      <RestoreView mode="secret" onRestored={onRestored} />,
      app,
    )

    await user.clear(screen.getByLabelText('Account name'))
    await user.type(screen.getByLabelText('Account name'), 'Imported')
    await user.type(screen.getByLabelText('Raw secret key'), SECRET)
    await user.type(screen.getByLabelText('New vault password'), PASSWORD)
    await user.type(screen.getByLabelText('Confirm password'), PASSWORD)
    await user.click(screen.getByRole('button', { name: 'Restore raw secret' }))

    await waitFor(() => expect(onRestored).toHaveBeenCalledTimes(1))
    expect(vault.importRawSecret).toHaveBeenCalledWith({
      name: 'Imported',
      password: PASSWORD,
      secretKeyHex: SECRET,
    })
    expect(onRestored).toHaveBeenCalledWith('Raw-secret account restored.')
    expect(screen.getByLabelText('Raw secret key')).toHaveValue('')
  })

  it('rejects malformed raw secret material before storage', async () => {
    const user = userEvent.setup()
    const vault = makeVaultMock()
    const { app } = appWithVault(vault)
    renderWithApp(<RestoreView mode="secret" onRestored={vi.fn()} />, app)

    await user.type(screen.getByLabelText('Raw secret key'), 'not-a-secret')
    await user.type(screen.getByLabelText('New vault password'), PASSWORD)
    await user.type(screen.getByLabelText('Confirm password'), PASSWORD)
    await user.click(screen.getByRole('button', { name: 'Restore raw secret' }))

    expect(
      screen.getByText(/exactly 32 bytes of hexadecimal/i),
    ).toBeInTheDocument()
    expect(vault.importRawSecret).not.toHaveBeenCalled()
  })
})

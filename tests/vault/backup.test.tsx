import { cleanup, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'

import { BackupView } from '../../src/features/vault/BackupView'
import { VaultSettings } from '../../src/features/vault/VaultSettings'
import {
  appWithVault,
  makeVaultMock,
  renderWithApp,
} from './component-fixtures'

afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
})

describe('backup view', () => {
  it('downloads the encrypted envelope without decrypting it in the UI', async () => {
    const user = userEvent.setup()
    const createObjectURL = vi.fn(() => 'blob:backup')
    Object.defineProperty(URL, 'createObjectURL', {
      value: createObjectURL,
      configurable: true,
    })
    Object.defineProperty(URL, 'revokeObjectURL', {
      value: vi.fn(),
      configurable: true,
    })
    const click = vi
      .spyOn(HTMLAnchorElement.prototype, 'click')
      .mockImplementation(() => undefined)

    const vault = makeVaultMock({
      exportBackup: vi.fn(async () => '{"version":1,"encrypted":true}'),
    })
    const { app } = appWithVault(vault)
    renderWithApp(<BackupView />, app)

    await user.click(
      screen.getByRole('button', { name: 'Download encrypted backup' }),
    )

    await waitFor(() => expect(click).toHaveBeenCalledTimes(1))
    expect(vault.exportBackup).toHaveBeenCalledTimes(1)
    expect(createObjectURL).toHaveBeenCalledTimes(1)
    expect(screen.getByText(/Encrypted backup downloaded/i)).toBeInTheDocument()
  })

  it('settings exposes backup, delete, and reset controls', async () => {
    const user = userEvent.setup()
    const { app } = appWithVault(makeVaultMock())
    renderWithApp(<VaultSettings />, app)

    expect(
      screen.getByRole('button', { name: 'Download encrypted backup' }),
    ).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Delete vault' }))
    expect(screen.getByRole('dialog')).toHaveAccessibleName('Delete this vault')
    await user.click(screen.getByRole('button', { name: 'Cancel' }))
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Reset local wallet' }))
    expect(screen.getByRole('dialog')).toHaveAccessibleName('Reset local wallet')
  })
})

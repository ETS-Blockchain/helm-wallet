import { act, cleanup, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'

import { BackupView } from '../../src/features/vault/BackupView'
import { VaultSettings } from '../../src/features/vault/VaultSettings'
import { BACKUP_REMINDER_KEY } from '../../src/lib/storage/db'
import { createInMemoryVaultSync } from '../../src/lib/storage/sync'
import type { Hex32 } from '../../src/lib/helm/types'
import {
  appWithVault,
  makeSettingsMock,
  makeVaultMock,
  renderWithApp,
} from './component-fixtures'

const REVISION_A = 'aa'.repeat(32) as Hex32
const REVISION_B = 'bb'.repeat(32) as Hex32

afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
})

function stubDownload() {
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
  return { createObjectURL, click }
}

function backupVault(
  overrides: Parameters<typeof makeVaultMock>[0] = {},
) {
  return makeVaultMock({
    exportBackupWithRevision: vi.fn(async () => ({
      serialized: '{"version":1,"encrypted":true}',
      revision: REVISION_A,
    })),
    currentBackupRevision: vi.fn(async () => REVISION_A),
    ...overrides,
  })
}

describe('backup view', () => {
  it('starts a download without acknowledging it', async () => {
    const user = userEvent.setup()
    const { click } = stubDownload()
    const vault = backupVault()
    const { app, settings } = appWithVault(vault)
    renderWithApp(<BackupView />, app)

    expect(
      screen.getByText(/requires both the file and its password/i),
    ).toBeInTheDocument()
    expect(screen.getByText(/no separate recovery key/i)).toBeInTheDocument()

    await user.click(
      screen.getByRole('button', { name: 'Download encrypted backup' }),
    )

    await waitFor(() => expect(click).toHaveBeenCalledTimes(1))
    expect(vault.exportBackupWithRevision).toHaveBeenCalledTimes(1)
    expect(screen.getByText(/backup download started/i)).toBeInTheDocument()
    expect(
      screen.getByText(/does not prove the file was stored safely/i),
    ).toBeInTheDocument()
    expect(
      screen.getByRole('button', { name: 'I saved this backup' }),
    ).toBeInTheDocument()
    expect(settings.put).not.toHaveBeenCalled()
  })

  it('acknowledges only after an explicit confirmation of the exported revision', async () => {
    const user = userEvent.setup()
    stubDownload()
    const vault = backupVault()
    const { app, settings } = appWithVault(vault)
    renderWithApp(<BackupView />, app)

    await user.click(
      screen.getByRole('button', { name: 'Download encrypted backup' }),
    )
    await user.click(
      screen.getByRole('button', { name: 'I saved this backup' }),
    )

    await waitFor(() =>
      expect(settings.put).toHaveBeenCalledWith(
        BACKUP_REMINDER_KEY,
        expect.objectContaining({
          version: 1,
          vaultRevision: REVISION_A,
        }),
      ),
    )
    expect(
      screen.getByText(/backup acknowledged for this vault revision/i),
    ).toBeInTheDocument()
    expect(
      screen.queryByRole('button', { name: 'I saved this backup' }),
    ).not.toBeInTheDocument()
  })

  it('refuses an acknowledgment when the vault changed after the export', async () => {
    const user = userEvent.setup()
    stubDownload()
    const vault = backupVault({
      currentBackupRevision: vi.fn(async () => REVISION_B),
    })
    const { app, settings } = appWithVault(vault)
    renderWithApp(<BackupView />, app)

    await user.click(
      screen.getByRole('button', { name: 'Download encrypted backup' }),
    )
    await user.click(
      screen.getByRole('button', { name: 'I saved this backup' }),
    )

    await waitFor(() =>
      expect(
        screen.getByText(/vault changed after you downloaded/i),
      ).toBeInTheDocument(),
    )
    expect(settings.put).not.toHaveBeenCalled()
    expect(
      screen.queryByRole('button', { name: 'I saved this backup' }),
    ).not.toBeInTheDocument()
  })

  it('shows a download failure and never offers acknowledgment', async () => {
    const user = userEvent.setup()
    stubDownload()
    const vault = backupVault({
      exportBackupWithRevision: vi.fn(async () => {
        throw new Error('Download could not be prepared.')
      }),
    })
    const { app, settings } = appWithVault(vault)
    renderWithApp(<BackupView />, app)

    await user.click(
      screen.getByRole('button', { name: 'Download encrypted backup' }),
    )

    await waitFor(() =>
      expect(
        screen.getByText('Download could not be prepared.'),
      ).toBeInTheDocument(),
    )
    expect(
      screen.queryByRole('button', { name: 'I saved this backup' }),
    ).not.toBeInTheDocument()
    expect(settings.put).not.toHaveBeenCalled()
  })

  it('shows the reminder again on reload when the vault revision changed', async () => {
    const settings = makeSettingsMock({
      [BACKUP_REMINDER_KEY]: {
        version: 1,
        vaultRevision: REVISION_B,
        acknowledgedAt: '2026-12-03T10:00:00.000Z',
      },
    })
    const vault = backupVault()
    const { app } = appWithVault(vault, {}, settings)
    renderWithApp(<BackupView />, app)

    await waitFor(() =>
      expect(
        screen.getByText(/backup reminder: this vault has not been saved/i),
      ).toBeInTheDocument(),
    )
  })

  it('re-checks the reminder when another tab changes accounts', async () => {
    const settings = makeSettingsMock({
      [BACKUP_REMINDER_KEY]: {
        version: 1,
        vaultRevision: REVISION_A,
        acknowledgedAt: '2026-12-03T10:00:00.000Z',
      },
    })
    const vault = backupVault()
    const { app } = appWithVault(vault, {}, settings)
    renderWithApp(<BackupView />, app)

    await waitFor(() =>
      expect(
        screen.queryByText(/backup reminder: this vault has not been saved/i),
      ).not.toBeInTheDocument(),
    )

    vault.currentBackupRevision.mockResolvedValue(REVISION_B)
    const otherTab = createInMemoryVaultSync()
    act(() => {
      otherTab.post({ type: 'accounts', at: Date.now() })
    })
    otherTab.close()

    await waitFor(() =>
      expect(
        screen.getByText(/backup reminder: this vault has not been saved/i),
      ).toBeInTheDocument(),
    )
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
    expect(
      screen.getByText(/backup file and its password/i),
    ).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Cancel' }))
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Reset local wallet' }))
    expect(screen.getByRole('dialog')).toHaveAccessibleName('Reset local wallet')
    expect(
      screen.getByText(/without the backup file and its password/i),
    ).toBeInTheDocument()
  })
})

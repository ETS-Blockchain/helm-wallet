import { render } from '@testing-library/react'
import type { ReactElement } from 'react'
import { vi } from 'vitest'

import { AppContext } from '../../src/app/appContext'
import type { AppContextValue } from '../../src/app/appContext'
import type { WalletRepositories } from '../../src/lib/storage/db'
import type { VaultService } from '../../src/lib/vault/service'
import { makeAppContext } from '../app/appFixture'

export interface VaultMock {
  lock: ReturnType<typeof vi.fn>
  create: ReturnType<typeof vi.fn>
  unlock: ReturnType<typeof vi.fn>
  exportBackup: ReturnType<typeof vi.fn>
  restoreBackup: ReturnType<typeof vi.fn>
  importRawSecret: ReturnType<typeof vi.fn>
  deleteVault: ReturnType<typeof vi.fn>
  resetVault: ReturnType<typeof vi.fn>
  addAccount: ReturnType<typeof vi.fn>
  renameAccount: ReturnType<typeof vi.fn>
  deleteAccount: ReturnType<typeof vi.fn>
  revealSecret: ReturnType<typeof vi.fn>
}

export function makeVaultMock(overrides: Partial<VaultMock> = {}): VaultMock {
  return {
    lock: vi.fn(),
    create: vi.fn(async () => undefined),
    unlock: vi.fn(async () => ({ version: 1, accounts: [] })),
    exportBackup: vi.fn(async () => '{"version":1}'),
    restoreBackup: vi.fn(async () => []),
    importRawSecret: vi.fn(async () => ({
      id: 'account-1',
      name: 'Restored',
      publicKeyHex: 'aa'.repeat(32),
      address: 'bb'.repeat(32),
      createdAt: '2026-01-01T00:00:00.000Z',
    })),
    deleteVault: vi.fn(async () => undefined),
    resetVault: vi.fn(async () => undefined),
    addAccount: vi.fn(async (account: {
      id: string
      name: string
      publicKeyHex: string
      address: string
      createdAt: string
    }) => ({
      id: account.id,
      name: account.name,
      publicKeyHex: account.publicKeyHex,
      address: account.address,
      createdAt: account.createdAt,
    })),
    renameAccount: vi.fn(async (id: string, name: string) => ({
      id,
      name,
      publicKeyHex: 'aa'.repeat(32),
      address: 'bb'.repeat(32),
      createdAt: '2026-01-01T00:00:00.000Z',
    })),
    deleteAccount: vi.fn(async () => undefined),
    revealSecret: vi.fn(async () => '11'.repeat(32)),
    ...overrides,
  }
}

export function appWithVault(
  vault: VaultMock,
  overrides: Partial<AppContextValue> = {},
) {
  return makeAppContext({
    services: {
      db: {} as IDBDatabase,
      repos: {} as WalletRepositories,
      vault: vault as unknown as VaultService,
    },
    ...overrides,
  })
}

export function renderWithApp(ui: ReactElement, app: AppContextValue) {
  return render(
    <AppContext.Provider value={app}>{ui}</AppContext.Provider>,
  )
}

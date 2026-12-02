import { vi } from 'vitest'

import type { AppContextValue } from '../../src/app/appContext'
import type { WalletRepositories } from '../../src/lib/storage/db'
import type { VaultService } from '../../src/lib/vault/service'

export function makeAppContext(overrides: Partial<AppContextValue> = {}) {
  const lock = vi.fn()
  const app: AppContextValue = {
    status: 'ready',
    startupError: null,
    runtimeConfig: { dedicatedNode: null },
    runtimeConfigError: null,
    runtimeConfigLoading: false,
    reloadRuntimeConfig: vi.fn(async () => undefined),
    services: {
      db: {} as IDBDatabase,
      repos: {} as WalletRepositories,
      vault: { lock } as unknown as VaultService,
    },
    vaultStatus: { exists: true, locked: false, accountCount: 1 },
    lockReason: null,
    refreshVaultStatus: vi.fn(async () => undefined),
    accounts: [],
    selectedAccountId: null,
    selectedAccount: null,
    selectAccount: vi.fn(),
    refreshAccounts: vi.fn(async () => undefined),
    profiles: [],
    dedicatedProfile: null,
    selectedProfileId: null,
    selectedProfile: null,
    selectProfile: vi.fn(async () => undefined),
    saveProfile: vi.fn(async () => ({
      id: 'custom-test',
      name: 'Test',
      baseUrl: 'http://node',
      networkLabel: 'test',
      dedicated: false,
    })),
    deleteProfile: vi.fn(async () => undefined),
    profileVersion: 0,
    nodeConnection: 'idle',
    nodeInfo: null,
    nodeError: null,
    checkConnection: vi.fn(async () => undefined),
    theme: 'system',
    setTheme: vi.fn(),
    online: true,
    activityVersion: 0,
    activityError: null,
    recoveredActivityCount: 0,
    reorgWarningIds: [],
    notifyActivityChanged: vi.fn(),
    wakeActivityPoller: vi.fn(),
    pollActivityNow: vi.fn(async () => undefined),
    ...overrides,
  }
  return { app, lock }
}

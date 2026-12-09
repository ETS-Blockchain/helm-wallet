import { createContext, useContext } from 'react'

import type { AccountRecord, WalletRepositories } from '../lib/storage/db'
import type { VaultSyncBus } from '../lib/storage/sync'
import type { LockReason } from '../lib/vault/lock'
import type { VaultService, VaultStatus } from '../lib/vault/service'
import type { NodeInfo } from '../lib/helm/schemas'
import type { HealthStatus, MempoolEntry, NodeProfile } from '../lib/helm/types'
import type { NodeConnectionState } from '../features/settings/connection'
import type { RuntimeConfig } from './runtimeConfig'
import type { ThemePreference } from './theme'
import type { UnitPreference } from './unit'

export const SELECTED_ACCOUNT_KEY = 'helm.selectedAccount.v1'

export type AppStatus = 'loading' | 'ready' | 'error'

/** Reads the pending transactions reported by one node profile. */
export interface MempoolReader {
  read(
    profile: NodeProfile,
    options?: { signal?: AbortSignal },
  ): Promise<MempoolEntry[]>
}

export interface WalletServices {
  db: IDBDatabase
  repos: WalletRepositories
  vault: VaultService
  sync: VaultSyncBus
  /** Optional so lightweight component fixtures can omit node reads. */
  mempool?: MempoolReader
}

export interface NodeProfileInput {
  id?: string
  name: string
  baseUrl: string
  networkLabel: string
}

export interface AppContextValue {
  status: AppStatus
  startupError: string | null
  runtimeConfig: RuntimeConfig | null
  runtimeConfigError: string | null
  runtimeConfigLoading: boolean
  reloadRuntimeConfig: () => Promise<void>
  services: WalletServices | null
  vaultStatus: VaultStatus | null
  lockReason: LockReason | null
  refreshVaultStatus: () => Promise<void>
  accounts: AccountRecord[]
  selectedAccountId: string | null
  selectedAccount: AccountRecord | null
  selectAccount: (id: string | null) => void
  refreshAccounts: () => Promise<void>
  profiles: NodeProfile[]
  dedicatedProfile: NodeProfile | null
  selectedProfileId: string | null
  selectedProfile: NodeProfile | null
  selectProfile: (id: string | null) => Promise<void>
  saveProfile: (input: NodeProfileInput) => Promise<NodeProfile>
  deleteProfile: (id: string) => Promise<void>
  profileVersion: number
  nodeConnection: NodeConnectionState
  nodeHealth: HealthStatus | null
  nodeSyncing: boolean
  nodeInfo: NodeInfo | null
  nodeError: string | null
  checkConnection: (profile?: NodeProfile) => Promise<void>
  theme: ThemePreference
  setTheme: (preference: ThemePreference) => void
  unit: UnitPreference
  setUnit: (preference: UnitPreference) => void
  advancedMode: boolean
  setAdvancedMode: (enabled: boolean) => void
  online: boolean
  balanceVersion: number
  recipientsVersion: number
  reconciliationReady: boolean
  reconciliationError: string | null
  retryReconciliation: () => Promise<void>
  activityVersion: number
  activityError: string | null
  recoveredActivityCount: number
  reorgWarningIds: readonly string[]
  notifyActivityChanged: () => void
  wakeActivityPoller: () => void
  pollActivityNow: () => Promise<void>
}

export const AppContext = createContext<AppContextValue | null>(null)

export function useApp(): AppContextValue {
  const value = useContext(AppContext)
  if (value === null) {
    throw new Error('useApp must be used inside AppProviders')
  }
  return value
}

import type { Hex32, OutputEntry } from '../helm/types'
import { parseVault, serializeVault } from '../vault/crypto'
import type { VaultEnvelope } from '../vault/types'
import {
  ACCOUNTS_STORE,
  ACTIVITY_STORE,
  CACHE_STORE,
  MIGRATIONS,
  SETTINGS_STORE,
  VAULT_STORE,
  applyMigrations,
  type Migration,
} from './migrations'

export {
  ACCOUNTS_STORE,
  ACTIVITY_STORE,
  CACHE_STORE,
  SETTINGS_STORE,
  VAULT_STORE,
  WALLET_STORE_NAMES,
} from './migrations'
export type { Migration } from './migrations'

export const WALLET_DB_NAME = 'helm-wallet'
export const WALLET_DB_VERSION = 2
export const CURRENT_VAULT_KEY = 'current'

export type ActivityStatus =
  | 'submitting'
  | 'submitted'
  | 'confirmed'
  | 'submission_unknown'
  | 'rejected'

export interface AccountRecord {
  id: string
  name: string
  publicKeyHex: Hex32
  address: Hex32
  createdAt: string
}

export interface ActivityRecord {
  id: string
  planFingerprint: Hex32
  transactionHash: Hex32
  accountId: string
  nodeProfileId: string
  recipient: Hex32
  amount: string
  fee: '0'
  status: ActivityStatus
  confirmations: string
  createdAt: string
  updatedAt: string
}

export interface CachedBalance {
  accountId: string
  nodeProfileId: string
  amount: string
  utxos: OutputEntry[]
  fetchedAt: string
  stale: boolean
}

export type StorageErrorCode =
  | 'STORAGE_UNAVAILABLE'
  | 'DB_OPEN_FAILED'
  | 'VAULT_EXISTS'
  | 'VAULT_CONFLICT'
  | 'INVALID_ACCOUNT_RECORD'

export class StorageError extends Error {
  readonly code: StorageErrorCode

  constructor(message: string, code: StorageErrorCode) {
    super(message)
    this.name = 'StorageError'
    this.code = code
  }
}

export interface OpenDatabaseOptions {
  name?: string
  version?: number
  migrations?: readonly Migration[]
  factory?: IDBFactory
}

function getIndexedDb(factory?: IDBFactory): IDBFactory {
  const resolved = factory ?? globalThis.indexedDB
  if (!resolved) {
    throw new StorageError('IndexedDB is unavailable.', 'STORAGE_UNAVAILABLE')
  }
  return resolved
}

export function openWalletDatabase(options: OpenDatabaseOptions = {}): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    let factory: IDBFactory
    try {
      factory = getIndexedDb(options.factory)
    } catch (error) {
      reject(error)
      return
    }

    const name = options.name ?? WALLET_DB_NAME
    const version = options.version ?? WALLET_DB_VERSION
    const migrations = options.migrations ?? MIGRATIONS
    const request = factory.open(name, version)
    let upgradeError: unknown
    let settled = false

    request.onupgradeneeded = (event) => {
      try {
        applyMigrations(request.result, request.transaction!, event.oldVersion, migrations)
      } catch (error) {
        upgradeError = error
        throw error
      }
    }

    request.onblocked = () => {
      settled = true
      reject(
        new StorageError(
          'The wallet database is open in another tab.',
          'DB_OPEN_FAILED',
        ),
      )
    }

    request.onsuccess = () => {
      if (settled) {
        request.result.close()
        return
      }
      settled = true
      const db = request.result
      db.onversionchange = () => {
        db.close()
      }
      resolve(db)
    }

    request.onerror = () => {
      if (settled) {
        return
      }
      settled = true
      if (upgradeError instanceof Error) {
        reject(upgradeError)
        return
      }
      reject(new StorageError('Could not open the wallet database.', 'DB_OPEN_FAILED'))
    }
  })
}

export function deleteWalletDatabase(
  name: string = WALLET_DB_NAME,
  factory?: IDBFactory,
): Promise<void> {
  return new Promise((resolve, reject) => {
    let resolved: IDBFactory
    try {
      resolved = getIndexedDb(factory)
    } catch (error) {
      reject(error)
      return
    }

    const request = resolved.deleteDatabase(name)
    request.onsuccess = () => resolve()
    request.onerror = () => {
      reject(new StorageError('Could not delete the wallet database.', 'DB_OPEN_FAILED'))
    }
  })
}

function requestResult<T>(request: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result)
    request.onerror = () => reject(request.error)
  })
}

function transactionComplete(transaction: IDBTransaction): Promise<void> {
  return new Promise((resolve, reject) => {
    transaction.oncomplete = () => resolve()
    transaction.onerror = () => reject(transaction.error)
    transaction.onabort = () => reject(transaction.error)
  })
}

function abortQuietly(transaction: IDBTransaction): void {
  try {
    transaction.abort()
  } catch {
    // The transaction may already have completed or aborted.
  }
}

const HEX_32 = /^[0-9a-f]{64}$/
const ACCOUNT_KEYS = ['id', 'name', 'publicKeyHex', 'address', 'createdAt']

function assertPublicAccount(account: AccountRecord): AccountRecord {
  if (
    typeof account !== 'object' ||
    account === null ||
    Object.keys(account).sort().join(',') !== [...ACCOUNT_KEYS].sort().join(',') ||
    typeof account.id !== 'string' ||
    typeof account.name !== 'string' ||
    typeof account.publicKeyHex !== 'string' ||
    typeof account.address !== 'string' ||
    typeof account.createdAt !== 'string' ||
    !HEX_32.test(account.publicKeyHex) ||
    !HEX_32.test(account.address)
  ) {
    throw new StorageError('Invalid public account record.', 'INVALID_ACCOUNT_RECORD')
  }
  return {
    id: account.id,
    name: account.name,
    publicKeyHex: account.publicKeyHex,
    address: account.address,
    createdAt: account.createdAt,
  }
}

function normalizeEnvelope(envelope: VaultEnvelope): VaultEnvelope {
  return parseVault(serializeVault(envelope))
}

async function getAll<T>(db: IDBDatabase, store: string): Promise<T[]> {
  const transaction = db.transaction(store, 'readonly')
  const request = transaction.objectStore(store).getAll()
  const result = await requestResult(request)
  await transactionComplete(transaction)
  return result as T[]
}

export interface VaultRepository {
  get(): Promise<VaultEnvelope | undefined>
  create(envelope: VaultEnvelope, accounts: AccountRecord[]): Promise<void>
  replace(
    expected: VaultEnvelope,
    envelope: VaultEnvelope,
    accounts: AccountRecord[],
  ): Promise<boolean>
  clear(): Promise<void>
}

export interface AccountRepository {
  list(): Promise<AccountRecord[]>
  get(id: string): Promise<AccountRecord | undefined>
}

export interface ActivityRepository {
  list(): Promise<ActivityRecord[]>
  listByFingerprint(planFingerprint: Hex32): Promise<ActivityRecord[]>
  get(id: string): Promise<ActivityRecord | undefined>
  create(record: ActivityRecord): Promise<void>
  compareAndPut(expected: ActivityRecord, next: ActivityRecord): Promise<boolean>
  put(record: ActivityRecord): Promise<void>
  clear(): Promise<void>
}

export interface CacheRepository {
  list(): Promise<CachedBalance[]>
  get(accountId: string, nodeProfileId: string): Promise<CachedBalance | undefined>
  put(balance: CachedBalance): Promise<void>
  markStaleForNode(nodeProfileId: string): Promise<void>
  clear(): Promise<void>
}

export interface SettingsRepository {
  get(key: string): Promise<unknown>
  put(key: string, value: unknown): Promise<void>
  clear(): Promise<void>
}

export interface WalletRepositories {
  vault: VaultRepository
  accounts: AccountRepository
  activity: ActivityRepository
  cache: CacheRepository
  settings: SettingsRepository
}

function createVaultRepository(db: IDBDatabase): VaultRepository {
  return {
    async get() {
      const transaction = db.transaction(VAULT_STORE, 'readonly')
      const request = transaction.objectStore(VAULT_STORE).get(CURRENT_VAULT_KEY)
      const result = await requestResult(request)
      await transactionComplete(transaction)
      return result as VaultEnvelope | undefined
    },

    async create(envelope, accounts) {
      const normalized = normalizeEnvelope(envelope)
      const publicAccounts = accounts.map(assertPublicAccount)
      const transaction = db.transaction([VAULT_STORE, ACCOUNTS_STORE], 'readwrite')
      const vault = transaction.objectStore(VAULT_STORE)
      const accountStore = transaction.objectStore(ACCOUNTS_STORE)

      try {
        const existing = await requestResult(vault.get(CURRENT_VAULT_KEY))
        if (existing !== undefined) {
          abortQuietly(transaction)
          throw new StorageError('A vault already exists.', 'VAULT_EXISTS')
        }
        vault.put(normalized, CURRENT_VAULT_KEY)
        for (const account of publicAccounts) {
          accountStore.put(account)
        }
        await transactionComplete(transaction)
      } catch (error) {
        abortQuietly(transaction)
        throw error
      }
    },

    async replace(expected, envelope, accounts) {
      const expectedText = serializeVault(expected)
      const normalized = normalizeEnvelope(envelope)
      const publicAccounts = accounts.map(assertPublicAccount)
      const transaction = db.transaction([VAULT_STORE, ACCOUNTS_STORE], 'readwrite')
      const vault = transaction.objectStore(VAULT_STORE)
      const accountStore = transaction.objectStore(ACCOUNTS_STORE)

      try {
        const existing = await requestResult(vault.get(CURRENT_VAULT_KEY))
        if (existing === undefined) {
          abortQuietly(transaction)
          return false
        }
        if (serializeVault(existing as VaultEnvelope) !== expectedText) {
          abortQuietly(transaction)
          return false
        }
        vault.put(normalized, CURRENT_VAULT_KEY)
        accountStore.clear()
        for (const account of publicAccounts) {
          accountStore.put(account)
        }
        await transactionComplete(transaction)
        return true
      } catch (error) {
        abortQuietly(transaction)
        throw error
      }
    },

    async clear() {
      const transaction = db.transaction([VAULT_STORE, ACCOUNTS_STORE], 'readwrite')
      transaction.objectStore(VAULT_STORE).clear()
      transaction.objectStore(ACCOUNTS_STORE).clear()
      await transactionComplete(transaction)
    },
  }
}

function createAccountRepository(db: IDBDatabase): AccountRepository {
  return {
    async list() {
      const records = await getAll<AccountRecord>(db, ACCOUNTS_STORE)
      return records.sort((left, right) => {
        if (left.createdAt === right.createdAt) {
          return left.id < right.id ? -1 : left.id > right.id ? 1 : 0
        }
        return left.createdAt < right.createdAt ? -1 : 1
      })
    },

    async get(id) {
      const transaction = db.transaction(ACCOUNTS_STORE, 'readonly')
      const request = transaction.objectStore(ACCOUNTS_STORE).get(id)
      const result = await requestResult(request)
      await transactionComplete(transaction)
      return result as AccountRecord | undefined
    },
  }
}

function createActivityRepository(db: IDBDatabase): ActivityRepository {
  return {
    list() {
      return getAll<ActivityRecord>(db, ACTIVITY_STORE)
    },

    async listByFingerprint(planFingerprint) {
      const transaction = db.transaction(ACTIVITY_STORE, 'readonly')
      const request = transaction
        .objectStore(ACTIVITY_STORE)
        .index('planFingerprint')
        .getAll(planFingerprint)
      const result = await requestResult(request)
      await transactionComplete(transaction)
      return result as ActivityRecord[]
    },

    async get(id) {
      const transaction = db.transaction(ACTIVITY_STORE, 'readonly')
      const request = transaction.objectStore(ACTIVITY_STORE).get(id)
      const result = await requestResult(request)
      await transactionComplete(transaction)
      return result as ActivityRecord | undefined
    },

    async create(record) {
      const transaction = db.transaction(ACTIVITY_STORE, 'readwrite')
      transaction.objectStore(ACTIVITY_STORE).add(record)
      await transactionComplete(transaction)
    },

    async compareAndPut(expected, next) {
      const transaction = db.transaction(ACTIVITY_STORE, 'readwrite')
      const store = transaction.objectStore(ACTIVITY_STORE)
      const current = (await requestResult(store.get(expected.id))) as
        | ActivityRecord
        | undefined
      if (
        current === undefined ||
        current.status !== expected.status ||
        current.confirmations !== expected.confirmations ||
        current.updatedAt !== expected.updatedAt
      ) {
        transaction.abort()
        return false
      }
      store.put(next)
      await transactionComplete(transaction)
      return true
    },

    async put(record) {
      const transaction = db.transaction(ACTIVITY_STORE, 'readwrite')
      transaction.objectStore(ACTIVITY_STORE).put(record)
      await transactionComplete(transaction)
    },

    async clear() {
      const transaction = db.transaction(ACTIVITY_STORE, 'readwrite')
      transaction.objectStore(ACTIVITY_STORE).clear()
      await transactionComplete(transaction)
    },
  }
}

function createCacheRepository(db: IDBDatabase): CacheRepository {
  return {
    list() {
      return getAll<CachedBalance>(db, CACHE_STORE)
    },

    async get(accountId, nodeProfileId) {
      const transaction = db.transaction(CACHE_STORE, 'readonly')
      const request = transaction.objectStore(CACHE_STORE).get([accountId, nodeProfileId])
      const result = await requestResult(request)
      await transactionComplete(transaction)
      return result as CachedBalance | undefined
    },

    async put(balance) {
      const transaction = db.transaction(CACHE_STORE, 'readwrite')
      transaction.objectStore(CACHE_STORE).put(balance)
      await transactionComplete(transaction)
    },

    async markStaleForNode(nodeProfileId) {
      const transaction = db.transaction(CACHE_STORE, 'readwrite')
      const index = transaction.objectStore(CACHE_STORE).index('nodeProfileId')
      const cursorRequest = index.openCursor(nodeProfileId)
      cursorRequest.onsuccess = () => {
        const cursor = cursorRequest.result
        if (cursor === null) {
          return
        }
        cursor.update({ ...(cursor.value as CachedBalance), stale: true })
        cursor.continue()
      }
      await transactionComplete(transaction)
    },

    async clear() {
      const transaction = db.transaction(CACHE_STORE, 'readwrite')
      transaction.objectStore(CACHE_STORE).clear()
      await transactionComplete(transaction)
    },
  }
}

function createSettingsRepository(db: IDBDatabase): SettingsRepository {
  return {
    async get(key) {
      const transaction = db.transaction(SETTINGS_STORE, 'readonly')
      const request = transaction.objectStore(SETTINGS_STORE).get(key)
      const result = await requestResult(request)
      await transactionComplete(transaction)
      return (result as { key: string; value: unknown } | undefined)?.value
    },

    async put(key, value) {
      const transaction = db.transaction(SETTINGS_STORE, 'readwrite')
      transaction.objectStore(SETTINGS_STORE).put({ key, value })
      await transactionComplete(transaction)
    },

    async clear() {
      const transaction = db.transaction(SETTINGS_STORE, 'readwrite')
      transaction.objectStore(SETTINGS_STORE).clear()
      await transactionComplete(transaction)
    },
  }
}

export function createRepositories(db: IDBDatabase): WalletRepositories {
  return {
    vault: createVaultRepository(db),
    accounts: createAccountRepository(db),
    activity: createActivityRepository(db),
    cache: createCacheRepository(db),
    settings: createSettingsRepository(db),
  }
}

/**
 * Removes the encrypted vault, public account metadata, activity, and cached
 * node data in one transaction. Preferences in the settings store are kept.
 */
export async function clearVaultData(db: IDBDatabase): Promise<void> {
  const transaction = db.transaction(
    [VAULT_STORE, ACCOUNTS_STORE, ACTIVITY_STORE, CACHE_STORE],
    'readwrite',
  )
  transaction.objectStore(VAULT_STORE).clear()
  transaction.objectStore(ACCOUNTS_STORE).clear()
  transaction.objectStore(ACTIVITY_STORE).clear()
  transaction.objectStore(CACHE_STORE).clear()
  await transactionComplete(transaction)
}

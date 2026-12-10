import 'fake-indexeddb/auto'

import { webcrypto } from 'node:crypto'
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest'

import { deriveAddressSeed, importAccountSecret } from '../../src/lib/helm/address'
import {
  ACCOUNTS_STORE,
  ACTIVITY_STORE,
  CACHE_STORE,
  VAULT_STORE,
  createRepositories,
  deleteWalletDatabase,
  openWalletDatabase,
} from '../../src/lib/storage/db'
import { createInMemoryVaultSync } from '../../src/lib/storage/sync'
import {
  MAX_VAULT_CIPHERTEXT_BYTES,
  encryptVault,
  serializeVault,
} from '../../src/lib/vault/crypto'
import type { VaultAccountSecretRecord } from '../../src/lib/vault/types'
import {
  DELETE_CONFIRMATION,
  RESET_CONFIRMATION,
  VaultService,
} from '../../src/lib/vault/service'

const PASSWORD = '123456789012'
const WRONG_PASSWORD = '123456789013'
const DATABASE_PREFIX = 'helm-service-test'

let databaseCounter = 0
const services: VaultService[] = []
const openDatabases: IDBDatabase[] = []
const databaseNames: string[] = []

function nextDatabaseName(): string {
  databaseCounter += 1
  const name = `${DATABASE_PREFIX}-${databaseCounter}`
  databaseNames.push(name)
  return name
}

async function openService(options: { name?: string; createId?: () => string } = {}) {
  const name = options.name ?? nextDatabaseName()
  const service = await VaultService.open({
    databaseName: name,
    createId: options.createId,
  })
  services.push(service)
  return { service, name }
}

async function openDatabase(name: string): Promise<IDBDatabase> {
  const db = await openWalletDatabase({ name })
  openDatabases.push(db)
  return db
}

async function makeAccount(
  secretByte: string,
  id: string,
  name = 'Primary',
  createdAt = '2026-12-01T00:00:00.000Z',
): Promise<VaultAccountSecretRecord> {
  const secretKeyHex = secretByte.repeat(32)
  const material = await importAccountSecret(secretKeyHex)
  return {
    id,
    name,
    secretKeyHex,
    publicKeyHex: material.publicKeyHex,
    address: material.address,
    addressSeedHex: deriveAddressSeed(material.secretKey),
    createdAt,
  }
}

function publicFields(account: VaultAccountSecretRecord) {
  return {
    id: account.id,
    name: account.name,
    publicKeyHex: account.publicKeyHex,
    address: account.address,
    createdAt: account.createdAt,
  }
}

async function readStore<T>(db: IDBDatabase, store: string): Promise<T[]> {
  return new Promise((resolve, reject) => {
    const transaction = db.transaction(store, 'readonly')
    const request = transaction.objectStore(store).getAll()
    request.onsuccess = () => resolve(request.result as T[])
    request.onerror = () => reject(request.error)
  })
}

function tamperCiphertext(serialized: string): string {
  const parsed = JSON.parse(serialized) as {
    cipher: { ciphertextBase64: string }
    [key: string]: unknown
  }
  const binary = atob(parsed.cipher.ciphertextBase64)
  const bytes = Uint8Array.from(binary, (character) => character.charCodeAt(0))
  bytes[0] ^= 1
  parsed.cipher.ciphertextBase64 = btoa(String.fromCharCode(...bytes))
  return JSON.stringify(parsed)
}

beforeAll(() => {
  if (!globalThis.crypto?.subtle) {
    vi.stubGlobal('crypto', webcrypto)
  }
})

afterEach(async () => {
  for (const service of services.splice(0)) {
    await service.close()
  }
  for (const db of openDatabases.splice(0)) {
    db.close()
  }
  for (const name of databaseNames.splice(0)) {
    await deleteWalletDatabase(name)
  }
  vi.unstubAllGlobals()
})

describe('vault service', () => {
  it('creates a locked vault with public metadata and no persisted secret fields', async () => {
    const account = await makeAccount('01', 'account-1')
    const { service, name } = await openService()

    await expect(service.create({ password: PASSWORD, account })).resolves.toEqual(
      publicFields(account),
    )

    await expect(service.status()).resolves.toEqual({
      exists: true,
      locked: true,
      accountCount: 1,
    })
    await expect(service.listAccounts()).resolves.toEqual([publicFields(account)])

    const db = await openDatabase(name)
    const vaultRecords = await readStore<unknown>(db, VAULT_STORE)
    const accountRecords = await readStore<Record<string, unknown>>(db, ACCOUNTS_STORE)
    const serializedRecords = JSON.stringify({ vaultRecords, accountRecords })

    expect(vaultRecords).toHaveLength(1)
    expect(accountRecords).toEqual([publicFields(account)])
    expect(serializedRecords).not.toContain('secretKeyHex')
    expect(serializedRecords).not.toContain(account.secretKeyHex)
  })

  it('unlocks with the right password, rejects wrong passwords, and locks on demand', async () => {
    const account = await makeAccount('01', 'account-1')
    const { service } = await openService()
    await service.create({ password: PASSWORD, account })

    await expect(service.unlock(WRONG_PASSWORD)).rejects.toMatchObject({
      code: 'DECRYPT_FAILED',
    })
    await expect(service.status()).resolves.toMatchObject({ exists: true, locked: true })

    await expect(service.unlock(PASSWORD)).resolves.toEqual({
      version: 1,
      accounts: [account],
    })
    expect(service.isLocked).toBe(false)

    service.lock()
    expect(service.isLocked).toBe(true)
    await expect(service.addAccount(await makeAccount('02', 'account-2'))).rejects.toMatchObject({
      code: 'VAULT_LOCKED',
    })
    await expect(service.unlock(PASSWORD)).resolves.toMatchObject({ version: 1 })
  })

  it('adds, renames, and deletes accounts while keeping public records in sync', async () => {
    const first = await makeAccount('01', 'account-1', 'Primary')
    const second = await makeAccount('02', 'account-2', 'Savings', '2026-12-02T00:00:00.000Z')
    const { service } = await openService()
    await service.create({ password: PASSWORD, account: first })
    await service.unlock(PASSWORD)

    await expect(service.addAccount(second)).resolves.toEqual(publicFields(second))
    await expect(service.listAccounts()).resolves.toEqual([
      publicFields(first),
      publicFields(second),
    ])
    await expect(service.addAccount(second)).rejects.toMatchObject({ code: 'ACCOUNT_EXISTS' })

    await expect(service.renameAccount(second.id, 'Long-term savings')).resolves.toMatchObject({
      id: second.id,
      name: 'Long-term savings',
    })
    await expect(service.listAccounts()).resolves.toEqual([
      publicFields(first),
      { ...publicFields(second), name: 'Long-term savings' },
    ])

    await service.deleteAccount(first.id)
    await expect(service.listAccounts()).resolves.toEqual([
      { ...publicFields(second), name: 'Long-term savings' },
    ])
    await expect(service.deleteAccount('missing')).rejects.toMatchObject({
      code: 'ACCOUNT_NOT_FOUND',
    })

    service.lock()
    await service.unlock(PASSWORD)
    const plaintext = await service.unlock(PASSWORD)
    expect(plaintext.accounts.map((item) => item.id)).toEqual([second.id])
    expect(plaintext.accounts[0]?.name).toBe('Long-term savings')
  })

  it('round-trips an encrypted backup and only restores into empty storage', async () => {
    const first = await makeAccount('01', 'account-1', 'Primary')
    const second = await makeAccount('02', 'account-2', 'Savings', '2026-12-02T00:00:00.000Z')
    const { service: source } = await openService()
    await source.create({ password: PASSWORD, account: first })
    await source.unlock(PASSWORD)
    await source.addAccount(second)
    const backup = await source.exportBackup()

    expect(backup).not.toContain(first.secretKeyHex)
    expect(backup).not.toContain(second.secretKeyHex)
    expect(backup).not.toContain('secretKeyHex')

    const { service: restored } = await openService()
    await expect(
      restored.restoreBackup({ serialized: backup, password: PASSWORD }),
    ).resolves.toEqual([publicFields(first), publicFields(second)])
    await expect(restored.status()).resolves.toEqual({
      exists: true,
      locked: true,
      accountCount: 2,
    })
    await expect(restored.unlock(PASSWORD)).resolves.toMatchObject({
      accounts: [{ id: first.id }, { id: second.id }],
    })

    const { service: wrongPasswordTarget } = await openService()
    await expect(
      wrongPasswordTarget.restoreBackup({ serialized: backup, password: WRONG_PASSWORD }),
    ).rejects.toMatchObject({ code: 'DECRYPT_FAILED' })
    await expect(wrongPasswordTarget.status()).resolves.toMatchObject({ exists: false })

    const { service: tamperedTarget } = await openService()
    await expect(
      tamperedTarget.restoreBackup({ serialized: tamperCiphertext(backup), password: PASSWORD }),
    ).rejects.toMatchObject({ code: 'DECRYPT_FAILED' })
    await expect(tamperedTarget.status()).resolves.toMatchObject({ exists: false })

    await expect(
      restored.restoreBackup({ serialized: backup, password: PASSWORD }),
    ).rejects.toMatchObject({ code: 'VAULT_EXISTS' })
    await expect(restored.listAccounts()).resolves.toEqual([
      publicFields(first),
      publicFields(second),
    ])
  })

  it('exports a revision over the exact serialized envelope bytes', async () => {
    const account = await makeAccount('01', 'account-1')
    const { service } = await openService()
    await service.create({ password: PASSWORD, account })

    const exported = await service.exportBackupWithRevision()
    expect(exported.serialized).toBe(await service.exportBackup())
    expect(exported.revision).toMatch(/^[0-9a-f]{64}$/)

    const digest = await crypto.subtle.digest(
      'SHA-256',
      new TextEncoder().encode(exported.serialized),
    )
    const expected = Array.from(new Uint8Array(digest), (byte) =>
      byte.toString(16).padStart(2, '0'),
    ).join('')
    expect(exported.revision).toBe(expected)
    await expect(service.currentBackupRevision()).resolves.toBe(exported.revision)
  })

  it('does not treat a passive revision check as user activity', async () => {
    const account = await makeAccount('01', 'account-1')
    const { service } = await openService()
    await service.create({ password: PASSWORD, account })
    const record = vi.spyOn(service.lockController, 'recordActivity')

    await service.currentBackupRevision()
    expect(record).not.toHaveBeenCalled()

    await service.exportBackup()
    expect(record).toHaveBeenCalledWith('user')
  })

  it('changes the backup revision when an account is added or renamed', async () => {
    const first = await makeAccount('01', 'account-1')
    const second = await makeAccount('02', 'account-2', 'Savings')
    const { service } = await openService()
    await service.create({ password: PASSWORD, account: first })
    await service.unlock(PASSWORD)

    const initial = await service.currentBackupRevision()
    await service.addAccount(second)
    const afterAdd = await service.currentBackupRevision()
    expect(afterAdd).not.toBe(initial)

    await service.renameAccount(first.id, 'Primary renamed')
    const afterRename = await service.currentBackupRevision()
    expect(afterRename).not.toBe(afterAdd)
  })

  it('imports one raw secret into a new vault only', async () => {
    const secretKeyHex = '03'.repeat(32)
    const material = await importAccountSecret(secretKeyHex)
    const { service } = await openService({
      createId: () => 'imported-account',
    })

    const imported = await service.importRawSecret({
      password: PASSWORD,
      name: 'Imported',
      secretKeyHex,
      createdAt: '2026-12-03T00:00:00.000Z',
    })

    expect(imported).toEqual({
      id: 'imported-account',
      name: 'Imported',
      publicKeyHex: material.publicKeyHex,
      address: material.address,
      createdAt: '2026-12-03T00:00:00.000Z',
    })
    await expect(service.status()).resolves.toEqual({
      exists: true,
      locked: true,
      accountCount: 1,
    })
    await expect(service.unlock(PASSWORD)).resolves.toMatchObject({
      accounts: [{ secretKeyHex }],
    })
    await expect(
      service.importRawSecret({ password: PASSWORD, name: 'Again', secretKeyHex }),
    ).rejects.toMatchObject({ code: 'VAULT_EXISTS' })
    await expect(service.listAccounts()).resolves.toEqual([imported])
  })

  it('requires a password and typed confirmation to delete, but permits typed reset while locked', async () => {
    const account = await makeAccount('01', 'account-1')
    const { service, name } = await openService()
    await service.create({ password: PASSWORD, account })
    const db = await openDatabase(name)
    const repos = createRepositories(db)
    await repos.settings.put('theme', 'dark')
    await repos.cache.put({
      accountId: account.id,
      nodeProfileId: 'node-1',
      amount: '1',
      spendableAmount: '1',
      mempoolSpentAmount: '0',
      unsupportedAmount: '0',
      componentsKnown: true,
      utxos: [],
      fetchedAt: '2026-12-01T00:00:00.000Z',
      stale: false,
      epoch: 0,
    })
    await repos.activity.put({
      id: 'activity-1',
      planFingerprint: '11'.repeat(32),
      transactionHash: '22'.repeat(32),
      accountId: account.id,
      nodeProfileId: 'node-1',
      recipient: '33'.repeat(32),
      amount: '1',
      fee: '0',
      status: 'confirmed',
      confirmations: '1',
      createdAt: '2026-12-01T00:00:00.000Z',
      updatedAt: '2026-12-01T00:00:00.000Z',
    })

    await expect(
      service.deleteVault({ password: PASSWORD, confirmation: 'delete' }),
    ).rejects.toMatchObject({ code: 'CONFIRMATION_MISMATCH' })
    await expect(
      service.deleteVault({ password: WRONG_PASSWORD, confirmation: DELETE_CONFIRMATION }),
    ).rejects.toMatchObject({ code: 'DECRYPT_FAILED' })
    await expect(service.status()).resolves.toMatchObject({ exists: true, accountCount: 1 })

    await service.deleteVault({ password: PASSWORD, confirmation: DELETE_CONFIRMATION })
    await expect(service.status()).resolves.toEqual({
      exists: false,
      locked: true,
      accountCount: 0,
    })
    await expect(readStore(db, VAULT_STORE)).resolves.toEqual([])
    await expect(readStore(db, ACCOUNTS_STORE)).resolves.toEqual([])
    await expect(readStore(db, ACTIVITY_STORE)).resolves.toEqual([])
    await expect(readStore(db, CACHE_STORE)).resolves.toEqual([])
    await expect(repos.settings.get('theme')).resolves.toBe('dark')

    const { service: resetService, name: resetName } = await openService()
    await resetService.create({ password: PASSWORD, account })
    const resetDb = await openDatabase(resetName)
    const resetRepos = createRepositories(resetDb)
    await resetRepos.settings.put('theme', 'light')
    await resetRepos.cache.put({
      accountId: account.id,
      nodeProfileId: 'node-1',
      amount: '1',
      spendableAmount: '1',
      mempoolSpentAmount: '0',
      unsupportedAmount: '0',
      componentsKnown: true,
      utxos: [],
      fetchedAt: '2026-12-01T00:00:00.000Z',
      stale: true,
      epoch: 0,
    })

    await expect(resetService.resetVault({ confirmation: 'reset' })).rejects.toMatchObject({
      code: 'CONFIRMATION_MISMATCH',
    })
    await expect(resetService.status()).resolves.toMatchObject({ exists: true })

    await resetService.resetVault({ confirmation: RESET_CONFIRMATION })
    await expect(resetService.status()).resolves.toEqual({
      exists: false,
      locked: true,
      accountCount: 0,
    })
    await expect(readStore(resetDb, VAULT_STORE)).resolves.toEqual([])
    await expect(readStore(resetDb, ACCOUNTS_STORE)).resolves.toEqual([])
    await expect(readStore(resetDb, CACHE_STORE)).resolves.toEqual([])
    await expect(resetRepos.settings.get('theme')).resolves.toBe('light')

    await expect(
      resetService.create({ password: PASSWORD, account: await makeAccount('04', 'recovered') }),
    ).resolves.toMatchObject({ id: 'recovered' })
  })

  it('locks and clears another tab when the shared vault is deleted', async () => {
    const account = await makeAccount('01', 'account-1')
    const name = nextDatabaseName()
    const syncName = `service-sync-${name}`
    const onDelete = vi.fn()
    const first = await VaultService.open({
      databaseName: name,
      sync: createInMemoryVaultSync(syncName),
    })
    const second = await VaultService.open({
      databaseName: name,
      sync: createInMemoryVaultSync(syncName),
      onDelete,
    })
    services.push(first, second)

    await first.create({ password: PASSWORD, account })
    await first.unlock(PASSWORD)
    await second.unlock(PASSWORD)
    expect(second.isLocked).toBe(false)

    await first.deleteVault({ password: PASSWORD, confirmation: DELETE_CONFIRMATION })

    expect(first.isLocked).toBe(true)
    expect(second.isLocked).toBe(true)
    expect(onDelete).toHaveBeenCalledTimes(1)
    await expect(second.status()).resolves.toEqual({
      exists: false,
      locked: true,
      accountCount: 0,
    })
    await expect(
      second.addAccount(await makeAccount('02', 'account-2')),
    ).rejects.toMatchObject({ code: 'VAULT_LOCKED' })
  })

  it('rejects an oversized account write without replacing the previous vault', async () => {
    const account = await makeAccount('01', 'account-1')
    const { service } = await openService()
    await service.create({ password: PASSWORD, account })
    await service.unlock(PASSWORD)
    const before = await service.exportBackup()

    const oversized = await makeAccount('05', 'account-2')
    oversized.name = 'x'.repeat(MAX_VAULT_CIPHERTEXT_BYTES)

    await expect(service.addAccount(oversized)).rejects.toMatchObject({ code: 'TOO_LARGE' })

    await expect(service.exportBackup()).resolves.toBe(before)
    await expect(service.listAccounts()).resolves.toEqual([publicFields(account)])
    await expect(service.unlock(PASSWORD)).resolves.toEqual({
      version: 1,
      accounts: [account],
    })
  }, 30_000)

  it('rejects caller-supplied metadata that does not match the account secret', async () => {
    const account = await makeAccount('01', 'account-1')
    const { service } = await openService()

    await expect(
      service.create({
        password: PASSWORD,
        account: { ...account, address: 'ff'.repeat(32) },
      }),
    ).rejects.toMatchObject({ code: 'ACCOUNT_MISMATCH' })
    await expect(service.status()).resolves.toMatchObject({ exists: false })
  })

  it('resets without reading or revealing the encrypted secret material', async () => {
    const account = await makeAccount('01', 'account-1')
    const { service, name } = await openService()
    await service.create({ password: PASSWORD, account })
    const db = await openDatabase(name)
    const before = await createRepositories(db).vault.get()

    const read = vi.spyOn(IDBObjectStore.prototype, 'get')
    await service.resetVault({ confirmation: RESET_CONFIRMATION })
    expect(read.mock.calls.some((call) => call[0] === 'current')).toBe(false)

    expect(before).toBeDefined()
    await expect(service.status()).resolves.toMatchObject({ exists: false })
  })

  it('populates key material on unlock and clears it on lock', async () => {
    const account = await makeAccount('01', 'account-1')
    const { service } = await openService()
    await service.create({ password: PASSWORD, account })
    await service.unlock(PASSWORD)

    const keys = (
      service.lockController as unknown as { keyMaterial: Uint8Array[] }
    ).keyMaterial
    expect(keys).toHaveLength(1)
    const key = keys[0]!
    expect(key.some((byte) => byte !== 0)).toBe(true)

    service.lock()
    expect(key.every((byte) => byte === 0)).toBe(true)
    expect(keys).toHaveLength(0)
  })

  it('rejects a stale tab commit instead of silently overwriting another tab', async () => {
    const name = nextDatabaseName()
    const db = await openDatabase(name)
    const sync = createInMemoryVaultSync(name)
    const first = await VaultService.open({ db, sync })
    const second = await VaultService.open({ db, sync })
    services.push(first, second)

    const firstAccount = await makeAccount('01', 'account-1')
    const secondAccount = await makeAccount('02', 'account-2')
    await first.create({ password: PASSWORD, account: firstAccount })
    await first.unlock(PASSWORD)
    await second.unlock(PASSWORD)

    await first.addAccount(secondAccount)
    await expect(
      second.renameAccount('account-1', 'Stale rename'),
    ).rejects.toMatchObject({ code: 'STORAGE_CONFLICT' })
    expect(first.isLocked).toBe(false)
    expect(second.isLocked).toBe(true)

    const accounts = await createRepositories(db).accounts.list()
    expect(accounts.map((account) => account.id).sort()).toEqual([
      'account-1',
      'account-2',
    ])
  })

  it('rejects duplicate account IDs before restoring a crafted backup', async () => {
    const account = await makeAccount('01', 'account-1')
    const envelope = await encryptVault(
      { version: 1, accounts: [account, account] },
      PASSWORD,
    )
    const { service } = await openService()

    await expect(
      service.restoreBackup({
        serialized: serializeVault(envelope),
        password: PASSWORD,
      }),
    ).rejects.toMatchObject({ code: 'INVALID_ACCOUNT' })
  })

  it('reveals a raw account secret only with the vault password', async () => {
    const account = await makeAccount('01', 'account-1')
    const { service } = await openService()
    await service.create({ password: PASSWORD, account })

    await expect(service.revealSecret('account-1', PASSWORD)).resolves.toBe(
      account.secretKeyHex,
    )
    await expect(
      service.revealSecret('account-1', WRONG_PASSWORD),
    ).rejects.toMatchObject({ code: 'DECRYPT_FAILED' })
    await expect(
      service.revealSecret('missing', PASSWORD),
    ).rejects.toMatchObject({ code: 'ACCOUNT_NOT_FOUND' })
  }, 30_000)
})

import 'fake-indexeddb/auto'

import { webcrypto } from 'node:crypto'
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest'

import { importAccountSecret } from '../../src/lib/helm/address'
import { createVault } from '../../src/lib/vault/crypto'
import type { VaultEnvelope } from '../../src/lib/vault/types'
import {
  ACCOUNTS_STORE,
  ACTIVITY_STORE,
  CACHE_STORE,
  SETTINGS_STORE,
  VAULT_STORE,
  WALLET_DB_VERSION,
  createRepositories,
  deleteWalletDatabase,
  openWalletDatabase,
} from '../../src/lib/storage/db'
import { MIGRATIONS, applyMigrations } from '../../src/lib/storage/migrations'

const PASSWORD = '123456789012'
const SECRET = '01'.repeat(32)
const DATABASE_PREFIX = 'helm-storage-test'

let databaseCounter = 0
const openDatabases: IDBDatabase[] = []
const databaseNames: string[] = []

function nextDatabaseName(): string {
  databaseCounter += 1
  const name = `${DATABASE_PREFIX}-${databaseCounter}`
  databaseNames.push(name)
  return name
}

async function open(name: string, version = WALLET_DB_VERSION, migrations = MIGRATIONS) {
  const db = await openWalletDatabase({ name, version, migrations })
  openDatabases.push(db)
  return db
}

async function makeEnvelope(): Promise<{
  envelope: VaultEnvelope
  account: {
    id: string
    name: string
    publicKeyHex: string
    address: string
    createdAt: string
  }
}> {
  const material = await importAccountSecret(SECRET)
  const account = {
    id: 'account-1',
    name: 'Primary',
    publicKeyHex: material.publicKeyHex,
    address: material.address,
    createdAt: '2026-12-01T00:00:00.000Z',
  }
  const envelope = await createVault(
    {
      version: 1,
      accounts: [{ ...account, secretKeyHex: SECRET }],
    },
    PASSWORD,
  )
  return { envelope, account }
}

beforeAll(() => {
  if (!globalThis.crypto?.subtle) {
    vi.stubGlobal('crypto', webcrypto)
  }
})

afterEach(async () => {
  for (const db of openDatabases.splice(0)) {
    db.close()
  }
  for (const name of databaseNames.splice(0)) {
    await deleteWalletDatabase(name)
  }
  vi.unstubAllGlobals()
})

describe('storage migrations', () => {
  it('creates the version-1 stores and indexes', async () => {
    const name = nextDatabaseName()
    const db = await open(name)

    expect(db.version).toBe(WALLET_DB_VERSION)
    expect(WALLET_DB_VERSION).toBe(2)
    expect(Array.from(db.objectStoreNames).sort()).toEqual(
      [VAULT_STORE, ACCOUNTS_STORE, ACTIVITY_STORE, CACHE_STORE, SETTINGS_STORE].sort(),
    )

    const transaction = db.transaction([ACCOUNTS_STORE, ACTIVITY_STORE, CACHE_STORE], 'readonly')
    expect(Array.from(transaction.objectStore(ACCOUNTS_STORE).indexNames).sort()).toEqual(
      ['address', 'createdAt'],
    )
    expect(Array.from(transaction.objectStore(ACTIVITY_STORE).indexNames).sort()).toEqual(
      ['accountId', 'planFingerprint', 'status'],
    )
    expect(
      Array.from(transaction.objectStore(CACHE_STORE).indexNames).sort(),
    ).toEqual(['accountId', 'nodeProfileId'])
  })

  it('upgrades a version-1 database to the version-2 cache index', async () => {
    const name = nextDatabaseName()
    const versionOne = await open(name, 1, MIGRATIONS)
    versionOne.close()
    openDatabases.splice(openDatabases.indexOf(versionOne), 1)

    const upgraded = await open(name)
    expect(upgraded.version).toBe(2)
    const transaction = upgraded.transaction(CACHE_STORE, 'readonly')
    expect(
      Array.from(transaction.objectStore(CACHE_STORE).indexNames).sort(),
    ).toEqual(['accountId', 'nodeProfileId'])
  })

  it('commits a vault and public account metadata through the repositories', async () => {
    const name = nextDatabaseName()
    const db = await open(name)
    const { envelope, account } = await makeEnvelope()
    const repos = createRepositories(db)

    await repos.vault.create(envelope, [account])

    await expect(repos.vault.get()).resolves.toEqual(envelope)
    await expect(repos.accounts.list()).resolves.toEqual([account])
  })

  it('rolls back a failed upgrade and preserves the last valid vault', async () => {
    const name = nextDatabaseName()
    const db = await open(name, 1, MIGRATIONS)
    const { envelope, account } = await makeEnvelope()
    await createRepositories(db).vault.create(envelope, [account])
    db.close()
    openDatabases.splice(openDatabases.indexOf(db), 1)

    const failingMigrations = [
      ...MIGRATIONS,
      {
        version: 3,
        migrate(database: IDBDatabase) {
          database.createObjectStore('partial-migration')
          throw new Error('migration failed')
        },
      },
    ]

    await expect(open(name, 3, failingMigrations)).rejects.toThrow('migration failed')

    const reopened = await open(name)
    expect(reopened.version).toBe(2)
    expect(Array.from(reopened.objectStoreNames)).not.toContain('partial-migration')
    const repos = createRepositories(reopened)
    await expect(repos.vault.get()).resolves.toEqual(envelope)
    await expect(repos.accounts.list()).resolves.toEqual([account])
  })

  it('rejects an atomic replacement when the expected vault revision changed', async () => {
    const name = nextDatabaseName()
    const db = await open(name)
    const { envelope, account } = await makeEnvelope()
    const repos = createRepositories(db)
    await repos.vault.create(envelope, [account])

    const competingEnvelope = await createVault(
      { version: 1, accounts: [{ ...account, name: 'Competing', secretKeyHex: SECRET }] },
      PASSWORD,
    )

    await expect(
      repos.vault.replace(competingEnvelope, competingEnvelope, [account]),
    ).resolves.toBe(false)
    await expect(repos.vault.get()).resolves.toEqual(envelope)
    await expect(repos.accounts.list()).resolves.toEqual([account])
  })

  it('does not persist account records containing secret key fields', async () => {
    const name = nextDatabaseName()
    const db = await open(name)
    const { envelope, account } = await makeEnvelope()
    const repos = createRepositories(db)

    await expect(
      repos.vault.create(envelope, [{ ...account, secretKeyHex: SECRET } as never]),
    ).rejects.toMatchObject({ code: 'INVALID_ACCOUNT_RECORD' })
    await expect(repos.vault.get()).resolves.toBeUndefined()
  })

  it('supports atomic activity creation and fingerprint lookup', async () => {
    const db = await open(nextDatabaseName())
    const repos = createRepositories(db)
    const record = {
      id: 'activity-1',
      planFingerprint: 'aa'.repeat(32),
      transactionHash: 'bb'.repeat(32),
      accountId: 'account-1',
      nodeProfileId: 'profile-1',
      recipient: 'cc'.repeat(32),
      amount: '100',
      fee: '0' as const,
      status: 'submitting' as const,
      confirmations: '0',
      createdAt: '2026-12-01T00:00:00.000Z',
      updatedAt: '2026-12-01T00:00:00.000Z',
    }

    await repos.activity.create(record)
    await expect(
      repos.activity.create({ ...record, planFingerprint: 'dd'.repeat(32) }),
    ).rejects.toBeDefined()
    await expect(repos.activity.listByFingerprint(record.planFingerprint)).resolves.toEqual([
      record,
    ])
  })

  it('marks only cache entries for the selected node stale', async () => {
    const db = await open(nextDatabaseName())
    const repos = createRepositories(db)
    const base = {
      accountId: 'account-1',
      amount: '100',
      utxos: [],
      fetchedAt: '2026-12-01T00:00:00.000Z',
      stale: false,
    }

    await repos.cache.put({ ...base, nodeProfileId: 'node-a' })
    await repos.cache.put({ ...base, nodeProfileId: 'node-b' })
    await repos.cache.markStaleForNode('node-a')

    await expect(repos.cache.get('account-1', 'node-a')).resolves.toMatchObject({
      stale: true,
    })
    await expect(repos.cache.get('account-1', 'node-b')).resolves.toMatchObject({
      stale: false,
    })
  })

  it('rejects duplicate migration version numbers', () => {
    const db = {} as IDBDatabase
    const transaction = {} as IDBTransaction
    const duplicate = [
      { version: 1, migrate: vi.fn() },
      { version: 1, migrate: vi.fn() },
    ]

    expect(() => applyMigrations(db, transaction, 0, duplicate)).toThrow(
      'Migration versions must be unique.',
    )
  })
})

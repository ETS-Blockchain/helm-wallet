import {
  ZERO_ADDRESS_DATA,
  deriveAddressData,
  deriveAddressDataFromSeed,
  deriveAddressSeed,
  importAccountSecret,
} from '../helm/address'
import { toHex } from '../helm/hex'
import { signPayment } from '../helm/transaction'
import type { Hex32, SignedTransaction, TransactionPlan } from '../helm/types'
import {
  StorageError,
  clearVaultData,
  createRepositories,
  openWalletDatabase,
  type AccountAddressRecord,
  type AccountRecord,
  type Migration,
  type WalletRepositories,
} from '../storage/db'
import {
  createVaultSync,
  type VaultSyncBus,
} from '../storage/sync'
import {
  VaultError,
  createVault as encryptNewVault,
  decryptVault,
  encryptVaultWithKey,
  unlockVault,
  parseVault,
  serializeVault,
} from './crypto'
import { LockController, type LockReason } from './lock'
import { newAccountAddressRecord } from './accounts'
import type {
  VaultAccountAddressRecord,
  VaultAccountSecretRecord,
  VaultPlaintext,
  VaultEnvelope,
} from './types'

export const DELETE_CONFIRMATION = 'DELETE'
export const RESET_CONFIRMATION = 'RESET'

export type VaultServiceErrorCode =
  | 'NO_VAULT'
  | 'VAULT_EXISTS'
  | 'VAULT_LOCKED'
  | 'CONFIRMATION_MISMATCH'
  | 'ACCOUNT_NOT_FOUND'
  | 'ACCOUNT_EXISTS'
  | 'ACCOUNT_MISMATCH'
  | 'INVALID_ACCOUNT'
  | 'INVALID_NAME'
  | 'STORAGE_CONFLICT'
  | 'SIGNER_USED'
  | 'SIGNER_LOCKED'

export class VaultServiceError extends Error {
  readonly code: VaultServiceErrorCode

  constructor(message: string, code: VaultServiceErrorCode) {
    super(message)
    this.name = 'VaultServiceError'
    this.code = code
  }
}

export interface VaultStatus {
  exists: boolean
  locked: boolean
  accountCount: number
}

export interface CreateVaultInput {
  password: string
  account: VaultAccountSecretRecord
}

export interface RestoreBackupInput {
  serialized: string
  password: string
}

export interface BackupExport {
  serialized: string
  revision: Hex32
}

export interface ImportRawSecretInput {
  password: string
  name: string
  secretKeyHex: string
  id?: string
  createdAt?: string
}

export interface DeleteVaultInput {
  password: string
  confirmation: string
}

export interface ResetVaultInput {
  confirmation: string
}

export interface VaultServiceOptions {
  databaseName?: string
  db?: IDBDatabase
  dbVersion?: number
  migrations?: readonly Migration[]
  sync?: VaultSyncBus
  now?: () => number
  createId?: () => string
  onLock?: (reason: LockReason, remote: boolean) => void
  onDelete?: () => void
  onAccountsChanged?: () => void
}

const HEX_32 = /^[0-9a-f]{64}$/

/**
 * The backup revision is the SHA-256 of the serialized envelope, so the value is
 * unchanged. Recomputing it requires serializing the whole envelope, which
 * happens on Home mount and on every sync message, so results are memoized
 * against a cheap identity of the stored fields. A commit always changes the
 * IV, so a new envelope can never hit a stale entry.
 */
const backupRevisionCache = new Map<string, Hex32>()
const BACKUP_REVISION_CACHE_LIMIT = 8

function envelopeIdentity(envelope: VaultEnvelope): string {
  return [
    String(envelope.version),
    envelope.kdf.name,
    String(envelope.kdf.iterations),
    envelope.kdf.saltBase64,
    envelope.cipher.name,
    envelope.cipher.ivBase64,
    envelope.cipher.ciphertextBase64,
  ].join('|')
}

async function revisionForSerializedBackup(serialized: string): Promise<Hex32> {
  const subtle = globalThis.crypto?.subtle
  if (!subtle || typeof subtle.digest !== 'function') {
    throw new VaultError('Browser cryptography is unavailable.', 'CRYPTO_UNAVAILABLE')
  }
  const digest = await subtle.digest(
    'SHA-256',
    new TextEncoder().encode(serialized),
  )
  return toHex(new Uint8Array(digest))
}

function publicAddress(
  address: VaultAccountAddressRecord,
): AccountAddressRecord {
  return {
    id: address.id,
    data: address.data,
    address: address.address,
    ...(address.index === undefined ? {} : { index: address.index }),
    createdAt: address.createdAt,
  }
}

function publicAccount(account: VaultAccountSecretRecord): AccountRecord {
  const record: AccountRecord = {
    id: account.id,
    name: account.name,
    publicKeyHex: account.publicKeyHex,
    address: account.address,
    createdAt: account.createdAt,
  }
  if (account.additionalAddresses !== undefined && account.additionalAddresses.length > 0) {
    record.additionalAddresses = account.additionalAddresses.map(publicAddress)
  }
  return record
}

function secretKeyBytes(secretKeyHex: string): Uint8Array {
  const bytes = new Uint8Array(32)
  for (let index = 0; index < bytes.length; index += 1) {
    bytes[index] = Number.parseInt(secretKeyHex.slice(index * 2, index * 2 + 2), 16)
  }
  return bytes
}

function defaultCreateId(): string {
  if (typeof globalThis.crypto?.randomUUID === 'function') {
    return globalThis.crypto.randomUUID()
  }
  if (typeof globalThis.crypto?.getRandomValues === 'function') {
    const bytes = globalThis.crypto.getRandomValues(new Uint8Array(16))
    return `account-${Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('')}`
  }
  throw new VaultServiceError(
    'Secure account ID generation is unavailable.',
    'INVALID_ACCOUNT',
  )
}

function validateAccountAddress(
  publicKeyHex: string,
  seedHex: string,
  value: unknown,
): VaultAccountAddressRecord {
  if (
    typeof value !== 'object' ||
    value === null ||
    typeof (value as { id?: unknown }).id !== 'string' ||
    (value as { id: string }).id.length === 0 ||
    typeof (value as { data?: unknown }).data !== 'string' ||
    typeof (value as { address?: unknown }).address !== 'string' ||
    typeof (value as { createdAt?: unknown }).createdAt !== 'string' ||
    !HEX_32.test((value as { data: string }).data) ||
    !HEX_32.test((value as { address: string }).address) ||
    (value as { data: string }).data === ZERO_ADDRESS_DATA
  ) {
    throw new VaultServiceError('Invalid account address record.', 'INVALID_ACCOUNT')
  }

  const data = (value as { data: string }).data
  const address = (value as { address: string }).address
  const rawIndex = (value as { index?: unknown }).index
  if (
    rawIndex !== undefined &&
    (!Number.isInteger(rawIndex) || (rawIndex as number) < 1 || (rawIndex as number) > 0xffffffff)
  ) {
    throw new VaultServiceError('Invalid account address record.', 'INVALID_ACCOUNT')
  }
  const index = rawIndex as number | undefined

  if (index !== undefined) {
    let expectedData: Hex32
    try {
      expectedData = deriveAddressDataFromSeed(seedHex, index)
    } catch {
      throw new VaultServiceError('Invalid account address record.', 'INVALID_ACCOUNT')
    }
    if (expectedData !== data) {
      throw new VaultServiceError(
        'Account address data does not match its derivation index.',
        'ACCOUNT_MISMATCH',
      )
    }
  }

  let derived: Hex32
  try {
    derived = deriveAddressData(publicKeyHex, data)
  } catch {
    throw new VaultServiceError('Invalid account address record.', 'INVALID_ACCOUNT')
  }
  if (derived !== address) {
    throw new VaultServiceError(
      'Account address metadata does not match its derivation data.',
      'ACCOUNT_MISMATCH',
    )
  }

  return {
    id: (value as { id: string }).id,
    data,
    address,
    ...(index === undefined ? {} : { index }),
    createdAt: (value as { createdAt: string }).createdAt,
  }
}

async function validateAccount(
  account: VaultAccountSecretRecord,
): Promise<VaultAccountSecretRecord> {
  if (
    typeof account !== 'object' ||
    account === null ||
    typeof account.id !== 'string' ||
    account.id.length === 0 ||
    typeof account.name !== 'string' ||
    typeof account.createdAt !== 'string' ||
    typeof account.secretKeyHex !== 'string' ||
    typeof account.publicKeyHex !== 'string' ||
    typeof account.address !== 'string' ||
    !HEX_32.test(account.secretKeyHex) ||
    !HEX_32.test(account.publicKeyHex) ||
    !HEX_32.test(account.address)
  ) {
    throw new VaultServiceError('Invalid account record.', 'INVALID_ACCOUNT')
  }

  let material: Awaited<ReturnType<typeof importAccountSecret>>
  try {
    material = await importAccountSecret(account.secretKeyHex)
  } catch {
    throw new VaultServiceError('Invalid account record.', 'INVALID_ACCOUNT')
  }

  if (material.publicKeyHex !== account.publicKeyHex || material.address !== account.address) {
    material.secretKey.fill(0)
    throw new VaultServiceError(
      'Account metadata does not match the supplied secret key.',
      'ACCOUNT_MISMATCH',
    )
  }

  let expectedSeed: Hex32
  try {
    expectedSeed = deriveAddressSeed(material.secretKey)
  } catch {
    material.secretKey.fill(0)
    throw new VaultServiceError('Invalid account record.', 'INVALID_ACCOUNT')
  }
  material.secretKey.fill(0)

  if (
    account.addressSeedHex !== undefined &&
    (typeof account.addressSeedHex !== 'string' ||
      !HEX_32.test(account.addressSeedHex) ||
      account.addressSeedHex !== expectedSeed)
  ) {
    throw new VaultServiceError(
      'Account address seed does not match the supplied secret key.',
      'ACCOUNT_MISMATCH',
    )
  }

  const validated: VaultAccountSecretRecord = {
    id: account.id,
    name: account.name,
    secretKeyHex: account.secretKeyHex,
    publicKeyHex: account.publicKeyHex,
    address: account.address,
    addressSeedHex: expectedSeed,
    createdAt: account.createdAt,
  }

  if (account.additionalAddresses !== undefined) {
    if (!Array.isArray(account.additionalAddresses) || account.additionalAddresses.length === 0) {
      throw new VaultServiceError('Invalid account record.', 'INVALID_ACCOUNT')
    }
    const ids = new Set<string>([account.id])
    const addresses = new Set<string>([account.address])
    const indexes = new Set<number>()
    const additional: VaultAccountAddressRecord[] = []
    for (const value of account.additionalAddresses) {
      const address = validateAccountAddress(
        account.publicKeyHex,
        expectedSeed,
        value,
      )
      if (
        ids.has(address.id) ||
        addresses.has(address.address) ||
        (address.index !== undefined && indexes.has(address.index))
      ) {
        throw new VaultServiceError(
          'Account contains duplicate address identifiers, addresses, or indexes.',
          'INVALID_ACCOUNT',
        )
      }
      ids.add(address.id)
      addresses.add(address.address)
      if (address.index !== undefined) {
        indexes.add(address.index)
      }
      additional.push(address)
    }
    validated.additionalAddresses = additional
  }

  return validated
}

async function validateAccounts(
  accounts: readonly VaultAccountSecretRecord[],
): Promise<VaultAccountSecretRecord[]> {
  const validated: VaultAccountSecretRecord[] = []
  const ids = new Set<string>()
  const addresses = new Set<string>()
  for (const account of accounts) {
    const checked = await validateAccount(account)
    const accountAddresses = [
      checked.address,
      ...(checked.additionalAddresses ?? []).map((address) => address.address),
    ]
    if (
      ids.has(checked.id) ||
      accountAddresses.some((address) => addresses.has(address))
    ) {
      throw new VaultServiceError(
        'Vault contains duplicate account identifiers or addresses.',
        'INVALID_ACCOUNT',
      )
    }
    ids.add(checked.id)
    for (const address of accountAddresses) {
      addresses.add(address)
    }
    validated.push(checked)
  }
  return validated
}

function mapStorageWriteError(error: unknown): unknown {
  if (
    typeof error === 'object' &&
    error !== null &&
    (error as { name?: unknown }).name === 'ConstraintError'
  ) {
    return new VaultServiceError(
      'Vault contains duplicate account identifiers or addresses.',
      'INVALID_ACCOUNT',
    )
  }
  if (error instanceof VaultError) {
    return new VaultServiceError(
      'The stored vault is corrupt and cannot be updated.',
      'STORAGE_CONFLICT',
    )
  }
  return error
}

/**
 * Owns the decrypted vault while a session is unlocked. Every storage write is
 * encrypted first and commits atomically against the envelope revision that was
 * read, so a failed operation leaves the prior vault and public records intact.
 */
export class VaultService {
  private readonly db: IDBDatabase
  private readonly ownsDatabase: boolean
  private readonly repos: WalletRepositories
  private readonly sync: VaultSyncBus
  private readonly ownsSync: boolean
  private readonly now: () => number
  private readonly createId: () => string
  private readonly onDelete?: () => void
  readonly lockController: LockController
  private plaintext: VaultPlaintext | null = null
  /**
   * Derived key held for the unlocked session so account edits do not re-run
   * 600,000 PBKDF2 rounds each time. Dropped on every session clear.
   */
  private sessionKey: { key: CryptoKey; saltBase64: string } | null = null
  private password: string | null = null
  private envelope: VaultEnvelope | null = null
  private closed = false

  static async open(options: VaultServiceOptions = {}): Promise<VaultService> {
    const ownsDatabase = options.db === undefined
    const db =
      options.db ??
      (await openWalletDatabase({
        name: options.databaseName,
        version: options.dbVersion,
        migrations: options.migrations,
      }))
    return new VaultService(db, options, ownsDatabase)
  }

  constructor(db: IDBDatabase, options: VaultServiceOptions = {}, ownsDatabase = false) {
    this.db = db
    this.ownsDatabase = ownsDatabase
    this.repos = createRepositories(db)
    this.sync = options.sync ?? createVaultSync()
    this.ownsSync = options.sync === undefined
    this.now = options.now ?? Date.now
    this.createId = options.createId ?? defaultCreateId
    this.onDelete = options.onDelete
    this.lockController = new LockController({
      sync: this.sync,
      now: this.now,
      onLock: (reason, remote) => {
        this.clearSession()
        options.onLock?.(reason, remote)
      },
      onDelete: () => {
        this.clearSession()
        this.onDelete?.()
      },
      onAccountsChanged: () => {
        options.onAccountsChanged?.()
      },
    })
  }

  get isLocked(): boolean {
    return this.lockController.isLocked
  }

  async status(): Promise<VaultStatus> {
    this.assertOpen()
    const envelope = await this.repos.vault.get()
    const accounts = envelope === undefined ? [] : await this.repos.accounts.list()
    return {
      exists: envelope !== undefined,
      locked: this.lockController.isLocked,
      accountCount: accounts.length,
    }
  }

  async hasVault(): Promise<boolean> {
    this.assertOpen()
    return (await this.repos.vault.get()) !== undefined
  }

  async create(input: CreateVaultInput): Promise<AccountRecord> {
    this.assertOpen()
    const account = await validateAccount(input.account)
    const envelope = await encryptNewVault(
      { version: 1, accounts: [account] },
      input.password,
    )
    await this.writeInitial(envelope, [account])
    return publicAccount(account)
  }

  async unlock(password: string): Promise<VaultPlaintext> {
    this.assertOpen()
    const envelope = await this.repos.vault.get()
    if (envelope === undefined) {
      throw new VaultServiceError('No vault exists.', 'NO_VAULT')
    }

    const opened = await unlockVault(envelope, password)
    const plaintext = opened.plaintext
    await validateAccounts(plaintext.accounts)

    this.plaintext = plaintext
    this.password = password
    this.envelope = envelope
    this.sessionKey = { key: opened.key, saltBase64: opened.saltBase64 }
    this.lockController.beginSession()
    this.lockController.replaceKeyMaterial(
      ...plaintext.accounts.map((account) => secretKeyBytes(account.secretKeyHex)),
    )
    this.lockController.recordActivity('user')
    return plaintext
  }

  lock(): void {
    this.lockController.lock('manual')
  }

  async listAccounts(): Promise<AccountRecord[]> {
    this.assertOpen()
    return this.repos.accounts.list()
  }

  async addAccount(account: VaultAccountSecretRecord): Promise<AccountRecord> {
    this.requireUnlocked()
    if (
      typeof account === 'object' &&
      account !== null &&
      this.plaintext!.accounts.some((item) => item.id === account.id)
    ) {
      throw new VaultServiceError('An account with that ID already exists.', 'ACCOUNT_EXISTS')
    }

    const validated = await validateAccount(account)
    const next: VaultPlaintext = {
      version: 1,
      accounts: [...this.plaintext!.accounts, validated],
    }
    await this.commit(next)
    return publicAccount(validated)
  }

  /**
   * Derives another address from the account's existing key and address seed.
   * The secret itself never changes. Pass `index` to re-add a specific derived
   * address after a restore; otherwise the next unused index is used.
   */
  async addAccountAddress(
    accountId: string,
    index?: number,
  ): Promise<AccountRecord> {
    this.requireUnlocked()
    const account = this.plaintext!.accounts.find((item) => item.id === accountId)
    if (account === undefined) {
      throw new VaultServiceError('Account was not found.', 'ACCOUNT_NOT_FOUND')
    }

    const seed =
      account.addressSeedHex ??
      deriveAddressSeed(secretKeyBytes(account.secretKeyHex))
    const existingIndexes = new Set(
      (account.additionalAddresses ?? [])
        .map((item) => item.index)
        .filter((value): value is number => value !== undefined),
    )
    const nextIndex =
      index ??
      (existingIndexes.size === 0 ? 1 : Math.max(...existingIndexes) + 1)
    if (
      !Number.isInteger(nextIndex) ||
      nextIndex < 1 ||
      nextIndex > 0xffffffff
    ) {
      throw new VaultServiceError('Invalid address index.', 'INVALID_ACCOUNT')
    }
    if (existingIndexes.has(nextIndex)) {
      throw new VaultServiceError(
        'That address index already belongs to this account.',
        'ACCOUNT_EXISTS',
      )
    }

    let created: VaultAccountAddressRecord
    try {
      created = newAccountAddressRecord(account.publicKeyHex, seed, nextIndex)
    } catch {
      throw new VaultServiceError('Invalid address index.', 'INVALID_ACCOUNT')
    }

    const existing = [
      account.address,
      ...(account.additionalAddresses ?? []).map((item) => item.address),
    ]
    const otherAccounts = this.plaintext!.accounts.filter(
      (item) => item.id !== accountId,
    )
    for (const other of otherAccounts) {
      if (
        other.address === created.address ||
        (other.additionalAddresses ?? []).some(
          (item) => item.address === created.address,
        )
      ) {
        throw new VaultServiceError(
          'That address already belongs to another account.',
          'ACCOUNT_EXISTS',
        )
      }
    }
    if (existing.includes(created.address)) {
      throw new VaultServiceError(
        'That address already belongs to this account.',
        'ACCOUNT_EXISTS',
      )
    }

    const updated: VaultAccountSecretRecord = {
      ...account,
      addressSeedHex: seed,
      additionalAddresses: [...(account.additionalAddresses ?? []), created],
    }
    await this.commit({
      version: 1,
      accounts: this.plaintext!.accounts.map((item) =>
        item.id === accountId ? updated : item,
      ),
    })
    return publicAccount(updated)
  }

  async renameAccount(id: string, name: string): Promise<AccountRecord> {
    this.requireUnlocked()
    if (typeof name !== 'string' || name.length === 0) {
      throw new VaultServiceError('Account name must not be empty.', 'INVALID_NAME')
    }

    const account = this.plaintext!.accounts.find((item) => item.id === id)
    if (!account) {
      throw new VaultServiceError('Account was not found.', 'ACCOUNT_NOT_FOUND')
    }

    const renamed = { ...account, name }
    const next: VaultPlaintext = {
      version: 1,
      accounts: this.plaintext!.accounts.map((item) => (item.id === id ? renamed : item)),
    }
    await this.commit(next)
    return publicAccount(renamed)
  }

  async deleteAccount(id: string): Promise<void> {
    this.requireUnlocked()
    if (!this.plaintext!.accounts.some((item) => item.id === id)) {
      throw new VaultServiceError('Account was not found.', 'ACCOUNT_NOT_FOUND')
    }

    await this.commit({
      version: 1,
      accounts: this.plaintext!.accounts.filter((item) => item.id !== id),
    })
  }

  private async serializedEnvelope(): Promise<string> {
    this.assertOpen()
    const envelope = await this.repos.vault.get()
    if (envelope === undefined) {
      throw new VaultServiceError('No vault exists.', 'NO_VAULT')
    }
    return serializeVault(envelope)
  }

  async exportBackup(): Promise<string> {
    const serialized = await this.serializedEnvelope()
    this.lockController.recordActivity('user')
    return serialized
  }

  async exportBackupWithRevision(): Promise<BackupExport> {
    const serialized = await this.exportBackup()
    return {
      serialized,
      revision: await revisionForSerializedBackup(serialized),
    }
  }

  async currentBackupRevision(): Promise<Hex32> {
    this.assertOpen()
    const envelope = await this.repos.vault.get()
    if (envelope === undefined) {
      throw new VaultServiceError('No vault exists.', 'NO_VAULT')
    }
    const identity = envelopeIdentity(envelope)
    const cached = backupRevisionCache.get(identity)
    if (cached !== undefined) {
      return cached
    }
    const revision = await revisionForSerializedBackup(
      serializeVault(envelope),
    )
    if (backupRevisionCache.size >= BACKUP_REVISION_CACHE_LIMIT) {
      backupRevisionCache.clear()
    }
    backupRevisionCache.set(identity, revision)
    return revision
  }

  async revealSecret(id: string, password: string): Promise<string> {
    this.assertOpen()
    const envelope = await this.repos.vault.get()
    if (envelope === undefined) {
      throw new VaultServiceError('No vault exists.', 'NO_VAULT')
    }
    const plaintext = await decryptVault(envelope, password)
    const account = plaintext.accounts.find((item) => item.id === id)
    if (account === undefined) {
      throw new VaultServiceError('Account was not found.', 'ACCOUNT_NOT_FOUND')
    }
    this.lockController.recordActivity('user')
    return account.secretKeyHex
  }

  /**
   * Creates a one-shot signer while the vault is unlocked. The copied key is
   * registered with the lock controller, zeroized after signing, and refused
   * after a lock or a second call.
   */
  async createAccountSigner(
    accountId: string,
  ): Promise<(plan: TransactionPlan) => Promise<SignedTransaction>> {
    this.requireUnlocked()
    const account = this.plaintext!.accounts.find(
      (item) => item.id === accountId,
    )
    if (account === undefined) {
      throw new VaultServiceError('Account was not found.', 'ACCOUNT_NOT_FOUND')
    }

    const key = secretKeyBytes(account.secretKeyHex)
    let used = false
    let cancelled = false
    const unregister = this.lockController.registerSigningController({
      cancel: () => {
        cancelled = true
        key.fill(0)
      },
    })

    return async (plan: TransactionPlan): Promise<SignedTransaction> => {
      if (used) {
        throw new VaultServiceError(
          'This signer has already been used.',
          'SIGNER_USED',
        )
      }
      used = true
      if (cancelled || this.lockController.isLocked || this.closed) {
        key.fill(0)
        unregister()
        throw new VaultServiceError(
          'The wallet is locked. Unlock it and review the payment again.',
          'SIGNER_LOCKED',
        )
      }
      try {
        return await signPayment(plan, key)
      } finally {
        key.fill(0)
        unregister()
      }
    }
  }

  async restoreBackup(input: RestoreBackupInput): Promise<AccountRecord[]> {
    this.assertOpen()
    if (await this.hasVault()) {
      throw new VaultServiceError('A vault already exists.', 'VAULT_EXISTS')
    }
    const envelope = parseVault(input.serialized)
    const plaintext = await decryptVault(envelope, input.password)
    const accounts = await validateAccounts(plaintext.accounts)
    await this.writeInitial(envelope, accounts)
    return accounts.map(publicAccount)
  }

  async importRawSecret(input: ImportRawSecretInput): Promise<AccountRecord> {
    this.assertOpen()
    let material: Awaited<ReturnType<typeof importAccountSecret>>
    try {
      material = await importAccountSecret(input.secretKeyHex)
    } catch {
      throw new VaultServiceError('Invalid account record.', 'INVALID_ACCOUNT')
    }

    const account: VaultAccountSecretRecord = {
      id: input.id ?? this.createId(),
      name: input.name,
      secretKeyHex: input.secretKeyHex,
      publicKeyHex: material.publicKeyHex,
      address: material.address,
      addressSeedHex: deriveAddressSeed(material.secretKey),
      createdAt: input.createdAt ?? new Date(this.now()).toISOString(),
    }
    material.secretKey.fill(0)
    const validated = await validateAccount(account)
    const envelope = await encryptNewVault(
      { version: 1, accounts: [validated] },
      input.password,
    )
    await this.writeInitial(envelope, [validated])
    return publicAccount(validated)
  }

  async deleteVault(input: DeleteVaultInput): Promise<void> {
    this.assertOpen()
    if (input.confirmation !== DELETE_CONFIRMATION) {
      throw new VaultServiceError(
        `Type ${DELETE_CONFIRMATION} to confirm vault deletion.`,
        'CONFIRMATION_MISMATCH',
      )
    }

    const envelope = await this.repos.vault.get()
    if (envelope === undefined) {
      throw new VaultServiceError('No vault exists.', 'NO_VAULT')
    }

    await decryptVault(envelope, input.password)
    await clearVaultData(this.db)
    this.clearSession()
    this.lockController.lock('delete')
    this.lockController.broadcastDeletion()
    this.onDelete?.()
  }

  async resetVault(input: ResetVaultInput): Promise<void> {
    this.assertOpen()
    if (input.confirmation !== RESET_CONFIRMATION) {
      throw new VaultServiceError(
        `Type ${RESET_CONFIRMATION} to confirm local reset.`,
        'CONFIRMATION_MISMATCH',
      )
    }

    await clearVaultData(this.db)
    this.clearSession()
    this.lockController.lock('delete')
    this.lockController.broadcastDeletion()
    this.onDelete?.()
  }

  async close(): Promise<void> {
    if (this.closed) {
      return
    }
    this.closed = true
    this.clearSession()
    this.lockController.dispose()
    if (this.ownsDatabase) {
      this.db.close()
    }
    if (this.ownsSync) {
      this.sync.close()
    }
  }

  private async writeInitial(
    envelope: VaultEnvelope,
    accounts: readonly VaultAccountSecretRecord[],
  ): Promise<void> {
    try {
      await this.repos.vault.create(envelope, accounts.map(publicAccount))
    } catch (error) {
      if (error instanceof StorageError && error.code === 'VAULT_EXISTS') {
        throw new VaultServiceError('A vault already exists.', 'VAULT_EXISTS')
      }
      throw mapStorageWriteError(error)
    }
    this.sync.post({ type: 'accounts', at: this.now() })
  }

  private async commit(next: VaultPlaintext): Promise<void> {
    if (this.password === null || this.envelope === null) {
      throw new VaultServiceError('Unlock the vault first.', 'VAULT_LOCKED')
    }

    const expected = this.envelope
    const envelope =
      this.sessionKey === null
        ? await encryptNewVault(next, this.password)
        : await encryptVaultWithKey(
            next,
            this.sessionKey.key,
            this.sessionKey.saltBase64,
          )
    let committed: boolean
    try {
      committed = await this.repos.vault.replace(
        expected,
        envelope,
        next.accounts.map(publicAccount),
      )
    } catch (error) {
      const mapped = mapStorageWriteError(error)
      if (error instanceof VaultError) {
        this.clearSession()
        this.lockController.invalidate('remote')
      }
      throw mapped
    }
    if (!committed) {
      this.clearSession()
      this.lockController.invalidate('remote')
      throw new VaultServiceError(
        'The vault changed in another tab. Unlock again and retry.',
        'STORAGE_CONFLICT',
      )
    }

    this.plaintext = next
    this.envelope = envelope
    this.lockController.replaceKeyMaterial(
      ...next.accounts.map((account) => secretKeyBytes(account.secretKeyHex)),
    )
    this.sync.post({ type: 'accounts', at: this.now() })
    this.lockController.recordActivity('user')
  }

  private requireUnlocked(): void {
    this.assertOpen()
    if (
      this.lockController.isLocked ||
      this.plaintext === null ||
      this.password === null
    ) {
      throw new VaultServiceError('Unlock the vault first.', 'VAULT_LOCKED')
    }
  }

  private clearSession(): void {
    this.plaintext = null
    this.password = null
    this.envelope = null
    // WebCrypto keys cannot be zeroized, so dropping the only reference is the
    // strongest guarantee available: no code can reach it after this point.
    this.sessionKey = null
  }

  private assertOpen(): void {
    if (this.closed) {
      throw new VaultServiceError('The vault service is closed.', 'NO_VAULT')
    }
  }
}

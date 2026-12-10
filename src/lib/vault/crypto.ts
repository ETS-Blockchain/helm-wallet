import type {
  VaultAccountAddressRecord,
  VaultAccountSecretRecord,
  VaultEnvelope,
  VaultPlaintext,
} from './types'

export const MAX_VAULT_CIPHERTEXT_BYTES = 1_048_576
export const MAX_VAULT_CIPHERTEXT_BASE64_CHARACTERS = Math.ceil(MAX_VAULT_CIPHERTEXT_BYTES / 3) * 4
export const MAX_VAULT_ENVELOPE_CHARACTERS = 1_500_000
export const MIN_VAULT_PASSWORD_LENGTH = 12
export const PBKDF2_ITERATIONS = 600_000

const SALT_BYTES = 16
const IV_BYTES = 12
const AES_GCM_TAG_BYTES = 16
const SALT_BASE64_CHARACTERS = 24
const IV_BASE64_CHARACTERS = 16
const BASE64_REGEX = /^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/
const WIRE_HEX_32 = /^[0-9a-f]{64}$/

export type VaultErrorCode =
  | 'INVALID_ENVELOPE'
  | 'INVALID_PLAINTEXT'
  | 'DECRYPT_FAILED'
  | 'PASSWORD_TOO_SHORT'
  | 'TOO_LARGE'
  | 'CRYPTO_UNAVAILABLE'

export class VaultError extends Error {
  readonly code: VaultErrorCode

  constructor(message: string, code: VaultErrorCode) {
    super(message)
    this.name = 'VaultError'
    this.code = code
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function exactKeys(value: Record<string, unknown>, keys: readonly string[]): boolean {
  const actual = Object.keys(value).sort()
  const expected = [...keys].sort()
  return actual.length === expected.length && actual.every((key, index) => key === expected[index])
}

function encodeBase64(bytes: Uint8Array): string {
  let binary = ''
  for (const byte of bytes) {
    binary += String.fromCharCode(byte)
  }
  return btoa(binary)
}

function decodeBase64(value: string): Uint8Array<ArrayBuffer> {
  if (typeof value !== 'string' || value.length % 4 !== 0 || !BASE64_REGEX.test(value)) {
    throw new VaultError('Invalid vault envelope.', 'INVALID_ENVELOPE')
  }
  try {
    const binary = atob(value)
    return Uint8Array.from(binary, (character) => character.charCodeAt(0))
  } catch {
    throw new VaultError('Invalid vault envelope.', 'INVALID_ENVELOPE')
  }
}

function decodeAddress(value: unknown): VaultAccountAddressRecord {
  if (!isRecord(value)) {
    throw new VaultError('Invalid vault plaintext.', 'INVALID_PLAINTEXT')
  }
  const hasIndex = Object.hasOwn(value, 'index')
  if (
    !exactKeys(
      value,
      hasIndex
        ? ['id', 'data', 'address', 'index', 'createdAt']
        : ['id', 'data', 'address', 'createdAt'],
    ) ||
    typeof value.id !== 'string' ||
    value.id.length === 0 ||
    typeof value.createdAt !== 'string' ||
    typeof value.data !== 'string' ||
    typeof value.address !== 'string' ||
    !WIRE_HEX_32.test(value.data) ||
    !WIRE_HEX_32.test(value.address) ||
    (hasIndex &&
      (!Number.isInteger(value.index) ||
        (value.index as number) < 1 ||
        (value.index as number) > 0xffffffff))
  ) {
    throw new VaultError('Invalid vault plaintext.', 'INVALID_PLAINTEXT')
  }
  return {
    id: value.id,
    data: value.data,
    address: value.address,
    ...(hasIndex ? { index: value.index as number } : {}),
    createdAt: value.createdAt,
  }
}

function decodeAccount(value: unknown): VaultAccountSecretRecord {
  if (!isRecord(value)) {
    throw new VaultError('Invalid vault plaintext.', 'INVALID_PLAINTEXT')
  }
  const hasAdditional = Object.hasOwn(value, 'additionalAddresses')
  const hasSeed = Object.hasOwn(value, 'addressSeedHex')
  const keys = ['id', 'name', 'secretKeyHex', 'publicKeyHex', 'address', 'createdAt']
  if (hasAdditional) {
    keys.push('additionalAddresses')
  }
  if (hasSeed) {
    keys.push('addressSeedHex')
  }
  if (
    !exactKeys(value, keys) ||
    typeof value.id !== 'string' ||
    typeof value.name !== 'string' ||
    typeof value.createdAt !== 'string' ||
    typeof value.secretKeyHex !== 'string' ||
    typeof value.publicKeyHex !== 'string' ||
    typeof value.address !== 'string' ||
    !WIRE_HEX_32.test(value.secretKeyHex) ||
    !WIRE_HEX_32.test(value.publicKeyHex) ||
    !WIRE_HEX_32.test(value.address) ||
    (hasSeed &&
      (typeof value.addressSeedHex !== 'string' ||
        !WIRE_HEX_32.test(value.addressSeedHex)))
  ) {
    throw new VaultError('Invalid vault plaintext.', 'INVALID_PLAINTEXT')
  }

  const account: VaultAccountSecretRecord = {
    id: value.id,
    name: value.name,
    secretKeyHex: value.secretKeyHex,
    publicKeyHex: value.publicKeyHex,
    address: value.address,
    createdAt: value.createdAt,
  }
  if (hasSeed) {
    account.addressSeedHex = value.addressSeedHex as string
  }
  if (hasAdditional) {
    if (!Array.isArray(value.additionalAddresses) || value.additionalAddresses.length === 0) {
      throw new VaultError('Invalid vault plaintext.', 'INVALID_PLAINTEXT')
    }
    account.additionalAddresses = value.additionalAddresses.map(decodeAddress)
  }
  return account
}

function decodePlaintext(value: unknown): VaultPlaintext {
  if (
    !isRecord(value) ||
    !exactKeys(value, ['version', 'accounts']) ||
    value.version !== 1 ||
    !Array.isArray(value.accounts)
  ) {
    throw new VaultError('Invalid vault plaintext.', 'INVALID_PLAINTEXT')
  }
  return {
    version: 1,
    accounts: value.accounts.map(decodeAccount),
  }
}

function decodeEnvelope(value: unknown): VaultEnvelope {
  if (
    !isRecord(value) ||
    !exactKeys(value, ['version', 'kdf', 'cipher']) ||
    value.version !== 1 ||
    !isRecord(value.kdf) ||
    !isRecord(value.cipher) ||
    !exactKeys(value.kdf, ['name', 'iterations', 'saltBase64']) ||
    !exactKeys(value.cipher, ['name', 'ivBase64', 'ciphertextBase64']) ||
    value.kdf.name !== 'PBKDF2-HMAC-SHA-256' ||
    value.kdf.iterations !== PBKDF2_ITERATIONS ||
    value.cipher.name !== 'AES-256-GCM'
  ) {
    throw new VaultError('Invalid vault envelope.', 'INVALID_ENVELOPE')
  }
  if (typeof value.kdf.saltBase64 !== 'string' || typeof value.cipher.ivBase64 !== 'string' || typeof value.cipher.ciphertextBase64 !== 'string') {
    throw new VaultError('Invalid vault envelope.', 'INVALID_ENVELOPE')
  }
  if (
    value.kdf.saltBase64.length !== SALT_BASE64_CHARACTERS ||
    value.cipher.ivBase64.length !== IV_BASE64_CHARACTERS ||
    value.cipher.ciphertextBase64.length > MAX_VAULT_CIPHERTEXT_BASE64_CHARACTERS
  ) {
    throw new VaultError('Invalid vault envelope.', 'INVALID_ENVELOPE')
  }

  const salt = decodeBase64(value.kdf.saltBase64)
  const iv = decodeBase64(value.cipher.ivBase64)
  const ciphertext = decodeBase64(value.cipher.ciphertextBase64)
  if (salt.byteLength !== SALT_BYTES || iv.byteLength !== IV_BYTES) {
    throw new VaultError('Invalid vault envelope.', 'INVALID_ENVELOPE')
  }
  if (ciphertext.byteLength < AES_GCM_TAG_BYTES) {
    throw new VaultError('Invalid vault envelope.', 'INVALID_ENVELOPE')
  }
  if (ciphertext.byteLength > MAX_VAULT_CIPHERTEXT_BYTES) {
    throw new VaultError('Invalid vault envelope.', 'INVALID_ENVELOPE')
  }

  return {
    version: 1,
    kdf: {
      name: 'PBKDF2-HMAC-SHA-256',
      iterations: PBKDF2_ITERATIONS,
      saltBase64: value.kdf.saltBase64,
    },
    cipher: {
      name: 'AES-256-GCM',
      ivBase64: value.cipher.ivBase64,
      ciphertextBase64: value.cipher.ciphertextBase64,
    },
  }
}

function getCrypto(): Crypto {
  if (!globalThis.crypto?.subtle) {
    throw new VaultError('Browser cryptography is unavailable.', 'CRYPTO_UNAVAILABLE')
  }
  return globalThis.crypto
}

async function deriveKey(
  password: string,
  salt: Uint8Array<ArrayBuffer>,
  usage: KeyUsage | readonly KeyUsage[],
): Promise<CryptoKey> {
  const crypto = getCrypto()
  const material = await crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(password),
    'PBKDF2',
    false,
    ['deriveKey'],
  )
  return crypto.subtle.deriveKey(
    {
      name: 'PBKDF2',
      hash: 'SHA-256',
      iterations: PBKDF2_ITERATIONS,
      salt,
    },
    material,
    { name: 'AES-GCM', length: 256 },
    false,
    typeof usage === 'string' ? [usage] : [...usage],
  )
}

function assertPassword(password: string): void {
  if (typeof password !== 'string' || password.length < MIN_VAULT_PASSWORD_LENGTH) {
    throw new VaultError(
      `Vault password must be at least ${MIN_VAULT_PASSWORD_LENGTH} characters.`,
      'PASSWORD_TOO_SHORT',
    )
  }
}

function assertPlaintextSize(plaintextBytes: Uint8Array): void {
  if (plaintextBytes.byteLength + AES_GCM_TAG_BYTES > MAX_VAULT_CIPHERTEXT_BYTES) {
    throw new VaultError('Vault ciphertext exceeds the 1 MiB limit.', 'TOO_LARGE')
  }
}

export async function encryptVault(
  plaintext: VaultPlaintext,
  password: string,
): Promise<VaultEnvelope> {
  const validated = decodePlaintext(plaintext)
  assertPassword(password)

  const plaintextBytes = new TextEncoder().encode(JSON.stringify(validated))
  assertPlaintextSize(plaintextBytes)

  const crypto = getCrypto()
  const salt: Uint8Array<ArrayBuffer> = crypto.getRandomValues(new Uint8Array(SALT_BYTES))
  const iv: Uint8Array<ArrayBuffer> = crypto.getRandomValues(new Uint8Array(IV_BYTES))
  const key = await deriveKey(password, salt, 'encrypt')
  let encrypted: Uint8Array
  try {
    encrypted = new Uint8Array(
      await crypto.subtle.encrypt(
        { name: 'AES-GCM', iv, tagLength: 128 },
        key,
        plaintextBytes,
      ),
    )
  } finally {
    plaintextBytes.fill(0)
  }
  if (encrypted.byteLength > MAX_VAULT_CIPHERTEXT_BYTES) {
    throw new VaultError('Vault ciphertext exceeds the 1 MiB limit.', 'TOO_LARGE')
  }

  return {
    version: 1,
    kdf: {
      name: 'PBKDF2-HMAC-SHA-256',
      iterations: PBKDF2_ITERATIONS,
      saltBase64: encodeBase64(salt),
    },
    cipher: {
      name: 'AES-256-GCM',
      ivBase64: encodeBase64(iv),
      ciphertextBase64: encodeBase64(encrypted),
    },
  }
}

export async function createVault(
  plaintext: VaultPlaintext,
  password: string,
): Promise<VaultEnvelope> {
  return encryptVault(plaintext, password)
}

/**
 * Derives the vault key for an existing envelope. Exposed so an unlock can keep
 * the key in memory instead of re-running PBKDF2 on every later commit.
 */
export async function deriveVaultKey(
  password: string,
  saltBase64: string,
): Promise<CryptoKey> {
  assertPassword(password)
  const salt = decodeBase64(saltBase64)
  // Both usages so one held key can decrypt the current envelope and encrypt
  // the next one.
  return deriveKey(password, salt, ['encrypt', 'decrypt'])
}

/**
 * Re-encrypts with an already-derived key and the vault's existing salt. A fresh
 * random IV is generated per call, which is what AES-GCM actually requires for
 * safety; reusing the salt keeps the derived key valid across commits.
 */
export async function encryptVaultWithKey(
  plaintext: VaultPlaintext,
  key: CryptoKey,
  saltBase64: string,
): Promise<VaultEnvelope> {
  const validated = decodePlaintext(plaintext)
  const plaintextBytes = new TextEncoder().encode(JSON.stringify(validated))
  assertPlaintextSize(plaintextBytes)

  const crypto = getCrypto()
  const iv: Uint8Array<ArrayBuffer> = crypto.getRandomValues(new Uint8Array(IV_BYTES))
  let encrypted: Uint8Array
  try {
    encrypted = new Uint8Array(
      await crypto.subtle.encrypt(
        { name: 'AES-GCM', iv, tagLength: 128 },
        key,
        plaintextBytes,
      ),
    )
  } finally {
    plaintextBytes.fill(0)
  }
  if (encrypted.byteLength > MAX_VAULT_CIPHERTEXT_BYTES) {
    throw new VaultError('Vault ciphertext exceeds the 1 MiB limit.', 'TOO_LARGE')
  }

  return {
    version: 1,
    kdf: {
      name: 'PBKDF2-HMAC-SHA-256',
      iterations: PBKDF2_ITERATIONS,
      saltBase64,
    },
    cipher: {
      name: 'AES-256-GCM',
      ivBase64: encodeBase64(iv),
      ciphertextBase64: encodeBase64(encrypted),
    },
  }
}

/**
 * Unlocks in one pass, returning the plaintext and the key so the caller can
 * hold it for the session rather than deriving again on every write.
 */
export async function unlockVault(
  envelope: VaultEnvelope,
  password: string,
): Promise<{ plaintext: VaultPlaintext; key: CryptoKey; saltBase64: string }> {
  const validated = decodeEnvelope(envelope)
  const crypto = getCrypto()
  const salt = decodeBase64(validated.kdf.saltBase64)
  const iv = decodeBase64(validated.cipher.ivBase64)
  const ciphertext = decodeBase64(validated.cipher.ciphertextBase64)

  let decrypted: ArrayBuffer | undefined
  try {
    const key = await deriveKey(password, salt, ['encrypt', 'decrypt'])
    decrypted = await crypto.subtle.decrypt(
      { name: 'AES-GCM', iv, tagLength: 128 },
      key,
      ciphertext,
    )
    const parsed: unknown = JSON.parse(new TextDecoder().decode(decrypted))
    return {
      plaintext: decodePlaintext(parsed),
      key,
      saltBase64: validated.kdf.saltBase64,
    }
  } catch {
    throw new VaultError('Vault decryption failed.', 'DECRYPT_FAILED')
  } finally {
    if (decrypted !== undefined) {
      new Uint8Array(decrypted).fill(0)
    }
  }
}

export async function decryptVault(
  envelope: VaultEnvelope,
  password: string,
): Promise<VaultPlaintext> {
  const validated = decodeEnvelope(envelope)
  const crypto = getCrypto()
  const salt = decodeBase64(validated.kdf.saltBase64)
  const iv = decodeBase64(validated.cipher.ivBase64)
  const ciphertext = decodeBase64(validated.cipher.ciphertextBase64)

  let decrypted: ArrayBuffer | undefined
  try {
    const key = await deriveKey(password, salt, 'decrypt')
    decrypted = await crypto.subtle.decrypt(
      { name: 'AES-GCM', iv, tagLength: 128 },
      key,
      ciphertext,
    )
    const parsed: unknown = JSON.parse(new TextDecoder().decode(decrypted))
    return decodePlaintext(parsed)
  } catch {
    throw new VaultError('Vault decryption failed.', 'DECRYPT_FAILED')
  } finally {
    if (decrypted !== undefined) {
      new Uint8Array(decrypted).fill(0)
    }
  }
}

export function serializeVault(envelope: VaultEnvelope): string {
  return JSON.stringify(decodeEnvelope(envelope))
}

export function parseVault(text: string): VaultEnvelope {
  if (typeof text !== 'string' || text.length > MAX_VAULT_ENVELOPE_CHARACTERS) {
    throw new VaultError('Invalid vault envelope.', 'INVALID_ENVELOPE')
  }
  try {
    return decodeEnvelope(JSON.parse(text) as unknown)
  } catch {
    throw new VaultError('Invalid vault envelope.', 'INVALID_ENVELOPE')
  }
}

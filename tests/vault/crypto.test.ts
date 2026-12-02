import { webcrypto } from 'node:crypto'
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'
import {
  MAX_VAULT_CIPHERTEXT_BASE64_CHARACTERS,
  MAX_VAULT_CIPHERTEXT_BYTES,
  MAX_VAULT_ENVELOPE_CHARACTERS,
  MIN_VAULT_PASSWORD_LENGTH,
  PBKDF2_ITERATIONS,
  createVault,
  decryptVault,
  encryptVault,
  parseVault,
  serializeVault,
} from '../../src/lib/vault/crypto'
import type {
  VaultAccountSecretRecord,
  VaultEnvelope,
  VaultPlaintext,
} from '../../src/lib/vault/types'

const PASSWORD = '123456789012'
const WRONG_PASSWORD = '123456789013'
const AES_GCM_TAG_BYTES = 16

const account: VaultAccountSecretRecord = {
  id: 'account-1',
  name: 'Primary',
  secretKeyHex: '01'.repeat(32),
  publicKeyHex: '02'.repeat(32),
  address: '03'.repeat(32),
  createdAt: '2026-12-01T00:00:00.000Z',
}

const plaintext: VaultPlaintext = {
  version: 1,
  accounts: [account],
}

function encodeBase64(bytes: Uint8Array): string {
  return Buffer.from(bytes).toString('base64')
}

function decodeBase64(value: string): Uint8Array {
  return new Uint8Array(Buffer.from(value, 'base64'))
}

function captureError(operation: () => unknown): unknown {
  try {
    operation()
  } catch (error) {
    return error
  }
  return undefined
}

function vaultWithCiphertextLength(ciphertextLength: number): VaultPlaintext {
  const unpadded: VaultPlaintext = {
    version: 1,
    accounts: [{ ...account, name: '' }],
  }
  const unpaddedLength = new TextEncoder().encode(
    JSON.stringify(unpadded),
  ).byteLength
  const plaintextLength = ciphertextLength - AES_GCM_TAG_BYTES
  const paddingLength = plaintextLength - unpaddedLength

  expect(paddingLength).toBeGreaterThanOrEqual(0)

  return {
    version: 1,
    accounts: [{ ...account, name: 'x'.repeat(paddingLength) }],
  }
}

type EnvelopeMutation = (envelope: VaultEnvelope) => unknown

const malformedEnvelopeCases: Array<[string, EnvelopeMutation]> = [
  ['an unsupported version', (envelope) => ({ ...envelope, version: 2 })],
  [
    'an unsupported KDF',
    (envelope) => ({
      ...envelope,
      kdf: { ...envelope.kdf, name: 'PBKDF2-HMAC-SHA-512' },
    }),
  ],
  [
    'an unsupported cipher',
    (envelope) => ({
      ...envelope,
      cipher: { ...envelope.cipher, name: 'AES-128-GCM' },
    }),
  ],
  [
    'excessive iterations',
    (envelope) => ({
      ...envelope,
      kdf: { ...envelope.kdf, iterations: PBKDF2_ITERATIONS + 1 },
    }),
  ],
  [
    'resource-exhaustion iterations',
    (envelope) => ({
      ...envelope,
      kdf: { ...envelope.kdf, iterations: Number.MAX_SAFE_INTEGER },
    }),
  ],
  [
    'a short salt',
    (envelope) => ({
      ...envelope,
      kdf: { ...envelope.kdf, saltBase64: encodeBase64(new Uint8Array(15)) },
    }),
  ],
  [
    'a short IV',
    (envelope) => ({
      ...envelope,
      cipher: { ...envelope.cipher, ivBase64: encodeBase64(new Uint8Array(11)) },
    }),
  ],
  [
    'a long salt',
    (envelope) => ({
      ...envelope,
      kdf: { ...envelope.kdf, saltBase64: encodeBase64(new Uint8Array(17)) },
    }),
  ],
  [
    'a long IV',
    (envelope) => ({
      ...envelope,
      cipher: { ...envelope.cipher, ivBase64: encodeBase64(new Uint8Array(13)) },
    }),
  ],
  [
    'an unknown envelope field',
    (envelope) => ({ ...envelope, extra: true }),
  ],
  [
    'invalid salt base64',
    (envelope) => ({
      ...envelope,
      kdf: { ...envelope.kdf, saltBase64: 'not*base64' },
    }),
  ],
  [
    'invalid IV base64',
    (envelope) => ({
      ...envelope,
      cipher: { ...envelope.cipher, ivBase64: 'not*base64' },
    }),
  ],
  [
    'invalid ciphertext base64',
    (envelope) => ({
      ...envelope,
      cipher: { ...envelope.cipher, ciphertextBase64: 'not*base64' },
    }),
  ],
  [
    'oversized decoded ciphertext',
    (envelope) => ({
      ...envelope,
      cipher: {
        ...envelope.cipher,
        ciphertextBase64: encodeBase64(
          new Uint8Array(MAX_VAULT_CIPHERTEXT_BYTES + 1),
        ),
      },
    }),
  ],
  [
    'missing envelope fields',
    (envelope) => ({ version: envelope.version, kdf: envelope.kdf }),
  ],
]

describe('vault cryptography', () => {
  let envelope: VaultEnvelope

  beforeAll(async () => {
    if (!globalThis.crypto?.subtle) {
      vi.stubGlobal('crypto', webcrypto)
    }

    envelope = await createVault(plaintext, PASSWORD)
  }, 30_000)

  afterAll(() => {
    vi.unstubAllGlobals()
  })

  it('creates, serializes, parses, and restores a version-1 vault', async () => {
    expect(MIN_VAULT_PASSWORD_LENGTH).toBe(12)
    expect(PASSWORD).toHaveLength(MIN_VAULT_PASSWORD_LENGTH)
    expect(envelope.version).toBe(1)
    expect(envelope.kdf.name).toBe('PBKDF2-HMAC-SHA-256')
    expect(envelope.kdf.iterations).toBe(600_000)
    expect(envelope.cipher.name).toBe('AES-256-GCM')
    expect(decodeBase64(envelope.kdf.saltBase64)).toHaveLength(16)
    expect(decodeBase64(envelope.cipher.ivBase64)).toHaveLength(12)
    expect(
      decodeBase64(envelope.cipher.ciphertextBase64).byteLength,
    ).toBeLessThanOrEqual(MAX_VAULT_CIPHERTEXT_BYTES)

    const backup = serializeVault(envelope)
    const restoredEnvelope = parseVault(backup)

    expect(restoredEnvelope).toEqual(envelope)
    await expect(decryptVault(restoredEnvelope, PASSWORD)).resolves.toEqual(
      plaintext,
    )
  })

  it('uses a fresh salt and IV when encrypting a new envelope', async () => {
    const previousSerialized = serializeVault(envelope)
    const nextEnvelope = await encryptVault(plaintext, PASSWORD)

    expect(nextEnvelope).not.toBe(envelope)
    expect(nextEnvelope.kdf.saltBase64).not.toBe(envelope.kdf.saltBase64)
    expect(nextEnvelope.cipher.ivBase64).not.toBe(envelope.cipher.ivBase64)
    expect(serializeVault(envelope)).toBe(previousSerialized)
  })

  it('rejects new vault passwords shorter than 12 characters before derivation', async () => {
    const deriveKey = vi.spyOn(crypto.subtle, 'deriveKey')

    await expect(createVault(plaintext, '12345678901')).rejects.toMatchObject({
      message: 'Vault password must be at least 12 characters.',
      code: 'PASSWORD_TOO_SHORT',
    })
    expect(deriveKey).not.toHaveBeenCalled()
  })

  it('fails with a generic coded error for a wrong password', async () => {
    await expect(decryptVault(envelope, WRONG_PASSWORD)).rejects.toMatchObject({
      message: 'Vault decryption failed.',
      code: 'DECRYPT_FAILED',
    })
  })

  it.each(['ciphertext', 'authentication tag'] as const)(
    'fails without partial plaintext when the %s is modified',
    async (part) => {
      const ciphertext = decodeBase64(envelope.cipher.ciphertextBase64)
      const index = part === 'ciphertext' ? 0 : ciphertext.byteLength - 1
      ciphertext[index] ^= 1
      const tampered: VaultEnvelope = {
        ...envelope,
        cipher: {
          ...envelope.cipher,
          ciphertextBase64: encodeBase64(ciphertext),
        },
      }

      await expect(decryptVault(tampered, PASSWORD)).rejects.toThrow(
        /^Vault decryption failed\.$/,
      )
    },
  )

  it.each(malformedEnvelopeCases)(
    'rejects %s before PBKDF',
    async (_description, mutate) => {
      const malformed = mutate(structuredClone(envelope)) as VaultEnvelope
      const deriveKey = vi.spyOn(crypto.subtle, 'deriveKey')

      expect(() => parseVault(JSON.stringify(malformed))).toThrow(
        'Invalid vault envelope.',
      )
      await expect(decryptVault(malformed, PASSWORD)).rejects.toThrow(
        'Invalid vault envelope.',
      )
      expect(deriveKey).not.toHaveBeenCalled()
    },
  )

  it('rejects malformed JSON and non-object envelopes', () => {
    for (const malformed of ['{not json', 'null', '[]', '"envelope"']) {
      expect(() => parseVault(malformed)).toThrow('Invalid vault envelope.')
    }
  })

  it('rejects an oversized serialized envelope before parsing JSON', () => {
    const parse = vi.spyOn(JSON, 'parse')

    expect(
      captureError(() => parseVault('x'.repeat(MAX_VAULT_ENVELOPE_CHARACTERS + 1))),
    ).toMatchObject({ code: 'INVALID_ENVELOPE' })
    expect(parse).not.toHaveBeenCalled()
  })

  it('rejects oversized Base64 ciphertext before decoding it', () => {
    const decode = vi.spyOn(globalThis, 'atob')
    const oversized: VaultEnvelope = {
      ...envelope,
      cipher: {
        ...envelope.cipher,
        ciphertextBase64: 'A'.repeat(MAX_VAULT_CIPHERTEXT_BASE64_CHARACTERS + 4),
      },
    }

    expect(
      captureError(() => parseVault(JSON.stringify(oversized))),
    ).toMatchObject({ code: 'INVALID_ENVELOPE' })
    expect(decode).not.toHaveBeenCalled()
  })

  it('accepts exactly 1,048,576 ciphertext bytes and restores the vault', async () => {
    expect(MAX_VAULT_CIPHERTEXT_BYTES).toBe(1_048_576)
    const boundaryPlaintext = vaultWithCiphertextLength(
      MAX_VAULT_CIPHERTEXT_BYTES,
    )

    const boundaryEnvelope = await encryptVault(boundaryPlaintext, PASSWORD)

    expect(decodeBase64(boundaryEnvelope.cipher.ciphertextBase64)).toHaveLength(
      1_048_576,
    )
    await expect(
      decryptVault(boundaryEnvelope, PASSWORD),
    ).resolves.toEqual(boundaryPlaintext)
  }, 30_000)

  it('rejects 1,048,577 ciphertext bytes without replacing prior state', async () => {
    const oversizedPlaintext = vaultWithCiphertextLength(
      MAX_VAULT_CIPHERTEXT_BYTES + 1,
    )
    const previousSerialized = serializeVault(envelope)
    const deriveKey = vi.spyOn(crypto.subtle, 'deriveKey')

    await expect(encryptVault(oversizedPlaintext, PASSWORD)).rejects.toMatchObject({
      message: 'Vault ciphertext exceeds the 1 MiB limit.',
      code: 'TOO_LARGE',
    })
    await expect(createVault(oversizedPlaintext, PASSWORD)).rejects.toMatchObject({
      message: 'Vault ciphertext exceeds the 1 MiB limit.',
      code: 'TOO_LARGE',
    })
    expect(deriveKey).not.toHaveBeenCalled()
    expect(serializeVault(envelope)).toBe(previousSerialized)
  })

  it('serializes backups without plaintext account secrets or metadata', () => {
    const backup = serializeVault(envelope)
    const parsed: unknown = JSON.parse(backup)

    expect(parsed).toEqual(envelope)
    expect(Object.keys(parsed as Record<string, unknown>).sort()).toEqual([
      'cipher',
      'kdf',
      'version',
    ])
    expect(backup).not.toContain('secretKeyHex')
    expect(backup).not.toContain(account.secretKeyHex)
    expect(backup).not.toContain(account.publicKeyHex)
    expect(backup).not.toContain(account.address)
    expect(backup).not.toContain(PASSWORD)
  })

  it('rejects malformed decrypted account fields without returning plaintext', async () => {
    const invalidPlaintext = {
      version: 1,
      accounts: [{ ...account, publicKeyHex: 'not-a-public-key' }],
    }
    const invalidEnvelope = await encryptArbitraryJson(invalidPlaintext)

    await expect(decryptVault(invalidEnvelope, PASSWORD)).rejects.toThrow(
      /^Vault decryption failed\.$/,
    )
  })
})

async function encryptArbitraryJson(value: unknown): Promise<VaultEnvelope> {
  const salt = Uint8Array.from({ length: 16 }, (_, index) => index)
  const iv = Uint8Array.from({ length: 12 }, (_, index) => index + 16)
  const passwordBytes = new TextEncoder().encode(PASSWORD)
  const keyMaterial = await crypto.subtle.importKey(
    'raw',
    passwordBytes,
    'PBKDF2',
    false,
    ['deriveKey'],
  )
  const key = await crypto.subtle.deriveKey(
    {
      name: 'PBKDF2',
      hash: 'SHA-256',
      iterations: PBKDF2_ITERATIONS,
      salt,
    },
    keyMaterial,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt'],
  )
  const ciphertext = await crypto.subtle.encrypt(
    { name: 'AES-GCM', iv, tagLength: 128 },
    key,
    new TextEncoder().encode(JSON.stringify(value)),
  )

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
      ciphertextBase64: encodeBase64(new Uint8Array(ciphertext)),
    },
  }
}

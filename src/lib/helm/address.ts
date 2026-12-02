import * as ed from '@noble/ed25519'
import { blake2s } from '@noble/hashes/blake2.js'
import { sha512 } from '@noble/hashes/sha2.js'
import { concatBytes } from '@noble/hashes/utils.js'

import { toBytes, toHex } from './hex'
import type { Hex32 } from './types'

// Noble signs deterministically only after an explicit SHA-512 implementation is configured.
// Browsers do not provide a synchronous Web Crypto digest, so the bundled JavaScript hash is used.
ed.hashes.sha512 = sha512
ed.hashes.sha512Async = (message) => Promise.resolve(sha512(message))

export const SECRET_KEY_BYTES = 32
export const PUBLIC_KEY_BYTES = 32
export const ADDRESS_BYTES = 32

const ZERO32 = new Uint8Array(ADDRESS_BYTES)

export type AddressErrorCode =
  | 'INVALID_SECRET_KEY'
  | 'INVALID_PUBLIC_KEY'
  | 'CRYPTO_UNAVAILABLE'

export class AddressError extends Error {
  readonly code: AddressErrorCode

  constructor(message: string, code: AddressErrorCode) {
    super(message)
    this.name = 'AddressError'
    this.code = code
  }
}

export interface AccountKeyMaterial {
  secretKey: Uint8Array
  publicKey: Uint8Array
  publicKeyHex: Hex32
  address: Hex32
}

export function assertSecretKey(secretKey: Uint8Array): Uint8Array {
  if (!(secretKey instanceof Uint8Array) || secretKey.length !== SECRET_KEY_BYTES) {
    throw new AddressError(
      `secret key must be exactly ${SECRET_KEY_BYTES} bytes`,
      'INVALID_SECRET_KEY',
    )
  }
  return secretKey
}

export function generateSecretKey(): Uint8Array {
  if (typeof globalThis.crypto?.getRandomValues !== 'function') {
    throw new AddressError('Web Crypto random generation is unavailable', 'CRYPTO_UNAVAILABLE')
  }

  const secretKey = new Uint8Array(SECRET_KEY_BYTES)
  globalThis.crypto.getRandomValues(secretKey)
  return secretKey
}

export async function derivePublicKey(secretKey: Uint8Array): Promise<Uint8Array> {
  assertSecretKey(secretKey)
  return new Uint8Array(await ed.getPublicKeyAsync(secretKey))
}

export function deriveAddress(publicKey: Uint8Array): Hex32 {
  if (!(publicKey instanceof Uint8Array) || publicKey.length !== PUBLIC_KEY_BYTES) {
    throw new AddressError(
      `public key must be exactly ${PUBLIC_KEY_BYTES} bytes`,
      'INVALID_PUBLIC_KEY',
    )
  }

  return toHex(blake2s(concatBytes(publicKey, ZERO32), { dkLen: ADDRESS_BYTES }))
}

export async function accountFromSecretKey(secretKey: Uint8Array): Promise<AccountKeyMaterial> {
  assertSecretKey(secretKey)
  const secretKeyCopy = new Uint8Array(secretKey)
  const publicKey = await derivePublicKey(secretKeyCopy)

  return {
    secretKey: secretKeyCopy,
    publicKey,
    publicKeyHex: toHex(publicKey),
    address: deriveAddress(publicKey),
  }
}

export async function importAccountSecret(secretKeyHex: string): Promise<AccountKeyMaterial> {
  let secretKey: Uint8Array

  try {
    secretKey = toBytes(secretKeyHex, SECRET_KEY_BYTES, 'secret key')
  } catch {
    throw new AddressError(
      `secret key must be exactly ${SECRET_KEY_BYTES * 2} hexadecimal characters`,
      'INVALID_SECRET_KEY',
    )
  }

  return accountFromSecretKey(secretKey)
}

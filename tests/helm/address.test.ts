import { blake2s } from '@noble/hashes/blake2.js'
import { concatBytes } from '@noble/hashes/utils.js'
import * as ed from '@noble/ed25519'
import { describe, expect, it } from 'vitest'

import {
  AddressError,
  SECRET_KEY_BYTES,
  ZERO_ADDRESS_DATA,
  accountFromSecretKey,
  assertSecretKey,
  deriveAddress,
  deriveAddressData,
  deriveAddressDataFromSeed,
  deriveAddressSeed,
  derivePublicKey,
  formatPaymentAddress,
  generateSecretKey,
  importAccountSecret,
  parsePaymentAddress,
} from '../../src/lib/helm/address'
import { toHex } from '../../src/lib/helm/hex'

// Frozen with Python hashlib.blake2s and OpenSSL Ed25519 from the raw 32-byte seed.
const SECRET_A = '000102030405060708090a0b0c0d0e0f101112131415161718191a1b1c1d1e1f'
const PUBLIC_A = '03a107bff3ce10be1d70dd18e74bc09967e4d6309ba50d5f1ddc8664125531b8'
const ADDRESS_A = '4c90483fcf4168c6b9716a3d4e50745883efaaeb52eef9e33105eac0353f9862'
const PUBLIC_B = '76a1592044a6e4f511265bca73a604d90b0529d1df602be30a19a9257660d1f5'
const ADDRESS_B = '3d1a7e2116dd25f2c44fb4bb4845cb016ed53a9c6a90962c59f663dedaa123eb'

function hexBytes(hex: string): Uint8Array {
  const bytes = new Uint8Array(hex.length / 2)
  for (let index = 0; index < bytes.length; index += 1) {
    bytes[index] = Number.parseInt(hex.slice(index * 2, index * 2 + 2), 16)
  }
  return bytes
}

describe('Helm account key material', () => {
  it('configures deterministic SHA-512 hashing for Noble Ed25519', () => {
    expect(typeof ed.hashes.sha512).toBe('function')
    expect(typeof ed.hashes.sha512Async).toBe('function')
  })

  it('derives the frozen Ed25519 public key and standard zero-data address', async () => {
    const account = await accountFromSecretKey(hexBytes(SECRET_A))

    expect(account.publicKey).toEqual(hexBytes(PUBLIC_A))
    expect(account.publicKeyHex).toBe(PUBLIC_A)
    expect(account.address).toBe(ADDRESS_A)
    expect(account.secretKey).toEqual(hexBytes(SECRET_A))
    expect(deriveAddress(account.publicKey)).toBe(ADDRESS_A)
  })

  it('matches BLAKE2s-256(publicKey || 32 zero bytes) and emits lowercase hex', () => {
    const publicKey = hexBytes(PUBLIC_B)
    const expected = blake2s(concatBytes(publicKey, new Uint8Array(32)), { dkLen: 32 })

    expect(deriveAddress(publicKey)).toBe(toHex(expected))
    expect(deriveAddress(publicKey)).toBe(ADDRESS_B)
    expect(deriveAddress(publicKey)).toMatch(/^[0-9a-f]{64}$/)
  })

  it('imports a secret with an optional 0x prefix and uppercase digits', async () => {
    const imported = await importAccountSecret(`0X${SECRET_A.toUpperCase()}`)

    expect(imported.publicKeyHex).toBe(PUBLIC_A)
    expect(imported.address).toBe(ADDRESS_A)
    expect(imported.secretKey).toEqual(hexBytes(SECRET_A))
  })

  it('derives deterministic accounts for the same secret', async () => {
    const first = await accountFromSecretKey(hexBytes(SECRET_A))
    const second = await derivePublicKey(hexBytes(SECRET_A))

    expect(first.publicKey).toEqual(second)
    expect(first.address).toBe(ADDRESS_A)
  })

  it('derives a different address from the same key with non-zero data', () => {
    const publicKey = hexBytes(PUBLIC_A)
    const data = hexBytes('00'.repeat(31) + '01')
    const expected = blake2s(concatBytes(publicKey, data), { dkLen: 32 })

    expect(deriveAddress(publicKey, data)).toBe(toHex(expected))
    expect(deriveAddress(publicKey, data)).not.toBe(ADDRESS_A)
    expect(deriveAddressData(PUBLIC_A, toHex(data))).toBe(toHex(expected))
  })

  it('derives stable, distinct address data from the account seed and index', () => {
    const seed = deriveAddressSeed(hexBytes(SECRET_A))
    const first = deriveAddressDataFromSeed(seed, 1)
    const second = deriveAddressDataFromSeed(seed, 2)

    expect(seed).toMatch(/^[0-9a-f]{64}$/)
    expect(first).toBe(deriveAddressDataFromSeed(seed, 1))
    expect(first).not.toBe(second)
    expect(first).not.toBe(ZERO_ADDRESS_DATA)
    expect(() => deriveAddressDataFromSeed(seed, 0)).toThrow(AddressError)
    expect(() => deriveAddressDataFromSeed(seed, 1.5)).toThrow(AddressError)
    expect(() => deriveAddressDataFromSeed('ab', 1)).toThrow(AddressError)
  })
})

describe('payment address payload', () => {
  it('treats a 64-character address as zero-data', () => {
    expect(parsePaymentAddress(ADDRESS_A)).toEqual({
      data: ZERO_ADDRESS_DATA,
      address: ADDRESS_A,
    })
  })

  it('round-trips a 128-character data-tagged address', () => {
    const data = '01'.repeat(32)
    const address = 'ab'.repeat(32)
    const payload = `${data}${address}`

    expect(parsePaymentAddress(payload)).toEqual({ data, address })
    expect(formatPaymentAddress({ data, address })).toBe(payload)
    expect(formatPaymentAddress({ data: ZERO_ADDRESS_DATA, address })).toBe(
      address,
    )
  })

  it('accepts 0x and uppercase manual entry but rejects malformed lengths', () => {
    expect(
      parsePaymentAddress(`0X${('AB'.repeat(64))}`),
    ).toEqual({ data: 'ab'.repeat(32), address: 'ab'.repeat(32) })
    for (const value of ['', '0x', 'ab'.repeat(31), 'ab'.repeat(65)]) {
      expect(() => parsePaymentAddress(value)).toThrow(AddressError)
    }
  })
})

describe('secret generation', () => {
  it('generates independent 32-byte secrets with Web Crypto', async () => {
    const first = generateSecretKey()
    const second = generateSecretKey()

    expect(first).toBeInstanceOf(Uint8Array)
    expect(first).toHaveLength(SECRET_KEY_BYTES)
    expect(second).toHaveLength(SECRET_KEY_BYTES)
    expect(first).not.toEqual(second)
    assertSecretKey(first)

    const account = await accountFromSecretKey(first)
    expect(account.publicKeyHex).toMatch(/^[0-9a-f]{64}$/)
    expect(account.address).toMatch(/^[0-9a-f]{64}$/)
  })
})

describe('address validation', () => {
  it('rejects secrets that are not exactly 32 bytes', async () => {
    for (const length of [0, 1, 31, 33, 64]) {
      const secret = new Uint8Array(length)
      expect(() => assertSecretKey(secret)).toThrow(AddressError)
      await expect(derivePublicKey(secret)).rejects.toBeInstanceOf(AddressError)
      await expect(accountFromSecretKey(secret)).rejects.toBeInstanceOf(AddressError)
    }
  })

  it('rejects malformed imported secret hex', async () => {
    for (const value of ['', '0x', 'ab', '0xzz', '00'.repeat(31), '00'.repeat(33)]) {
      await expect(importAccountSecret(value)).rejects.toBeInstanceOf(AddressError)
    }
  })

  it('rejects public keys that are not exactly 32 bytes', () => {
    for (const length of [0, 31, 33, 64]) {
      expect(() => deriveAddress(new Uint8Array(length))).toThrow(AddressError)
    }
  })

  it('does not include secret material in error messages', async () => {
    const secret = new Uint8Array(33).fill(0xab)
    const errors: unknown[] = []

    try {
      await accountFromSecretKey(secret)
    } catch (error) {
      errors.push(error)
    }

    expect(errors).toHaveLength(1)
    expect(String((errors[0] as Error).message)).not.toContain('ababab')
  })
})
